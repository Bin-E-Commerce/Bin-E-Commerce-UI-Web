// Kiểm tra trạng thái, phân vùng cache và hành động Forecast. Mock transport để không chạm shop thật.

import {
    focusManager,
    QueryClient,
    QueryClientProvider,
} from '@tanstack/react-query';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { AxiosError } from 'axios';
import type { AxiosResponse } from 'axios';
import { getSellerDashboardOverview } from '@/services/seller';
import {
    createSellerRevenueForecast,
    getSellerRevenueForecast,
} from '@/services/seller/api/seller-revenue-forecast.api';
import { getSellerWallet } from '@/services/seller/api/seller-wallet.api';
import type { SellerDashboardSnapshot } from '@/services/seller/types/seller-dashboard.types';
import type {
    ReadySellerRevenueForecast,
    SellerRevenueForecast,
} from '@/services/seller/types/seller-revenue-forecast.types';
import type { RootState } from '@/store';
import { useAppSelector } from '@/store/hooks';
import { useSellerRevenueForecast } from '../../hooks/use-seller-revenue-forecast';
import { getVietnamForecastDate } from '../../utils/seller-revenue-forecast.utils';
import { SellerDashboardPageContent } from '../SellerDashboardPageContent';
import { SellerRevenueForecastCard } from './SellerRevenueForecastCard';

jest.mock('@/store/hooks');
jest.mock('@/services/seller');
jest.mock('@/services/seller/api/seller-wallet.api');
jest.mock('@/services/seller/api/seller-revenue-forecast.api');
jest.mock('./SellerForecastRevenueChart', () => ({
    SellerForecastRevenueChart: () => null,
}));

const getForecast = jest.mocked(getSellerRevenueForecast);
const createForecast = jest.mocked(createSellerRevenueForecast);
const getOverview = jest.mocked(getSellerDashboardOverview);
let auth: RootState['auth'];
let queryClient: QueryClient;

// Khởi tạo phạm vi tài khoản thử nghiệm, dùng cùng một QueryClient khi đổi phiên để kiểm tra cách ly cache.
beforeEach(() => {
    auth = {
        initialized: true,
        accessToken: 'token-a',
        sessionId: 'session-a',
        user: { id: 'user-a' } as RootState['auth']['user'],
    };
    queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, retryDelay: 0, gcTime: Infinity },
        },
    });
    jest.mocked(useAppSelector).mockImplementation((select) =>
        select({ auth } as RootState),
    );
    getForecast.mockReset();
    createForecast.mockReset();
    getOverview.mockReset();
    jest.mocked(getSellerWallet).mockRejectedValue(forecastError(403));
});

// Khi cờ hiển thị tắt, ngay cả overview lỗi và cờ tạo bật cũng không kích hoạt truy vấn Forecast.
it('hides the feature and does not send forecast requests with the visibility flag off', async () => {
    jest.replaceProperty(process, 'env', {
        ...process.env,
        NEXT_PUBLIC_SELLER_FORECAST_ENABLED: 'false',
        NEXT_PUBLIC_SELLER_FORECAST_MANUAL_ENABLED: 'true',
    });
    getOverview.mockRejectedValue(forecastError(502));
    render(
        <QueryClientProvider client={queryClient}>
            <SellerDashboardPageContent />
        </QueryClientProvider>,
    );

    await waitFor(() => expect(getOverview).toHaveBeenCalledTimes(3));
    expect(
        screen.queryByRole('region', { name: 'Dự báo doanh thu 7 ngày' }),
    ).not.toBeInTheDocument();
    expect(getForecast).not.toHaveBeenCalled();
    expect(createForecast).not.toHaveBeenCalled();
});

// Tải trang từ cache rỗng khi Order lỗi. Forecast đọc độc lập theo phiên nhưng overview lỗi không cấp quyền tạo.
it('shows a saved read-only forecast after a fresh load when overview returns 502', async () => {
    jest.replaceProperty(process, 'env', {
        ...process.env,
        NEXT_PUBLIC_SELLER_FORECAST_ENABLED: 'true',
        NEXT_PUBLIC_SELLER_FORECAST_MANUAL_ENABLED: 'true',
    });
    getOverview.mockRejectedValue(forecastError(502));
    getForecast.mockResolvedValue(ready(getVietnamForecastDate()));
    render(
        <QueryClientProvider client={queryClient}>
            <SellerDashboardPageContent />
        </QueryClientProvider>,
    );

    const forecast = await screen.findByRole('region', {
        name: 'Dự báo doanh thu 7 ngày',
    });
    expect(
        within(forecast).queryByRole('button', { name: 'Tạo dự báo' }),
    ).not.toBeInTheDocument();
    expect(getOverview).toHaveBeenCalledTimes(3);
    expect(createForecast).not.toHaveBeenCalled();
});

