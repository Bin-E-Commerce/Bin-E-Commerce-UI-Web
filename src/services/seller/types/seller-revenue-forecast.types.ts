// Kiểu Forecast dùng chung cho transport và Dashboard, giữ số tiền dưới dạng chuỗi VND.

import type { z } from 'zod';
import type {
    SellerRevenueForecastResponseSchema,
    SellerRevenueForecastSnapshotSchema,
} from '@/services/seller/schemas/seller-revenue-forecast.schema';

export type SellerRevenueForecast = z.infer<
    typeof SellerRevenueForecastResponseSchema
>;
export type SellerRevenueForecastSnapshot = z.infer<
    typeof SellerRevenueForecastSnapshotSchema
>;
export type ReadySellerRevenueForecast = Extract<
    SellerRevenueForecastSnapshot,
    { status: 'ready' }
>;
export type SellerRevenueForecastPoint =
    ReadySellerRevenueForecast['forecast'][number];
