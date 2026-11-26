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
    hasImageCrop: boolean;
    isCropDialogOpen: boolean;
    errorMessage: string | null;
    retryLabel: string | null;
    fallbackMode: boolean;
    mode: ProductImageSearchMode | null;
    onSelectImage: (file: File) => void;
    onCropImage: (file: File | null, sourcePreviewUrl: string) => boolean;
    onCropDialogOpenChange: (open: boolean) => void;
    onStartSearch: () => void;
    onClearImage: () => void;
    onRetry: () => void;
}

export interface ImageSearchRegionPoint {
    x: number;
    y: number;
}

export interface ImageSearchRegion {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface ImageSearchRegionDialogProps {
    imageName: string;
    previewUrl: string;
    hasImageCrop: boolean;
    onCropImage: ImageSearchPanelProps['onCropImage'];
    onClose: () => void;
}

export interface ImageSearchIntentContextValue {
    pendingImage: File | null;
    queueImageSearch: (file: File) => void;
    clearPendingImage: () => void;
}
