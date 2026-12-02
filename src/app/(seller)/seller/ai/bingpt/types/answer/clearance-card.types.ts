// Props hiển thị biến thể và giá; các thành phần này không gửi lệnh thay đổi sản phẩm.
export interface SellerCopilotClearanceProductIdentityProps {
    productId: string;
    productName: string;
    variantName: string;
    sku?: string;
    thumbnailUrl?: string | null;
}

export interface SellerCopilotClearancePriceProps {
    currentPrice: number | null;
    proposedPrice?: number;
    minimumPrice?: number;
    applied?: boolean;
}
