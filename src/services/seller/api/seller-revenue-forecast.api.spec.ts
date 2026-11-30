// Kiểm tra api Forecast không gửi hoặc trả về dữ liệu cho scope đã đổi. Adapter giả giữ toàn bộ HTTP cục bộ.

import { AxiosError } from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { authService } from '@/services/auth';
import type { AppStore, RootState } from '@/store';
import { clearAuth, setAuth } from '@/store/slices/authSlice';
import authorizedAxios, { setAppStore } from '@/utils/authorizedAxios';
import { getSellerRevenueForecast } from './seller-revenue-forecast.api';

jest.mock('@/services/auth', () => ({ authService: { refresh: jest.fn() } }));

const initialAdapter = authorizedAxios.defaults.adapter;
const scope = { userId: 'owner-a', sessionId: 'session-a' };
const mockRefresh = jest.mocked(authService.refresh);
let auth: RootState['auth'];

// Mô phỏng reducer tại biên store để phát hiện cả ghi đè phiên lẫn logout đến muộn.
const mockDispatch = jest.fn((action: unknown) => {
    if (setAuth.match(action)) {
        auth = {
            initialized: true,
            accessToken: action.payload.accessToken,
            sessionId: action.payload.sessionId ?? auth.sessionId,
            user: action.payload.user ?? auth.user,
        };
    } else if (clearAuth.match(action)) {
        auth = { ...auth, accessToken: null, sessionId: null, user: null };
    }
    return action;
});

// Store giả phản ánh tức thời thao tác đổi tài khoản để kiểm tra ngay tại interceptor.
beforeEach(() => {
    auth = {
        initialized: true,
        accessToken: 'token-a',
        sessionId: scope.sessionId,
        user: { id: scope.userId } as RootState['auth']['user'],
    };
    mockDispatch.mockClear();
    mockRefresh.mockReset();
    setAppStore({
        getState: () => ({ auth }),
        dispatch: mockDispatch,
    } as unknown as AppStore);
});

// Adapter riêng trong suite, khôi phục hành vi HTTP mặc định sau mỗi ca.
afterEach(() => {
    authorizedAxios.defaults.adapter = initialAdapter;
});

// Đổi người dùng ngay lúc I/O đang chờ, không cần dựa vào đồng hồ hoặc network.
function switchAccount(): void {
    auth = {
        ...auth,
        sessionId: 'session-b',
        accessToken: 'token-b',
        user: { id: 'owner-b' } as RootState['auth']['user'],
    };
}

// Giữ phản hồi refresh để kiểm soát thứ tự 401, đổi phiên rồi kết thúc refresh.
function deferred<T>() {
    let resolve: (value: T) => void = () => undefined;
    let reject: (reason: Error) => void = () => undefined;
    const promise = new Promise<T>((complete, fail) => {
        resolve = complete;
        reject = fail;
    });
    return { promise, resolve, reject };
}

// Auth Service xoay cả access token và session ID, vẫn trả cùng người dùng đã yêu cầu refresh.
function refreshed(
    userId: string,
    sessionId: string,
    accessToken: string,
): Awaited<ReturnType<typeof authService.refresh>> {
    return {
        data: {
            accessToken,
            sessionId,
            expiresIn: 900,
            user: { id: userId } as NonNullable<RootState['auth']['user']>,
        },
        message: 'OK',
        statusCode: 200,
    };
}

// Gắn config request thật của Axios để interceptor đọc được token và scope của phản hồi 401.
function unauthorized(config: InternalAxiosRequestConfig): never {
    throw new AxiosError('fixture 401', 'ERR_BAD_REQUEST', config, undefined, {
        config,
        status: 401,
        statusText: 'Unauthorized',
        data: {},
        headers: {},
    });
}

// Không chạy request với token phiên mới khi React hoặc React Query vẫn đang hủy phiên cũ.
it('rejects an outdated scope before the request reaches the adapter', async () => {
    const mockAdapter = jest.fn();
    authorizedAxios.defaults.adapter = mockAdapter;
    auth = { ...auth, sessionId: 'session-new' };

    await expect(
        getSellerRevenueForecast(scope, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'ERR_CANCELED' });

    expect(mockAdapter).not.toHaveBeenCalled();
});

