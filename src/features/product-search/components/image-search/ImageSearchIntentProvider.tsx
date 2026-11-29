// Giữ yêu cầu tìm ảnh trong bộ nhớ cho tới khi trang kết quả nhận đúng URL.
'use client';

import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { usePathname } from 'next/navigation';
import type {
    ImageSearchIntentContextValue,
    PendingImageSearch,
} from '../../types/image-search.types';

export const ImageSearchIntentContext =
    createContext<ImageSearchIntentContextValue | null>(null);

// Giữ yêu cầu khi đang chuyển từ trang nguồn sang trang kết quả.
// Nếu người dùng đổi ý và đến trang khác, bỏ file chưa gửi để lần mở catalog sau không chạy lại.
// Nút quay lại và tiến trong lịch sử cũng hủy yêu cầu chưa được tiếp nhận.
export function ImageSearchIntentProvider({ children }: PropsWithChildren) {
    const pathname = usePathname();
    const sourcePathnameRef = useRef<string | null>(null);
    const [pendingSearch, setPendingSearch] =
        useState<PendingImageSearch | null>(null);

    // Yêu cầu mới thay yêu cầu chưa gửi cũ, gồm ảnh và bộ lọc từ URL đích.
    const queueImageSearch = useCallback((search: PendingImageSearch) => {
        sourcePathnameRef.current = window.location.pathname;
        setPendingSearch(search);
    }, []);

    // Giải phóng ảnh khi trang đã tiếp nhận hoặc khách hủy thao tác.
    const clearPendingSearch = useCallback(() => {
        sourcePathnameRef.current = null;
        setPendingSearch(null);
    }, []);

    // Trong lúc URL chưa đổi, trang nguồn vẫn được giữ. Chỉ bỏ lượt chờ khi điều hướng sang nơi khác.
    useEffect(() => {
        if (
            pendingSearch &&
            pathname &&
            pathname !== '/products' &&
            pathname !== sourcePathnameRef.current
        ) {
            clearPendingSearch();
        }
    }, [clearPendingSearch, pathname, pendingSearch]);

    // Lịch sử trình duyệt có thể bỏ qua URL đích, nên xóa yêu cầu đang chờ để nó không chạy lại sau đó.
    useEffect(() => {
        window.addEventListener('popstate', clearPendingSearch);
        return () => window.removeEventListener('popstate', clearPendingSearch);
    }, [clearPendingSearch]);

    return (
        <ImageSearchIntentContext.Provider
            value={{ pendingSearch, queueImageSearch, clearPendingSearch }}
        >
            {children}
        </ImageSearchIntentContext.Provider>
    );
}
