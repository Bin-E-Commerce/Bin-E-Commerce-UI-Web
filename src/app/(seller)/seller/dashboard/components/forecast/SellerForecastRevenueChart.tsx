// Vẽ lịch sử và dự báo VND trên cùng trục. Tooltip dùng số tiền gốc trước khi chuyển sang Number.

'use client';

import {
    CartesianGrid,
    Line,
    LineChart,
    ReferenceArea,
    ReferenceLine,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { ChartContainer } from '@/components/ui/chart';
import type {
    SellerForecastChartProps,
    SellerForecastTooltipProps,
} from '../../types/forecast/seller-revenue-forecast.types';
import {
    formatDashboardDay,
    formatDashboardMoney,
} from '../../utils/dashboard-formatters';
import {
    formatForecastPeriodDay,
    makeForecastChartData,
} from '../../utils/seller-revenue-forecast.utils';

const ACTUAL_COLOR = '#334155';
const FORECAST_COLOR = '#5b21b6';
const compactVnd = new Intl.NumberFormat('vi-VN', {
    notation: 'compact',
    maximumFractionDigits: 1,
});

// Định dạng trục gọn cho cả màn hình nhỏ, không đổi đơn vị thực tế bên trong tooltip.
function formatForecastAxis(value: number): string {
    return compactVnd.format(value);
}

// Mỗi ngày nằm ở một trong hai dải. Tên dải và giá trị gốc giúp đọc rõ ngay cả khi màu khó phân biệt.
function ForecastChartTooltip({ active, payload }: SellerForecastTooltipProps) {
    const point = active ? payload?.[0]?.payload : undefined;
    if (!point) return null;

    return (
        <div className="space-y-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-md">
            <time dateTime={point.date}>
                {formatForecastPeriodDay(point.date)}
            </time>
            <p>
                {point.kind === 'history'
                    ? 'Doanh thu đã ghi nhận'
                    : 'Doanh thu dự báo'}
            </p>
            <p className="font-semibold tabular-nums text-slate-950">
                {formatDashboardMoney(point.amount)}
            </p>
        </div>
    );
}

// Đánh dấu đầu kỳ Việt Nam và vẽ hai dải độc lập để không kéo đường dự báo vào lịch sử.
export function SellerForecastRevenueChart({
    snapshot,
}: SellerForecastChartProps) {
    const data = makeForecastChartData(snapshot);
    const lastForecastDay = snapshot.forecast.at(-1)?.date;

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-2">
                    <span
                        aria-hidden="true"
                        className="w-5 border-t-2 border-slate-700"
                    />
                    Doanh thu đã ghi nhận
                </span>
                <span className="inline-flex items-center gap-2">
                    <span
                        aria-hidden="true"
                        className="w-5 border-t-2 border-dashed border-violet-800"
                    />
                    Doanh thu dự báo
                </span>
            </div>
            <ChartContainer className="h-[220px] min-w-0 sm:h-[254px]">
                <LineChart
                    accessibilityLayer
                    data={data}
                    margin={{ top: 8, right: 14, left: 0, bottom: 4 }}
                >
                    <CartesianGrid
                        vertical={false}
                        stroke="#e2e8f0"
                        strokeDasharray="3 3"
                    />
                    <XAxis
                        dataKey="date"
                        tickFormatter={formatDashboardDay}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: '#475569', fontSize: 11 }}
                        tickMargin={8}
                        minTickGap={19}
                    />
                    <YAxis
                        tickFormatter={formatForecastAxis}
                        tickLine={false}
                        axisLine={false}
                        width={46}
                        tick={{ fill: '#475569', fontSize: 11 }}
                    />
                    <ReferenceArea
                        x1={snapshot.cutoffDate}
                        x2={lastForecastDay}
                        fill="#ede9fe"
                        fillOpacity={0.65}
                        strokeOpacity={0}
                    />
                    <ReferenceLine
                        x={snapshot.cutoffDate}
                        stroke="#8b5cf6"
                        strokeDasharray="3 3"
                    />
                    <Tooltip content={<ForecastChartTooltip />} />
                    <Line
                        type="linear"
                        dataKey="actual"
                        stroke={ACTUAL_COLOR}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                        connectNulls={false}
                        isAnimationActive={false}
                    />
                    <Line
                        type="linear"
                        dataKey="forecast"
                        stroke={FORECAST_COLOR}
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        dot={{ r: 2.5, fill: FORECAST_COLOR }}
                        activeDot={{ r: 4 }}
                        connectNulls={false}
                        isAnimationActive={false}
                    />
                </LineChart>
            </ChartContainer>
        </div>
    );
}
