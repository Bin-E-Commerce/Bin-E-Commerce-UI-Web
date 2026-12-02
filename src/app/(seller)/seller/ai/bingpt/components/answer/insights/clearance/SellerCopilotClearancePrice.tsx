// Trình bày giá của SKU xả hàng từ snapshot, dùng chung cho card xem trước và card bị chặn.
import { ArrowRight, TrendingDown } from 'lucide-react';
import { formatInsightNumber } from '../shared/insight-card.primitives';
import type { SellerCopilotClearancePriceProps } from '../../../../types/answer/clearance-card.types';

// Chỉ thể hiện luồng giá giảm khi có giá đích thật; card bị chặn dùng hai cột giá hiện tại và giá sàn.
// Khoản giảm hiển thị là chênh lệch của hai giá từ backend, kể cả khi giá mới đã bị chặn tại sàn.
export function SellerCopilotClearancePrice({
    currentPrice,
    proposedPrice,
    minimumPrice,
    applied = false,
}: SellerCopilotClearancePriceProps) {
    const hasProposal = proposedPrice !== undefined;
    const saving =
        currentPrice !== null && hasProposal ? currentPrice - proposedPrice : 0;

    return (
        <div
            className={`min-w-0 rounded-xl border px-3 py-2.5 sm:px-4 ${hasProposal ? 'border-emerald-100 bg-emerald-50/70' : 'border-zinc-100 bg-zinc-50'}`}
        >
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <div className="min-w-0">
                    <p className="text-[11px] font-medium leading-4 text-zinc-600">
                        {applied ? 'Giá trước đó' : 'Giá hiện tại'}
                    </p>
                    <p
                        className={`mt-1 text-sm font-medium leading-5 tabular-nums [overflow-wrap:anywhere] ${hasProposal ? 'text-zinc-600 line-through decoration-zinc-400' : 'text-zinc-900'}`}
                    >
                        {currentPrice === null
                            ? 'Chưa có giá'
                            : `${formatInsightNumber(currentPrice)}đ`}
                    </p>
                </div>
                {hasProposal ? (
                    <span
                        className="flex size-7 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-700"
                        aria-hidden="true"
                    >
                        <ArrowRight className="size-3.5" />
                    </span>
                ) : (
                    <span className="h-7 w-px bg-zinc-200" aria-hidden="true" />
                )}
                <div className="min-w-0 text-right">
                    <p
                        className={`text-[11px] font-medium leading-4 ${hasProposal ? 'text-emerald-800' : 'text-zinc-600'}`}
                    >
                        {hasProposal
                            ? applied
                                ? 'Giá đã áp dụng'
                                : 'Giá đề xuất'
                            : 'Giá sàn'}
                    </p>
                    <p
                        className={`mt-1 font-semibold leading-6 tabular-nums [overflow-wrap:anywhere] ${hasProposal ? 'text-lg text-emerald-900' : 'text-sm text-zinc-900'}`}
                    >
                        {formatInsightNumber(proposedPrice ?? minimumPrice)}đ
                    </p>
                </div>
            </div>
            {saving > 0 ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                    <TrendingDown
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                    />
                    Giảm {formatInsightNumber(saving)}đ
                </p>
            ) : null}
        </div>
    );
}
