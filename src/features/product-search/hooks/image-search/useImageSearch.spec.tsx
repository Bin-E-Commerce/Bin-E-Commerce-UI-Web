// Kiểm tra validation, upload chủ động và vòng đời session mà không gọi API thật.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import type { PropsWithChildren } from 'react';
import { productService } from '@/services/product';
import type { ProductImageSearchResponse } from '@/services/product';
import type { ProductSearchFilters } from '@/features/product-search/types/product-search.types';
import { useImageSearch } from '@/features/product-search/hooks/image-search/useImageSearch';

jest.mock('@/services/product', () => ({
    productService: {
        searchProductsByImage: jest.fn(),
        getImageSearchResults: jest.fn(),
    },
}));

const initialFilters: ProductSearchFilters = {
    query: 'giày trắng',
    sort: 'relevance',
    page: 1,
    inStock: false,
};

const imageResponse: ProductImageSearchResponse = {
    searchId: 'session-1',
    mode: 'IMAGE_AND_TEXT',
    items: [],
    total: 0,
    page: 1,
    pageSize: 24,
    totalPages: 0,
};

// Cô lập cache mỗi test để không tái sử dụng session hoặc kết quả từ test trước.
function createWrapper(queryClient: QueryClient) {
    // Bọc hook bằng provider thật để kiểm tra cache và chuyển query key theo URL filter.
    return function QueryWrapper({ children }: PropsWithChildren) {
        return (
            <QueryClientProvider client={queryClient}>
                {children}
            </QueryClientProvider>
        );
    };
}

