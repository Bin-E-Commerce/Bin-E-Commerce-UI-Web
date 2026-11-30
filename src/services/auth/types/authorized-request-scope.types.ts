// Phiên được yêu cầu khi gọi API cần ngăn request cũ đi theo access token của tài khoản mới.

import type { AxiosRequestConfig } from 'axios';
import type { AppStore } from '@/store';

export interface AuthorizedRequestScope {
    userId: string;
    sessionId: string | null;
}

export type ScopedAxiosRequestConfig = AxiosRequestConfig & {
    authScope: AuthorizedRequestScope;
};

export interface AuthSessionSnapshot {
    store: AppStore | null;
    userId: string | null;
    sessionId: string | null;
    accessToken: string | null;
    initialized: boolean;
}

export interface PendingAuthRefresh {
    session: AuthSessionSnapshot;
    promise: Promise<string | null>;
}
