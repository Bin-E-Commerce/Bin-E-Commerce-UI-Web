// Kiểm tra đường từ lưới tìm ảnh rỗng đến hộp thoại khoanh vùng mà không gọi catalog thật.
import { fireEvent, render, screen } from '@testing-library/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useImageSearch } from '@/features/product-search/hooks/image-search/useImageSearch';
import { useImageSearchIntent } from '@/features/product-search/hooks/image-search/useImageSearchIntent';
import { useProductSearch } from '../hooks/useProductSearch';
import { ProductSearchPage } from './ProductSearchPage';

jest.mock('next/navigation', () => ({
    useRouter: jest.fn(),
    useSearchParams: jest.fn(),
}));
jest.mock('@/features/product-search/hooks/image-search/useImageSearch');
jest.mock('@/features/product-search/hooks/image-search/useImageSearchIntent');
jest.mock('../hooks/useProductSearch');
jest.mock('./ProductSearchBox', () => ({ ProductSearchBox: () => null }));
jest.mock('./shops/ShopSearchResults', () => ({
    ShopSearchResults: () => null,
}));
jest.mock('@/app/(public)/products/components/ProductCard', () => ({
    ProductCard: () => null,
}));

describe('ProductSearchPage image crop recovery', () => {
    const mockPush = jest.fn();
    const mockStartImageSearch = jest.fn();
    const mockCropImage = jest.fn();

    // Tạo một response rỗng ổn định để chỉ kiểm tra nguồn, token và preview mà trang đang hiển thị.
    function mockImageSearch({
        active = true,
        total = 0,
        previewUrl = 'blob:original',
        isPlaceholderData = false,
    } = {}): void {
        jest.mocked(useImageSearch).mockReturnValue({
            selectedImage: new File(['image'], 'anh-tham-khao.webp', {
                type: 'image/webp',
            }),
            previewUrl,
            searchId: active ? 'image-session' : null,
            isImageSessionActive: active,
            hasImageCrop: false,
            isSearching: false,
            hasRequestError: false,
            fallbackMode: false,
            mode: active ? 'IMAGE' : null,
            errorMessage: null,
            retryLabel: null,
            startImageSearch: mockStartImageSearch,
            cropImage: mockCropImage,
            selectImage: jest.fn(),
            clearImage: jest.fn(),
            retryImageSearch: jest.fn(),
            sessionQuery: {
                data: { items: [], total, totalPages: 0, page: 1 },
                isFetching: false,
                isError: false,
                isPlaceholderData,
            } as unknown as ReturnType<typeof useImageSearch>['sessionQuery'],
        });
    }

    // Dùng URL có lọc giá để xác nhận gợi ý crop giữ được điều kiện đang tìm.
    beforeEach(() => {
        jest.mocked(useRouter).mockReturnValue({
            push: mockPush,
            replace: jest.fn(),
        } as unknown as ReturnType<typeof useRouter>);
        jest.mocked(useSearchParams).mockReturnValue(
            new URLSearchParams(
                'sort=relevance&minPrice=100000',
            ) as unknown as ReturnType<typeof useSearchParams>,
        );
        jest.mocked(useImageSearchIntent).mockReturnValue({
            pendingImage: null,
            queueImageSearch: jest.fn(),
            clearPendingImage: jest.fn(),
        });
        jest.mocked(useProductSearch).mockReturnValue({
            data: { items: [], total: 0, totalPages: 0, page: 1 },
            isPending: false,
            isFetching: false,
            isError: false,
        } as unknown as ReturnType<typeof useProductSearch>);
    });

    // Giữ callback của từng kịch bản độc lập khi test thống kê thao tác.
    afterEach(() => jest.clearAllMocks());

    // CTA mở preview gốc và để khách xác nhận vùng; không tự upload hay sửa URL bộ lọc.
    it('should open the original image from an empty image session without searching', () => {
        // Arrange
        mockImageSearch();
        render(<ProductSearchPage />);

        // Act
        fireEvent.click(
            screen.getByRole('button', { name: 'Khoanh ảnh sản phẩm' }),
        );

        // Assert
        expect(screen.getByRole('dialog')).toHaveTextContent(
            'anh-tham-khao.webp',
        );
        expect(
            screen.getByRole('img', {
                name: 'Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự',
            }),
        ).toHaveAttribute('src', 'blob:original');
        expect(mockStartImageSearch).not.toHaveBeenCalled();
        expect(mockCropImage).not.toHaveBeenCalled();
        expect(mockPush).not.toHaveBeenCalled();
    });

    // Preview thay đổi thì lần mở cũ mất hiệu lực, ảnh mới chờ khách mở lại.
    it('should close the crop dialog when the search image is replaced', () => {
        // Arrange
        mockImageSearch();
        const target = render(<ProductSearchPage />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Khoanh ảnh sản phẩm' }),
        );
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        // Act
        mockImageSearch({ active: false, previewUrl: 'blob:replacement' });
        target.rerender(<ProductSearchPage />);

        // Assert
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mockCropImage).not.toHaveBeenCalled();
    });

    // Kết quả chữ, một trang thiếu item và dữ liệu tạm không phải phiên ảnh trả tổng bằng 0.
    it.each([{ active: false }, { total: 20 }, { isPlaceholderData: true }])(
        'should hide crop recovery for %j',
        (scenario) => {
            // Arrange
            mockImageSearch(scenario);

            // Act
            render(<ProductSearchPage />);

            // Assert
            expect(
                screen.queryByRole('button', { name: 'Khoanh ảnh sản phẩm' }),
            ).not.toBeInTheDocument();
            expect(
                screen.getByRole('button', { name: 'Chọn vùng ảnh' }),
            ).toBeEnabled();
        },
    );
});
