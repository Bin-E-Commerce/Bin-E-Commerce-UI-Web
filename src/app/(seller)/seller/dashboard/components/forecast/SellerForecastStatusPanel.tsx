// Trình bày các trạng thái chưa có dữ liệu, đang tạo, thiếu dữ liệu và lỗi của thẻ Forecast.

import { CircleAlert, LoaderCircle, RefreshCw, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SellerForecastCardProps } from '../../types/forecast/seller-revenue-forecast.types';
import { isForecastAccessError } from '../../utils/seller-revenue-forecast.utils';

// Ưu tiên lỗi quyền hiện tại trước dữ liệu cache. Khi lease bận, nút kiểm tra lại chỉ gọi GET.
// Giữ nguyên nút trong lúc tạo để tiêu điểm bàn phím không bị mất khi chuyển sang trạng thái đợi.
export function SellerForecastStatusPanel({
    forecast,
    canGenerate,
}: SellerForecastCardProps) {
    const {
        snapshot,
        hasReadError,
        hasCreateError,
        createStatus,
        readStatus,
        isRefreshing,
        isCreating,
        refreshForecast,
        createForecast,
    } = forecast;

    if (hasReadError || hasCreateError) {
        const isBusy = !hasReadError && createStatus === 409;
        const status = hasReadError ? readStatus : createStatus;
        const canRetry = !isForecastAccessError(status);

        return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div
                    role={isBusy || isRefreshing ? 'status' : 'alert'}
                    className="flex min-w-0 items-start gap-3 text-sm"
                >
                    {isBusy ? (
                        <LoaderCircle
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-violet-700"
                        />
                    ) : (
                        <CircleAlert
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-amber-700"
                        />
                    )}
                    <div>
                        <p className="font-medium text-slate-900">
                            {isRefreshing
                                ? 'Đang kiểm tra dự báo'
                                : isBusy
                                  ? 'Dự báo đang được tạo'
                                  : hasReadError
                                    ? 'Chưa tải được dự báo'
                                    : 'Chưa tạo được dự báo'}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                            {isBusy
                                ? 'Kiểm tra lại sau vài giây để xem kết quả.'
                                : canRetry
                                  ? 'Vui lòng kiểm tra lại sau.'
                                  : 'Phiên hiện tại chưa có quyền thực hiện thao tác này.'}
                        </p>
                    </div>
                </div>
                {canRetry ? (
                    <Button
                        type="button"
                        variant="outline"
                        onClick={refreshForecast}
                        disabled={isRefreshing}
                        focusableWhenDisabled
                        aria-busy={isRefreshing}
                    >
                        <RefreshCw
                            aria-hidden="true"
                            className={
                                isRefreshing ? 'animate-spin' : undefined
                            }
                        />
                        {isBusy ? 'Kiểm tra lại' : 'Thử lại'}
                    </Button>
                ) : null}
            </div>
        );
    }

    if (snapshot?.status === 'insufficient_history') {
        return (
            <div
                role="status"
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
                {snapshot.reason === 'HISTORY_TOO_SHORT' ? (
                    <>
                        <p className="text-sm font-medium text-slate-900">
                            Chưa đủ lịch sử
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                            {snapshot.historyDays}/90 ngày lịch sử cần có để dự
                            báo.
                        </p>
                    </>
                ) : (
                    <p className="text-sm font-medium text-slate-900">
                        Chưa có doanh thu trong 28 ngày gần nhất
                    </p>
                )}
            </div>
        );
    }

    return (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-violet-100 bg-violet-50/50 p-4">
            <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-violet-100 text-violet-800">
                    <TrendingUp aria-hidden="true" className="size-4" />
                </span>
                <p className="text-sm font-medium text-slate-900">
                    Chưa có dự báo hôm nay
                </p>
            </div>
            {canGenerate && snapshot?.status === 'not_generated' ? (
                <Button
                    type="button"
                    className="h-9 bg-violet-700 px-3.5 text-white hover:bg-violet-800"
                    onClick={createForecast}
                    disabled={isCreating || isRefreshing}
                    focusableWhenDisabled
                    aria-busy={isCreating || isRefreshing}
                >
                    {isCreating ? (
                        <LoaderCircle
                            aria-hidden="true"
                            className="animate-spin"
                        />
                    ) : null}
                    {isCreating
                        ? 'Đang tạo dự báo'
                        : isRefreshing
                          ? 'Đang kiểm tra'
                          : 'Tạo dự báo'}
                </Button>
            ) : null}
        </div>
    );
}
