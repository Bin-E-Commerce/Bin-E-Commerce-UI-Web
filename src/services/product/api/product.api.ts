// File này là adapter gọi Product Service qua API Gateway.
// File không chứa state UI; mọi mutation review đều đi qua authorizedAxios để Gateway xác thực customer.
import { isAxiosError } from 'axios';
import { API_VERSION } from '@/config/api.config';
import type {
    ListProductsParams,
    PaginatedProductResponse,
    ProductDetail,
    OrderReviewStatusResponse,
    ProductSearchSuggestion,
    PublicProduct,
    ShopCatalogSummary,
} from '../types/product.types';
import type {
    ProductImageSearchParams,
    ProductImageSearchResponse,
    ProductImageSearchUploadParams,
} from '../types/product-image-search.types';
import authorizedAxios from '@/utils/authorizedAxios';
import publicAxios from '@/utils/publicAxios';

export const productService = {
    // Homepage dùng endpoint public qua API Gateway để không phụ thuộc trực tiếp URL nội bộ của product-service.
    listProducts: (params: ListProductsParams = {}, signal?: AbortSignal) =>
        publicAxios
            .get<PaginatedProductResponse<PublicProduct>>(
                `${API_VERSION}/products`,
                { params, signal },
            )
            .then((response) => response.data),

    // Gửi ảnh raw và ý định chọn vùng khi khách chủ động tìm.
    // Nếu API cũ chỉ từ chối cờ vùng ở bước xác thực, gửi lại đúng file và bộ lọc một lần.
    // Giữ nguyên lỗi thật từ API và tôn trọng thao tác hủy, thay ảnh hoặc chọn vùng mới.
    async searchProductsByImage(
        image: File,
        params: ProductImageSearchUploadParams,
        signal?: AbortSignal,
    ): Promise<ProductImageSearchResponse> {
        // Cả hai request dùng chung bytes, MIME và tín hiệu hủy của cùng một lượt tìm.
        const upload = (query: ProductImageSearchUploadParams) =>
            publicAxios
                .post<ProductImageSearchResponse>(
                    `${API_VERSION}/products/image-searches`,
                    image,
                    {
                        params: query,
                        signal,
                        timeout: 30_000,
                        headers: { 'Content-Type': image.type },
                    },
                )
                .then((response) => response.data);

        try {
            return await upload(params);
        } catch (error) {
            const { imageScope, ...filters } = params;
            const response = isAxiosError<{ message?: unknown }>(error)
                ? error.response
                : undefined;
            const message = response?.data?.message;

            // Chỉ khôi phục lỗi whitelist đã biết trước khi server tạo phiên tìm ảnh.
            // Nếu cùng phản hồi còn lỗi ảnh hoặc bộ lọc thì để caller xử lý lỗi đó.
            if (
                imageScope !== 'region' ||
                signal?.aborted ||
                response?.status !== 400 ||
                !Array.isArray(message) ||
                message.length !== 1 ||
                message[0] !== 'property imageScope should not exist'
            ) {
                throw error;
            }
            return upload(filters);
        }
    },

    // Tải trang tiếp theo của cùng phiên bằng GET để không gửi hoặc embed lại ảnh truy vấn.
    getImageSearchResults: (
        searchId: string,
        params: ProductImageSearchParams,
        signal?: AbortSignal,
    ) =>
        publicAxios
            .get<ProductImageSearchResponse>(
                `${API_VERSION}/products/image-searches/${encodeURIComponent(searchId)}`,
                { params, signal },
            )
            .then((response) => response.data),

    // Autocomplete gọi read model gọn để không đồng bộ review và doanh số của listing trong lúc người dùng gõ.
    getSearchSuggestions: (query: string, signal?: AbortSignal) =>
        publicAxios
            .get<ProductSearchSuggestion[]>(
                `${API_VERSION}/products/search/suggestions`,
                { params: { q: query }, signal },
            )
            .then((response) => response.data),

    // Đọc chi tiết bằng UUID cũ hoặc slug public; identity tùy chọn chỉ giúp API đánh dấu review người dùng đã thích.
    getProductByIdentifier: (identifier: string) =>
        authorizedAxios
            .get<ProductDetail>(
                `${API_VERSION}/products/${encodeURIComponent(identifier)}`,
            )
            .then((response) => response.data),

    // Lấy summary của shop qua Product Service để header không phải suy luận từ trang hiện tại.
    getShopSummary: (shopId: string) =>
        publicAxios
            .get<ShopCatalogSummary>(
                `${API_VERSION}/products/shops/${shopId}/summary`,
            )
            .then((response) => response.data),

    // Lấy trạng thái review của order hiện tại qua Gateway để customer không phải gọi từng sản phẩm.
    getOrderReviewStatus: (orderId: string) =>
        authorizedAxios
            .get<OrderReviewStatusResponse>(
                `${API_VERSION}/products/reviews/me`,
                { params: { orderId } },
            )
            .then((response) => response.data),

    // Gửi review đầy đủ cho đúng order item; Product Service tự kiểm tra purchase proof trước khi lưu.
    createReview: (
        productId: string,
        input: {
            orderItemId: string;
            rating: number;
            title?: string;
            content?: string;
            images?: string[];
            videos?: string[];
            isAnonymous?: boolean;
        },
    ) =>
        authorizedAxios
            .post(`${API_VERSION}/products/${productId}/reviews`, input)
            .then((response) => response.data),

    // Cập nhật review đã tồn tại; identity order item và product luôn được Product Service suy ra từ review gốc.
    updateReview: (
        reviewId: string,
        input: {
            rating?: number;
            title?: string;
            content?: string;
            images?: string[];
            videos?: string[];
            isAnonymous?: boolean;
        },
    ) =>
        authorizedAxios
            .patch(`${API_VERSION}/products/reviews/${reviewId}`, input)
            .then((response) => response.data),

    // Gắn like idempotent; backend trả lại count chuẩn để UI không phải tự đoán số lượt thích.
    likeReview: (reviewId: string) =>
        authorizedAxios
            .put<{
                reviewId: string;
                liked: boolean;
                likeCount: number;
            }>(`${API_VERSION}/products/reviews/${reviewId}/like`)
            .then((response) => response.data),

    // Bỏ like idempotent và đồng bộ lại trạng thái của đúng review đang tương tác.
    unlikeReview: (reviewId: string) =>
        authorizedAxios
            .delete<{
                reviewId: string;
                liked: boolean;
                likeCount: number;
            }>(`${API_VERSION}/products/reviews/${reviewId}/like`)
            .then((response) => response.data),
};
