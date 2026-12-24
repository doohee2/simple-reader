/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, POST, DELETE } from '@/app/api/metadata/sync/route';
import { auth } from '@/auth';
import { getSupabaseClient } from '@/lib/supabase';

jest.mock('@/auth', () => ({
  auth: jest.fn(),
}));

jest.mock('@/lib/supabase', () => ({
  getSupabaseClient: jest.fn(),
}));

describe('/api/metadata/sync route', () => {
  const mockUpsert = jest.fn();
  const mockSelectEq2 = jest.fn();
  const mockSelectEq1 = jest.fn();
  const mockDeleteQuery = {
    eq: jest.fn(),
    not: jest.fn(),
    lt: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (auth as jest.Mock).mockResolvedValue({
      user: { email: 'reader@example.com', id: 'sub-123' },
    });

    mockSelectEq2.mockResolvedValue({ data: [], error: null });
    mockSelectEq1.mockReturnValue({ eq: mockSelectEq2 });
    mockUpsert.mockResolvedValue({ error: null });
    mockDeleteQuery.eq.mockReturnValue(mockDeleteQuery);
    mockDeleteQuery.not.mockReturnValue(mockDeleteQuery);
    mockDeleteQuery.lt.mockResolvedValue({ error: null });

    (getSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn(() => ({ eq: mockSelectEq1 })),
        upsert: mockUpsert,
        delete: jest.fn(() => mockDeleteQuery),
      })),
    });
  });

  it('returns 401 with sanitized error when unauthenticated', async () => {
    (auth as jest.Mock).mockResolvedValue(null);

    const req = new NextRequest('http://localhost/api/metadata/sync?fileId=file-1');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ error: '요청을 처리할 수 없습니다.' });
  });

  it('returns 400 when GET fileId is missing or blank', async () => {
    const req = new NextRequest('http://localhost/api/metadata/sync?fileId=%20%20');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ error: '요청을 처리할 수 없습니다.' });
  });

  it('sanitizes Supabase errors on GET', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSelectEq2.mockResolvedValue({
      data: null,
      error: { message: 'relation "pdf_metadata" violates secret_constraint' },
    });

    const req = new NextRequest('http://localhost/api/metadata/sync?fileId=file-1');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ error: '요청을 처리할 수 없습니다.' });
    errorSpy.mockRestore();
  });

  it('validates POST body with Zod and rejects malformed payloads', async () => {
    const req = new NextRequest('http://localhost/api/metadata/sync', {
      method: 'POST',
      body: JSON.stringify({
        upsertItems: [{ id: '1', file_id: 'f1', page: 0, type: 'invalid' }],
      }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ error: '요청을 처리할 수 없습니다.' });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('strips unknown fields and enforces session user_id on POST upsert', async () => {
    const req = new NextRequest('http://localhost/api/metadata/sync', {
      method: 'POST',
      body: JSON.stringify({
        upsertItems: [
          {
            id: 'meta-1',
            file_id: 'file-1',
            page: 4,
            type: 'memo',
            selected_text: 'Hello',
            content: '안녕',
            updated_at: '2026-12-24T00:00:00.000Z',
            deleted_at: null,
            user_id: 'attacker@evil.com',
            injected_column: 'bad',
          },
        ],
      }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true });
    expect(mockUpsert).toHaveBeenCalledWith([
      {
        id: 'meta-1',
        file_id: 'file-1',
        page: 4,
        type: 'memo',
        selected_text: 'Hello',
        content: '안녕',
        updated_at: '2026-12-24T00:00:00.000Z',
        deleted_at: null,
        user_id: 'reader@example.com',
      },
    ]);
  });

  it('returns 400 on DELETE when fileId param is explicitly empty', async () => {
    const req = new NextRequest('http://localhost/api/metadata/sync?fileId=', {
      method: 'DELETE',
    });

    const res = await DELETE(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ error: '요청을 처리할 수 없습니다.' });
  });
});
