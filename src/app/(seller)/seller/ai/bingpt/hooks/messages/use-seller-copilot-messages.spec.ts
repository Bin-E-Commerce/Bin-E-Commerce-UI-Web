// Kiểm tra refresh token, đổi owner và quá hạn tải để không mất chat hoặc giữ spinner vô hạn.
import { act, renderHook } from '@testing-library/react';
import { getSellerCopilotConversation } from '@/services/seller/api/seller-copilot.api';
import { useSellerCopilotMessages } from './use-seller-copilot-messages';

jest.mock('@/services/seller/api/seller-copilot.api', () => ({
    getSellerCopilotConversation: jest.fn(),
}));

const mockRead = jest.mocked(getSellerCopilotConversation);

// Payload tối thiểu của một cuộc trò chuyện không có message để kiểm tra trạng thái tải mà không gọi mạng.
beforeEach(() => {
    mockRead.mockReset();
    mockRead.mockResolvedValue({
        conversation: {
            id: 'chat-1',
            title: 'Cuộc trò chuyện',
            isPinned: false,
            pinnedAt: null,
            createdAt: '2026-12-02T00:00:00Z',
            updatedAt: '2026-12-02T00:00:00Z',
        },
        messages: [],
        hasMoreMessages: false,
        nextBefore: null,
    });
});

// Token mới trong cùng owner/session không được reset ID của chat đang mở hoặc hủy request được retry.
it('keeps the open conversation when the same session refreshes its token', async () => {
    const setError = jest.fn();
    const streamAbortRef = { current: null };
    const { result, rerender } = renderHook(
        ({ accessToken, authSessionKey }) =>
            useSellerCopilotMessages({
                accessToken,
                authSessionKey,
                isStreaming: false,
                setError,
                streamAbortRef,
            }),
        {
            initialProps: {
                accessToken: 'token-old',
                authSessionKey: 'owner:session',
            },
        },
    );
    await act(async () => {
        await result.current.loadConversation('chat-1');
    });
    expect(result.current.conversationId).toBe('chat-1');
    rerender({ accessToken: 'token-new', authSessionKey: 'owner:session' });
    expect(result.current.conversationId).toBe('chat-1');
    expect(result.current.isLoadingConversation).toBe(false);
    rerender({
        accessToken: 'other-token',
        authSessionKey: 'other-owner:other-session',
    });
    expect(result.current.conversationId).toBeUndefined();
    expect(result.current.messages).toEqual([]);
});

// Refresh xảy ra ngay trong request: response sau refresh vẫn được dùng và spinner kết thúc.
it('finishes an in-flight conversation load after token refresh', async () => {
    const response = await mockRead('chat-1', { accessToken: 'token' });
    let resolveRead: (value: typeof response) => void = () => {};
    mockRead.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                resolveRead = resolve;
            }),
    );
    const setError = jest.fn();
    const streamAbortRef = { current: null };
    const { result, rerender } = renderHook(
        ({ accessToken }) =>
            useSellerCopilotMessages({
                accessToken,
                authSessionKey: 'owner:session',
                isStreaming: false,
                setError,
                streamAbortRef,
            }),
        { initialProps: { accessToken: 'token-old' } },
    );
    let loading: Promise<unknown>;
    act(() => {
        loading = result.current.loadConversation('chat-1');
    });
    const signal = mockRead.mock.calls.at(-1)?.[1].signal;
    rerender({ accessToken: 'token-refreshed' });
    expect(signal?.aborted).toBe(false);
    await act(async () => {
        resolveRead(response);
        await loading;
    });
    expect(result.current.conversationId).toBe('chat-1');
    expect(result.current.isLoadingConversation).toBe(false);
});

// Request bị treo được abort sau giới hạn và trả lỗi, giúp UI có đường thử mở lại.
it('ends loading and reports a retryable error when a conversation request stalls', async () => {
    jest.useFakeTimers();
    try {
        mockRead.mockImplementationOnce(
            (_id, { signal }) =>
                new Promise((_resolve, reject) => {
                    signal?.addEventListener(
                        'abort',
                        () => reject(new Error('aborted')),
                        { once: true },
                    );
                }),
        );
        const setError = jest.fn();
        const { result } = renderHook(() =>
            useSellerCopilotMessages({
                accessToken: 'token',
                authSessionKey: 'owner:session',
                isStreaming: false,
                setError,
                streamAbortRef: { current: null },
            }),
        );
        let loading: Promise<unknown>;
        act(() => {
            loading = result.current.loadConversation('chat-1');
        });
        await act(async () => {
            jest.advanceTimersByTime(20_000);
            await loading;
        });
        expect(result.current.isLoadingConversation).toBe(false);
        expect(setError).toHaveBeenLastCalledWith(
            'Mở cuộc trò chuyện quá lâu. Bạn thử mở lại nhé.',
        );
    } finally {
        jest.useRealTimers();
    }
});
