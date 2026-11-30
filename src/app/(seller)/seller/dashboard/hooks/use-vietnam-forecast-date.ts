// Đồng bộ khóa ngày Việt Nam cho thẻ Forecast, kể cả khi tab bị trình duyệt cho ngủ.

'use client';

import { useSyncExternalStore } from 'react';
import {
    getDelayToVietnamMidnight,
    getVietnamForecastDate,
} from '../utils/seller-revenue-forecast.utils';

// Tính lại ngày khi tới nửa đêm hoặc khi tab được mở lại. Dọn đồng hồ khi dashboard rời DOM.
function subscribeVietnamDay(onChange: () => void): () => void {
    let timer: ReturnType<typeof setTimeout>;

    // Lập lại giờ hẹn theo đồng hồ hiện tại nếu thiết bị vừa thức dậy sau mốc hẹn cũ.
    function synchronizeDay(): void {
        clearTimeout(timer);
        timer = setTimeout(synchronizeDay, getDelayToVietnamMidnight());
        onChange();
    }

    timer = setTimeout(synchronizeDay, getDelayToVietnamMidnight());
    window.addEventListener('focus', synchronizeDay);
    document.addEventListener('visibilitychange', synchronizeDay);

    return () => {
        clearTimeout(timer);
        window.removeEventListener('focus', synchronizeDay);
        document.removeEventListener('visibilitychange', synchronizeDay);
    };
}

// Đợi hydrate để client tự dùng đồng hồ hiện tại. Server không tạo query key theo ngày có thể đã cũ.
function getServerForecastDate(): null {
    return null;
}

// Trả đúng một khóa ngày, React chỉ render lại khi chuỗi ngày thay đổi.
export function useVietnamForecastDate(): string | null {
    return useSyncExternalStore(
        subscribeVietnamDay,
        getVietnamForecastDate,
        getServerForecastDate,
    );
}
