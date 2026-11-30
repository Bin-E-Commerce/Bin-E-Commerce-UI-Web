// Quản lý GET và POST riêng của Forecast, không phụ thuộc range hay cache overview của Dashboard.

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useEffect, useRef } from 'react';
import {
    createSellerRevenueForecast,
    getSellerRevenueForecast,
} from '@/services/seller/api/seller-revenue-forecast.api';
import { useAppSelector } from '@/store/hooks';
import type {
    CreateSellerForecastInput,
    SellerForecastQueryKey,
} from '../types/forecast/seller-revenue-forecast.types';
import {
    getVietnamForecastDate,
    isForecastAccessError,
} from '../utils/seller-revenue-forecast.utils';
import { useVietnamForecastDate } from './use-vietnam-forecast-date';

// Trả mã lỗi khi Gateway từ chối hoặc lease đang bận, các lỗi transport còn lại dùng trạng thái chung.
function getHttpStatus(error: unknown): number | undefined {
    return axios.isAxiosError(error) ? error.response?.status : undefined;
}

// Cách ly cache theo người, phiên và ngày. Tắt tính năng thì chặn cả GET tự động và các thao tác thủ công.
// POST chỉ chạy khi người bán kích hoạt. Khóa đồng bộ ngăn nhiều lần bấm trong cùng một lần render.
// Sau khi ghi, hủy GET cũ trước khi cập nhật cache để phản hồi not_generated đến trễ không ghi đè snapshot.
export function useSellerRevenueForecast(enabled = true) {
    const userId = useAppSelector((state) =>
        state.auth.initialized && state.auth.accessToken
            ? (state.auth.user?.id ?? null)
            : null,
    );
    const sessionId = useAppSelector((state) => state.auth.sessionId);
    const cutoffDate = useVietnamForecastDate();
    const queryClient = useQueryClient();
    const activePost = useRef<AbortController | null>(null);
    const activeCheck = useRef<symbol | null>(null);
    const queryKey: SellerForecastQueryKey = [
        'seller-revenue-forecast',
        userId,
        sessionId,
        cutoffDate,
    ];

    const query = useQuery({
        queryKey,
        enabled: Boolean(enabled && userId && cutoffDate),
        // Ưu tiên scope từ query key đang thực thi. Việc đổi key rồi hủy signal không thể đổi tenant của request cũ.
        queryFn: async ({
            queryKey: [, expectedUser, expectedSession, expectedDay],
            signal,
        }) => {
            if (!expectedUser || !expectedDay)
                throw new Error('Missing forecast request scope.');
            const result = await getSellerRevenueForecast(
                { userId: expectedUser, sessionId: expectedSession },
                signal,
            );
            if (result.cutoffDate !== expectedDay)
                throw new Error('Forecast cutoff changed.');
            return result;
        },
        staleTime: 30_000,
        retry: false,
        // Chỉ làm mới cùng ngày khi lỗi có thể phục hồi. Ngày mới vẫn có query key riêng.
        refetchOnWindowFocus: ({ state }) =>
            !isForecastAccessError(getHttpStatus(state.error)),
        refetchOnReconnect: ({ state }) =>
            !isForecastAccessError(getHttpStatus(state.error)),
    });

    const mutation = useMutation({
        // Không xếp hàng một lệnh tạo khi offline rồi tự gửi trong phiên khác lúc có mạng.
        networkMode: 'always',
        retry: false,
        mutationFn: async ({
            cutoffDate: expectedDay,
            controller,
            scope,
        }: CreateSellerForecastInput) => {
            const result = await createSellerRevenueForecast(
                scope,
                controller.signal,
            );
            if (result.cutoffDate !== expectedDay)
                throw new Error('Forecast cutoff changed.');
            return result;
        },
        onSuccess: async (
            snapshot,
            { queryKey: writtenKey, controller, cutoffDate: expectedDay },
        ) => {
            if (controller.signal.aborted) return;
            await queryClient.cancelQueries({
                queryKey: writtenKey,
                exact: true,
            });
            if (
                !controller.signal.aborted &&
                expectedDay === getVietnamForecastDate()
            ) {
                queryClient.setQueryData(writtenKey, snapshot);
            }
        },
        onSettled: (_data, _error, { controller }) => {
            if (activePost.current === controller) activePost.current = null;
        },
    });

    // Abort lệnh cũ và bỏ quyền reset mutation khi scope thay đổi. React Query tự hủy GET theo key.
    useEffect(
        () => () => {
            activePost.current?.abort();
            activePost.current = null;
            activeCheck.current = null;
        },
        [enabled, userId, sessionId, cutoffDate],
    );

    const mutationKey = mutation.variables?.queryKey;
    const sameMutationScope =
        mutationKey?.[1] === userId &&
        mutationKey?.[2] === sessionId &&
        mutationKey?.[3] === cutoffDate;
    const snapshot =
        enabled && userId && query.data?.cutoffDate === cutoffDate
            ? query.data
            : undefined;

    // Không gửi POST thứ hai khi đang tạo hoặc khi GET chưa xác nhận cache cũ vẫn đúng.
    function createForecast(): void {
        if (
            !enabled ||
            !userId ||
            !cutoffDate ||
            snapshot?.status !== 'not_generated' ||
            activePost.current ||
            activeCheck.current ||
            queryClient.isFetching({ queryKey, exact: true }) ||
            getVietnamForecastDate() !== cutoffDate
        ) {
            return;
        }

        const controller = new AbortController();
        activePost.current = controller;
        mutation.mutate({
            queryKey,
            cutoffDate,
            controller,
            scope: { userId, sessionId },
        });
    }

    // Giữ lỗi tạo trong lúc kiểm tra để cache not_generated cũ không mở lại nút Tạo.
    // Chỉ GET thành công trong cùng scope mới được reset lỗi POST. Đổi scope đã bỏ marker cũ.
    async function refreshForecast(): Promise<void> {
        if (
            !enabled ||
            !userId ||
            !cutoffDate ||
            activePost.current ||
            activeCheck.current
        )
            return;

        const check = Symbol();
        activeCheck.current = check;
        try {
            const result = await query.refetch({ cancelRefetch: false });
            if (activeCheck.current === check && result.isSuccess)
                mutation.reset();
        } finally {
            if (activeCheck.current === check) activeCheck.current = null;
        }
    }

    return {
        snapshot,
        isLoading: !snapshot && query.isPending,
        isRefreshing: query.isFetching,
        hasReadError: query.isError,
        readStatus: getHttpStatus(query.error),
        isCreating: Boolean(sameMutationScope && mutation.isPending),
        hasCreateError: Boolean(sameMutationScope && mutation.isError),
        createStatus: sameMutationScope
            ? getHttpStatus(mutation.error)
            : undefined,
        createForecast,
        refreshForecast,
    };
}
