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

// Đồng bộ query/filter/page với URL và giữ image session trong client để thay bộ lọc không upload lại ảnh.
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
    const imageSearchIntent = useImageSearchIntent();
    const imageSearch = useImageSearch(filters, searchScope === 'products');
    const pendingImage = imageSearchIntent.pendingImage;
    const clearPendingImage = imageSearchIntent.clearPendingImage;
    const selectImage = imageSearch.selectImage;
    const startImageSearch = imageSearch.startImageSearch;
    const consumedImageRef = useRef<File | null>(null);
    const pendingRelevanceImageRef = useRef(false);
    const isImageResultsMode = imageSearch.isImageSessionActive;
    const isImageSearchError =
        imageSearch.hasRequestError && !imageSearch.fallbackMode;
    const isImageSearchBlocked = isImageSearchError && !filters.query;
    const searchQuery = useProductSearch(
        filters,
        searchScope === 'products' &&
            !isImageResultsMode &&
            !isImageSearchBlocked,
    );
    const catalog =
        searchScope !== 'products'
            ? undefined
            : isImageResultsMode
              ? imageSearch.sessionQuery.data
              : isImageSearchBlocked
                ? undefined
                : searchQuery.data;
    const isResultsFetching = isImageResultsMode
        ? imageSearch.sessionQuery.isFetching
        : searchQuery.isFetching;
    const isResultsError = isImageResultsMode
        ? imageSearch.sessionQuery.isError
        : searchQuery.isError;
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

    // Nhận ảnh tạm từ header sau khi đã vào scope sản phẩm; chọn từ dropdown đồng thời là thao tác tìm rõ ràng.
    useEffect(() => {
        if (
            !pendingImage ||
            searchScope !== 'products' ||
            consumedImageRef.current === pendingImage
        ) {
            return;
        }

        consumedImageRef.current = pendingImage;
        clearPendingImage();
        if (selectImage(pendingImage)) {
            startImageSearch(pendingImage);
        }
    }, [
        clearPendingImage,
        pendingImage,
        selectImage,
        searchScope,
        startImageSearch,
    ]);

    // Đưa URL về relevance/page đầu trước khi upload để POST và session GET dùng cùng filter đang hiển thị.
    useEffect(() => {
        if (
            !pendingRelevanceImageRef.current ||
            filters.sort !== 'relevance' ||
            filters.page !== 1
        ) {
            return;
        }

        pendingRelevanceImageRef.current = false;
        startImageSearch();
    }, [filters.page, filters.sort, startImageSearch]);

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

    // Khi sort/filter đổi thì đưa về trang đầu để không giữ offset cũ của bộ kết quả khác.
    function updateFilters(patch: Partial<ProductSearchFilters>): void {
        const nextPatch =
            patch.page === undefined ? { ...patch, page: 1 } : patch;
        router.push(buildProductSearchHref(filters, nextPatch), {
            scroll: false,
        });
    }

    // Dùng query đang nhập khi đổi phạm vi và xóa session ảnh để token ảnh không lọt sang luồng tìm shop.
    function changeSearchScope(value: string, query: string): void {
        if (value !== 'products' && value !== 'shops') return;
        setPriceError(null);
        imageSearch.clearImage();
        router.push(buildSearchScopeHref(query, value));
    }

    // Ảnh mới bắt đầu ở relevance để rank vector tương tự đứng trước; mô tả và các filter catalog vẫn được giữ.
    function handleImageSearchStart(query: string): void {
        setPriceError(null);
        if (
            searchScope === 'products' &&
            query === filters.query &&
            filters.page === 1 &&
            filters.sort === 'relevance'
        ) {
            return;
        }

        router.push(
            buildProductSearchHref(
                { ...filters, query: query.trim() },
                { page: 1, sort: 'relevance' },
            ),
            { scroll: false },
        );
    }

    // Nút tìm trong panel chờ URL xác nhận relevance/page đầu để cả kết quả POST lẫn các lần GET khớp nhau.
    function handleStartImageSearch(): void {
        if (filters.sort === 'relevance' && filters.page === 1) {
            startImageSearch();
            return;
        }
        if (pendingRelevanceImageRef.current) return;

        pendingRelevanceImageRef.current = true;
        router.replace(
            buildProductSearchHref(filters, {
                page: 1,
                sort: 'relevance',
            }),
            { scroll: false },
        );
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
                            isSearching={imageSearch.isSearching}
                            hasActiveSearch={imageSearch.isImageSessionActive}
                            hasImageCrop={imageSearch.hasImageCrop}
                            isCropDialogOpen={
                                cropDialogPreviewUrl !== null &&
                                cropDialogPreviewUrl === imageSearch.previewUrl
                            }
                            errorMessage={imageSearch.errorMessage}
                            retryLabel={imageSearch.retryLabel}
                            fallbackMode={imageSearch.fallbackMode}
                            mode={imageSearch.mode}
                            onSelectImage={imageSearch.selectImage}
                            onCropImage={imageSearch.cropImage}
                            onCropDialogOpenChange={setImageCropDialogOpen}
                            onStartSearch={handleStartImageSearch}
                            onClearImage={imageSearch.clearImage}
                            onRetry={imageSearch.retryImageSearch}
                        />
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

                        <div
                            className="relative mt-5"
                            aria-busy={isResultsFetching}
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

                            {!isImageSearchBlocked &&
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
