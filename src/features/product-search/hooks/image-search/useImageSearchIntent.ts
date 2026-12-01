// Đọc yêu cầu tìm ảnh tạm từ context dùng chung giữa Header và danh mục sản phẩm.
'use client';

import { useContext } from 'react';
import { ImageSearchIntentContext } from '@/features/product-search/components/image-search/ImageSearchIntentProvider';

// Báo lỗi cấu hình nếu ô tìm kiếm hoặc trang kết quả nằm ngoài provider ở root layout.
export function useImageSearchIntent() {
    const context = useContext(ImageSearchIntentContext);
    if (!context) {
        throw new Error('IMAGE_SEARCH_INTENT_PROVIDER_REQUIRED');
    }
    return context;
}
