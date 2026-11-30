// Kiểm tra hợp đồng đọc và tạo Forecast tại biên HTTP trước khi hiển thị số liệu hoặc đưa vào cache.

import { z } from 'zod';

const ForecastMoney = z.string().regex(/^(?:0|[1-9][0-9]*)\.[0-9]{2}$/u);
const ForecastPoint = z.object({
    date: z.iso.date(),
    grossRevenueVnd: ForecastMoney,
});
const snapshotFields = {
    cutoffDate: z.iso.date(),
    timezone: z.literal('Asia/Ho_Chi_Minh'),
    currency: z.literal('VND'),
    modelVersion: z.string(),
};
const storedFields = {
    ...snapshotFields,
    historyDays: z.number().int().min(0).max(180),
    history: z.array(ForecastPoint).max(7),
    generatedAt: z.iso.datetime(),
};
const ReadyForecast = z.object({
    ...storedFields,
    status: z.literal('ready'),
    forecast: z.array(ForecastPoint).length(7),
    method: z.enum(['ridge', 'seasonal_naive']),
    totalGrossRevenueVnd: ForecastMoney,
    reason: z.null(),
});
const InsufficientForecast = z.object({
    ...storedFields,
    status: z.literal('insufficient_history'),
    forecast: z.array(ForecastPoint).length(0),
    method: z.null(),
    totalGrossRevenueVnd: z.null(),
    reason: z.enum(['HISTORY_TOO_SHORT', 'NO_RECENT_REVENUE']),
});
const NotGeneratedForecast = z.object({
    ...snapshotFields,
    status: z.literal('not_generated'),
    historyDays: z.null(),
    history: z.array(ForecastPoint).length(0),
    forecast: z.array(ForecastPoint).length(0),
    method: z.null(),
    totalGrossRevenueVnd: z.null(),
    generatedAt: z.null(),
    reason: z.null(),
});

export const SellerRevenueForecastResponseSchema = z.discriminatedUnion(
    'status',
    [ReadyForecast, InsufficientForecast, NotGeneratedForecast],
);

export const SellerRevenueForecastSnapshotSchema = z.discriminatedUnion(
    'status',
    [ReadyForecast, InsufficientForecast],
);
