// Composition root của Seller Dashboard; route page chỉ render component này.

'use client';

import axios from 'axios';
import { SellerDashboardActionQueue } from './SellerDashboardActionQueue';
import { SellerDashboardError } from './SellerDashboardError';
import { SellerDashboardEmptyState } from './SellerDashboardEmptyState';
import { SellerDashboardFinanceLockBanner } from './SellerDashboardFinanceLockBanner';
import { SellerDashboardHeader } from './SellerDashboardHeader';
import { SellerDashboardKpiGrid } from './SellerDashboardKpiGrid';
import { SellerDashboardLatestOrders } from './SellerDashboardLatestOrders';
import { SellerDashboardLoading } from './SellerDashboardLoading';
import { SellerDashboardRevenueChart } from './SellerDashboardRevenueChart';
import { SellerDashboardTopProducts } from './SellerDashboardTopProducts';
import { SellerRevenueForecastCard } from './forecast/SellerRevenueForecastCard';
import { useSellerDashboard } from '../hooks/use-seller-dashboard';
import { useSellerRevenueForecast } from '../hooks/use-seller-revenue-forecast';
import type { SellerDashboardErrorState } from '../types/seller-dashboard-error.types';

// Overview sở hữu bộ lọc và các KPI, còn Forecast đọc song song theo phiên và ngày Việt Nam.
// Xử lý lỗi và trạng thái hạn chế của overview trước khi lấy quyền tạo từ snapshot hiện tại.
// Web chỉ hiển thị nút theo cờ demo và trạng thái shop, Seller xác thực lại khi nhận POST.
export function SellerDashboardPageContent() {
    const forecastEnabled =
        process.env.NEXT_PUBLIC_SELLER_FORECAST_ENABLED !== 'false';
    const forecast = useSellerRevenueForecast(forecastEnabled);
    const {
        range,
        changeRange,
        dashboardQuery,
        walletQuery,
        isDashboardForbidden,
    } = useSellerDashboard();

    // Làm mới cả snapshot lẫn ví khi shop đang khóa để seller thấy trạng thái thanh toán mới nhất.
    function refreshDashboard(): void {
        void dashboardQuery.refetch();
        if (dashboardQuery.data?.shop.financeLocked || isDashboardForbidden) {
            void walletQuery.refetch();
        }
    }

    if (dashboardQuery.isLoading && !dashboardQuery.data) {
        return <SellerDashboardLoading />;
    }

    const overviewStatus = axios.isAxiosError(dashboardQuery.error)
        ? dashboardQuery.error.response?.status
        : undefined;
    // Khi overview từ chối truy cập, dữ liệu từ cache cũ không còn đủ để hiển thị dashboard.
    const overviewRejected =
        overviewStatus === 401 ||
        overviewStatus === 403 ||
        overviewStatus === 404;
    if (dashboardQuery.isError && (!dashboardQuery.data || overviewRejected)) {
        // Phân biệt 403 do trạng thái shop với lỗi dịch vụ; ví là nguồn xác nhận có khóa công nợ hay không.
        let errorState: SellerDashboardErrorState = 'service-unavailable';
        if (isDashboardForbidden) {
            if (walletQuery.isPending || walletQuery.isFetching) {
                errorState = 'checking-shop-status';
            } else if (walletQuery.isError || !walletQuery.data) {
                errorState = 'status-unconfirmed';
            } else if (walletQuery.data.debt?.shopLocked) {
                errorState = 'finance-locked';
            } else {
                errorState = 'shop-restricted';
            }
        }

        // Lỗi upstream vẫn cho đọc bản dự báo do API Forecast xác nhận theo phiên hiện tại.
        const overviewError = (
            <SellerDashboardError
                state={errorState}
                debtBalance={walletQuery.data?.debt?.debtBalance}
                onRetry={refreshDashboard}
                isRetrying={dashboardQuery.isFetching || walletQuery.isFetching}
            />
        );
        if (
            forecastEnabled &&
            overviewStatus !== undefined &&
            overviewStatus >= 500 &&
            !forecast.hasReadError &&
            forecast.snapshot?.status === 'ready'
        ) {
            return (
                <div className="space-y-4">
                    {overviewError}
                    <SellerRevenueForecastCard
                        forecast={forecast}
                        canGenerate={false}
                    />
                </div>
            );
        }
        return overviewError;
    }

    const snapshot = dashboardQuery.data;
    if (!snapshot) return <SellerDashboardLoading />;
    // Overview trả trạng thái chữ thường theo hợp đồng ShopStatus của Seller Service.
    const canGenerateForecast =
        !dashboardQuery.isError &&
        !dashboardQuery.isPlaceholderData &&
        process.env.NEXT_PUBLIC_SELLER_FORECAST_MANUAL_ENABLED === 'true' &&
        snapshot.shop.status === 'active' &&
        !snapshot.shop.financeLocked;
    const forecastCard = forecastEnabled && (
        <SellerRevenueForecastCard
            forecast={forecast}
            canGenerate={canGenerateForecast}
        />
    );
    const financeLockBanner = snapshot.shop.financeLocked ? (
        <SellerDashboardFinanceLockBanner
            debtBalance={walletQuery.data?.debt?.debtBalance}
        />
    ) : null;

    const hasActivity =
        snapshot.kpis.orderCount > 0 ||
        snapshot.orderStatusCounts.all > 0 ||
        snapshot.kpis.pendingReturns > 0 ||
        snapshot.kpis.activeProducts > 0 ||
        snapshot.topProducts.length > 0;

    if (!hasActivity) {
        return (
            <div className="space-y-4">
                {financeLockBanner}
                <SellerDashboardHeader
                    snapshot={snapshot}
                    range={range}
                    onRangeChange={changeRange}
                    onRefresh={refreshDashboard}
                    isRefreshing={dashboardQuery.isFetching}
                />
                <SellerDashboardEmptyState />
                {forecastCard}
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {financeLockBanner}
            <SellerDashboardHeader
                snapshot={snapshot}
                range={range}
                onRangeChange={changeRange}
                onRefresh={refreshDashboard}
                isRefreshing={dashboardQuery.isFetching}
            />

            <SellerDashboardKpiGrid snapshot={snapshot} />

            <section className="grid gap-3 xl:grid-cols-[1.35fr_0.65fr]">
                <SellerDashboardRevenueChart snapshot={snapshot} />
                <SellerDashboardActionQueue snapshot={snapshot} />
            </section>

            {forecastCard}

            <section className="grid gap-3 xl:grid-cols-2">
                <SellerDashboardLatestOrders snapshot={snapshot} />
                <SellerDashboardTopProducts snapshot={snapshot} />
            </section>

            {dashboardQuery.isFetching ? (
                <p className="text-right text-xs text-zinc-400">
                    Đang cập nhật dữ liệu mới...
                </p>
            ) : null}
        </div>
    );
}
