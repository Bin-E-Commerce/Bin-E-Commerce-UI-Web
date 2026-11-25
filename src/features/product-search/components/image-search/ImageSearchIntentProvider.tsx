// Giữ ảnh tìm kiếm tạm trong bộ nhớ khi chuyển từ header sang trang kết quả.
'use client';

import { createContext, useCallback, useState } from 'react';
import type { PropsWithChildren } from 'react';
import type { ImageSearchIntentContextValue } from '../../types/image-search.types';

export const ImageSearchIntentContext =
    createContext<ImageSearchIntentContextValue | null>(null);

// Cung cấp một file tạm qua route nội bộ; provider không ghi ảnh vào URL hay storage.
export function ImageSearchIntentProvider({ children }: PropsWithChildren) {
    const [pendingImage, setPendingImage] = useState<File | null>(null);

    // Thay intent cũ bằng file vừa được khách xác nhận tìm trong dropdown.
    const queueImageSearch = useCallback((file: File) => {
        setPendingImage(file);
    }, []);

    // Xóa tham chiếu ngay khi trang kết quả đã nhận file để tránh dùng lại ngoài ý muốn.
    const clearPendingImage = useCallback(() => {
        setPendingImage(null);
    }, []);

    return (
        <ImageSearchIntentContext.Provider
            value={{ pendingImage, queueImageSearch, clearPendingImage }}
        >
            {children}
        </ImageSearchIntentContext.Provider>
    );
}
