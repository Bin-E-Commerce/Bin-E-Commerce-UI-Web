// File này sở hữu transport có xác thực cho Axios và Fetch trong trình duyệt.
// Nó đồng bộ access token với Redux, refresh một lần khi gặp 401 và giữ nguyên
// quy tắc không retry request guest hoặc request mang token của phiên cũ.
import axios, { AxiosError, CanceledError } from 'axios';
import type { InternalAxiosRequestConfig } from 'axios';
import type { AppStore } from '@/store';
import type {
    AuthorizedRequestScope,
    AuthSessionSnapshot,
    PendingAuthRefresh,
} from '@/services/auth/types/authorized-request-scope.types';
import {
    API_BASE_URL,
    API_REQUEST_HEADERS,
    API_VERSION,
} from '@/config/api.config';
import { clearAuth, setAuth, syncAuthViewer } from '@/store/slices/authSlice';
import {
    completeAxiosRequest,
    trackAxiosRequest,
} from '@/common/infrastructure-status/monitor/infrastructure-status.monitor';

// Mở rộng interface InternalAxiosRequestConfig để thêm thuộc tính _retry,
interface CustomAxiosRequestConfig extends InternalAxiosRequestConfig {
    _retry?: boolean; // Dùng để đánh dấu rằng request đã được thử lại sau khi refresh token, tránh việc lặp vô hạn nếu refresh token cũng bị lỗi hoặc không hợp lệ
    authScope?: AuthorizedRequestScope;
}

// Biến toàn cục để lưu trữ reference đến Redux store,
// cho phép chúng ta truy cập state và dispatch actions từ interceptor của axios
let appStore: AppStore | null = null;

// Chụp danh tính và token trước I/O để nhận diện cả đổi tài khoản, logout và đổi token trong cùng tab.
function captureAuthSession(): AuthSessionSnapshot {
    const auth = appStore?.getState().auth;
    return {
        store: appStore,
        userId: auth?.user?.id ?? null,
        sessionId: auth?.sessionId ?? null,
        accessToken: auth?.accessToken ?? null,
        initialized: auth?.initialized ?? false,
    };
}

// So các giá trị xác thực thay vì cả object user để cập nhật hồ sơ không làm hủy refresh hợp lệ.
function isSameAuthSession(
    expected: AuthSessionSnapshot,
    current = captureAuthSession(),
): boolean {
    return (
        expected.store === current.store &&
        expected.initialized === current.initialized &&
        expected.userId === current.userId &&
        expected.sessionId === current.sessionId &&
        expected.accessToken === current.accessToken
    );
}

// Refresh hợp lệ có thể xoay session ID. Token trả về chỉ được dùng lại khi còn là token hiện tại của store.
function isRefreshedTokenCurrent(
    session: AuthSessionSnapshot,
    accessToken: string,
): boolean {
    return (
        session.store === appStore &&
        (!session.store ||
            session.store.getState().auth.accessToken === accessToken)
    );
}

// Với request có scope tường minh, hủy khi token thuộc người hoặc phiên đã thay đổi.
// Kiểm tra cả trước gửi và sau phản hồi để retry không chạy dưới danh tính khác.
function assertCurrentRequestScope(
    config: CustomAxiosRequestConfig | undefined,
): void {
    const scope = config?.authScope;
    if (!scope) return;

    const auth = appStore?.getState().auth;
    if (
        !auth?.initialized ||
        !auth.accessToken ||
        auth.user?.id !== scope.userId ||
        auth.sessionId !== scope.sessionId
    ) {
        throw new CanceledError();
    }
}

// Gắn store của provider đang chạy để interceptor và giao diện dùng cùng phiên.
export const setAppStore = (store: AppStore) => {
    appStore = store;
};

// Tạo instance axios với cấu hình cơ bản, bao gồm baseURL và withCredentials để gửi cookie
const authorizedAxios = axios.create({
    baseURL: API_BASE_URL,
    timeout: 1000 * 60 * 10,
    withCredentials: true, // Để gửi httpOnly refresh_token cookie tự động
    headers: {
        ...API_REQUEST_HEADERS,
        // Gửi header này để api-gateway's CsrfGuard chấp nhận state-changing request.
        'X-Requested-With': 'XMLHttpRequest',
    },
});

let refreshTokenPromise: Promise<string | null> | null = null;
let pendingForecastRefresh: PendingAuthRefresh | null = null;
let accessProfileSyncPromise: Promise<void> | null = null;

