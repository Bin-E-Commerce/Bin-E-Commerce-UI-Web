// Kiểm tra chuyển tiếp tìm ảnh và hộp thoại khoanh vùng mà không gọi catalog thật.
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
    // Giữ tên sản phẩm để phân biệt thẻ catalog cũ và thẻ từ phiên ảnh.
    ProductCard: ({ product }: { product: { name: string } }) => (
        <span>{product.name}</span>
    ),
}));

describe('ProductSearchPage image crop recovery', () => {
    const mockPush = jest.fn();
    const mockReplace = jest.fn();
    const mockStartImageSearch = jest.fn();
    const mockCropImage = jest.fn();
    const mockSelectImage = jest.fn().mockReturnValue(true);

    // Mô phỏng POST, phiên chờ dữ liệu hoặc kết quả đã sẵn sàng mà không gọi mạng.
    function mockImageSearch({
        active = true,
        total = 0,
        previewUrl = 'blob:original',
        isPlaceholderData = false,
        isSearching = false,
        isSessionPending = false,
        hasImageCrop = false,
        selectedImage = new File(['image'], 'anh-tham-khao.webp', {
            type: 'image/webp',
        }),
        resultName = '',
        validationError = '',
    } = {}): void {
        jest.mocked(useImageSearch).mockReturnValue({
            selectedImage,
            previewUrl,
            cropPreviewUrl: hasImageCrop ? 'blob:cropped' : null,
            searchId: active ? 'image-session' : null,
            isImageSessionActive: active,
            hasImageCrop,
            imageCropRegion: undefined,
            isSearching,
            hasRequestError: false,
            fallbackMode: false,
            mode: active ? 'IMAGE' : null,
            validationError: validationError || null,
            errorMessage: validationError || null,
            retryLabel: null,
            startImageSearch: mockStartImageSearch,
            cropImage: mockCropImage,
            selectImage: mockSelectImage,
            clearImage: jest.fn(),
            retryImageSearch: jest.fn(),
            sessionQuery: {
                data: isSessionPending
                    ? undefined
                    : {
                          items: resultName
                              ? [{ id: 'matched', name: resultName }]
                              : [],
                          total,
                          totalPages: total ? 1 : 0,
                          page: 1,
                      },
                isPending: isSessionPending,
                isFetching: isSessionPending,
                isError: false,
                isPlaceholderData,
            } as unknown as ReturnType<typeof useImageSearch>['sessionQuery'],
        });
    }

    // Dùng URL có lọc giá để xác nhận gợi ý crop giữ được điều kiện đang tìm.
    beforeEach(() => {
        jest.mocked(useRouter).mockReturnValue({
            push: mockPush,
            replace: mockReplace,
        } as unknown as ReturnType<typeof useRouter>);
        jest.mocked(useSearchParams).mockReturnValue(
            new URLSearchParams(
                'sort=relevance&minPrice=100000',
            ) as unknown as ReturnType<typeof useSearchParams>,
        );
        jest.mocked(useImageSearchIntent).mockReturnValue({
            pendingSearch: null,
            queueImageSearch: jest.fn(),
            clearPendingSearch: jest.fn(),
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

    // Ảnh đã khoanh từ ô tìm kiếm khóa catalog cũ. Đến đúng URL mới lưu ảnh gốc và gửi riêng file đã cắt.
    it('should only show image results after the queued upload and session are ready', () => {
        // Arrange
        const pendingImage = new File(['image'], 'tu-trang-chu.webp', {
            type: 'image/webp',
        });
        const crop = {
            file: new File(['crop'], 'vung-anh.png', { type: 'image/png' }),
            region: { left: 0.1, top: 0.2, width: 0.5, height: 0.6 },
        };
        const intent = {
            pendingSearch: {
                file: pendingImage,
                crop,
                href: '/products?sort=relevance&minPrice=100000',
            },
            queueImageSearch: jest.fn(),
            clearPendingSearch: jest.fn(),
        };
        jest.mocked(useImageSearchIntent).mockReturnValue(intent);
        jest.mocked(useSearchParams).mockReturnValue(
            new URLSearchParams(
                'sort=newest&page=2&minPrice=100000',
            ) as unknown as ReturnType<typeof useSearchParams>,
        );
        jest.mocked(useProductSearch).mockReturnValue({
            data: {
                items: [{ id: 'recent', name: 'Sản phẩm catalog cũ' }],
                total: 200,
                totalPages: 9,
                page: 1,
            },
            isPending: false,
            isFetching: false,
            isError: false,
        } as unknown as ReturnType<typeof useProductSearch>);
        mockImageSearch({ total: 1, resultName: 'Kết quả ảnh cũ' });

        // Act
        const target = render(<ProductSearchPage />);

        // Assert
        expect(screen.getByText('Đang đối chiếu hình ảnh…')).toBeVisible();
        expect(screen.getAllByText('Đang đối chiếu hình ảnh…')).toHaveLength(1);
        expect(screen.queryByText('Kết quả ảnh cũ')).not.toBeInTheDocument();
        expect(
            screen.queryByText('Kết quả tìm theo hình ảnh.'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('Sản phẩm catalog cũ'),
        ).not.toBeInTheDocument();
        expect(screen.queryByText('200 sản phẩm')).not.toBeInTheDocument();
        expect(useProductSearch).toHaveBeenLastCalledWith(
            expect.objectContaining({ sort: 'newest', page: 2 }),
            false,
        );
        expect(mockStartImageSearch).not.toHaveBeenCalled();

        // Act
        jest.mocked(useSearchParams).mockReturnValue(
            new URLSearchParams(
                'sort=relevance&minPrice=100000',
            ) as unknown as ReturnType<typeof useSearchParams>,
        );
        target.rerender(<ProductSearchPage />);

        // Assert
        expect(useProductSearch).toHaveBeenLastCalledWith(
            expect.objectContaining({ sort: 'relevance', page: 1 }),
            false,
        );
        expect(mockSelectImage).toHaveBeenCalledWith(pendingImage, crop);
        expect(mockStartImageSearch).toHaveBeenCalledWith(crop.file, true);

        // Act
        jest.mocked(useImageSearchIntent).mockReturnValue({
            ...intent,
            pendingSearch: null,
        });
        mockImageSearch({
            active: false,
            isSearching: true,
            validationError: 'Ảnh mới chưa đúng định dạng.',
        });
        target.rerender(<ProductSearchPage />);

        // Assert
        expect(screen.getByText('Đang đối chiếu hình ảnh…')).toBeVisible();
        expect(screen.getByText('Ảnh mới chưa đúng định dạng.')).toBeVisible();
        expect(
            screen.queryByText('Sản phẩm catalog cũ'),
        ).not.toBeInTheDocument();

        // Act
        mockImageSearch({ isSessionPending: true });
        target.rerender(<ProductSearchPage />);

        // Assert
        expect(screen.getByText('Đang đối chiếu hình ảnh…')).toBeVisible();
        expect(
            screen.queryByText('Sản phẩm catalog cũ'),
        ).not.toBeInTheDocument();

        // Act
        mockImageSearch({ total: 1, resultName: 'Sản phẩm khớp ảnh' });
        target.rerender(<ProductSearchPage />);

        // Assert
        expect(screen.getByText('Sản phẩm khớp ảnh')).toBeVisible();
        expect(
            screen.queryByText('Đang đối chiếu hình ảnh…'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('Sản phẩm catalog cũ'),
        ).not.toBeInTheDocument();
        expect(mockStartImageSearch).toHaveBeenCalledTimes(1);
    });

    // Xóa ảnh trước khi URL đổi phải hủy lượt tìm chờ và không gửi ảnh khi URL đến muộn.
    it('should cancel a panel search that is waiting for its destination URL', () => {
        // Arrange
        const intent = {
            pendingSearch: null,
            queueImageSearch: jest.fn(),
            clearPendingSearch: jest.fn(),
        };
        jest.mocked(useImageSearchIntent).mockReturnValue(intent);
        jest.mocked(useSearchParams).mockReturnValue(
            new URLSearchParams('sort=newest&page=2') as unknown as ReturnType<
                typeof useSearchParams
            >,
        );
        mockImageSearch({ active: false });
        const target = render(<ProductSearchPage />);

        // Act
        fireEvent.click(screen.getByRole('button', { name: 'Tìm tương tự' }));

        // Assert
        const href = '/products?sort=relevance';
        expect(intent.queueImageSearch).toHaveBeenCalledWith({ href });
        expect(mockReplace).toHaveBeenCalledWith(href, { scroll: false });
        expect(mockStartImageSearch).not.toHaveBeenCalled();

        // Act
        jest.mocked(useImageSearchIntent).mockReturnValue({
            ...intent,
            pendingSearch: { href },
        });
        target.rerender(<ProductSearchPage />);
        expect(screen.getByText('Đang đối chiếu hình ảnh…')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh' }));

        // Assert
        expect(intent.clearPendingSearch).toHaveBeenCalledTimes(1);

        // Act
        jest.mocked(useImageSearchIntent).mockReturnValue(intent);
        jest.mocked(useSearchParams).mockReturnValue(
            new URLSearchParams('sort=relevance') as unknown as ReturnType<
                typeof useSearchParams
            >,
        );
        target.rerender(<ProductSearchPage />);

        // Assert
        expect(mockStartImageSearch).not.toHaveBeenCalled();
        expect(
            screen.queryByText('Đang đối chiếu hình ảnh…'),
        ).not.toBeInTheDocument();
    });

    // Đổi từ crop sang toàn ảnh phải gửi đúng File gốc ngay trong lượt bấm, khi state crop cũ còn trong render.
    it('should search with the original file when the shopper leaves a cropped result', () => {
        // Arrange
        const original = new File(['original'], 'anh-goc.png', {
            type: 'image/png',
        });
        mockCropImage.mockReturnValueOnce(true);
        mockImageSearch({ selectedImage: original, hasImageCrop: true });
        render(<ProductSearchPage />);

        // Act
        fireEvent.click(
            screen.getByRole('button', { name: 'Tìm bằng toàn ảnh' }),
        );

        // Assert
        expect(mockCropImage).toHaveBeenCalledWith(null, 'blob:original');
        expect(mockStartImageSearch).toHaveBeenCalledTimes(1);
        expect(mockStartImageSearch).toHaveBeenCalledWith(original);
        expect(mockReplace).not.toHaveBeenCalled();
    });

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
