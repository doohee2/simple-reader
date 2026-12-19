const mockCreateClient = jest.fn(() => ({ from: jest.fn() }));

jest.mock('server-only', () => ({}));
jest.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));

describe('getSupabaseClient', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    mockCreateClient.mockClear();
    process.env = { ...originalEnv };
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('throws immediately when SUPABASE_SECRET_KEY is missing', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';

    const { getSupabaseClient } = await import('@/lib/supabase');

    expect(() => getSupabaseClient()).toThrow(
      'Missing required server environment variables: SUPABASE_URL and SUPABASE_SECRET_KEY must be set.'
    );
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('throws immediately when SUPABASE_URL is missing', async () => {
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_key';

    const { getSupabaseClient } = await import('@/lib/supabase');

    expect(() => getSupabaseClient()).toThrow(
      'Missing required server environment variables: SUPABASE_URL and SUPABASE_SECRET_KEY must be set.'
    );
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('creates and caches a stateless server client with SUPABASE_SECRET_KEY', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_key';

    const { getSupabaseClient } = await import('@/lib/supabase');

    const first = getSupabaseClient();
    const second = getSupabaseClient();

    expect(first).toBe(second);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'sb_secret_test_key',
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  });
});
