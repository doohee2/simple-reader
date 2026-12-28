/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/translate/route';
import { auth } from '@/auth';
import {
  MAX_CUSTOM_PROMPT_LENGTH,
  MAX_TRANSLATE_TEXT_LENGTH,
  PERSONAL_GEMINI_KEY_HEADER,
} from '@/lib/constants';

const mockGenerateContentStream = jest.fn();
const mockGoogleGenAI = jest.fn(() => ({
  models: {
    generateContentStream: mockGenerateContentStream,
  },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: function MockGoogleGenAI(opts: unknown) {
    return mockGoogleGenAI(opts);
  },
  ThinkingLevel: {
    MINIMAL: 'MINIMAL',
    LOW: 'LOW',
  },
}));

jest.mock('@/auth', () => ({
  auth: jest.fn(),
}));

async function* createChunkStream(chunks: string[]) {
  for (const text of chunks) {
    yield { text };
  }
}

describe('/api/translate route', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      GEMINI_API_KEY: 'server-gemini-key',
      AI_ALLOWED_EMAILS: 'allowed@example.com, Second.User@Example.com ',
    };
    mockGenerateContentStream.mockResolvedValue(createChunkStream(['안녕', '하세요']));
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('returns 401 when unauthenticated and no personal key is provided', async () => {
    (auth as jest.Mock).mockResolvedValue(null);

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockGoogleGenAI).not.toHaveBeenCalled();
  });

  it('returns 403 when authenticated email is not in AI_ALLOWED_EMAILS', async () => {
    (auth as jest.Mock).mockResolvedValue({
      user: { email: 'stranger@example.com' },
    });

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello', model: 'gemini-3.5-flash-lite' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockGoogleGenAI).not.toHaveBeenCalled();
  });

  it('fails closed (403) when AI_ALLOWED_EMAILS is unset or empty', async () => {
    delete process.env.AI_ALLOWED_EMAILS;
    (auth as jest.Mock).mockResolvedValue({
      user: { email: 'allowed@example.com' },
    });

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello', model: 'gemini-3.5-flash-lite' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockGoogleGenAI).not.toHaveBeenCalled();
  });

  it('allows server key with Flash model for emails listed in AI_ALLOWED_EMAILS (case-insensitive)', async () => {
    (auth as jest.Mock).mockResolvedValue({
      user: { email: 'second.user@example.com' },
    });

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello', model: 'gemini-3.8-flash' }),
    });

    const res = await POST(req);
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(text).toBe('안녕하세요');
    expect(mockGoogleGenAI).toHaveBeenCalledWith({ apiKey: 'server-gemini-key' });
    expect(mockGenerateContentStream).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-3.8-flash' })
    );
  });

  it('blocks non-Flash models (403) when using server key without personal key', async () => {
    (auth as jest.Mock).mockResolvedValue({
      user: { email: 'allowed@example.com' },
    });

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello', model: 'gemini-4-neon' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockGoogleGenAI).not.toHaveBeenCalled();
  });

  it('allows personal API key without login and unlocks non-Flash models', async () => {
    (auth as jest.Mock).mockResolvedValue(null);

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      headers: {
        [PERSONAL_GEMINI_KEY_HEADER]: 'AIzaPersonalTestKey123',
      },
      body: JSON.stringify({ text: 'Hello', model: 'gemini-4-neon' }),
    });

    const res = await POST(req);
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(text).toBe('안녕하세요');
    expect(auth).not.toHaveBeenCalled();
    expect(mockGoogleGenAI).toHaveBeenCalledWith({ apiKey: 'AIzaPersonalTestKey123' });
    expect(mockGenerateContentStream).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-4-neon' })
    );
  });

  it('returns 400 when text or customPrompt exceeds max length limits', async () => {
    const reqOverText = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      headers: {
        [PERSONAL_GEMINI_KEY_HEADER]: 'AIzaPersonalTestKey123',
      },
      body: JSON.stringify({ text: 'a'.repeat(MAX_TRANSLATE_TEXT_LENGTH + 1) }),
    });

    const resText = await POST(reqOverText);
    const bodyText = await resText.json();
    expect(resText.status).toBe(400);
    expect(bodyText.error).toContain('허용 한도를 초과');

    const reqOverPrompt = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      headers: {
        [PERSONAL_GEMINI_KEY_HEADER]: 'AIzaPersonalTestKey123',
      },
      body: JSON.stringify({
        text: 'Hello',
        customPrompt: 'b'.repeat(MAX_CUSTOM_PROMPT_LENGTH + 1),
      }),
    });

    const resPrompt = await POST(reqOverPrompt);
    expect(resPrompt.status).toBe(400);
    expect(mockGoogleGenAI).not.toHaveBeenCalled();
  });

  it('returns 502 (never 401) when personal API key upstream call fails', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockGenerateContentStream.mockRejectedValue(new Error('API_KEY_INVALID'));

    const req = new NextRequest('http://localhost/api/translate', {
      method: 'POST',
      headers: {
        [PERSONAL_GEMINI_KEY_HEADER]: 'AIzaBadKey',
      },
      body: JSON.stringify({ text: 'Hello', model: 'gemini-3.5-flash-lite' }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(502);
    expect(body.error).toContain('개인 API 키');
    errorSpy.mockRestore();
  });
});
