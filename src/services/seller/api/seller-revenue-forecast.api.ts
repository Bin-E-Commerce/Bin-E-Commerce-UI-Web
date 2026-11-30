// Gọi Gateway để đọc hoặc tạo Forecast cho phiên hiện tại. Transport không áp dụng khoảng ngày overview.

import { API_VERSION } from '@/config/api.config';
import type {
    AuthorizedRequestScope,
    ScopedAxiosRequestConfig,
} from '@/services/auth/types/authorized-request-scope.types';
import {
    SellerRevenueForecastResponseSchema,
    SellerRevenueForecastSnapshotSchema,
} from '@/services/seller/schemas/seller-revenue-forecast.schema';
import type {
    SellerRevenueForecast,
    SellerRevenueForecastSnapshot,
} from '@/services/seller/types/seller-revenue-forecast.types';
import authorizedAxios from '@/utils/authorizedAxios';

const FORECAST_RESOURCE = API_VERSION + '/seller/dashboard/revenue-forecast';

// GET chỉ đọc. Scope và AbortSignal gắn kết quả với đúng phiên đã khởi tạo truy vấn.
export async function getSellerRevenueForecast(
    authScope: AuthorizedRequestScope,
    signal: AbortSignal,
): Promise<SellerRevenueForecast> {
    const config: ScopedAxiosRequestConfig = { authScope, signal };
    const { data } = await authorizedAxios.get<unknown>(
        FORECAST_RESOURCE,
        config,
    );
    return SellerRevenueForecastResponseSchema.parse(data);
}

// POST do hành động của người bán kích hoạt, không gửi ngày hoặc ID shop từ trình duyệt.
export async function createSellerRevenueForecast(
    authScope: AuthorizedRequestScope,
    signal: AbortSignal,
): Promise<SellerRevenueForecastSnapshot> {
    const config: ScopedAxiosRequestConfig = { authScope, signal };
    const { data } = await authorizedAxios.post<unknown>(
        FORECAST_RESOURCE + 's',
        undefined,
        config,
    );
    return SellerRevenueForecastSnapshotSchema.parse(data);
}
