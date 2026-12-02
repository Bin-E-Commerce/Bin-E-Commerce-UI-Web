// Hiển thị danh sách SKU bị bỏ qua khi xả hàng dưới dạng card chỉ đọc.
import { Ban } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import type { SellerCopilotClearanceSkippedInsight } from '@/services/seller/types/seller-copilot-insight.types';
import { SellerCopilotClearancePrice } from './SellerCopilotClearancePrice';
import { SellerCopilotClearanceProductIdentity } from './SellerCopilotClearanceProductIdentity';

// Mỗi biến thể có một card với giá và lý do từ cùng snapshot; không xuất hiện điều khiển xác nhận.
export function SellerCopilotClearanceSkippedCards({
    insight,
}: {
    insight: SellerCopilotClearanceSkippedInsight;
}) {
    // Nếu cả nhóm có cùng lý do, chỉ hiện một lần để mỗi card tập trung vào định danh và giá của SKU.
    const firstReason = insight.variants[0]?.reason;
    const sharedReason = insight.variants.every(
        ({ reason }) => reason === firstReason,
    )
        ? firstReason
        : undefined;
    return (
        <section
            className="@container/clearance min-w-0 space-y-3"
            aria-label="SKU chưa đủ điều kiện giảm giá"
        >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
                <Ban className="size-4 text-amber-700" aria-hidden="true" />
                {insight.variants.length} SKU bị bỏ qua
            </h3>
            {sharedReason ? (
                <ClearanceSkipReason reason={sharedReason} />
            ) : null}
            <ul className="@xl/clearance:grid-cols-2 grid gap-3">
                {insight.variants.map((variant) => (
                    <li key={variant.variantId} className="min-w-0">
                        <Card
                            size="sm"
                            className="h-full border border-zinc-200 bg-white ring-0 shadow-sm"
                        >
                            <CardContent className="flex h-full flex-col gap-3">
                                <SellerCopilotClearanceProductIdentity
                                    productId={variant.productId}
                                    productName={variant.productName}
                                    variantName={variant.variantName}
                                    sku={variant.sku}
                                    thumbnailUrl={variant.thumbnailUrl}
                                />
                                <div className="mt-auto space-y-2">
                                    <SellerCopilotClearancePrice
                                        currentPrice={variant.currentPrice}
                                        minimumPrice={insight.minimumPrice}
                                    />
                                    {!sharedReason ? (
                                        <ClearanceSkipReason
                                            reason={variant.reason}
                                        />
                                    ) : null}
                                </div>
                            </CardContent>
                        </Card>
                    </li>
                ))}
            </ul>
        </section>
    );
}

// Hiển thị lý do đã được backend phân loại, với nội dung đọc được mà không phụ thuộc màu sắc.
function ClearanceSkipReason({
    reason,
}: Pick<SellerCopilotClearanceSkippedInsight['variants'][number], 'reason'>) {
    return (
        <p className="text-xs leading-5 text-amber-900">
            {reason === 'AT_OR_BELOW_FLOOR'
                ? 'Giá hiện tại bằng hoặc thấp hơn giá sàn.'
                : reason === 'ROUNDED_TO_CURRENT'
                  ? 'Giá sau khi làm tròn bằng giá hiện tại.'
                  : 'Chưa đọc được giá hiện tại.'}
        </p>
    );
}
