// Contract nội bộ cho bộ chọn ảnh và request đang chạy trong feature product search.
import type {
    ProductImageSearchMode,
    ProductImageSearchParams,
} from '@/services/product';

export interface ImageSearchMutationVariables {
    file: File;
    params: ProductImageSearchParams;
    selectionVersion: number;
    controller: AbortController;
}

export interface ImageSearchPanelProps {
    selectedImage: File | null;
    previewUrl: string | null;
    isSearching: boolean;
    hasActiveSearch: boolean;
    errorMessage: string | null;
    retryLabel: string | null;
    fallbackMode: boolean;
    mode: ProductImageSearchMode | null;
    onSelectImage: (file: File) => void;
    onStartSearch: () => void;
    onClearImage: () => void;
    onRetry: () => void;
}

export interface ImageSearchIntentContextValue {
    pendingImage: File | null;
    queueImageSearch: (file: File) => void;
    clearPendingImage: () => void;
}