describe('useImageSearch', () => {
    let createObjectUrlDescriptor: PropertyDescriptor | undefined;
    let revokeObjectUrlDescriptor: PropertyDescriptor | undefined;

    // JSDOM không cấp blob URL mặc định nên mock lifecycle của preview phía browser.
    beforeEach(() => {
        createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(
            URL,
            'createObjectURL',
        );
        revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(
            URL,
            'revokeObjectURL',
        );
        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            value: jest.fn(() => 'blob:image-search'),
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            value: jest.fn(),
        });
    });

    // Trả lại global URL và service mock để test sau không phụ thuộc thứ tự chạy.
    afterEach(async () => {
        cleanup();
        // Flush cleanup trễ của URL trước khi test sau thay mock global, tránh lẫn lệnh thu hồi giữa hai test.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        if (createObjectUrlDescriptor) {
            Object.defineProperty(
                URL,
                'createObjectURL',
                createObjectUrlDescriptor,
            );
        } else {
            Reflect.deleteProperty(URL, 'createObjectURL');
        }
        if (revokeObjectUrlDescriptor) {
            Object.defineProperty(
                URL,
                'revokeObjectURL',
                revokeObjectUrlDescriptor,
            );
        } else {
            Reflect.deleteProperty(URL, 'revokeObjectURL');
        }
        jest.clearAllMocks();
    });

    // MIME không được allowlist thì bị từ chối trước tạo preview hoặc gửi bytes lên Gateway.
    it('should reject unsupported file types before upload', () => {
        // Arrange
        const queryClient = new QueryClient();
        const { result } = renderHook(() => useImageSearch(initialFilters), {
            wrapper: createWrapper(queryClient),
        });
        const unsupportedFile = new File(['not an image'], 'note.txt', {
            type: 'text/plain',
        });

        // Act
        act(() => result.current.selectImage(unsupportedFile));

        // Assert
        expect(result.current.errorMessage).toContain(
            'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP',
        );
        expect(result.current.selectedImage).toBeNull();
        expect(URL.createObjectURL).not.toHaveBeenCalled();
        expect(productService.searchProductsByImage).not.toHaveBeenCalled();
    });

    // File sai khi đã có ảnh không phá preview hợp lệ; nếu tiếp tục tìm ảnh cũ thì xóa cảnh báo cũ.
    it('should allow searching the previous valid image after a rejected replacement', async () => {
        // Arrange
        jest.mocked(productService.searchProductsByImage).mockResolvedValue(
            imageResponse,
        );
        const queryClient = new QueryClient();
        const { result } = renderHook(() => useImageSearch(initialFilters), {
            wrapper: createWrapper(queryClient),
        });
        const selectedImage = new File(['shoe image'], 'shoe.jpg', {
            type: 'image/jpeg',
        });
        const unsupportedImage = new File(['not an image'], 'note.txt', {
            type: 'text/plain',
        });

        // Act
        act(() => result.current.selectImage(selectedImage));
        act(() => result.current.selectImage(unsupportedImage));
        expect(result.current.errorMessage).toContain('Chỉ hỗ trợ ảnh JPEG');
        act(() => result.current.startImageSearch());

        // Assert
        await waitFor(() =>
            expect(productService.searchProductsByImage).toHaveBeenCalledTimes(
                1,
            ),
        );
        expect(productService.searchProductsByImage).toHaveBeenCalledWith(
            selectedImage,
            expect.any(Object),
            expect.any(AbortSignal),
        );
        expect(result.current.errorMessage).toBeNull();
    });

    // Upload dùng crop khi xác nhận nhưng giữ preview gốc. Crop hoàn tất trễ sau lúc xóa phải bị bỏ qua.
    it('should upload the applied crop while keeping the original preview', async () => {
        // Arrange
        const mockSearch = jest.mocked(productService.searchProductsByImage);
        mockSearch.mockResolvedValue(imageResponse);
        const { result } = renderHook(() => useImageSearch(initialFilters), {
            wrapper: createWrapper(new QueryClient()),
        });
        const original = new File(['original'], 'original.png', {
            type: 'image/png',
        });
        const crop = {
            file: new File(['crop'], 'vung-anh.png', { type: 'image/png' }),
            region: { left: 0.1, top: 0.2, width: 0.5, height: 0.6 },
        };

        // Act
        act(() => result.current.selectImage(original));
        act(() =>
            expect(result.current.cropImage(crop, 'blob:image-search')).toBe(
                true,
            ),
        );
        act(() => result.current.startImageSearch());

        // Assert
        await waitFor(() => expect(result.current.searchId).toBe('session-1'));
        expect(mockSearch).toHaveBeenCalledWith(
            crop.file,
            expect.objectContaining({ imageScope: 'region' }),
            expect.any(AbortSignal),
        );
        expect(result.current.selectedImage).toBe(original);
        expect(result.current.previewUrl).toBe('blob:image-search');
        expect(result.current.hasImageCrop).toBe(true);
        expect(result.current.imageCropRegion).toEqual(crop.region);

        // Xóa nguồn trong khi tác vụ canvas còn treo thì kết quả của nguồn cũ không thể mở lại ảnh.
        act(() => result.current.clearImage());
        act(() =>
            expect(result.current.cropImage(crop, 'blob:image-search')).toBe(
                false,
            ),
        );
        expect(result.current.hasImageCrop).toBe(false);
        expect(result.current.searchId).toBeNull();
    });

    // Ảnh chuyển từ header được nhận bằng effect đầu trang; StrictMode replay không được thu hồi preview hoặc hủy request thật.
    it('should preserve a transferred preview and upload during StrictMode effect replay', async () => {
        // Arrange
        let requestSignal: AbortSignal | undefined;
        jest.mocked(productService.searchProductsByImage).mockImplementation(
            (_file, _params, signal) => {
                requestSignal = signal;
                return Promise.resolve(imageResponse);
            },
        );
        const queryClient = new QueryClient();
        const image = new File(['shoe image'], 'shoe.jpg', {
            type: 'image/jpeg',
        });

        // Act
        const { result, unmount } = renderHook(
            () => {
                const imageSearch = useImageSearch(initialFilters);
                const consumedRef = useRef(false);
                const selectImage = imageSearch.selectImage;
                const startImageSearch = imageSearch.startImageSearch;

                useEffect(() => {
                    // Ref ngăn effect replay gửi ảnh lần hai, giống trang kết quả sau khi nhận intent từ header.
                    if (consumedRef.current) return;
                    consumedRef.current = true;
                    selectImage(image);
                    startImageSearch(image);
                }, [selectImage, startImageSearch]);

                return imageSearch;
            },
            { wrapper: createWrapper(queryClient), reactStrictMode: true },
        );

        // Assert
        await waitFor(() =>
            expect(productService.searchProductsByImage).toHaveBeenCalledTimes(
                1,
            ),
        );
        expect(result.current.previewUrl).toBe('blob:image-search');
        expect(requestSignal?.aborted).toBe(false);
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();

        // Cleanup
        unmount();
        await waitFor(() =>
            expect(URL.revokeObjectURL).toHaveBeenCalledWith(
                'blob:image-search',
            ),
        );
    });

    // Upload chỉ xảy ra khi bấm tìm; filter mới tiếp tục cùng session qua GET mà không tải ảnh lần hai.
    it('should upload once and reuse its session when search filters change', async () => {
        // Arrange
        jest.mocked(productService.searchProductsByImage).mockResolvedValue(
            imageResponse,
        );
        jest.mocked(productService.getImageSearchResults).mockImplementation(
            () => new Promise<ProductImageSearchResponse>(() => {}),
        );
        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        const { result, rerender } = renderHook(
            ({ filters }) => useImageSearch(filters),
            {
                initialProps: { filters: initialFilters },
                wrapper: createWrapper(queryClient),
            },
        );
        const image = new File(['shoe image'], 'shoe.jpg', {
            type: 'image/jpeg',
        });

        // Act
        act(() => result.current.selectImage(image));
        act(() => result.current.startImageSearch());
        expect(result.current.isSearching).toBe(true);
        await waitFor(() => expect(result.current.searchId).toBe('session-1'));
        await waitFor(() => expect(result.current.isSearching).toBe(false));
        rerender({
            filters: { ...initialFilters, query: 'sneaker', inStock: true },
        });

        // Assert
        await waitFor(() =>
            expect(productService.getImageSearchResults).toHaveBeenCalled(),
        );
        // Lưới có thể đang tải trang mới nhưng nút upload không được treo spinner sau khi POST đã xong.
        expect(result.current.sessionQuery.isFetching).toBe(true);
        expect(result.current.isSearching).toBe(false);
        expect(productService.searchProductsByImage).toHaveBeenCalledTimes(1);
        expect(productService.searchProductsByImage).toHaveBeenCalledWith(
            image,
            expect.objectContaining({ search: 'giày trắng', pageSize: 24 }),
            expect.any(AbortSignal),
        );
        expect(productService.getImageSearchResults).toHaveBeenCalledWith(
            'session-1',
            expect.objectContaining({ search: 'sneaker', inStock: true }),
            expect.any(AbortSignal),
        );

        // Act
        act(() => result.current.clearImage());

        // Assert
        expect(result.current.selectedImage).toBeNull();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:image-search');
    });

    // Header có thể chọn và gửi file mới trong cùng lượt, ngay cả lúc request của ảnh trước chưa xong.
    it('should abort the old upload and start a replacement in the same render', async () => {
        const upload = jest.mocked(productService.searchProductsByImage);
        upload
            .mockImplementationOnce(() => new Promise(() => {}))
            .mockResolvedValueOnce(imageResponse);
        const { result } = renderHook(() => useImageSearch(initialFilters), {
            wrapper: createWrapper(new QueryClient()),
        });
        const oldImage = new File(['first'], 'first.jpg', {
            type: 'image/jpeg',
        });
        const newImage = new File(['second'], 'second.jpg', {
            type: 'image/jpeg',
        });
        act(() => {
            result.current.selectImage(oldImage);
            result.current.startImageSearch(oldImage);
        });
        await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));

        act(() => {
            result.current.selectImage(newImage);
            result.current.startImageSearch(newImage);
        });

        await waitFor(() => expect(result.current.searchId).toBe('session-1'));
        expect(upload).toHaveBeenCalledTimes(2);
        expect(upload.mock.calls[0]?.[2]?.aborted).toBe(true);
        expect(upload.mock.calls[1]?.[0]).toBe(newImage);
        expect(result.current.selectedImage).toBe(newImage);
    });

    // Kết quả POST chỉ dùng lần đầu; mở lại bộ lọc cũ phải thấy giá/tồn kho mới từ catalog.
    it('should fetch the latest results when returning to an earlier filter', async () => {
        jest.mocked(productService.searchProductsByImage).mockResolvedValue({
            ...imageResponse,
            total: 1,
        });
        const getResults = jest.mocked(productService.getImageSearchResults);
        getResults.mockResolvedValue(imageResponse);
        const { result, rerender } = renderHook(
            ({ filters }) => useImageSearch(filters),
            {
                initialProps: { filters: initialFilters },
                wrapper: createWrapper(new QueryClient()),
            },
        );
        const image = new File(['shoe'], 'shoe.jpg', { type: 'image/jpeg' });
        act(() => {
            result.current.selectImage(image);
            result.current.startImageSearch(image);
        });
        await waitFor(() =>
            expect(result.current.sessionQuery.data?.total).toBe(1),
        );
        expect(getResults).not.toHaveBeenCalled();

        rerender({ filters: { ...initialFilters, inStock: true } });
        await waitFor(() =>
            expect(result.current.sessionQuery.data?.total).toBe(0),
        );
        rerender({ filters: initialFilters });

        await waitFor(() => expect(getResults).toHaveBeenCalledTimes(2));
        await waitFor(() =>
            expect(result.current.sessionQuery.data?.total).toBe(0),
        );
    });

    // Backend fallback không giả làm kết quả ảnh; trang có thể tiếp tục bằng endpoint chữ hiện hành.
    it('should expose text fallback without activating an image session', async () => {
        // Arrange
        const textFallback: ProductImageSearchResponse = {
            searchId: null,
            mode: 'TEXT_FALLBACK',
            items: [],
            total: 0,
            page: 1,
            pageSize: 24,
            totalPages: 0,
        };
        jest.mocked(productService.searchProductsByImage).mockResolvedValue(
            textFallback,
        );
        const queryClient = new QueryClient();
        const { result } = renderHook(() => useImageSearch(initialFilters), {
            wrapper: createWrapper(queryClient),
        });

        // Act
        act(() =>
            result.current.selectImage(
                new File(['shoe image'], 'shoe.jpg', {
                    type: 'image/jpeg',
                }),
            ),
        );
        act(() => result.current.startImageSearch());

        // Assert
        await waitFor(() => expect(result.current.fallbackMode).toBe(true));
        expect(result.current.mode).toBe('TEXT_FALLBACK');
        expect(result.current.isImageSessionActive).toBe(false);
        expect(result.current.searchId).toBeNull();
    });
});
