// Trang catalog tìm kiếm: URL là nguồn filter, service hook tải đúng một trang và card giữ attribution storefront.
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    Crop,
    Filter,
    LoaderCircle,
    Search,
    SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { ProductCard } from '@/app/(public)/products/components/ProductCard';
import { useProductSearch } from '../hooks/useProductSearch';
import { useImageSearch } from '@/features/product-search/hooks/image-search/useImageSearch';
import { useImageSearchIntent } from '@/features/product-search/hooks/image-search/useImageSearchIntent';
import type {
    ImageSearchCrop,
    PendingImageSearch,
} from '../types/image-search.types';
import type {
    ProductSearchFilters,
    SearchScope,
} from '../types/product-search.types';
import {
    buildProductSearchHref,
    buildSearchScopeHref,
    readProductSearchFilters,
} from '../utils/search-url';
import { ProductSearchBox } from './ProductSearchBox';
import { ProductSearchSkeleton } from './ProductSearchSkeleton';
import { ShopSearchResults } from './shops/ShopSearchResults';
import { ImageSearchPanel } from './image-search/ImageSearchPanel';
import {
    ImageSearchLoadingStatus,
    ImageSearchResultsSkeleton,
} from './image-search/ImageSearchResultsLoading';

// Chuyển giá từ form thành số không âm; chuỗi trống hoặc input sai định dạng không tạo bộ lọc giả.
function parseOptionalPrice(
    value: FormDataEntryValue | null,
): number | undefined {
    if (value === null || value === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

const SEARCH_SORT_LABELS: Record<ProductSearchFilters['sort'], string> = {
    relevance: 'Liên quan nhất',
    newest: 'Mới nhất',
    sold_desc: 'Bán chạy',
    rating_desc: 'Đánh giá cao',
    price_asc: 'Giá thấp đến cao',
    price_desc: 'Giá cao đến thấp',
};

// Đồng bộ query/filter/page với URL và giữ phiên ảnh để đổi bộ lọc không cần gửi lại ảnh.
// Trong lúc nhận ảnh, đợi upload hoặc đợi dữ liệu phiên, chỉ hiện trạng thái tải.
// Sau khi có dữ liệu hoặc lỗi, trang chọn lại nguồn kết quả theo phiên và chế độ fallback.
export function ProductSearchPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [priceError, setPriceError] = useState<string | null>(null);
    const [cropDialogPreviewUrl, setCropDialogPreviewUrl] = useState<
        string | null
    >(null);
    const filters = useMemo(
        () => readProductSearchFilters(new URLSearchParams(searchParams)),
        [searchParams],
    );
    const searchScope: SearchScope =
        searchParams.get('type') === 'shops' ? 'shops' : 'products';
    const { pendingSearch, queueImageSearch, clearPendingSearch } =
        useImageSearchIntent();
    const imageSearch = useImageSearch(filters, searchScope === 'products');
    const selectImage = imageSearch.selectImage;
    const startImageSearch = imageSearch.startImageSearch;
    const currentProductHref =
        searchScope === 'products' ? buildProductSearchHref(filters, {}) : null;
    const consumedSearchesRef = useRef(new WeakSet<PendingImageSearch>());
    const isImageResultsMode = imageSearch.isImageSessionActive;
    // Intent từ trang chủ đã có trước khi effect gửi POST. Phiên mới cũng có một
    // khoảng ngắn chưa có dữ liệu sau POST, nên giữ cùng trạng thái tải qua cả hai chặng.
    const isImageSearchLoading =
        searchScope === 'products' &&
        (Boolean(pendingSearch) ||
            imageSearch.isSearching ||
            (isImageResultsMode &&
                imageSearch.sessionQuery.isPending &&
                !imageSearch.sessionQuery.data));
    const isImageSearchError =
        imageSearch.hasRequestError && !imageSearch.fallbackMode;
    const isImageSearchBlocked =
        isImageSearchError && !filters.query && !isImageSearchLoading;
    const searchQuery = useProductSearch(
        filters,
        searchScope === 'products' &&
            !isImageSearchLoading &&
            !isImageResultsMode &&
            !isImageSearchBlocked,
    );
    const catalog =
        searchScope !== 'products' || isImageSearchLoading
            ? undefined
            : isImageResultsMode
              ? imageSearch.sessionQuery.data
              : isImageSearchBlocked
                ? undefined
                : searchQuery.data;
    const isResultsFetching = isImageResultsMode
        ? imageSearch.sessionQuery.isFetching
        : searchQuery.isFetching;
    const isResultsError =
        !isImageSearchLoading &&
        (isImageResultsMode
            ? imageSearch.sessionQuery.isError
            : searchQuery.isError);
    const isResultsPlaceholderData = isImageResultsMode
        ? imageSearch.sessionQuery.isPlaceholderData
        : searchQuery.isPlaceholderData;
    const totalPages = catalog?.totalPages ?? 0;
    // Chỉ gợi ý khoanh lại khi phiên ảnh xác nhận tổng kết quả bằng 0.
    // Trang vượt phạm vi hoặc dữ liệu tạm trong lúc đổi bộ lọc không phải là ca tìm thất bại.
    const canCropEmptyImageSearch =
        isImageResultsMode &&
        !imageSearch.isSearching &&
        !isResultsPlaceholderData &&
        catalog?.total === 0 &&
        Boolean(imageSearch.previewUrl);
    const hasPriceOrRatingFilter = Boolean(
        filters.minPrice !== undefined ||
        filters.maxPrice !== undefined ||
        filters.minRating !== undefined ||
        filters.inStock,
    );

    // Chỉ gửi POST khi URL đích đã được áp dụng, kể cả khi trang catalog đã mount.
    // Ô tìm kiếm có thể chuyển cả ảnh gốc lẫn vùng đã cắt. Giữ ảnh gốc để chỉnh lại, ưu tiên gửi vùng đã xác nhận.
    // WeakSet ngăn effect phát lại cùng yêu cầu và tránh giữ File đã xóa trong ref của trang.
    useEffect(() => {
        if (
            !pendingSearch ||
            currentProductHref !== pendingSearch.href ||
            consumedSearchesRef.current.has(pendingSearch)
        ) {
            return;
        }

        consumedSearchesRef.current.add(pendingSearch);
        clearPendingSearch();
        const { file, crop } = pendingSearch;
        if (file && !selectImage(file, crop)) return;
        // Ảnh crop từ header đã có File và trạng thái chọn vùng, không chờ hook render lại.
        if (crop) startImageSearch(crop.file, true);
        else startImageSearch(file);
    }, [
        clearPendingSearch,
        currentProductHref,
        pendingSearch,
        selectImage,
        startImageSearch,
    ]);

    // Chỉ sửa URL khi dữ liệu thuộc đúng trang hiện tại; placeholder cũ không được kéo trang mới về sai số trang.
    useEffect(() => {
        if (
            searchScope !== 'products' ||
            !catalog ||
            isResultsPlaceholderData ||
            catalog.page !== filters.page
        ) {
            return;
        }

        const lastAvailablePage = Math.max(1, catalog.totalPages);
        if (filters.page > lastAvailablePage) {
            router.replace(
                buildProductSearchHref(filters, {
                    page: lastAvailablePage,
                }),
                { scroll: false },
            );
        }
    }, [catalog, filters, router, searchScope, isResultsPlaceholderData]);

    // Đổi bộ lọc về trang đầu và hủy yêu cầu chưa gửi nếu thao tác mới thay đích của nó.
    function updateFilters(patch: Partial<ProductSearchFilters>): void {
        const nextPatch =
            patch.page === undefined ? { ...patch, page: 1 } : patch;
        const href = buildProductSearchHref(filters, nextPatch);
        if (pendingSearch && pendingSearch.href !== href) clearPendingSearch();
        router.push(href, { scroll: false });
    }

    // Dùng query đang nhập khi đổi phạm vi và xóa session ảnh để token ảnh không lọt sang luồng tìm shop.
    function changeSearchScope(value: string, query: string): void {
        if (value !== 'products' && value !== 'shops') return;
        setPriceError(null);
        clearCurrentImageSearch();
        router.push(buildSearchScopeHref(query, value));
    }

    // Đưa ảnh gốc và vùng đã khoanh vào cùng yêu cầu, xếp theo độ liên quan từ trang đầu.
    function handleImageSearchStart(
        query: string,
        file: File,
        crop?: ImageSearchCrop,
    ): void {
        setPriceError(null);
        const href = buildProductSearchHref(
            { ...filters, query: query.trim() },
            { page: 1, sort: 'relevance' },
        );
        queueImageSearch({ href, file, crop });
        if (currentProductHref !== href) router.push(href, { scroll: false });
    }

    // Bật trạng thái chờ trước khi đổi URL và gửi ảnh sau khi URL đích đã được áp dụng.
    // Tại URL đúng, gửi ngay ảnh hoặc vùng cắt. Lượt chọn toàn ảnh truyền ảnh gốc vì state crop cập nhật sau lần render.
    function handleStartImageSearch(imageOverride?: File): void {
        if (pendingSearch) return;
        const href = buildProductSearchHref(filters, {
            page: 1,
            sort: 'relevance',
        });
        if (currentProductHref === href) {
            startImageSearch(imageOverride);
            return;
        }

        queueImageSearch({ href });
        router.replace(href, { scroll: false });
    }

    // Bỏ crop và tìm lại bằng ảnh gốc khi khách chủ động bấm. Giữ mô tả chữ và bộ lọc đang áp dụng.
    function searchWithOriginalImage(): void {
        const original = imageSearch.selectedImage;
        const previewUrl = imageSearch.previewUrl;
        if (
            isImageSearchLoading ||
            !original ||
            !previewUrl ||
            !imageSearch.hasImageCrop
        )
            return;
        if (imageSearch.cropImage(null, previewUrl))
            handleStartImageSearch(original);
    }

    // Chỉ hủy lượt chờ khi ảnh mới hợp lệ; ảnh lỗi vẫn giữ lựa chọn hợp lệ trước đó.
    function selectCurrentImage(file: File): void {
        if (selectImage(file) && pendingSearch) clearPendingSearch();
    }

    // Đổi vùng cắt đã xác nhận sẽ cần khách bấm tìm lại, dù URL cũ đang chuyển.
    function cropCurrentImage(
        crop: ImageSearchCrop | null,
        sourcePreviewUrl: string,
    ): boolean {
        const applied = imageSearch.cropImage(crop, sourcePreviewUrl);
        if (applied && pendingSearch) clearPendingSearch();
        return applied;
    }

    // Hủy cả yêu cầu chờ điều hướng lẫn upload hoặc phiên đã bắt đầu khi xóa ảnh.
    function clearCurrentImageSearch(): void {
        clearPendingSearch();
        imageSearch.clearImage();
    }

    // Áp dụng khoảng giá sau khi kiểm tra thứ tự; lỗi hiển thị ngay dưới form thay vì gọi API sai range.
    function handlePriceSubmit(event: FormEvent<HTMLFormElement>): void {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const minPrice = parseOptionalPrice(formData.get('minPrice'));
        const maxPrice = parseOptionalPrice(formData.get('maxPrice'));

        if (
            minPrice !== undefined &&
            maxPrice !== undefined &&
            minPrice > maxPrice
        ) {
            setPriceError('Giá tối thiểu phải nhỏ hơn hoặc bằng giá tối đa.');
            return;
        }

        setPriceError(null);
        updateFilters({ minPrice, maxPrice });
    }

    // Xóa riêng các điều kiện lọc để giữ nguyên query tìm kiếm và cách sắp xếp hiện tại.
    function clearFilters(): void {
        setPriceError(null);
        updateFilters({
            minPrice: undefined,
            maxPrice: undefined,
            minRating: undefined,
            inStock: false,
        });
    }

    // Thử lại đúng nguồn đang hiển thị để lỗi session ảnh không vô tình gọi endpoint tìm chữ.
    function retryCurrentResults(): void {
        if (isImageResultsMode) {
            void imageSearch.sessionQuery.refetch();
            return;
        }
        void searchQuery.refetch();
    }

    // Hai điểm mở cùng dialog. Gắn lần mở với URL hiện tại để thay hoặc xóa ảnh sẽ đóng dialog cũ.
    function setImageCropDialogOpen(open: boolean): void {
        setCropDialogPreviewUrl(open ? imageSearch.previewUrl : null);
    }

    // Mở từ lưới trống mà không tự sửa ảnh, bộ lọc hoặc khởi động request mới.
    function cropAfterEmptySearch(): void {
        setImageCropDialogOpen(true);
    }

    if (
        searchScope === 'products' &&
        searchQuery.isPending &&
        !catalog &&
        !isImageSearchLoading &&
        !imageSearch.selectedImage &&
        !imageSearch.searchId
    ) {
        return <ProductSearchSkeleton />;
    }

    return (
        <main className="min-h-[75vh] bg-white px-3 py-6 sm:px-6 sm:py-8 lg:px-8">
            <div className="mx-auto max-w-7xl">
                <h1 className="sr-only">Tìm sản phẩm và cửa hàng</h1>
                <section
                    aria-label="Tìm sản phẩm hoặc cửa hàng"
                    className="rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm sm:p-4"
                >
                    <ProductSearchBox
                        variant="page"
                        initialQuery={filters.query}
                        searchScope={searchScope}
                        onSearchScopeChange={changeSearchScope}
                        onImageSearchStart={handleImageSearchStart}
                    />
                </section>

                {searchScope === 'shops' ? (
                    <section className="mt-7" aria-label="Kết quả cửa hàng">
                        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-bold tracking-tight text-neutral-950">
                                    Cửa hàng phù hợp
                                </h2>
                                <p className="mt-1 text-sm text-neutral-500">
                                    {filters.query
                                        ? `Đang tìm shop theo “${filters.query}”`
                                        : 'Khám phá các cửa hàng đang hoạt động'}
                                </p>
                            </div>
                            <span className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-600">
                                Hồ sơ cửa hàng công khai
                            </span>
                        </div>
                        <ShopSearchResults
                            query={filters.query}
                            page={filters.page}
                        />
                    </section>
                ) : (
                    <section className="mt-7" aria-label="Kết quả sản phẩm">
                        <ImageSearchPanel
                            selectedImage={imageSearch.selectedImage}
                            previewUrl={imageSearch.previewUrl}
                            cropPreviewUrl={imageSearch.cropPreviewUrl}
                            isSearching={isImageSearchLoading}
                            hasActiveSearch={imageSearch.isImageSessionActive}
                            hasImageCrop={imageSearch.hasImageCrop}
                            cropRegion={imageSearch.imageCropRegion}
                            isCropDialogOpen={
                                cropDialogPreviewUrl !== null &&
                                cropDialogPreviewUrl === imageSearch.previewUrl
                            }
                            errorMessage={
                                isImageSearchLoading
                                    ? imageSearch.validationError
                                    : imageSearch.errorMessage
                            }
                            retryLabel={
                                isImageSearchLoading
                                    ? null
                                    : imageSearch.retryLabel
                            }
                            fallbackMode={imageSearch.fallbackMode}
                            mode={imageSearch.mode}
                            onSelectImage={selectCurrentImage}
                            onCropImage={cropCurrentImage}
                            onCropDialogOpenChange={setImageCropDialogOpen}
                            onStartSearch={handleStartImageSearch}
                            onSearchWithOriginalImage={searchWithOriginalImage}
                            onClearImage={clearCurrentImageSearch}
                            onRetry={imageSearch.retryImageSearch}
                        />
                        {isImageSearchLoading ? (
                            <ImageSearchLoadingStatus />
                        ) : null}
                        <div className="mt-7 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 bg-neutral-50 px-4 py-3">
                                <div className="flex items-center gap-3">
                                    <span className="flex size-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-900">
                                        <Filter className="size-4" />
                                    </span>
                                    <div>
                                        <p className="text-sm font-semibold text-neutral-950">
                                            Lọc sản phẩm
                                        </p>
                                        <p className="mt-0.5 text-xs text-neutral-500">
                                            Thu hẹp kết quả theo giá, đánh giá
                                            và tình trạng hàng
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Select
                                        value={filters.sort}
                                        onValueChange={(value) =>
                                            updateFilters({
                                                sort: value as ProductSearchFilters['sort'],
                                            })
                                        }
                                    >
                                        <SelectTrigger
                                            aria-label="Sắp xếp kết quả tìm kiếm"
                                            className="data-[size=default]:h-9 w-44 gap-2 rounded-xl border-neutral-200 bg-white"
                                        >
                                            <SlidersHorizontal className="size-4 text-neutral-500" />
                                            <SelectValue>
                                                {
                                                    SEARCH_SORT_LABELS[
                                                        filters.sort
                                                    ]
                                                }
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent align="end">
                                            <SelectItem value="relevance">
                                                Liên quan nhất
                                            </SelectItem>
                                            <SelectItem value="newest">
                                                Mới nhất
                                            </SelectItem>
                                            <SelectItem value="sold_desc">
                                                Bán chạy
                                            </SelectItem>
                                            <SelectItem value="rating_desc">
                                                Đánh giá cao
                                            </SelectItem>
                                            <SelectItem value="price_asc">
                                                Giá thấp đến cao
                                            </SelectItem>
                                            <SelectItem value="price_desc">
                                                Giá cao đến thấp
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                    {hasPriceOrRatingFilter ? (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="h-9 rounded-xl border-neutral-200 bg-white px-3 text-neutral-700"
                                            onClick={clearFilters}
                                        >
                                            Xóa bộ lọc
                                        </Button>
                                    ) : null}
                                </div>
                            </div>

                            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
                                <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                                        Khoảng giá
                                    </p>
                                    <form
                                        onSubmit={handlePriceSubmit}
                                        className="flex flex-wrap items-center gap-2"
                                    >
                                        <label className="flex h-10 min-w-[120px] flex-1 items-center gap-2 rounded-xl border border-neutral-200 px-3 text-sm text-neutral-500 transition-colors focus-within:border-neutral-500">
                                            <span className="shrink-0">Từ</span>
                                            <Input
                                                key={`min-${filters.minPrice ?? ''}`}
                                                name="minPrice"
                                                type="number"
                                                min="0"
                                                defaultValue={
                                                    filters.minPrice ?? ''
                                                }
                                                placeholder="0₫"
                                                aria-label="Giá tối thiểu"
                                                className="h-8 min-w-0 w-full border-0 px-0 text-neutral-950 shadow-none placeholder:text-neutral-400 focus-visible:ring-0"
                                            />
                                        </label>
                                        <span className="text-neutral-400">
                                            —
                                        </span>
                                        <label className="flex h-10 min-w-[120px] flex-1 items-center gap-2 rounded-xl border border-neutral-200 px-3 text-sm text-neutral-500 transition-colors focus-within:border-neutral-500">
                                            <span className="shrink-0">
                                                Đến
                                            </span>
                                            <Input
                                                key={`max-${filters.maxPrice ?? ''}`}
                                                name="maxPrice"
                                                type="number"
                                                min="0"
                                                defaultValue={
                                                    filters.maxPrice ?? ''
                                                }
                                                placeholder="Không giới hạn"
                                                aria-label="Giá tối đa"
                                                className="h-8 min-w-0 w-full border-0 px-0 text-neutral-950 shadow-none placeholder:text-neutral-400 focus-visible:ring-0"
                                            />
                                        </label>
                                        <Button
                                            type="submit"
                                            className="h-10 shrink-0 rounded-xl bg-neutral-950 px-4 text-white hover:bg-neutral-800"
                                        >
                                            Áp dụng
                                        </Button>
                                    </form>
                                </div>

                                <div className="min-w-0">
                                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                                        Đánh giá tối thiểu
                                    </p>
                                    <Select
                                        value={
                                            filters.minRating?.toString() ??
                                            'all'
                                        }
                                        onValueChange={(value) =>
                                            updateFilters({
                                                minRating:
                                                    value === 'all'
                                                        ? undefined
                                                        : Number(value),
                                            })
                                        }
                                    >
                                        <SelectTrigger
                                            aria-label="Lọc theo đánh giá tối thiểu"
                                            className="data-[size=default]:h-10 w-full rounded-xl border-neutral-200 bg-white"
                                        >
                                            <SelectValue>
                                                {filters.minRating
                                                    ? `Từ ${filters.minRating} sao`
                                                    : 'Mọi đánh giá'}
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">
                                                Mọi đánh giá
                                            </SelectItem>
                                            <SelectItem value="4">
                                                Từ 4 sao
                                            </SelectItem>
                                            <SelectItem value="3">
                                                Từ 3 sao
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="min-w-0">
                                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                                        Tình trạng
                                    </p>
                                    <label className="flex h-10 cursor-pointer items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3 text-sm text-neutral-800 transition-colors hover:border-neutral-400">
                                        <span>Chỉ còn hàng</span>
                                        <Checkbox
                                            checked={filters.inStock}
                                            className="data-checked:border-neutral-950 data-checked:bg-neutral-950"
                                            onCheckedChange={(checked) =>
                                                updateFilters({
                                                    inStock: checked === true,
                                                })
                                            }
                                            aria-label="Chỉ hiển thị sản phẩm còn hàng"
                                        />
                                    </label>
                                </div>
                            </div>

                            {priceError ? (
                                <p
                                    className="px-4 pb-4 text-sm text-rose-700"
                                    role="alert"
                                >
                                    {priceError}
                                </p>
                            ) : null}
                        </div>

                        {isImageSearchLoading ? (
                            <ImageSearchResultsSkeleton />
                        ) : (
                            <div className="mt-3 flex min-h-6 items-center">
                                <p
                                    className="text-sm text-neutral-600"
                                    aria-live="polite"
                                >
                                    {catalog
                                        ? `${catalog.total.toLocaleString('vi-VN')} sản phẩm`
                                        : isImageSearchBlocked
                                          ? 'Chưa có kết quả ảnh'
                                          : 'Đang tải sản phẩm'}
                                    {isResultsFetching && catalog
                                        ? ' · Đang cập nhật'
                                        : ''}
                                    {isImageSearchError && filters.query
                                        ? ' · Kết quả theo mô tả chữ'
                                        : ''}
                                </p>
                            </div>
                        )}

                        <div
                            className="relative mt-5"
                            aria-busy={isResultsFetching}
                            hidden={isImageSearchLoading}
                        >
                            {isImageSearchBlocked ? (
                                <div
                                    role="status"
                                    className="rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-16 text-center"
                                >
                                    <p className="font-semibold text-neutral-950">
                                        Chưa thể hiển thị kết quả ảnh
                                    </p>
                                    <p className="mt-1 text-sm text-neutral-500">
                                        Hãy thử lại trong khung tìm kiếm ảnh
                                        phía trên.
                                    </p>
                                </div>
                            ) : null}

                            {!isImageSearchBlocked && isResultsError ? (
                                <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-16 text-center">
                                    <p className="font-semibold text-neutral-950">
                                        Không thể tải kết quả tìm kiếm
                                    </p>
                                    <p className="mt-1 text-sm text-neutral-500">
                                        Catalog đang tạm thời chưa sẵn sàng.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="mt-5 h-10 rounded-xl px-4"
                                        onClick={retryCurrentResults}
                                    >
                                        Thử lại
                                    </Button>
                                </div>
                            ) : null}

                            {!isImageSearchLoading &&
                            !isImageSearchBlocked &&
                            !isImageResultsMode &&
                            !isResultsError &&
                            !catalog &&
                            searchQuery.isPending ? (
                                <div
                                    role="status"
                                    aria-live="polite"
                                    className="flex min-h-40 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white text-sm font-medium text-neutral-600"
                                >
                                    <LoaderCircle
                                        aria-hidden="true"
                                        className="size-4 animate-spin text-neutral-700"
                                    />
                                    {imageSearch.fallbackMode
                                        ? 'Đang tải kết quả theo mô tả chữ…'
                                        : 'Đang tải sản phẩm…'}
                                </div>
                            ) : null}

                            {!isImageSearchBlocked &&
                            !isResultsError &&
                            catalog?.items.length ? (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                                    {catalog.items.map((product) => (
                                        <ProductCard
                                            key={product.id}
                                            product={product}
                                            trackingPage="search_results"
                                        />
                                    ))}
                                </div>
                            ) : null}

                            {!isResultsFetching &&
                            !isImageSearchBlocked &&
                            !isResultsError &&
                            catalog?.items.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-16 text-center">
                                    <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
                                        <Search className="size-5" />
                                    </span>
                                    <p className="mt-4 font-semibold text-neutral-950">
                                        {isImageResultsMode
                                            ? 'Chưa tìm thấy sản phẩm tương tự'
                                            : filters.query
                                              ? 'Chưa tìm thấy sản phẩm phù hợp'
                                              : 'Chưa có sản phẩm để hiển thị'}
                                    </p>
                                    <p className="mx-auto mt-1 max-w-lg text-sm text-neutral-500">
                                        {isImageResultsMode
                                            ? canCropEmptyImageSearch
                                                ? 'Khoanh riêng món cần tìm và giữ trọn dáng sản phẩm. Bạn cũng có thể đổi ảnh hoặc điều chỉnh bộ lọc.'
                                                : 'Thử đổi ảnh hoặc điều chỉnh bộ lọc để mở rộng kết quả.'
                                            : 'Thử từ khóa ngắn hơn, kiểm tra chính tả hoặc bỏ dấu tiếng Việt. Bạn cũng có thể xóa bộ lọc để mở rộng kết quả.'}
                                    </p>
                                    {canCropEmptyImageSearch ||
                                    hasPriceOrRatingFilter ? (
                                        <div className="mt-5 flex flex-wrap justify-center gap-2">
                                            {canCropEmptyImageSearch ? (
                                                <Button
                                                    type="button"
                                                    aria-haspopup="dialog"
                                                    className="h-10 rounded-xl px-4"
                                                    onClick={
                                                        cropAfterEmptySearch
                                                    }
                                                >
                                                    <Crop aria-hidden="true" />
                                                    {imageSearch.hasImageCrop
                                                        ? 'Khoanh lại sản phẩm'
                                                        : 'Khoanh ảnh sản phẩm'}
                                                </Button>
                                            ) : null}
                                            {hasPriceOrRatingFilter ? (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    className="h-10 rounded-xl px-4"
                                                    onClick={clearFilters}
                                                >
                                                    Xóa bộ lọc
                                                </Button>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}

                            {isResultsFetching && catalog ? (
                                <div className="absolute inset-0 z-10 flex items-start justify-center bg-white/65 pt-4">
                                    <span
                                        role="status"
                                        aria-live="polite"
                                        className="rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-600 shadow-sm"
                                    >
                                        {isImageResultsMode
                                            ? 'Đang cập nhật kết quả ảnh…'
                                            : 'Đang cập nhật sản phẩm…'}
                                    </span>
                                </div>
                            ) : null}
                        </div>

                        {totalPages > 1 ? (
                            <div className="mt-6 flex items-center justify-center gap-3">
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-10 rounded-xl px-4"
                                    disabled={filters.page <= 1}
                                    onClick={() =>
                                        updateFilters({
                                            page: filters.page - 1,
                                        })
                                    }
                                >
                                    Trước
                                </Button>
                                <span className="text-sm text-neutral-600">
                                    Trang {filters.page} / {totalPages}
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-10 rounded-xl px-4"
                                    disabled={filters.page >= totalPages}
                                    onClick={() =>
                                        updateFilters({
                                            page: filters.page + 1,
                                        })
                                    }
                                >
                                    Sau
                                </Button>
                            </div>
                        ) : null}
                    </section>
                )}
            </div>
        </main>
    );
}
