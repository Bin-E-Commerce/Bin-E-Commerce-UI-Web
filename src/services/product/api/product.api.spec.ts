// Kiểm tra upload ảnh gốc và vùng đã cắt qua hợp đồng API, không gửi dữ liệu ra mạng.
import { AxiosError, AxiosHeaders } from 'axios';
import type { AxiosResponse } from 'axios';
import publicAxios from '@/utils/publicAxios';
import type {
    ProductImageSearchParams,
    ProductImageSearchResponse,
} from '../types/product-image-search.types';
import { productService } from './product.api';

jest.mock('@/utils/authorizedAxios', () => ({}));
jest.mock('@/utils/publicAxios', () => ({ post: jest.fn() }));

const endpoint = '/api/v1/products/image-searches';
const filters = {
    page: 1,
    pageSize: 24,
    sort: 'relevance',
    minPrice: 200_000,
    inStock: true,
} satisfies ProductImageSearchParams;
const imageResult: ProductImageSearchResponse = {
    searchId: 'image-session',
    mode: 'IMAGE',
    items: [],
    total: 0,
    page: 1,
    pageSize: 24,
    totalPages: 0,
};
const unsupportedScope = 'property imageScope should not exist';

// Dựng lỗi Axios đúng shape JSON do API cũ trả qua Gateway để kiểm tra nhận diện lỗi.
function apiError(status: number, message: string | string[]) {
    const response: AxiosResponse<{ message: string | string[] }> = {
        data: { message },
        status,
        statusText: 'Request failed',
        headers: {},
        config: { headers: new AxiosHeaders() },
    };
    return new AxiosError(
        'Request failed',
        undefined,
        undefined,
        undefined,
        response,
    );
}

describe('productService.searchProductsByImage', () => {
    const target = productService.searchProductsByImage;
    const mockPost = jest.mocked(publicAxios.post);

    // Xóa cả kịch bản reject còn trong hàng đợi để mỗi lượt kiểm tra đứng riêng.
    afterEach(() => mockPost.mockReset());

    // Sau khi API cũ từ chối cờ vùng, truy vấn lại bằng đúng PNG đã cắt từ WebP.
    it('should retry the cropped bytes without imageScope when the API only rejects the new field', async () => {
        // Arrange
        const source = new File(['source'], 'shoe.webp', {
            type: 'image/webp',
        });
        const crop = new File(['crop'], 'vung-anh.png', { type: 'image/png' });
        const { signal } = new AbortController();
        mockPost
            .mockResolvedValueOnce({ data: imageResult })
            .mockRejectedValueOnce(apiError(400, [unsupportedScope]))
            .mockResolvedValueOnce({ data: imageResult });

        // Act
        const originalResult = await target(source, filters, signal);
        const croppedResult = await target(
            crop,
            { ...filters, imageScope: 'region' },
            signal,
        );

        // Assert
        expect(originalResult).toBe(imageResult);
        expect(croppedResult).toBe(imageResult);
        expect(mockPost).toHaveBeenCalledTimes(3);
        expect(mockPost).toHaveBeenNthCalledWith(1, endpoint, source, {
            params: filters,
            signal,
            timeout: 30_000,
            headers: { 'Content-Type': 'image/webp' },
        });
        const cropRequest = {
            params: filters,
            signal,
            timeout: 30_000,
            headers: { 'Content-Type': 'image/png' },
        };
        expect(mockPost).toHaveBeenNthCalledWith(2, endpoint, crop, {
            ...cropRequest,
            params: { ...filters, imageScope: 'region' },
        });
        expect(mockPost).toHaveBeenNthCalledWith(
            3,
            endpoint,
            crop,
            cropRequest,
        );
        expect(mockPost.mock.calls[2]?.[1]).toBe(crop);
    });

    // Backend hiện hành nhận ý định khoanh vùng ở ngay lần gửi đầu.
    it('should send imageScope once when the API accepts it', async () => {
        // Arrange
        const crop = new File(['crop'], 'vung-anh.png', { type: 'image/png' });
        const params = { ...filters, imageScope: 'region' } as const;
        mockPost.mockResolvedValueOnce({ data: imageResult });

        // Act
        const result = await target(crop, params);

        // Assert
        expect(result).toBe(imageResult);
        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockPost).toHaveBeenCalledWith(endpoint, crop, {
            params,
            signal: undefined,
            timeout: 30_000,
            headers: { 'Content-Type': 'image/png' },
        });
    });

    // Lỗi dữ liệu ảnh, bộ lọc hoặc giới hạn tải lên tiếp tục trả về cho người dùng xử lý.
    it.each([
        [400, 'IMAGE_INVALID'],
        [400, [unsupportedScope, 'minPrice must not be less than 0']],
        [413, 'Payload Too Large'],
        [503, [unsupportedScope]],
    ])(
        'should propagate status %s with validation message %j',
        async (status, message) => {
            // Arrange
            const crop = new File(['crop'], 'vung-anh.png', {
                type: 'image/png',
            });
            const error = apiError(status, message);
            mockPost.mockRejectedValueOnce(error);

            // Act & Assert
            await expect(
                target(crop, { ...filters, imageScope: 'region' }),
            ).rejects.toBe(error);
            expect(mockPost).toHaveBeenCalledTimes(1);
        },
    );

    // Đổi ảnh trong lúc chờ phản hồi phải dừng lượt tìm cũ ngay cả với lỗi tương thích.
    it('should not retry if the user cancelled the search while waiting', async () => {
        // Arrange
        const crop = new File(['crop'], 'vung-anh.png', { type: 'image/png' });
        const controller = new AbortController();
        const error = apiError(400, [unsupportedScope]);
        // Mô phỏng thao tác hủy xảy ra ngay trước khi promise trả lỗi xác thực.
        mockPost.mockImplementationOnce(async () => {
            controller.abort();
            throw error;
        });

        // Act & Assert
        await expect(
            target(
                crop,
                { ...filters, imageScope: 'region' },
                controller.signal,
            ),
        ).rejects.toBe(error);
        expect(mockPost).toHaveBeenCalledTimes(1);
    });

    // Nếu lần thử lại gặp lỗi riêng thì trả đúng lỗi đó và không tiếp tục tải ảnh lên.
    it('should propagate the second response error without a third request', async () => {
        // Arrange
        const crop = new File(['crop'], 'vung-anh.png', { type: 'image/png' });
        const error = apiError(400, 'IMAGE_INVALID');
        mockPost
            .mockRejectedValueOnce(apiError(400, [unsupportedScope]))
            .mockRejectedValueOnce(error);

        // Act & Assert
        await expect(
            target(crop, { ...filters, imageScope: 'region' }),
        ).rejects.toBe(error);
        expect(mockPost).toHaveBeenCalledTimes(2);
    });
});
