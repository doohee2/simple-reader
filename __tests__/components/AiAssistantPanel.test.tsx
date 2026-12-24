import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AiAssistantPanel from '@/components/AiAssistantPanel';
import { useStore } from '@/store/useStore';
import { useMetadataSync } from '@/hooks/useMetadataSync';
import { fetchWithSessionRetry } from '@/lib/fetchWithSessionRetry';
import { DEFAULT_AI_MODEL, DEFAULT_CUSTOM_PROMPT } from '@/lib/constants';

jest.mock('@/store/useStore', () => ({
  useStore: jest.fn(),
}));

jest.mock('@/hooks/useMetadataSync', () => ({
  useMetadataSync: jest.fn(),
}));

jest.mock('@/lib/fetchWithSessionRetry', () => ({
  fetchWithSessionRetry: jest.fn(),
}));

jest.mock('dexie-react-hooks', () => ({
  useLiveQuery: jest.fn(() => []),
}));

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: {
    aiHistory: {
      add: jest.fn().mockResolvedValue(undefined),
      where: jest.fn().mockReturnValue({
        equals: jest.fn().mockReturnValue({
          count: jest.fn().mockResolvedValue(1),
          sortBy: jest.fn().mockResolvedValue([]),
          reverse: jest.fn().mockReturnValue({
            sortBy: jest.fn().mockResolvedValue([]),
          }),
        }),
      }),
      bulkDelete: jest.fn().mockResolvedValue(undefined),
    },
  },
}));

describe('AiAssistantPanel Integration', () => {
  const mockSaveMetadata = jest.fn();
  const mockDeleteMetadata = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    (useStore as unknown as jest.Mock).mockReturnValue({
      selectedFileId: 'file-123',
      selectedText: '테스트 문장입니다.',
      setSelectedText: jest.fn(),
      currentPage: 2,
      actionIntent: null,
      clearActionIntent: jest.fn(),
      setTargetPage: jest.fn(),
      clearSelectedText: jest.fn(),
      selectedModel: DEFAULT_AI_MODEL,
      setSelectedModel: jest.fn(),
      customPrompt: DEFAULT_CUSTOM_PROMPT,
      setCustomPrompt: jest.fn(),
    });

    (useMetadataSync as jest.Mock).mockReturnValue({
      metadataList: [],
      trashList: [],
      saveMetadata: mockSaveMetadata,
      updateMetadata: jest.fn(),
      deleteMetadata: mockDeleteMetadata,
      restoreMetadata: jest.fn(),
      manualSync: jest.fn(),
      isSyncing: false,
    });
  });

  it('should display selected text and page number', () => {
    render(<AiAssistantPanel />);
    expect(screen.getByDisplayValue('테스트 문장입니다.')).toBeInTheDocument();
    expect(screen.getByText('Page 2')).toBeInTheDocument();
  });

  it('should handle translate flow and save memo', async () => {
    // Mock fetchWithSessionRetry for streaming response
    const mockEncoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(mockEncoder.encode('번역'));
        controller.enqueue(mockEncoder.encode('된 문장'));
        controller.close();
      }
    });

    (fetchWithSessionRetry as jest.Mock).mockResolvedValue({
      ok: true,
      body: stream,
    });

    render(<AiAssistantPanel />);

    const translateBtn = screen.getByRole('button', { name: /한국어로 번역/i });
    fireEvent.click(translateBtn);

    // Wait for translation to complete
    await waitFor(() => {
      expect(screen.getByText('번역된 문장')).toBeInTheDocument();
    });

    expect(fetchWithSessionRetry).toHaveBeenCalledWith(
      '/api/translate',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          text: '테스트 문장입니다.',
          mode: 'translate',
          customPrompt: DEFAULT_CUSTOM_PROMPT,
          model: DEFAULT_AI_MODEL,
        }),
      })
    );

    // Save as memo
    const saveMemoBtn = screen.getByRole('button', { name: /메모로 저장/i });
    fireEvent.click(saveMemoBtn);

    await waitFor(() => {
      expect(mockSaveMetadata).toHaveBeenCalledWith(2, 'memo', '테스트 문장입니다.', '번역된 문장');
    });

    // Tab should switch to 'memo'
    await waitFor(() => {
      expect(screen.getByText('저장된 메모나 책갈피가 없습니다.')).toBeInTheDocument();
    });
  });
});
