// Bộ chọn ảnh của product search; preview và drag/drop ở trình duyệt, chỉ hook mới gửi raw bytes khi khách bấm tìm.
'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { Crop, LoaderCircle, ScanSearch, Trash2, ZoomIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type {
    ImageSearchCrop,
    ImageSearchPanelProps,
} from '../../types/image-search.types';
import { isScreenshotFileName } from '../../utils/image-search';
import { ImageSearchRegionDialog } from './ImageSearchRegionDialog';

// Giữ file picker đồng bộ với API upload chỉ nhận một ảnh raster.
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';

// Trình bày ảnh gốc, gợi ý khoanh và mở dialog theo trạng thái của trang.
// Chỉ hook gửi file sau thao tác tìm; trong lúc chờ, nút ảnh bị khóa và nhãn kết quả cũ được ẩn.
export function ImageSearchPanel({
    selectedImage,
    previewUrl,
    cropPreviewUrl,
    isSearching,
    hasActiveSearch,
    hasImageCrop,
    cropRegion,
    isCropDialogOpen,
    errorMessage,
    retryLabel,
    fallbackMode,
    mode,
    onSelectImage,
    onCropImage,
    onCropDialogOpenChange,
    onStartSearch,
    onSearchWithOriginalImage,
    onClearImage,
    onRetry,
}: ImageSearchPanelProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const searchButtonRef = useRef<HTMLButtonElement>(null);
    const [isDragActive, setIsDragActive] = useState(false);
    // Gợi ý trước khi tìm. Khi phiên có kết quả, lưới tự xử lý ca rỗng hoặc lỗi.
    const showScreenshotHint =
        selectedImage &&
        previewUrl &&
        !hasImageCrop &&
        !hasActiveSearch &&
        !isSearching &&
        !fallbackMode &&
        !errorMessage &&
        isScreenshotFileName(selectedImage.name);

    // Dùng cùng hộp thoại cho xem ảnh lớn và chọn vùng để khách luôn thấy toàn khung gốc.
    function openImagePreview(): void {
        onCropDialogOpenChange(true);
    }

    // Đóng dialog sau khi vùng đã được xác nhận hoặc khi khách chọn dùng ảnh gốc.
    function closeImagePreview(): void {
        onCropDialogOpenChange(false);
    }

    // Sau khi lưu crop, đưa focus tới nút tìm để khách thấy bước tiếp theo từ lưới rỗng.
    // Chờ trang đóng dialog và bỏ khóa của phiên ảnh cũ trước khi chuyển focus.
    function applyImageCrop(
        crop: ImageSearchCrop | null,
        sourcePreviewUrl: string,
    ): boolean {
        const applied = onCropImage(crop, sourcePreviewUrl);
        if (applied && crop) {
            window.requestAnimationFrame(() =>
                searchButtonRef.current?.focus(),
            );
        }
        return applied;
    }

    // Mở file picker qua nút shadcn để vùng chọn vẫn hoạt động bằng bàn phím và screen reader.
    function openFilePicker(): void {
        fileInputRef.current?.click();
    }

    // Chỉ chuyển một file đã chọn; reset input value để cùng ảnh có thể được chọn lại sau khi xóa.
    function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onSelectImage(file);
    }

    // Ngăn trình duyệt mở ảnh trực tiếp rồi đưa duy nhất file đầu tiên qua cùng validation của hook.
    function handleDrop(event: DragEvent<HTMLDivElement>): void {
        event.preventDefault();
        setIsDragActive(false);
        const file = event.dataTransfer.files[0];
        if (file) onSelectImage(file);
    }

    // Cho phép drag vào vùng preview và làm viền rõ để người dùng biết ảnh sẽ được thay thế.
    function handleDragOver(event: DragEvent<HTMLDivElement>): void {
        event.preventDefault();
        setIsDragActive(true);
    }

    // Chỉ tắt trạng thái hover khi con trỏ rời toàn bộ dropzone, tránh nhấp nháy qua phần tử con.
    function handleDragLeave(event: DragEvent<HTMLDivElement>): void {
        const nextTarget = event.relatedTarget;
        if (
            nextTarget instanceof Node &&
            event.currentTarget.contains(nextTarget)
        ) {
            return;
        }
        setIsDragActive(false);
    }

    // Placeholder minh họa sản phẩm chỉ hiện trước khi chọn file; sau đó luôn ưu tiên preview thực tế.
    return (
        <section
            aria-labelledby="image-search-title"
            className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm"
        >
            <div className="flex flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:gap-5">
                <div className="flex min-w-0 items-center gap-3 lg:w-[31%] lg:shrink-0">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-900">
                        <ScanSearch aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                        <h2
                            id="image-search-title"
                            className="text-sm font-semibold text-neutral-950"
                        >
                            Tìm bằng hình ảnh
                        </h2>
                        <p className="mt-0.5 text-xs leading-5 text-neutral-600">
                            Tải ảnh để xem các sản phẩm tương tự.
                        </p>
                        <p className="text-[11px] text-neutral-500">
                            JPG, PNG hoặc WebP · tối đa 5 MB
                        </p>
                    </div>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                    <div
                        onDrop={handleDrop}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        className={`flex min-h-[88px] min-w-0 flex-1 items-center gap-3 rounded-xl border border-dashed px-2.5 py-2 transition-colors ${
                            isDragActive
                                ? 'border-neutral-900 bg-neutral-100'
                                : 'border-neutral-300 bg-neutral-50/70'
                        }`}
                    >
                        {selectedImage && previewUrl ? (
                            <Button
                                type="button"
                                variant="ghost"
                                aria-label="Mở ảnh đã chọn ở kích thước lớn"
                                aria-haspopup="dialog"
                                className="relative size-[88px] shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-neutral-200 bg-white p-1 hover:border-neutral-400 hover:bg-neutral-50"
                                onClick={openImagePreview}
                            >
                                <Image
                                    src={cropPreviewUrl ?? previewUrl}
                                    alt={
                                        cropPreviewUrl
                                            ? 'Vùng ảnh sẽ dùng để tìm'
                                            : 'Ảnh bạn chọn để tìm sản phẩm tương tự'
                                    }
                                    fill
                                    unoptimized
                                    sizes="88px"
                                    className="object-contain p-1"
                                />
                                <span className="absolute right-1 bottom-1 rounded-md bg-white/90 p-1 text-neutral-800 shadow-sm">
                                    <ZoomIn
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                </span>
                            </Button>
                        ) : (
                            <Image
                                src="/images/search/image-search-visual.webp"
                                alt=""
                                width={480}
                                height={320}
                                sizes="108px"
                                className="h-[68px] w-[102px] shrink-0 rounded-lg object-cover"
                            />
                        )}

                        <div className="min-w-0 flex-1">
                            {selectedImage ? (
                                <>
                                    <p className="truncate text-sm font-medium text-neutral-900">
                                        {selectedImage.name}
                                    </p>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-haspopup="dialog"
                                        className="mt-1 h-6 gap-1.5 px-1.5 text-xs text-neutral-700"
                                        disabled={!previewUrl}
                                        onClick={openImagePreview}
                                    >
                                        <Crop aria-hidden="true" />
                                        {hasImageCrop
                                            ? 'Đổi vùng đã chọn'
                                            : showScreenshotHint
                                              ? 'Khoanh ảnh sản phẩm'
                                              : 'Chọn vùng ảnh'}
                                    </Button>
                                    <p className="mt-1 text-xs text-neutral-500">
                                        {(
                                            selectedImage.size /
                                            1024 /
                                            1024
                                        ).toFixed(2)}{' '}
                                        MB · Xem trước trên thiết bị
                                    </p>
                                </>
                            ) : (
                                <>
                                    <p className="text-sm font-medium text-neutral-800">
                                        Kéo ảnh vào đây
                                    </p>
                                    <p className="mt-1 text-xs text-neutral-500">
                                        hoặc chọn ảnh từ thiết bị
                                    </p>
                                </>
                            )}
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            className="h-9 shrink-0 rounded-lg border-neutral-200 bg-white px-3 text-xs"
                            onClick={openFilePicker}
                        >
                            {selectedImage ? 'Thay ảnh' : 'Chọn ảnh'}
                        </Button>
                    </div>

                    <Input
                        ref={fileInputRef}
                        type="file"
                        accept={IMAGE_ACCEPT}
                        aria-label="Chọn ảnh để tìm sản phẩm tương tự"
                        tabIndex={-1}
                        className="sr-only"
                        onChange={handleFileChange}
                    />

                    <div className="flex shrink-0 items-center justify-end gap-1 sm:pl-1">
                        {selectedImage ? (
                            <Button
                                type="button"
                                variant="ghost"
                                aria-label="Xóa ảnh"
                                className="size-9 rounded-lg px-0 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950"
                                onClick={onClearImage}
                            >
                                <Trash2 aria-hidden="true" className="size-4" />
                            </Button>
                        ) : null}
                        <Button
                            ref={searchButtonRef}
                            type="button"
                            disabled={
                                !selectedImage || isSearching || hasActiveSearch
                            }
                            className="h-9 rounded-lg bg-neutral-950 px-3.5 text-xs text-white hover:bg-neutral-800"
                            onClick={() => onStartSearch()}
                        >
                            {isSearching ? (
                                <LoaderCircle
                                    aria-hidden="true"
                                    className="size-3.5 animate-spin motion-reduce:animate-none"
                                />
                            ) : (
                                <ScanSearch
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            )}
                            {isSearching
                                ? 'Đang tìm…'
                                : hasActiveSearch
                                  ? 'Đã tìm'
                                  : 'Tìm tương tự'}
                        </Button>
                    </div>
                </div>
            </div>

            {showScreenshotHint ? (
                <p
                    role="status"
                    className="mx-3 mb-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs leading-relaxed text-neutral-700 sm:mx-4"
                >
                    <strong className="font-semibold text-neutral-950">
                        Ảnh có vẻ là ảnh chụp màn hình.
                    </strong>{' '}
                    Khoanh riêng sản phẩm để bỏ chữ và thanh giao diện.
                </p>
            ) : selectedImage &&
              !hasImageCrop &&
              !isSearching &&
              !hasActiveSearch ? (
                <p className="px-3 pb-2 text-xs text-neutral-600 sm:px-4">
                    Ảnh có nhiều món? Chọn vùng ảnh rồi chạm vào món bạn cần
                    tìm.
                </p>
            ) : null}

            <div className="flex flex-col gap-2 px-3 pb-3 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:pb-3">
                <p className="text-[11px] text-neutral-500">
                    {hasImageCrop
                        ? 'Chỉ vùng đã chọn được gửi khi bạn bấm tìm.'
                        : 'Ảnh chỉ được gửi khi bạn bấm tìm.'}
                </p>

                {hasImageCrop && !isSearching && onSearchWithOriginalImage ? (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="self-start sm:mr-auto"
                        onClick={onSearchWithOriginalImage}
                    >
                        Tìm bằng toàn ảnh
                    </Button>
                ) : null}

                {!isSearching && mode && mode !== 'TEXT_FALLBACK' ? (
                    <p className="text-xs text-neutral-500" role="status">
                        {mode === 'IMAGE_AND_TEXT'
                            ? 'Kết quả kết hợp ảnh và mô tả chữ.'
                            : 'Kết quả tìm theo hình ảnh.'}
                    </p>
                ) : null}

                {!isSearching && fallbackMode ? (
                    <div
                        role="status"
                        className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700 sm:max-w-lg"
                    >
                        Tìm bằng ảnh tạm thời chưa khả dụng. Đang dùng mô tả chữ
                        và bộ lọc hiện tại.
                    </div>
                ) : null}

                {errorMessage ? (
                    <div
                        role="alert"
                        className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between"
                    >
                        <p>{errorMessage}</p>
                        {retryLabel ? (
                            <Button
                                type="button"
                                variant="outline"
                                className="h-8 shrink-0 rounded-lg border-rose-200 bg-white px-3 text-xs text-rose-900 hover:bg-rose-100"
                                onClick={onRetry}
                            >
                                {retryLabel}
                            </Button>
                        ) : null}
                    </div>
                ) : null}
            </div>

            <Dialog
                open={isCropDialogOpen && Boolean(previewUrl)}
                onOpenChange={onCropDialogOpenChange}
            >
                {isCropDialogOpen && selectedImage && previewUrl ? (
                    <ImageSearchRegionDialog
                        key={previewUrl}
                        imageName={selectedImage.name}
                        previewUrl={previewUrl}
                        hasImageCrop={hasImageCrop}
                        initialRegion={cropRegion}
                        onCropImage={applyImageCrop}
                        onClose={closeImagePreview}
                    />
                ) : null}
            </Dialog>
        </section>
    );
}