// Transport hiện tại tiếp tục chia sẻ một lượt refresh cho các request thường và Fetch của Copilot.
export function refreshAccessToken(): Promise<string | null> {
    if (!refreshTokenPromise) {
        refreshTokenPromise = import('@/services/auth')
            .then(({ authService }) => authService.refresh())
            .then((response) => {
                const accessToken = response?.data?.accessToken;
                if (!accessToken) return null;

                appStore?.dispatch(
                    setAuth({
                        accessToken,
                        sessionId: response.data.sessionId,
                        user: response.data.user,
                    }),
                );
                return accessToken;
            })
            .catch(() => null)
            .finally(() => {
                refreshTokenPromise = null;
            });
    }

    return refreshTokenPromise;
}

// Các request cùng phiên chia sẻ refresh. Phiên mới đợi vòng xoay cookie cũ kết thúc rồi tự refresh nếu còn cần.
// Xác nhận phiên lúc gửi và lúc nhận kết quả để refresh cũ không ghi đè Redux của người vừa đăng nhập.
// Session ID mới vẫn hợp lệ khi Auth Service xoay token cho đúng người dùng.
function refreshForecastAccessToken(): Promise<string | null> {
    const session = captureAuthSession();
    if (pendingForecastRefresh) {
        if (isSameAuthSession(pendingForecastRefresh.session, session)) {
            return pendingForecastRefresh.promise;
        }
        // Auth API gộp refresh đang chạy trong tab. Đợi xong để request phiên mới không dùng nhầm kết quả cũ.
        return pendingForecastRefresh.promise.then(() =>
            isSameAuthSession(session) ? refreshForecastAccessToken() : null,
        );
    }

    const promise = import('@/services/auth')
        .then(({ authService }) =>
            isSameAuthSession(session) ? authService.refresh() : null,
        )
        .then((response) => {
            const data = response?.data;
            // Cookie ở tab khác có thể đã đổi. Response phải thuộc người đã bắt đầu refresh nếu danh tính đã có.
            if (
                !data?.accessToken ||
                !isSameAuthSession(session) ||
                (session.userId !== null && data.user.id !== session.userId)
            ) {
                return null;
            }
            session.store?.dispatch(
                setAuth({
                    accessToken: data.accessToken,
                    sessionId: data.sessionId,
                    user: data.user,
                }),
            );
            return data.accessToken;
        })
        .catch(() => null)
        .finally(() => {
            pendingForecastRefresh = null;
        });
    pendingForecastRefresh = { session, promise };
    return promise;
}

// Gọi Fetch bằng token đang mới nhất; nếu gặp 401, thử token vừa được request khác cập nhật hoặc refresh cookie đúng một lần.
// Trả nguyên Response cuối cùng để mỗi caller tự phân tích lỗi/JSON/SSE theo hợp đồng riêng của endpoint.
export async function authorizedFetch(
    input: RequestInfo | URL,
    init: RequestInit = {},
    fallbackAccessToken?: string | null,
): Promise<Response> {
    const send = (accessToken: string) => {
        const headers = new Headers(init.headers);
        // Bỏ qua trang cảnh báo ngrok để fetch nhận JSON API thay vì HTML trung gian.
        for (const [name, value] of Object.entries(API_REQUEST_HEADERS)) {
            headers.set(name, value);
        }
        headers.set('Authorization', `Bearer ${accessToken}`);
        headers.set('X-Requested-With', 'XMLHttpRequest');

        return fetch(input, {
            ...init,
            credentials: init.credentials ?? 'include',
            headers,
        });
    };

    const accessToken =
        appStore?.getState().auth.accessToken ?? fallbackAccessToken;
    if (!accessToken) {
        return fetch(input, {
            ...init,
            credentials: init.credentials ?? 'include',
        });
    }

    const response = await send(accessToken);
    if (response.status !== 401 || init.signal?.aborted) return response;

    // Nếu một request khác đã refresh xong, retry token mới luôn thay vì rotate refresh cookie thêm lần nữa.
    const latestAccessToken = appStore?.getState().auth.accessToken;
    if (latestAccessToken && latestAccessToken !== accessToken) {
        return send(latestAccessToken);
    }

    const refreshedAccessToken = await refreshAccessToken();
    if (!refreshedAccessToken) {
        appStore?.dispatch(clearAuth());
        return response;
    }

    return send(refreshedAccessToken);
}

// Đồng bộ accessProfile tối đa một lần khi nhiều request cùng nhận 403.
// Request bị từ chối vẫn giữ nguyên 403; dữ liệu mới chỉ giúp layout chuyển user sang màn hình deny ngay sau đó.
function synchronizeAccessProfileAfterForbidden(): void {
    if (!appStore || accessProfileSyncPromise) return;

    accessProfileSyncPromise = appStore
        .dispatch(syncAuthViewer())
        .unwrap()
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => {
            accessProfileSyncPromise = null;
        });
}