// Một snapshot đọc được vẫn phải ẩn nếu overview xác định shop hoặc phiên hiện tại bị từ chối.
it.each([401, 403, 404])(
    'hides a saved forecast when overview returns %i',
    async (status) => {
        const cutoff = getVietnamForecastDate();
        getOverview.mockRejectedValue(forecastError(status));
        getForecast.mockResolvedValue(ready(cutoff));
        render(
            <QueryClientProvider client={queryClient}>
                <SellerDashboardPageContent />
            </QueryClientProvider>,
        );

        await waitFor(() => {
            expect(
                queryClient.getQueryState(['seller-dashboard', 'user-a', '30d'])
                    ?.status,
            ).toBe('error');
            expect(
                queryClient.getQueryState([
                    'seller-revenue-forecast',
                    'user-a',
                    'session-a',
                    cutoff,
                ])?.status,
            ).toBe('success');
        });
        expect(
            screen.queryByRole('region', { name: 'Dự báo doanh thu 7 ngày' }),
        ).not.toBeInTheDocument();
    },
);

// Dọn cache và đồng hồ thử để trạng thái mutation không bị chia sẻ giữa các ca.
afterEach(() => {
    queryClient.clear();
    focusManager.setFocused(undefined);
    jest.restoreAllMocks();
    jest.useRealTimers();
});

// Render chính hook và card với policy tạo do dashboard truyền vào.
function Fixture({ canGenerate = true }: { canGenerate?: boolean }) {
    return (
        <SellerRevenueForecastCard
            forecast={useSellerRevenueForecast()}
            canGenerate={canGenerate}
        />
    );
}

// Dùng chung cache chính xác giữa lần mount và rerender để kiểm tra không lấy kết quả của key trước.
function screenFixture(canGenerate = true) {
    return (
        <QueryClientProvider client={queryClient}>
            <Fixture canGenerate={canGenerate} />
        </QueryClientProvider>
    );
}

// Fixture GET miss theo hợp đồng Gateway, không đặt dữ liệu giả cho trường chỉ có sau khi tạo.
function notGenerated(
    cutoffDate: string,
): Extract<SellerRevenueForecast, { status: 'not_generated' }> {
    return {
        status: 'not_generated',
        cutoffDate,
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VND',
        modelVersion: 'ridge-v1',
        generatedAt: null,
        forecast: [],
        history: [],
        historyDays: null,
        method: null,
        reason: null,
        totalGrossRevenueVnd: null,
    };
}

// Khóa 7 ngày theo lịch từ cutoff và giữ nguyên số decimal của dự báo shop demo.
function ready(cutoffDate: string): ReadySellerRevenueForecast {
    return {
        ...notGenerated(cutoffDate),
        status: 'ready',
        cutoffDate,
        generatedAt: cutoffDate + 'T01:00:00Z',
        historyDays: 180,
        method: 'ridge',
        totalGrossRevenueVnd: '47811338.51',
        forecast: Array.from({ length: 7 }, (_, index) => ({
            date: new Date(
                Date.parse(cutoffDate + 'T00:00:00Z') + index * 86_400_000,
            )
                .toISOString()
                .slice(0, 10),
            grossRevenueVnd: '6300000.51',
        })),
    };
}

// Phản hồi 4xx từ Gateway chỉ cần status để kiểm tra không retry quyền và cách xử lý 409.
function forecastError(status: number): AxiosError {
    return new AxiosError('forecast fixture', undefined, undefined, undefined, {
        status,
    } as AxiosResponse);
}

