// Contract nội bộ cho bộ chọn ảnh và request đang chạy trong feature product search.
import type {
    ProductImageSearchMode,
    ProductImageSearchParams,
} from '@/services/product';
import type { RefObject } from 'react';

export interface ImageSearchMutationVariables {
    file: File;
    params: ProductImageSearchParams;
    focusedRegion: boolean;
    selectionVersion: number;
    controller: AbortController;
}

export interface ImageSearchPanelProps {
    selectedImage: File | null;
    previewUrl: string | null;
    cropPreviewUrl?: string | null;
    isSearching: boolean;
    hasActiveSearch: boolean;
    hasImageCrop: boolean;
    cropRegion?: ImageSearchRegion;
    isCropDialogOpen: boolean;
    errorMessage: string | null;
    retryLabel: string | null;
    fallbackMode: boolean;
    mode: ProductImageSearchMode | null;
    onSelectImage: (file: File) => void;
    onCropImage: (
        crop: ImageSearchCrop | null,
        sourcePreviewUrl: string,
    ) => boolean;
    onCropDialogOpenChange: (open: boolean) => void;
    onStartSearch: () => void;
    onSearchWithOriginalImage?: () => void;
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

export interface ImageSearchCrop {
    file: File;
    region: ImageSearchRegion;
}

// Tọa độ ảnh định vị khung; tọa độ màn hình phân biệt chạm và kéo qua mép.
export type ImageSearchCropDrag = {
    start: ImageSearchRegionPoint;
    origin: ImageSearchRegionPoint;
    pointerId: number;
    didDrag: boolean;
} & (
    | { mode: 'draw'; previous: ImageSearchRegion | null }
    | { mode: 'move'; previous: ImageSearchRegion }
    | {
          mode: 'resize';
          previous: ImageSearchRegion;
          corner: ImageSearchRegionPoint;
      }
);

export interface ImageSearchDraft {
    file: File;
    previewUrl: string;
    crop?: ImageSearchCrop & { previewUrl: string };
}

export interface SearchBoxImagePickerProps {
    draft: ImageSearchDraft | null;
    error: string | null;
    onPick: () => void;
    onCrop: () => void;
    onClear: () => void;
    onSearch: () => void;
}

export interface ImageSearchRegionDialogProps {
    imageName: string;
    previewUrl: string;
    hasImageCrop: boolean;
    initialRegion?: ImageSearchRegion;
    returnFocus?: RefObject<HTMLInputElement | null>;
    onCropImage: ImageSearchPanelProps['onCropImage'];
    onClose: () => void;
}

// File từ ô tìm kiếm đi kèm đích; bảng kết quả dùng ảnh hoặc vùng cắt đang giữ sẵn.
export interface PendingImageSearch {
    href: string;
    file?: File;
    crop?: ImageSearchCrop;
}

export interface ImageSearchIntentContextValue {
    pendingSearch: PendingImageSearch | null;
    queueImageSearch: (search: PendingImageSearch) => void;
    clearPendingSearch: () => void;
}
