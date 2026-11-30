// Contract public cho tìm kiếm ảnh qua API Gateway; trạng thái, giá và tồn kho do Product Service trả.
import type { ListProductsParams, PublicProduct } from './product.types';

export type ProductImageSearchParams = Omit<ListProductsParams, 'status'>;

// Chỉ lượt upload có thể nói rằng khách đã chọn một vùng; phân trang dùng phiên được tạo trước.
export type ProductImageSearchUploadParams = ProductImageSearchParams & {
    imageScope?: 'region';
};

interface ProductImageSearchPage {
    items: PublicProduct[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
}

export type ProductImageSearchMode =
    'IMAGE' | 'IMAGE_AND_TEXT' | 'TEXT_FALLBACK';

export type ProductImageSearchResponse =
    | (ProductImageSearchPage & {
          searchId: string;
          mode: 'IMAGE' | 'IMAGE_AND_TEXT';
      })
    | (ProductImageSearchPage & {
          searchId: null;
          mode: 'TEXT_FALLBACK';
      });