// Kiểm tra ranh giới giữa overview và thẻ Forecast bằng trạng thái chữ thường do API trả về.
it('allows manual forecast creation for an active shop from the overview API', async () => {
    const cutoff = getVietnamForecastDate();
    jest.replaceProperty(process, 'env', {
        ...process.env,
        NEXT_PUBLIC_SELLER_FORECAST_MANUAL_ENABLED: 'true',
    });
    getForecast.mockResolvedValue(notGenerated(cutoff));
    // Cache overview đang còn hạn nên trang dùng snapshot này mà không gọi hệ thống ngoài.
    queryClient.setQueryData<SellerDashboardSnapshot>(
        ['seller-dashboard', 'user-a', '30d'],
        {
            generatedAt: cutoff + 'T01:00:00Z',
            timezone: 'Asia/Ho_Chi_Minh',
            shop: {
                id: 'shop-a',
                name: 'Shop A',
                status: 'active',
                financeLocked: false,
                logoUrl: null,
            },
            range: {
                key: '30d',
                from: cutoff,
                to: cutoff,
                previousFrom: cutoff,
                previousTo: cutoff,
            },
            kpis: {
                grossRevenue: 0,
                grossRevenuePreviousPeriod: 0,
                grossRevenueChangePercent: null,
                orderCount: 0,
                orderCountPreviousPeriod: 0,
                orderChangePercent: null,
                pendingConfirmation: 0,
                pendingShipment: 0,
                shipping: 0,
                pendingReturns: 0,
                activeProducts: 0,
                outOfStockProducts: 0,
            },
            revenueTrend: [],
            orderStatusCounts: {
                all: 0,
                pendingConfirmation: 0,
                pendingShipment: 0,
                shipping: 0,
                delivered: 0,
                completed: 0,
                cancelled: 0,
                returnRefund: 0,
            },
            latestOrders: [],
            topProducts: [],
        },
    );

    render(
        <QueryClientProvider client={queryClient}>
            <SellerDashboardPageContent />
        </QueryClientProvider>,
    );

    const forecast = await screen.findByRole('region', {
        name: 'Dự báo doanh thu 7 ngày',
    });
    expect(
        await within(forecast).findByRole('button', { name: 'Tạo dự báo' }),
    ).toBeEnabled();
    expect(createForecast).not.toHaveBeenCalled();
});

// GET chỉ đọc. Hai sự kiện bấm khi request chưa xong vẫn tạo đúng một POST.
it('creates a single forecast on repeated click and displays all seven values', async () => {
    const cutoff = getVietnamForecastDate();
    getForecast.mockResolvedValue(notGenerated(cutoff));
    let finish: (snapshot: ReadySellerRevenueForecast) => void = () =>
        undefined;
    createForecast.mockReturnValue(
        new Promise((resolve) => {
            finish = resolve;
        }),
    );
    render(screenFixture());

    const button = await screen.findByRole('button', { name: 'Tạo dự báo' });
    expect(createForecast).not.toHaveBeenCalled();
    act(() => {
        fireEvent.click(button);
        fireEvent.click(button);
    });

    await screen.findByRole('button', { name: 'Đang tạo dự báo' });
    expect(createForecast).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-busy', 'true');

    await act(async () => finish(ready(cutoff)));
    expect(await screen.findByText(/47\.811\.338,51/)).toBeVisible();
    expect(
        within(
            screen.getByRole('list', { name: 'Dự báo từng ngày' }),
        ).getAllByRole('listitem'),
    ).toHaveLength(7);
    expect(getForecast).toHaveBeenCalledTimes(1);
});

// Phiên mới phải đọc snapshot riêng, dù cache đã giữ kết quả của phiên trước.
it('does not show previous account data after a session switch', async () => {
    const cutoff = getVietnamForecastDate();
    getForecast
        .mockResolvedValueOnce(ready(cutoff))
        .mockResolvedValueOnce(notGenerated(cutoff));
    const view = render(screenFixture());
    await screen.findByText('Ridge Regression');

    auth = {
        ...auth,
        user: { id: 'user-b' } as RootState['auth']['user'],
        sessionId: 'session-b',
        accessToken: 'token-b',
    };
    view.rerender(screenFixture());

    expect(screen.queryByText('Ridge Regression')).not.toBeInTheDocument();
    expect(await screen.findByText('Chưa có dự báo hôm nay')).toBeVisible();
    expect(getForecast.mock.calls.map(([scope]) => scope)).toEqual([
        { userId: 'user-a', sessionId: 'session-a' },
        { userId: 'user-b', sessionId: 'session-b' },
    ]);
});

// Khi tab thức dậy sau 00:00 Việt Nam, kết quả hôm qua biến mất trước khi GET hôm nay hoàn tất.
it('refreshes the forecast date after midnight in Vietnam', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-28T16:59:52Z') });
    getForecast
        .mockResolvedValueOnce(ready('2026-11-28'))
        .mockResolvedValueOnce(notGenerated('2026-11-29'));
    render(screenFixture());
    await screen.findByText('Ridge Regression');

    jest.setSystemTime(new Date('2026-11-28T17:00:01Z'));
    fireEvent(document, new Event('visibilitychange'));

    expect(screen.queryByText('Ridge Regression')).not.toBeInTheDocument();
    expect(await screen.findByText('Chưa có dự báo hôm nay')).toBeVisible();
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(createForecast).not.toHaveBeenCalled();
});

