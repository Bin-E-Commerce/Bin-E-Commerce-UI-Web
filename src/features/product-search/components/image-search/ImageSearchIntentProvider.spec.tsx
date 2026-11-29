// Kiểm tra vòng đời yêu cầu ảnh tạm khi Next.js đổi trang mà chưa gửi file.
import { act, renderHook } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { useImageSearchIntent } from '../../hooks/image-search/useImageSearchIntent';
import { ImageSearchIntentProvider } from './ImageSearchIntentProvider';

jest.mock('next/navigation', () => ({
    usePathname: jest.fn(),
}));

describe('ImageSearchIntentProvider', () => {
    // Trả lại URL kiểm thử để tránh làm lệch giá trị trang nguồn của các ca khác.
    afterEach(() => {
        window.history.replaceState(null, '', '/');
        jest.clearAllMocks();
    });

    // Điều hướng bằng Link giữ layout sống; khi rời trang nguồn, ảnh đang chờ không được xuất hiện lại.
    it('should discard a queued image after visiting a different page', () => {
        // Arrange
        window.history.replaceState(null, '', '/products');
        jest.mocked(usePathname).mockReturnValue('/products');
        const target = renderHook(() => useImageSearchIntent(), {
            wrapper: ImageSearchIntentProvider,
        });
        const search = {
            href: '/products?q=Boston',
            file: new File(['query'], 'boston.png', { type: 'image/png' }),
        };
        act(() => target.result.current.queueImageSearch(search));
        expect(target.result.current.pendingSearch).toBe(search);

        // Act
        jest.mocked(usePathname).mockReturnValue('/');
        target.rerender();

        // Assert
        expect(target.result.current.pendingSearch).toBeNull();

        // Act
        jest.mocked(usePathname).mockReturnValue('/products');
        target.rerender();

        // Assert
        expect(target.result.current.pendingSearch).toBeNull();
    });
});
