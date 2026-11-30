// Kiểu tương tác riêng của thẻ Forecast, tái dùng contract HTTP do Seller API sở hữu.

import type { AuthorizedRequestScope } from '@/services/auth/types/authorized-request-scope.types';
import type { ReadySellerRevenueForecast } from '@/services/seller/types/seller-revenue-forecast.types';
import type { useSellerRevenueForecast } from '../../hooks/use-seller-revenue-forecast';

export type SellerForecastQueryKey = readonly [
    'seller-revenue-forecast',
    string | null,
    string | null,
    string | null,
];

export interface CreateSellerForecastInput {
    queryKey: SellerForecastQueryKey;
    scope: AuthorizedRequestScope;
    cutoffDate: string;
    controller: AbortController;
}

export interface SellerForecastCardProps {
    forecast: ReturnType<typeof useSellerRevenueForecast>;
    canGenerate: boolean;
}

export interface SellerForecastChartProps {
    snapshot: ReadySellerRevenueForecast;
}

export interface SellerForecastChartPoint {
    date: string;
    amount: string;
    actual: number | null;
    forecast: number | null;
    kind: 'history' | 'forecast';
}

export interface SellerForecastTooltipProps {
    active?: boolean;
    payload?: ReadonlyArray<{ payload?: SellerForecastChartPoint }>;
}