// Phản hồi đi đúng phiên ban đầu nhưng về sau khi đổi người dùng phải bị loại trước khi parse/cache.
it('rejects a successful response after switching accounts', async () => {
    let finish: (response: AxiosResponse) => void = () => undefined;
    let signalAdapter: (config: InternalAxiosRequestConfig) => void = () =>
        undefined;
    const seen = new Promise<InternalAxiosRequestConfig>((resolve) => {
        signalAdapter = resolve;
    });
    authorizedAxios.defaults.adapter = (config) => {
        signalAdapter(config);
        return new Promise((resolve) => {
            finish = resolve;
        });
    };
    const pending = getSellerRevenueForecast(
        scope,
        new AbortController().signal,
    );

    const config = await seen;
    expect(config.headers.Authorization).toBe('Bearer token-a');
    switchAccount();
    finish({ config, status: 200, data: {}, headers: {}, statusText: 'OK' });

    await expect(pending).rejects.toMatchObject({ code: 'ERR_CANCELED' });
});

// Refresh A về sau khi chuyển sang B và hủy request cũ. Cả thành công lẫn thất bại đều không được cập nhật B.
it.each(['success', 'failure'] as const)(
    'keeps the new account after a delayed refresh %s',
    async (outcome) => {
        const started = deferred<void>();
        const response =
            deferred<Awaited<ReturnType<typeof authService.refresh>>>();
        mockRefresh.mockImplementation(() => {
            started.resolve(undefined);
            return response.promise;
        });
        const mockAdapter = jest.fn(
            async (config: InternalAxiosRequestConfig) => unauthorized(config),
        );
        authorizedAxios.defaults.adapter = mockAdapter;
        const controller = new AbortController();
        const pending = getSellerRevenueForecast(scope, controller.signal);
        const canceled = expect(pending).rejects.toMatchObject({
            code: 'ERR_CANCELED',
        });

        await started.promise;
        switchAccount();
        controller.abort();
        if (outcome === 'success')
            response.resolve(refreshed('owner-a', 'rotated-a', 'token-new-a'));
        else response.reject(new Error('refresh rejected'));
        await canceled;

        expect(auth).toMatchObject({
            sessionId: 'session-b',
            accessToken: 'token-b',
            user: { id: 'owner-b' },
        });
        expect(mockDispatch).not.toHaveBeenCalled();
        expect(mockAdapter).toHaveBeenCalledTimes(1);
    },
);

// Request bình thường vẫn retry bằng token đã xoay cho cùng người dùng khi phiên chưa bị thay thế.
it('retries an ordinary request after valid session rotation', async () => {
    mockRefresh.mockResolvedValue(
        refreshed('owner-a', 'rotated-a', 'token-new-a'),
    );
    const mockAdapter = jest.fn(async (config: InternalAxiosRequestConfig) => {
        if (config.headers.Authorization === 'Bearer token-a')
            unauthorized(config);
        return {
            config,
            status: 200,
            data: { ok: true },
            headers: {},
            statusText: 'OK',
        };
    });
    authorizedAxios.defaults.adapter = mockAdapter;

    const response = await authorizedAxios.get('/fixture-authenticated');

    expect(response.data).toEqual({ ok: true });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockAdapter).toHaveBeenCalledTimes(2);
    expect(mockAdapter.mock.calls[1]?.[0].headers.Authorization).toBe(
        'Bearer token-new-a',
    );
    expect(auth).toMatchObject({
        sessionId: 'rotated-a',
        accessToken: 'token-new-a',
    });
});

// Refresh B không dùng chung phản hồi A đã gửi trước đó. Chờ A giải phóng vòng xoay rồi bắt đầu một lần cho B.
it('waits for a retired refresh before refreshing the new session', async () => {
    const started = deferred<void>();
    const oldResponse =
        deferred<Awaited<ReturnType<typeof authService.refresh>>>();
    mockRefresh
        .mockImplementationOnce(() => {
            started.resolve(undefined);
            return oldResponse.promise;
        })
        .mockResolvedValueOnce(
            refreshed('owner-b', 'rotated-b', 'token-new-b'),
        );
    authorizedAxios.defaults.adapter = async (config) => unauthorized(config);
    const old = getSellerRevenueForecast(scope, new AbortController().signal);
    const oldCanceled = expect(old).rejects.toMatchObject({
        code: 'ERR_CANCELED',
    });
    await started.promise;
    switchAccount();
    const current = getSellerRevenueForecast(
        { userId: 'owner-b', sessionId: 'session-b' },
        new AbortController().signal,
    );
    const currentCanceled = expect(current).rejects.toMatchObject({
        code: 'ERR_CANCELED',
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
    oldResponse.resolve(refreshed('owner-a', 'rotated-a', 'token-new-a'));

    await oldCanceled;
    // Session ID của B được xoay, query mới sẽ đọc lại dưới khóa cache của phiên mới.
    await currentCanceled;
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(auth).toMatchObject({
        sessionId: 'rotated-b',
        user: { id: 'owner-b' },
    });
});
