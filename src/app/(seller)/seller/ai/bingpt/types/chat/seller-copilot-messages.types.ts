// Contract cho vòng đời tải message; owner/session và token được phân biệt để refresh không xóa cuộc trò chuyện.
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
    SellerCopilotChatMessage,
    SellerCopilotLoadedModeSession,
} from './seller-copilot-chat.types';
export interface UseSellerCopilotMessagesOptions {
    accessToken?: string | null;
    authSessionKey?: string;
    isStreaming: boolean;
    setError: Dispatch<SetStateAction<string | undefined>>;
    streamAbortRef: MutableRefObject<AbortController | null>;
}

export interface SellerCopilotMessagesController {
    messages: SellerCopilotChatMessage[];
    setMessages: Dispatch<SetStateAction<SellerCopilotChatMessage[]>>;
    conversationId?: string;
    setConversationId: Dispatch<SetStateAction<string | undefined>>;
    isLoadingMoreMessages: boolean;
    isLoadingConversation: boolean;
    hasMoreMessages: boolean;
    loadConversation: (
        conversationId: string,
    ) => Promise<SellerCopilotLoadedModeSession | undefined>;
    loadMoreConversationMessages: () => Promise<void>;
    resetMessages: () => void;
}
