// Hiển thị trạng thái chờ tìm ảnh trong vùng kết quả; tiến độ phản ánh request đang chờ.
import { ScanSearch } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import styles from './image-search-results-loading.module.css';

// Đặt thông báo ngay sau ảnh để người dùng thấy trạng thái chờ trước cụm bộ lọc trên màn hình nhỏ.
export function ImageSearchLoadingStatus() {
    return (
        <div
            role="status"
            className="mt-5 flex min-h-28 items-center gap-4 rounded-2xl border border-neutral-200 bg-linear-to-br from-white to-neutral-100/80 px-4 py-4 shadow-sm sm:gap-5 sm:px-6"
        >
            <div
                aria-hidden="true"
                className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-800 shadow-sm"
            >
                <ScanSearch className="size-8" />
                <span
                    className={`${styles.scanLine} absolute inset-x-2 top-2 h-px bg-neutral-700/80`}
                />
            </div>
            <div className="min-w-0">
                <p className="text-base font-semibold tracking-tight text-neutral-950">
                    Đang đối chiếu hình ảnh…
                </p>
                <p className="mt-1 text-sm leading-relaxed text-neutral-600">
                    Đang so ảnh bạn chọn với danh mục sản phẩm.
                </p>
            </div>
        </div>
    );
}

// Giữ chỗ cho lưới sản phẩm bằng khung trang trí để trình đọc màn hình không đọc thẻ giả.
export function ImageSearchResultsSkeleton() {
    return (
        <div
            aria-hidden="true"
            className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
        >
            {[0, 1, 2, 3].map((index) => (
                <div
                    key={index}
                    className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3"
                >
                    <Skeleton className="aspect-square w-full rounded-lg bg-neutral-100 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-4/5 bg-neutral-100 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-2/5 bg-neutral-100 motion-reduce:animate-none" />
                </div>
            ))}
        </div>
    );
}