// Giữ GET ở trạng thái chờ sau 409 để xác nhận cache cũ không hiện lại nút Tạo.
it('offers a GET-only check and keeps creation locked while it is pending', async () => {
    const cutoff = getVietnamForecastDate();
    let finishCheck: (snapshot: ReadySellerRevenueForecast) => void = () =>
        undefined;
    getForecast.mockResolvedValueOnce(notGenerated(cutoff)).mockReturnValueOnce(
        new Promise((resolve) => {
            finishCheck = resolve;
        }),
    );
    createForecast.mockRejectedValue(forecastError(409));
    render(screenFixture());

    fireEvent.click(await screen.findByRole('button', { name: 'Tạo dự báo' }));
    expect(await screen.findByText('Dự báo đang được tạo')).toBeVisible();
    expect(getForecast).toHaveBeenCalledTimes(1);

    const check = screen.getByRole('button', { name: 'Kiểm tra lại' });
    fireEvent.click(check);
    expect(await screen.findByText('Đang kiểm tra dự báo')).toBeVisible();
    expect(
        screen.queryByRole('button', { name: 'Tạo dự báo' }),
    ).not.toBeInTheDocument();
    expect(check).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(check);
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(createForecast).toHaveBeenCalledTimes(1);

    await act(async () => finishCheck(ready(cutoff)));
    expect(await screen.findByText('Ridge Regression')).toBeVisible();
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(createForecast).toHaveBeenCalledTimes(1);
});

// Nếu POST đã ghi nhưng mất phản hồi, thao tác thử lại đọc kết quả cũ bằng GET và không gửi thêm POST.
it('recovers an existing snapshot when the create response is lost', async () => {
    const cutoff = getVietnamForecastDate();
    getForecast
        .mockResolvedValueOnce(notGenerated(cutoff))
        .mockResolvedValueOnce(ready(cutoff));
    createForecast.mockRejectedValue(
        new AxiosError('Forecast response timed out', 'ECONNABORTED'),
    );
    render(screenFixture());

    fireEvent.click(await screen.findByRole('button', { name: 'Tạo dự báo' }));
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByText('Chưa tạo được dự báo')).toBeVisible();
    fireEvent.click(retry);

    expect(await screen.findByText('Ridge Regression')).toBeVisible();
    expect(screen.getByText(/47\.811\.338,51/)).toBeVisible();
    expect(getForecast).toHaveBeenCalledTimes(2);
    expect(createForecast).toHaveBeenCalledTimes(1);
});

// Quyền chỉ đọc vẫn thấy Forecast nhưng không có nút tạo trong trạng thái chưa tạo.
it('keeps a read-only shop on the GET flow', async () => {
    getForecast.mockResolvedValue(notGenerated(getVietnamForecastDate()));
    render(screenFixture(false));

    expect(await screen.findByText('Chưa có dự báo hôm nay')).toBeVisible();
    expect(
        screen.queryByRole('button', { name: 'Tạo dự báo' }),
    ).not.toBeInTheDocument();
    expect(createForecast).not.toHaveBeenCalled();
});

// Trạng thái thiếu dữ liệu giữ riêng từ backend để seller biết thiếu ngày hay thiếu doanh thu.
it.each([
    ['HISTORY_TOO_SHORT', 32, 'Chưa đủ lịch sử'],
    ['NO_RECENT_REVENUE', 180, 'Chưa có doanh thu trong 28 ngày gần nhất'],
] as const)(
    'shows the reason for an insufficient snapshot %s',
    async (reason, historyDays, label) => {
        const cutoff = getVietnamForecastDate();
        getForecast.mockResolvedValue({
            ...notGenerated(cutoff),
            status: 'insufficient_history',
            generatedAt: cutoff + 'T01:00:00Z',
            reason,
            historyDays,
        });
        render(screenFixture());

        expect(await screen.findByText(label)).toBeVisible();
        expect(
            screen.queryByRole('button', { name: 'Tạo dự báo' }),
        ).not.toBeInTheDocument();
    },
);

// Lỗi quyền giữ riêng với lỗi tạm thời và không tự retry cùng quyền đã bị từ chối.
it('does not retry forbidden reads', async () => {
    getForecast.mockRejectedValue(forecastError(403));
    render(screenFixture());

    expect(await screen.findByText('Chưa tải được dự báo')).toBeVisible();
    expect(
        screen.queryByRole('button', { name: 'Thử lại' }),
    ).not.toBeInTheDocument();
    await act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
    });
    await waitFor(() => expect(getForecast).toHaveBeenCalledTimes(1));
});