// Request interceptor — attach access token vào header Authorization của mỗi request
// nếu token tồn tại trong Redux store
authorizedAxios.interceptors.request.use(
    (config) => {
        assertCurrentRequestScope(config);
        const token = appStore?.getState().auth.accessToken;
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        // Gửi sessionId hiện tại để backend/gateway nhận diện request thuộc phiên nào.
        const sessionId = appStore?.getState().auth.sessionId;
        // Giữ session header tường minh của recommendation để guest session trước login không bị auth session ghi đè khi merge.
        if (sessionId && !config.headers['X-Session-Id']) {
            config.headers['X-Session-Id'] = sessionId;
        }

        trackAxiosRequest(config);
        return config;
    },
    (error) => Promise.reject(error),
);

// Response interceptor — xử lý lỗi 401 Unauthorized, tự động gọi refresh token và retry request nếu cần thiết
authorizedAxios.interceptors.response.use(
    (response) => {
        completeAxiosRequest(response.config);
        assertCurrentRequestScope(response.config);
        return response;
    },
    async (error: AxiosError) => {
        completeAxiosRequest(error.config, error);
        // Kiểm tra nếu lỗi là 401 Unauthorized và request chưa được thử lại trước đó
        const originalRequest = error.config as CustomAxiosRequestConfig;
        assertCurrentRequestScope(originalRequest);
        // Forecast đã rời phạm vi đang tải thì không kích hoạt refresh từ một phản hồi 401 đến muộn.
        if (originalRequest?.authScope && originalRequest.signal?.aborted) {
            return Promise.reject(error);
        }

        // Chỉ xử lý request 401 có token; request guest hoặc request thuộc phiên cũ không được phép xóa phiên hiện tại.
        if (error.response?.status === 401 && originalRequest) {
            const currentAccessToken = appStore?.getState().auth.accessToken;
            const authorizationHeader =
                originalRequest.headers?.Authorization ??
                originalRequest.headers?.authorization;
            const requestAccessToken =
                typeof authorizationHeader === 'string'
                    ? authorizationHeader.replace(/^Bearer\s+/i, '')
                    : undefined;

            if (!currentAccessToken || !requestAccessToken) {
                return Promise.reject(error);
            }

            // Các endpoint xác thực đặc biệt không được refresh đệ quy; chỉ xóa state nếu logout bị từ chối.
            if (
                originalRequest.url?.includes(`${API_VERSION}/auth/refresh`) ||
                originalRequest.url?.includes(`${API_VERSION}/auth/logout`)
            ) {
                appStore?.dispatch(clearAuth());
                return Promise.reject(error);
            }

            // Một request đã retry mà vẫn 401 là lỗi xác thực cuối cùng; dừng tại đây để không tạo vòng lặp.
            if (originalRequest._retry) {
                if (requestAccessToken === currentAccessToken) {
                    appStore?.dispatch(clearAuth());
                }
                return Promise.reject(error);
            }

            originalRequest._retry = true;

            // Nếu request cũ tới trễ sau khi một request khác đã refresh, dùng token mới hiện tại để retry.
            if (requestAccessToken !== currentAccessToken) {
                originalRequest.headers.Authorization = `Bearer ${currentAccessToken}`;
                return authorizedAxios(originalRequest);
            }

            // Chỉ Forecast gắn scope và cần giữ danh tính ổn định trong lúc chờ refresh.
            if (originalRequest.authScope) {
                const session = captureAuthSession();
                const refreshedAccessToken = await refreshForecastAccessToken();
                assertCurrentRequestScope(originalRequest);
                if (originalRequest.signal?.aborted) throw new CanceledError();
                if (!refreshedAccessToken) {
                    if (isSameAuthSession(session))
                        session.store?.dispatch(clearAuth());
                    return Promise.reject(error);
                }
                if (!isRefreshedTokenCurrent(session, refreshedAccessToken))
                    throw new CanceledError();
                originalRequest.headers.Authorization = `Bearer ${refreshedAccessToken}`;
                return authorizedAxios(originalRequest);
            }

            const refreshedAccessToken = await refreshAccessToken();
            if (!refreshedAccessToken) {
                appStore?.dispatch(clearAuth());
                return Promise.reject(error);
            }

            originalRequest.headers.Authorization = `Bearer ${refreshedAccessToken}`;
            return authorizedAxios(originalRequest);
        }

        if (
            error.response?.status === 403 &&
            originalRequest &&
            !originalRequest.url?.includes(`${API_VERSION}/auth/me`)
        ) {
            // Permission có thể vừa bị admin thu hồi ở phiên khác; lấy lại viewer để menu và route guard phản ánh ngay.
            synchronizeAccessProfileAfterForbidden();
        }

        return Promise.reject(error);
    },
);

export default authorizedAxios;
