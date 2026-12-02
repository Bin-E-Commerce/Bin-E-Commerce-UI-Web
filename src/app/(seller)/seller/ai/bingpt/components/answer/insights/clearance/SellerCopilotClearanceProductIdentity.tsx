// Hiển thị đúng biến thể được Agent tra cứu và dẫn về chi tiết sản phẩm trong Seller Center.
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { SellerProductThumbnail } from '../shared/insight-card.primitives';
import type { SellerCopilotClearanceProductIdentityProps } from '../../../../types/answer/clearance-card.types';

// Tên dài được xuống dòng, còn phân loại và SKU nằm riêng để dễ phân biệt các màu/size.
export function SellerCopilotClearanceProductIdentity({
    productId,
    productName,
    variantName,
    sku,
    thumbnailUrl,
}: SellerCopilotClearanceProductIdentityProps) {
    return (
        <div className="flex min-w-0 items-start gap-3">
            <SellerProductThumbnail
                name={productName}
                thumbnailUrl={thumbnailUrl ?? null}
            />
            <div className="min-w-0 flex-1">
                <Link
                    href={`/seller/products/${encodeURIComponent(productId)}`}
                    className="inline text-sm font-semibold leading-5 [overflow-wrap:anywhere] text-zinc-950 underline-offset-2 hover:underline"
                >
                    {productName}
                    <ArrowUpRight
                        className="ml-1 inline size-3 shrink-0 text-zinc-500"
                        aria-hidden="true"
                    />
                </Link>
                <p className="mt-1 text-xs font-medium [overflow-wrap:anywhere] text-zinc-700">
                    {variantName}
                </p>
                {sku ? (
                    <p className="mt-1 font-mono text-[11px] [overflow-wrap:anywhere] text-zinc-500">
                        SKU {sku}
                    </p>
                ) : null}
            </div>
        </div>
    );
}
