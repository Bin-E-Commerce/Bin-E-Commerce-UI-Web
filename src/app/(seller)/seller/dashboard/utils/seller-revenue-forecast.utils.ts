// Tính ngày lịch Việt Nam và chuẩn bị dữ liệu vẽ. Giá trị gốc dùng để hiển thị vẫn là chuỗi decimal.

import type { ReadySellerRevenueForecast } from '@/services/seller/types/seller-revenue-forecast.types';
import type { SellerForecastChartPoint } from '../types/forecast/seller-revenue-forecast.types';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Các lỗi phiên, quyền và shop không khả dụng cần đổi điều kiện truy cập trước khi gọi lại.
export function isForecastAccessError(status: number | undefined): boolean {
    return status === 401 || status === 403 || status === 404;
}

// Dịch thời điểm sang UTC+7 trước khi tách ngày lịch, độc lập với múi giờ trình duyệt.
export function getVietnamForecastDate(now = Date.now()): string {
    return new Date(now + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

// Đếm tới mốc 00:00 Việt Nam để đổi query key ngay cả khi người dùng không rời tab.
export function getDelayToVietnamMidnight(now = Date.now()): number {
    return DAY_MS - ((now + VIETNAM_OFFSET_MS) % DAY_MS);
}

// Khóa ngày đã qua kiểm tra ISO chỉ được đổi cách trình bày, không đi qua Date của trình duyệt.
export function formatForecastPeriodDay(date: string): string {
    return date.slice(8, 10) + '/' + date.slice(5, 7) + '/' + date.slice(0, 4);
}

// API trả ngày tăng dần trong hai dải riêng. Giữ null ở dải còn lại để đồ thị không nối qua ranh giới.
// Chỉ số hữu hạn đi vào Recharts, tooltip và danh sách dùng chuỗi tiền gốc.
export function makeForecastChartData(
    snapshot: ReadySellerRevenueForecast,
): SellerForecastChartPoint[] {
    const ranges = [
        { kind: 'history', points: snapshot.history },
        { kind: 'forecast', points: snapshot.forecast },
    ] as const;

    return ranges.flatMap(({ kind, points }) =>
        points.map(({ date, grossRevenueVnd: amount }) => {
            const numericAmount = Number(amount);
            const plottable = Number.isFinite(numericAmount)
                ? numericAmount
                : null;
            return {
                date,
                amount,
                kind,
                actual: kind === 'history' ? plottable : null,
                forecast: kind === 'forecast' ? plottable : null,
            };
        }),
    );
}
