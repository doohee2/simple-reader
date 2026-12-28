import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import StorageManagerModal from '@/components/StorageManagerModal';
import {
  LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY,
  LOCAL_GEMINI_API_KEY_STORAGE_KEY,
  getActiveLocalGeminiApiKey,
} from '@/lib/localGeminiKey';

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: {
    pdfMetadata: {
      where: jest.fn(() => ({ delete: jest.fn().mockResolvedValue(undefined) })),
      clear: jest.fn().mockResolvedValue(undefined),
    },
  },
  getStorageStats: jest.fn().mockResolvedValue([]),
  deletePdfCache: jest.fn().mockResolvedValue(undefined),
  clearAllPdfCaches: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/store/useStore', () => ({
  useStore: jest.fn(() => ({
    setSelectedFile: jest.fn(),
  })),
}));

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));

jest.mock('@/lib/fetchWithSessionRetry', () => ({
  fetchWithSessionRetry: jest.fn(),
}));

describe('StorageManagerModal personal Gemini API key settings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
  });

  it('renders personal API key controls even when logged out and saves to localStorage when checked', async () => {
    render(<StorageManagerModal isOpen={true} onClose={jest.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Gemini 개인 API 키 설정')).toBeInTheDocument();
    });

    const checkbox = screen.getByLabelText(/개인 Gemini API 키 사용/i);
    const input = screen.getByLabelText('개인 Gemini API 키');
    const saveBtn = screen.getByRole('button', { name: '저장' });

    expect(checkbox).not.toBeChecked();
    expect(getActiveLocalGeminiApiKey()).toBeNull();

    fireEvent.change(input, { target: { value: '  AIzaLocalUserKey999  ' } });
    fireEvent.click(checkbox);
    fireEvent.click(saveBtn);

    expect(window.localStorage.getItem(LOCAL_GEMINI_API_KEY_STORAGE_KEY)).toBe('AIzaLocalUserKey999');
    expect(window.localStorage.getItem(LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY)).toBe('true');
    expect(getActiveLocalGeminiApiKey()).toBe('AIzaLocalUserKey999');

    // Unchecking disables active key usage
    fireEvent.click(checkbox);
    expect(window.localStorage.getItem(LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY)).toBe('false');
    expect(getActiveLocalGeminiApiKey()).toBeNull();

    // Deleting removes key completely
    const deleteBtn = screen.getByRole('button', { name: '삭제' });
    fireEvent.click(deleteBtn);
    expect(window.localStorage.getItem(LOCAL_GEMINI_API_KEY_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY)).toBeNull();
  });
});
