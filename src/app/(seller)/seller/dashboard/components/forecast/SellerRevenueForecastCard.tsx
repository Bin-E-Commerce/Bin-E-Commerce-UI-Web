// Vùng Forecast độc lập trên Dashboard. Card chỉ trình bày trạng thái do hook cung cấp.

import { useId } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { SellerForecastReadyDetails } from './SellerForecastReadyDetails';
import { SellerForecastStatusPanel } from './SellerForecastStatusPanel';
import type { SellerForecastCardProps } from '../../types/forecast/seller-revenue-forecast.types';

// Luôn giữ tiêu đề và vùng nội dung của Forecast, kể cả khi lỗi hoặc đang lấy snapshot ngày mới.
export function SellerRevenueForecastCard({
    forecast,
    canGenerate,
}: SellerForecastCardProps) {
    const titleId = useId();

    return (
        <section aria-labelledby={titleId} className="min-w-0">
            <Card className="gap-0 border-slate-200 py-0 shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
                <CardHeader className="gap-1 border-b border-slate-200/80 px-4 pt-4 pb-3 sm:px-5">
                    <h2
                        id={titleId}
                        className="text-base font-semibold text-slate-950"
                    >
                        Dự báo doanh thu 7 ngày
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-600">
                        Kỳ dự báo theo lịch Việt Nam
                    </p>
                </CardHeader>
                <CardContent className="px-4 pt-4 pb-5 sm:px-5">
                    {forecast.isLoading ? (
                        <div
                            role="status"
                            aria-label="Đang tải dự báo"
                            className="space-y-3"
                        >
                            <Skeleton className="h-[74px] w-full rounded-xl" />
                            <Skeleton className="h-[220px] w-full rounded-xl sm:h-[254px]" />
                        </div>
                    ) : forecast.snapshot?.status === 'ready' &&
                      !forecast.hasReadError ? (
                        <SellerForecastReadyDetails
                            snapshot={forecast.snapshot}
                        />
                    ) : (
                        <SellerForecastStatusPanel
                            forecast={forecast}
                            canGenerate={canGenerate}
                        />
                    )}
                </CardContent>
            </Card>
        </section>
    );
}
