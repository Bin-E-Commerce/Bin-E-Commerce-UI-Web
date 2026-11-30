// Hook điều phối upload chủ động và phân trang một image-search session; ảnh chỉ nằm trong RAM của trình duyệt.
'use client';

import { isAxiosError } from 'axios';
import {
    hashKey,
    useMutation,
    useQuery,
    useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { productService } from '@/services/product';
import type {
    ProductImageSearchParams,
    ProductImageSearchResponse,
} from '@/services/product';
import type { ProductSearchFilters } from '@/features/product-search/types/product-search.types';
import type {
    ImageSearchCrop,
    ImageSearchMutationVariables,
} from '@/features/product-search/types/image-search.types';
import { validateImageSearchFile } from '@/features/product-search/utils/image-search';

// Chuẩn hóa filter URL sang contract Product, giữ page size của lưới storefront và không gửi status.
function toImageSearchParams(
    filters: ProductSearchFilters,
): ProductImageSearchParams {
    return {
        page: filters.page,
        pageSize: 24,
        search: filters.query || undefined,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        minRating: filters.minRating,
        inStock: filters.inStock || undefined,
        sort: filters.sort,
    };
}

// Dùng cùng query key cho response POST đầu tiên và các GET tiếp theo để không tải lại trang vừa nhận.
function getImageSessionQueryKey(
    searchId: string,
    params: ProductImageSearchParams,
) {
    return ['product-search', 'image-session', searchId, params] as const;
}

// Chuyển status upload thành hướng xử lý an toàn; nội dung response server không được đưa nguyên văn vào UI.
function getImageUploadErrorMessage(error: unknown): string {
    if (!isAxiosError(error)) {
        return 'Không thể tìm sản phẩm bằng ảnh lúc này. Vui lòng thử lại.';
    }

    switch (error.response?.status) {
        case 400:
        case 413:
        case 415:
        case 422:
            return 'Ảnh chưa đúng định dạng hoặc vượt giới hạn 5 MB. Hãy chọn ảnh JPEG, PNG hoặc WebP khác.';
        case 429:
            return 'Bạn đang tìm ảnh quá nhanh. Vui lòng chờ một chút rồi thử lại.';
        default:
            return 'Dịch vụ tìm bằng ảnh đang bận. Bạn có thể thử lại hoặc tiếp tục tìm bằng chữ.';
    }
}

// Giữ ảnh gốc cho preview và crop tùy chọn cho upload; đổi filter/page dùng lại phiên.
// Thay vùng ảnh mở phiên mới. Tách lỗi file vừa chọn để trang báo ngay cả khi lượt trước còn chạy.
export function useImageSearch(filters: ProductSearchFilters, enabled = true) {
    const queryClient = useQueryClient();
    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    const [imageCrop, setImageCrop] = useState<
        (ImageSearchCrop & { previewUrl: string }) | null
    >(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [searchId, setSearchId] = useState<string | null>(null);
    const [validationError, setValidationError] = useState<string | null>(null);
    const [fallbackNotice, setFallbackNotice] = useState(false);
    const [isImageUploadInProgress, setIsImageUploadInProgress] =
        useState(false);
    const selectionVersionRef = useRef(0);
    const previewUrlRef = useRef<string | null>(null);
    const cropPreviewUrlRef = useRef<string | null>(null);
    const uploadControllerRef = useRef<AbortController | null>(null);
    const uploadResultRef = useRef<
        readonly [string, ProductImageSearchResponse] | null
    >(null);
    const deferredCleanupRef = useRef<number | null>(null);
    const params = useMemo(() => toImageSearchParams(filters), [filters]);

    const sessionQuery = useQuery({
        queryKey: searchId
            ? getImageSessionQueryKey(searchId, params)
            : ['product-search', 'image-session', null, params],
        queryFn: ({ signal }) => {
            // Guard giữ queryFn an toàn nếu session bị xóa giữa lần render và lúc query chạy.
            if (!searchId) {
                throw new Error('IMAGE_SEARCH_SESSION_REQUIRED');
            }
            // Dùng response POST đúng một lần cho bộ lọc đã gửi. Mọi lần mở lại bộ lọc phải đọc catalog hiện tại.
            const initialResult = uploadResultRef.current;
            uploadResultRef.current = null;
            if (
                initialResult?.[0] ===
                hashKey(getImageSessionQueryKey(searchId, params))
            ) {
                return initialResult[1];
            }
            return productService.getImageSearchResults(
                searchId,
                params,
                signal,
            );
        },
        enabled: enabled && Boolean(searchId),
        staleTime: 0,
        gcTime: 0,
        retry: false,
    });

    const imageMutation = useMutation<
        ProductImageSearchResponse,
        unknown,
        ImageSearchMutationVariables
    >({
        // Phạm vi vùng chọn đi cùng POST; giữ bộ lọc dùng cho cache của GET theo đúng phiên.
        mutationFn: ({
            file,
            params: searchParams,
            focusedRegion,
            controller,
        }) =>
            productService.searchProductsByImage(
                file,
                focusedRegion
                    ? { ...searchParams, imageScope: 'region' }
                    : searchParams,
                controller.signal,
            ),
        onSuccess: (response, variables) => {
            // Bỏ response cũ nếu khách đã thay/xóa ảnh trong lúc request đang chạy.
            if (variables.selectionVersion !== selectionVersionRef.current) {
                return;
            }

            // Response upload dùng ngay cho trang đầu, không nằm trong cache dài hạn của các bộ lọc.
            uploadResultRef.current = response.searchId
                ? [
                      hashKey(
                          getImageSessionQueryKey(
                              response.searchId,
                              variables.params,
                          ),
                      ),
                      response,
                  ]
                : null;
            setSearchId(response.searchId);
        },
        onSettled: (_data, _error, variables) => {
            // Chỉ request đang giữ controller mới tắt spinner; response cũ không được kết thúc request mới hơn.
            if (uploadControllerRef.current === variables.controller) {
                uploadControllerRef.current = null;
                setIsImageUploadInProgress(false);
            }
        },
    });
    const { mutate: mutateImage, reset: resetImageMutation } = imageMutation;

    // Nếu session chuyển sang fallback, bỏ token ảnh và để trang lấy kết quả chữ chuẩn từ Product Search API.
    useEffect(() => {
        if (searchId && sessionQuery.data?.mode === 'TEXT_FALLBACK') {
            setFallbackNotice(true);
            setSearchId(null);
        }
    }, [searchId, sessionQuery.data?.mode]);

    // Giải phóng preview và upload khi rời trang, nhưng chờ một nhịp để StrictMode không coi lần replay effect là unmount thật.
    useEffect(() => {
        // Setup tiếp theo hủy cleanup vừa được đặt lịch nếu đây chỉ là lượt replay effect của StrictMode.
        if (deferredCleanupRef.current !== null) {
            window.clearTimeout(deferredCleanupRef.current);
            deferredCleanupRef.current = null;
        }

        return () => {
            // Chụp tài nguyên đúng lúc unmount để timer chỉ giải phóng phiên cũ, không ảnh mới được chọn sau đó.
            const previewUrl = previewUrlRef.current;
            const cropPreviewUrl = cropPreviewUrlRef.current;
            const uploadController = uploadControllerRef.current;
            deferredCleanupRef.current = window.setTimeout(() => {
                selectionVersionRef.current += 1;
                uploadController?.abort();
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                if (cropPreviewUrl) URL.revokeObjectURL(cropPreviewUrl);
            }, 0);
        };
    }, []);

    // Dựng preview từ đúng file crop sẽ upload. Thu hồi URL cũ khi đổi vùng, đổi ảnh hoặc dùng toàn ảnh.
    const updateImageCrop = useCallback(
        (crop: ImageSearchCrop | null): void => {
            const next = crop
                ? { ...crop, previewUrl: URL.createObjectURL(crop.file) }
                : null;
            if (cropPreviewUrlRef.current)
                URL.revokeObjectURL(cropPreviewUrlRef.current);
            cropPreviewUrlRef.current = next?.previewUrl ?? null;
            setImageCrop(next);
        },
        [],
    );

    // Hủy session cục bộ và upload cũ trước khi ảnh thay đổi; backend session tự hết hạn trong TTL đã cấu hình.
    const resetImageSearchSession = useCallback((): void => {
        selectionVersionRef.current += 1;
        uploadControllerRef.current?.abort();
        uploadControllerRef.current = null;
        uploadResultRef.current = null;
        resetImageMutation();
        setIsImageUploadInProgress(false);
        if (searchId) {
            queryClient.removeQueries({
                queryKey: ['product-search', 'image-session', searchId],
            });
        }
        setSearchId(null);
        setFallbackNotice(false);
    }, [queryClient, resetImageMutation, searchId]);

    // Kiểm tra ảnh gốc lẫn vùng cắt chuyển sang từ ô tìm kiếm trước khi hủy phiên cũ.
    // Luôn dựng preview từ ảnh gốc để khách có thể đổi vùng hoặc quay lại toàn ảnh.
    const selectImage = useCallback(
        (file: File, crop?: ImageSearchCrop): boolean => {
            const fileError =
                validateImageSearchFile(file) ??
                (crop ? validateImageSearchFile(crop.file) : null);
            if (fileError) {
                setValidationError(fileError);
                return false;
            }

            resetImageSearchSession();
            if (previewUrlRef.current) {
                URL.revokeObjectURL(previewUrlRef.current);
            }
            const nextPreviewUrl = URL.createObjectURL(file);
            previewUrlRef.current = nextPreviewUrl;
            setSelectedImage(file);
            updateImageCrop(crop ?? null);
            setPreviewUrl(nextPreviewUrl);
            setValidationError(null);
            return true;
        },
        [resetImageSearchSession, updateImageCrop],
    );

    // Bỏ kết quả cũ sau khi xác nhận vùng mới trên đúng ảnh đang xem.
    // Canvas tạo file bất đồng bộ; URL gốc ngăn crop cũ áp vào ảnh vừa thay hoặc xóa.
    function cropImage(
        crop: ImageSearchCrop | null,
        sourcePreviewUrl: string,
    ): boolean {
        if (previewUrlRef.current !== sourcePreviewUrl) return false;
        if (crop && validateImageSearchFile(crop.file)) return false;

        resetImageSearchSession();
        updateImageCrop(crop);
        setValidationError(null);
        return true;
    }

    // Ref controller khóa request đồng bộ để thao tác chọn ảnh và tìm từ header có thể chạy trong cùng lượt render.
    // Chọn ảnh mới đã giải phóng khóa của ảnh cũ; nhấn lặp khi cùng request còn chạy vẫn bị chặn.
    // Từ header có thể truyền cờ crop trực tiếp vì React chưa render lại vùng vừa chọn.
    const startImageSearch = useCallback(
        (imageOverride?: File, focusedOverride?: true): void => {
            const image = imageOverride ?? imageCrop?.file ?? selectedImage;
            if (!image || uploadControllerRef.current) return;

            const controller = new AbortController();
            uploadControllerRef.current = controller;
            setIsImageUploadInProgress(true);
            setValidationError(null);
            setFallbackNotice(false);
            mutateImage({
                file: image,
                params,
                focusedRegion:
                    focusedOverride === true || image === imageCrop?.file,
                selectionVersion: selectionVersionRef.current,
                controller,
            });
        },
        [imageCrop, mutateImage, params, selectedImage],
    );

    // Retry GET cho lỗi session tạm thời; nếu session hết hạn thì tạo phiên mới bằng ảnh đang chọn.
    function retryImageSearch(): void {
        if (validationError) return;
        const sessionExpired =
            isAxiosError(sessionQuery.error) &&
            sessionQuery.error.response?.status === 410;
        if (imageMutation.isError || sessionExpired) {
            startImageSearch();
            return;
        }
        void sessionQuery.refetch();
    }

    // Xóa ảnh và kết quả session cục bộ, đồng thời quay lại truy vấn chữ/filter đang có trên URL.
    function clearImage(): void {
        resetImageSearchSession();
        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
            previewUrlRef.current = null;
        }
        setSelectedImage(null);
        updateImageCrop(null);
        setPreviewUrl(null);
        setValidationError(null);
    }

    const uploadError = imageMutation.isError
        ? getImageUploadErrorMessage(imageMutation.error)
        : null;
    const sessionExpired =
        isAxiosError(sessionQuery.error) &&
        sessionQuery.error.response?.status === 410;
    const sessionError = sessionQuery.isError
        ? sessionExpired
            ? 'Phiên tìm kiếm đã hết hạn. Bạn có thể tạo phiên mới từ ảnh đang chọn.'
            : 'Chưa tải được kết quả của phiên tìm ảnh. Hãy thử tải lại.'
        : null;
    const hasUploadInputError =
        imageMutation.isError &&
        isAxiosError(imageMutation.error) &&
        [400, 413, 415, 422].includes(
            imageMutation.error.response?.status ?? 0,
        );
    const errorMessage = validationError ?? uploadError ?? sessionError;
    const retryLabel =
        validationError || hasUploadInputError
            ? null
            : imageMutation.isError
              ? 'Thử tìm lại'
              : sessionQuery.isError
                ? sessionExpired
                    ? 'Tìm lại bằng ảnh'
                    : 'Tải lại kết quả'
                : null;
    const mode = fallbackNotice
        ? 'TEXT_FALLBACK'
        : searchId
          ? (sessionQuery.data?.mode ?? imageMutation.data?.mode ?? null)
          : (imageMutation.data?.mode ?? null);
    const fallbackMode = fallbackNotice || mode === 'TEXT_FALLBACK';

    return {
        selectedImage,
        hasImageCrop: Boolean(imageCrop),
        imageCropRegion: imageCrop?.region,
        cropPreviewUrl: imageCrop?.previewUrl ?? null,
        previewUrl,
        searchId,
        sessionQuery,
        mode,
        fallbackMode,
        isImageSessionActive: Boolean(searchId) && !fallbackMode,
        hasRequestError: imageMutation.isError || sessionQuery.isError,
        // Chỉ phản ánh POST; trang kết hợp thêm trạng thái chờ URL và dữ liệu phiên.
        isSearching: isImageUploadInProgress,
        validationError,
        errorMessage,
        retryLabel,
        selectImage,
        cropImage,
        startImageSearch,
        clearImage,
        retryImageSearch,
    };
}
