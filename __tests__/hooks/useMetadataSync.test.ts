import { renderHook, waitFor, act } from '@testing-library/react';
import { useMetadataSync } from '@/hooks/useMetadataSync';
import db from '@/lib/db';
import { useSession } from 'next-auth/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { fetchWithSessionRetry } from '@/lib/fetchWithSessionRetry';

jest.mock('dexie-react-hooks', () => ({
  useLiveQuery: jest.fn(),
}));

jest.mock('@/store/useStore', () => ({
  useStore: {
    getState: jest.fn(() => ({ selectedFileName: 'test.pdf' })),
  },
}));

jest.mock('@/lib/fetchWithSessionRetry', () => ({
  fetchWithSessionRetry: jest.fn(),
}));

jest.mock('@/lib/db', () => {
  const mPdfMetadata = {
    where: jest.fn().mockReturnThis(),
    equals: jest.fn().mockReturnThis(),
    filter: jest.fn().mockReturnThis(),
    primaryKeys: jest.fn().mockResolvedValue([]),
    toArray: jest.fn().mockResolvedValue([]),
    bulkDelete: jest.fn().mockResolvedValue(undefined),
    bulkPut: jest.fn().mockResolvedValue(undefined),
    put: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  return {
    __esModule: true,
    default: {
      pdfMetadata: mPdfMetadata,
    },
  };
});

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

describe('useMetadataSync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    (useSession as jest.Mock).mockReturnValue({
      data: { user: { id: 'user-123', email: 'user@example.com' } },
    });
    (useLiveQuery as jest.Mock).mockReturnValue([]);
    (fetchWithSessionRetry as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ data: [] }),
    });
  });

  it('should load local metadata and sync via server API on mount', async () => {
    const mockLocalData = [{ id: '1', fileId: 'file-123', updatedAt: '2026-07-10T10:00:00Z' }];
    (useLiveQuery as jest.Mock).mockReturnValue(mockLocalData);

    const { result } = renderHook(() => useMetadataSync('file-123'));

    await waitFor(() => {
      expect(result.current.metadataList).toEqual(mockLocalData);
      expect(fetchWithSessionRetry).toHaveBeenCalledWith('/api/metadata/sync?fileId=file-123');
    });
  });

  it('should save metadata locally and push via /api/metadata/sync', async () => {
    const { result } = renderHook(() => useMetadataSync('file-123'));

    await act(async () => {
      await result.current.saveMetadata(1, 'memo', 'Test text', 'My memo');
    });

    expect(db.pdfMetadata.put).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'file-123',
        fileName: 'test.pdf',
        page: 1,
        type: 'memo',
        selectedText: 'Test text',
        content: 'My memo',
      })
    );

    expect(fetchWithSessionRetry).toHaveBeenCalledWith(
      '/api/metadata/sync',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: expect.stringContaining('"file_id":"file-123"'),
      })
    );
  });
});
