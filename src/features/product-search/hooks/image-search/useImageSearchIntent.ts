// Cung cấp thao tác chuyển ảnh tạm giữa ô tìm kiếm và trang kết quả trong public layout.
'use client';

import { useContext } from 'react';
import { ImageSearchIntentContext } from '@/features/product-search/components/image-search/ImageSearchIntentProvider';

// Đảm bảo ô tìm kiếm và trang kết quả cùng nằm dưới provider của public layout.
export function useImageSearchIntent() {
    const context = useContext(ImageSearchIntentContext);
    if (!context) {
        throw new Error('IMAGE_SEARCH_INTENT_PROVIDER_REQUIRED');
    }
    return context;
}
