// Hiển thị số ước tính, phương pháp và các ngày dự báo với giá trị chính xác từ API.

import { SellerForecastRevenueChart } from './SellerForecastRevenueChart';
import type { SellerForecastChartProps } from '../../types/forecast/seller-revenue-forecast.types';
import {
    formatDashboardDate,
    formatDashboardDay,
    formatDashboardMoney,
} from '../../utils/dashboard-formatters';
import { formatForecastPeriodDay } from '../../utils/seller-revenue-forecast.utils';

// Hiển thị đủ bảy điểm bằng chữ để có thể đọc và đối chiếu mà không cần thao tác trên biểu đồ.
export function SellerForecastReadyDetails({
    snapshot,
}: SellerForecastChartProps) {
    const endDate = snapshot.forecast.at(-1)?.date ?? snapshot.cutoffDate;

    return (
        <div className="space-y-5">
            <div className="grid gap-4 rounded-xl border border-violet-100 bg-violet-50/70 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:px-5">
                <div className="min-w-0">
                    <p className="text-xs font-semibold text-violet-800">
                        Ước tính
                    </p>
                    <p className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-slate-950 sm:text-3xl">
                        {formatDashboardMoney(snapshot.totalGrossRevenueVnd)}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                        <time dateTime={snapshot.cutoffDate}>
                            {formatForecastPeriodDay(snapshot.cutoffDate)}
                        </time>
                        {' – '}
                        <time dateTime={endDate}>
                            {formatForecastPeriodDay(endDate)}
                        </time>
                    </p>
                </div>
                <dl className="grid gap-x-5 gap-y-2 text-xs text-slate-600 min-[420px]:grid-cols-2 sm:text-right">
                    <div>
                        <dt>Phương pháp</dt>
                        <dd className="mt-1 font-medium text-slate-900">
                            {snapshot.method === 'ridge'
                                ? 'Ridge Regression'
                                : 'Cùng thứ tuần trước'}
                        </dd>
                    </div>
                    <div>
                        <dt>Cập nhật</dt>
                        <dd className="mt-1 font-medium tabular-nums text-slate-900">
                            <time dateTime={snapshot.generatedAt}>
                                {formatDashboardDate(snapshot.generatedAt)}
                            </time>
                        </dd>
                    </div>
                </dl>
            </div>

            <SellerForecastRevenueChart snapshot={snapshot} />

            <div className="border-t border-slate-200 pt-4">
                <h3 className="mb-2.5 text-xs font-semibold text-slate-700">
                    Dự báo từng ngày
                </h3>
                <ul
                    aria-label="Dự báo từng ngày"
                    className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7"
                >
                    {snapshot.forecast.map(({ date, grossRevenueVnd }) => (
                        <li
                            key={date}
                            className="min-w-0 rounded-lg bg-slate-50 px-2.5 py-2.5"
                        >
                            <time
                                dateTime={date}
                                className="block text-xs text-slate-600"
                            >
                                {formatDashboardDay(date)}
                            </time>
                            <span className="mt-1 block break-words text-xs font-semibold tabular-nums text-slate-950">
                                {formatDashboardMoney(grossRevenueVnd)}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
