// Cho khách khoanh món cần tìm trên ảnh gốc; chọn vùng chỉ chuẩn bị file trên thiết bị.
'use client';

import Image from 'next/image';
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, SyntheticEvent } from 'react';
import { Check, Crop, Expand, ImageIcon, Shrink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import type {
    ImageSearchCropDrag,
    ImageSearchRegion,
    ImageSearchRegionDialogProps,
    ImageSearchRegionPoint,
} from '../../types/image-search.types';
import {
    centerImageSearchRegion,
    createImageRegionFile,
    expandImageSearchRegion,
    getImageSearchTapRegion,
    MIN_REGION_FRACTION,
    shrinkImageSearchRegion,
} from '../../utils/image-search-region';

const KEYBOARD_STEP = 0.05;
const TAP_TOLERANCE_PX = 6;
const cornerHandles = [
    { id: 'top-left', x: 0, y: 0, cursor: 'cursor-nwse-resize' },
    { id: 'top-right', x: 1, y: 0, cursor: 'cursor-nesw-resize' },
    { id: 'bottom-left', x: 0, y: 1, cursor: 'cursor-nesw-resize' },
    { id: 'bottom-right', x: 1, y: 1, cursor: 'cursor-nwse-resize' },
] as const;

// Giữ tọa độ chuẩn hóa trong phạm vi ảnh khi kéo qua mép hoặc chỉnh bằng phím.
function clamp(value: number, max: number): number {
    return Math.max(0, Math.min(max, value));
}

// Dùng tọa độ tương đối vì cùng ảnh có thể thay đổi kích thước khi xoay hoặc thu màn hình.
function getRegionPoint(event: PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
        x: clamp((event.clientX - rect.left) / rect.width, 1),
        y: clamp((event.clientY - rect.top) / rect.height, 1),
    };
}

// Hai điểm tạo cùng một hình chữ nhật dù khách kéo từ góc nào.
function toRegion(start: ImageSearchRegionPoint, end: ImageSearchRegionPoint) {
    return {
        left: Math.min(start.x, end.x),
        top: Math.min(start.y, end.y),
        width: Math.abs(start.x - end.x),
        height: Math.abs(start.y - end.y),
    };
}

// Tính từ vùng trước lúc kéo để tránh dồn sai số giữa các event.
// Khi đổi kích thước, chỉ áp độ dịch của con trỏ lên tay nắm để khung không nhảy tại điểm bắt đầu.
function regionFromDrag(
    drag: ImageSearchCropDrag,
    point: ImageSearchRegionPoint,
): ImageSearchRegion {
    const { start } = drag;
    if (drag.mode === 'draw') return toRegion(start, point);
    const previous = drag.previous;
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    if (drag.mode === 'resize') {
        const { x, y } = drag.corner;
        return toRegion(
            {
                x: previous.left + (1 - x) * previous.width,
                y: previous.top + (1 - y) * previous.height,
            },
            {
                x: clamp(previous.left + x * previous.width + dx, 1),
                y: clamp(previous.top + y * previous.height + dy, 1),
            },
        );
    }
    return {
        ...previous,
        left: clamp(previous.left + dx, 1 - previous.width),
        top: clamp(previous.top + dy, 1 - previous.height),
    };
}

// Đo theo pixel màn hình để kéo ra ngoài ảnh không bị hiểu là chạm do tọa độ ảnh đã kẹp ở mép.
function passedTapTolerance(
    drag: ImageSearchCropDrag,
    event: PointerEvent<HTMLButtonElement>,
): boolean {
    return (
        Math.hypot(
            event.clientX - drag.origin.x,
            event.clientY - drag.origin.y,
        ) > TAP_TOLERANCE_PX
    );
}

// Loại vùng do một lần kéo quá ngắn trước khi hiển thị bản xem trước hoặc dựng file.
function isUsableRegion(region: ImageSearchRegion): boolean {
    return (
        region.width >= MIN_REGION_FRACTION &&
        region.height >= MIN_REGION_FRACTION
    );
}

// Chỉnh vùng trên ảnh gốc và dựng preview bằng CSS để kéo khung không phải mã hóa từng lần.
// Giữ ảnh và thao tác chính trong tầm nhìn trên màn hình hẹp. Canvas chỉ chạy sau khi khách xác nhận.
export function ImageSearchRegionDialog({
    imageName,
    previewUrl,
    hasImageCrop,
    initialRegion,
    returnFocus,
    onCropImage,
    onClose,
}: ImageSearchRegionDialogProps) {
    const helpId = useId();
    const imageRef = useRef<HTMLImageElement>(null);
    const dragRef = useRef<ImageSearchCropDrag | null>(null);
    const encodingRef = useRef(false);
    const [region, setRegion] = useState<ImageSearchRegion | null>(
        initialRegion ?? null,
    );
    const [sourceAspect, setSourceAspect] = useState(0);
    const [isEncoding, setIsEncoding] = useState(false);
    const [hasError, setHasError] = useState(false);
    const hasRegion = region !== null && isUsableRegion(region);
    const canExpandRegion =
        hasRegion && (region.width < 1 || region.height < 1);
    const canShrinkRegion =
        hasRegion &&
        (region.width > MIN_REGION_FRACTION ||
            region.height > MIN_REGION_FRACTION);
    const cropAspect = hasRegion
        ? (sourceAspect * region.width) / region.height
        : 0;

    // Tay nắm giữ góc đối diện cố định. Kéo trong vùng thì di chuyển khung, kéo ngoài vùng thì vẽ mới.
    // Lưu vùng trước khi kéo để có thể hoàn tác nếu thao tác bị gián đoạn hoặc kết thúc quá nhỏ.
    function handleStart(event: PointerEvent<HTMLButtonElement>): void {
        if (
            !event.isPrimary ||
            event.button !== 0 ||
            encodingRef.current ||
            dragRef.current
        )
            return;
        if (!imageRef.current?.naturalWidth) return;
        const point = getRegionPoint(event);
        const previous = hasRegion ? region : null;
        const cornerId =
            event.target instanceof HTMLElement
                ? event.target.dataset.cropCorner
                : undefined;
        const corner = cornerHandles.find(({ id }) => id === cornerId);
        const gesture = {
            start: point,
            origin: { x: event.clientX, y: event.clientY },
            pointerId: event.pointerId,
            didDrag: false,
        };
        if (corner && previous) {
            dragRef.current = { ...gesture, mode: 'resize', previous, corner };
        } else {
            const isInside =
                previous &&
                point.x >= previous.left &&
                point.x <= previous.left + previous.width &&
                point.y >= previous.top &&
                point.y <= previous.top + previous.height;
            dragRef.current =
                isInside && previous
                    ? { ...gesture, mode: 'move', previous }
                    : { ...gesture, mode: 'draw', previous };
        }
        setHasError(false);
        // Giữ thao tác liên tục khi tay kéo ra ngoài biên của ảnh.
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    // Bỏ qua rung tay trước khi kéo, để vùng và preview cũ không nhấp nháy.
    // Khi đã vượt ngưỡng, kéo quay về điểm đầu vẫn là kéo trong lượt này.
    function handleMove(event: PointerEvent<HTMLButtonElement>): void {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (!drag.didDrag && !passedTapTolerance(drag, event)) return;
        drag.didDrag = true;
        setRegion(regionFromDrag(drag, getRegionPoint(event)));
    }

    // Chạm ngoài khung tạo vùng mới; chạm trong khung dời tâm và giữ cỡ đã chỉnh.
    // Chạm tay nắm không thay cỡ. Khi kéo, chỉ thay vùng đã lưu nếu khung mới đủ lớn.
    function handleEnd(event: PointerEvent<HTMLButtonElement>): void {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        if (!drag.didDrag && !passedTapTolerance(drag, event)) {
            if (drag.mode === 'resize') return;
            if (drag.mode === 'move') {
                setRegion(centerImageSearchRegion(drag.start, drag.previous));
            } else if (sourceAspect > 0) {
                setRegion(getImageSearchTapRegion(drag.start, sourceAspect));
            }
            return;
        }
        const nextRegion = regionFromDrag(drag, getRegionPoint(event));
        setRegion(isUsableRegion(nextRegion) ? nextRegion : drag.previous);
    }

    // Khôi phục vùng hợp lệ gần nhất nếu thiết bị thu hồi pointer trước khi thả.
    function handleCancel(event: PointerEvent<HTMLButtonElement>): void {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        setRegion(drag.previous);
    }

    // Giữ tỷ lệ thật của ảnh cho ô xem trước, kể cả khi ảnh gốc được co để vừa màn hình.
    function handleImageLoad(event: SyntheticEvent<HTMLImageElement>): void {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        if (naturalHeight) setSourceAspect(naturalWidth / naturalHeight);
    }

    // Mũi tên di chuyển khung; Shift cùng mũi tên chỉnh kích thước.
    // Chặn việc cuộn trang khi người dùng đang thao tác trên ảnh bằng bàn phím.
    function handleKeyboard(event: KeyboardEvent<HTMLButtonElement>): void {
        const x =
            event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        const y =
            event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if ((!x && !y) || encodingRef.current) return;
        event.preventDefault();
        const current =
            hasRegion && region
                ? region
                : { left: 0.25, top: 0.25, width: 0.5, height: 0.5 };
        const width = event.shiftKey
            ? Math.min(
                  1 - current.left,
                  Math.max(
                      MIN_REGION_FRACTION,
                      current.width + x * KEYBOARD_STEP,
                  ),
              )
            : current.width;
        const height = event.shiftKey
            ? Math.min(
                  1 - current.top,
                  Math.max(
                      MIN_REGION_FRACTION,
                      current.height + y * KEYBOARD_STEP,
                  ),
              )
            : current.height;
        setRegion({
            left: Math.min(
                1 - width,
                Math.max(
                    0,
                    current.left + (event.shiftKey ? 0 : x * KEYBOARD_STEP),
                ),
            ),
            top: Math.min(
                1 - height,
                Math.max(
                    0,
                    current.top + (event.shiftKey ? 0 : y * KEYBOARD_STEP),
                ),
            ),
            width,
            height,
        });
        setHasError(false);
    }

    // Chỉ mã hóa sau xác nhận và khóa nhấn lặp trong lúc canvas tạo file.
    // Hook xác minh URL nguồn trước khi áp dụng nếu khách đã thay ảnh trong lúc chờ.
    async function applyRegion(): Promise<void> {
        const image = imageRef.current;
        if (!region || !hasRegion || !image || encodingRef.current) return;
        encodingRef.current = true;
        setIsEncoding(true);
        setHasError(false);
        try {
            const file = await createImageRegionFile(image, region);
            // Bỏ kết quả canvas nếu khách đóng hộp thoại trước khi tạo xong.
            if (imageRef.current !== image) return;
            if (onCropImage({ file, region }, previewUrl)) onClose();
            else setHasError(true);
        } catch {
            if (imageRef.current === image) setHasError(true);
        } finally {
            encodingRef.current = false;
            if (imageRef.current === image) setIsEncoding(false);
        }
    }

    // Hiện vùng rộng hơn trên ảnh và preview trước khi xác nhận. Giữ khách quyết định nếu gần món khác.
    function expandRegion(): void {
        if (!canExpandRegion || !region || encodingRef.current) return;
        setRegion(expandImageSearchRegion(region));
        setHasError(false);
    }

    // Thu khung cục bộ khi preview còn món khác; giữ nguyên tâm để khách dễ đối chiếu.
    function shrinkRegion(): void {
        if (!canShrinkRegion || !region || encodingRef.current) return;
        setRegion(shrinkImageSearchRegion(region));
        setHasError(false);
    }

    // Dùng lại nguồn đã tải lên trước đó, phiên cũ được hủy qua đúng callback thay vùng.
    function useOriginal(): void {
        if (!hasImageCrop || onCropImage(null, previewUrl)) onClose();
    }

    return (
        <DialogContent
            finalFocus={returnFocus}
            overlayClassName="bg-neutral-950/55 motion-reduce:animate-none"
            className="flex max-h-[calc(100dvh-1.5rem)] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-2xl bg-white p-0 shadow-2xl ring-neutral-900/10 sm:max-w-none md:max-w-4xl motion-reduce:animate-none [&_[data-slot=dialog-close]]:top-4 [&_[data-slot=dialog-close]]:right-4 [&_[data-slot=dialog-close]]:rounded-full [&_[data-slot=dialog-close]]:bg-neutral-100"
        >
            <DialogHeader className="flex-row items-center gap-3 border-b border-neutral-200 px-4 py-4 pr-14 md:gap-3.5 md:px-6 md:py-5 md:pr-14">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-neutral-950 text-white shadow-xs md:size-12">
                    <Crop aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0 space-y-1">
                    <DialogTitle className="text-base leading-tight font-semibold tracking-tight text-neutral-950 sm:text-lg md:text-xl">
                        Chọn món cần tìm
                    </DialogTitle>
                    <DialogDescription className="text-xs leading-relaxed text-neutral-600 md:text-sm">
                        Chạm vào món hoặc kéo để khoanh vùng.
                    </DialogDescription>
                </div>
            </DialogHeader>
            <div className="min-h-0 overflow-y-auto bg-neutral-50 px-3 py-3 md:px-6 md:py-5">
                <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_12.5rem] md:gap-4">
                    <div className="grid min-w-0 grid-rows-[minmax(0,1fr)_auto] overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 shadow-xs">
                        <div className="grid min-w-0 place-items-center bg-[radial-gradient(ellipse_at_top,#343434,#171717_75%)] p-3 md:p-5">
                            <Button
                                type="button"
                                variant="ghost"
                                aria-label="Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự"
                                aria-describedby={helpId}
                                disabled={isEncoding}
                                className="relative block h-auto max-w-full touch-none cursor-crosshair overflow-hidden rounded-sm border-0 p-0 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65)] focus-visible:ring-white/80 active:not-aria-[haspopup]:scale-100"
                                onPointerDown={handleStart}
                                onPointerMove={handleMove}
                                onPointerUp={handleEnd}
                                onPointerCancel={handleCancel}
                                onLostPointerCapture={handleCancel}
                                onKeyDown={handleKeyboard}
                            >
                                <Image
                                    ref={imageRef}
                                    src={previewUrl}
                                    alt="Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự"
                                    unoptimized
                                    width={1200}
                                    height={1200}
                                    draggable={false}
                                    onLoad={handleImageLoad}
                                    className="pointer-events-none block h-auto max-h-[40dvh] w-auto max-w-full select-none object-contain md:max-h-[49dvh]"
                                />
                                {region ? (
                                    <span
                                        aria-hidden="true"
                                        className="absolute cursor-move border border-white shadow-[0_0_0_999px_rgba(0,0,0,0.57),inset_0_0_0_1px_rgba(0,0,0,0.18)]"
                                        style={{
                                            left: `${region.left * 100}%`,
                                            top: `${region.top * 100}%`,
                                            width: `${region.width * 100}%`,
                                            height: `${region.height * 100}%`,
                                        }}
                                    >
                                        {hasRegion ? (
                                            <>
                                                <span className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-white/35" />
                                                <span className="pointer-events-none absolute inset-y-0 right-1/3 border-l border-white/35" />
                                                <span className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/35" />
                                                <span className="pointer-events-none absolute inset-x-0 bottom-1/3 border-t border-white/35" />
                                            </>
                                        ) : null}
                                        {hasRegion
                                            ? cornerHandles.map(
                                                  ({ id, x, y, cursor }) => (
                                                      <span
                                                          key={id}
                                                          data-crop-corner={id}
                                                          className={`absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center ${cursor}`}
                                                          style={{
                                                              left: `${x * 100}%`,
                                                              top: `${y * 100}%`,
                                                          }}
                                                      >
                                                          <span className="pointer-events-none size-2.5 rounded-[3px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.42)]" />
                                                      </span>
                                                  ),
                                              )
                                            : null}
                                    </span>
                                ) : null}
                            </Button>
                        </div>
                        <div
                            className="flex min-w-0 items-center gap-2 border-t border-white/10 px-3 py-2.5 text-neutral-200"
                            title={imageName}
                        >
                            <ImageIcon
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-neutral-400"
                            />
                            <p className="truncate text-xs">{imageName}</p>
                        </div>
                    </div>
                    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 self-start rounded-xl border border-neutral-200 bg-white p-3 shadow-xs md:grid-cols-1 md:gap-3">
                        <div className="col-start-2 row-start-1 min-w-0 md:col-start-1">
                            <p className="text-sm font-semibold tracking-tight text-neutral-950">
                                Vùng dùng để tìm
                            </p>
                            <p className="mt-0.5 text-xs leading-snug text-neutral-600">
                                Giữ một món trong khung.
                            </p>
                        </div>
                        <div className="col-start-1 row-span-2 row-start-1 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 md:row-span-1 md:row-start-2">
                            {hasRegion && cropAspect > 0 ? (
                                <div
                                    className="relative overflow-hidden bg-white"
                                    style={{
                                        width: `${Math.min(1, cropAspect / (4 / 3)) * 100}%`,
                                        height: `${Math.min(1, 4 / 3 / cropAspect) * 100}%`,
                                    }}
                                >
                                    {/* Bù tỷ lệ và vị trí để chỉ hiện đúng vùng; mỗi lần kéo không cần tạo canvas. */}
                                    <Image
                                        src={previewUrl}
                                        alt="Xem trước vùng ảnh sẽ dùng để tìm"
                                        width={1200}
                                        height={1200}
                                        unoptimized
                                        className="absolute max-w-none"
                                        style={{
                                            width: `${100 / region.width}%`,
                                            height: `${100 / region.height}%`,
                                            left: `${(-100 * region.left) / region.width}%`,
                                            top: `${(-100 * region.top) / region.height}%`,
                                        }}
                                    />
                                </div>
                            ) : (
                                <span className="grid size-9 place-items-center rounded-lg border border-dashed border-neutral-300 bg-white">
                                    <Crop
                                        aria-hidden="true"
                                        className="size-4 text-neutral-500"
                                    />
                                </span>
                            )}
                        </div>
                        <p className="col-start-2 row-start-2 text-xs leading-relaxed text-neutral-600 md:col-start-1 md:row-start-3">
                            Giữ trọn dáng món bạn cần tìm. Kéo góc để chỉnh
                            khung nếu còn món khác.
                        </p>
                        {/* Giữ chỗ cho hai nút để vùng ảnh không dịch giữa lượt kéo đầu tiên. */}
                        <div className="col-span-full grid grid-cols-2 gap-1.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={shrinkRegion}
                                disabled={!canShrinkRegion || isEncoding}
                            >
                                <Shrink aria-hidden="true" />
                                Thu khung
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={expandRegion}
                                disabled={!canExpandRegion || isEncoding}
                            >
                                <Expand aria-hidden="true" />
                                Nới khung
                            </Button>
                        </div>
                    </div>
                </div>
                <p id={helpId} className="sr-only">
                    Dùng phím mũi tên để tạo hoặc di chuyển khung, thêm Shift để
                    đổi kích thước.
                </p>
                {hasError ? (
                    <p
                        role="alert"
                        className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
                    >
                        Chưa tạo được vùng ảnh. Hãy chọn vùng lớn hơn hoặc thử
                        lại.
                    </p>
                ) : null}
            </div>
            <DialogFooter className="m-0 grid shrink-0 grid-cols-2 gap-2.5 rounded-none border-neutral-200 bg-white px-3 py-3 md:flex md:items-center md:justify-end md:px-6 md:py-4">
                <Button
                    type="button"
                    variant="outline"
                    onClick={useOriginal}
                    disabled={isEncoding}
                    className="h-10 rounded-lg px-2 text-xs sm:text-sm md:px-4"
                >
                    Dùng toàn ảnh
                </Button>
                <Button
                    type="button"
                    onClick={applyRegion}
                    disabled={!hasRegion || isEncoding}
                    className="h-10 gap-1.5 rounded-lg px-2 text-xs shadow-xs sm:text-sm md:min-w-40 md:px-4"
                >
                    <Check
                        aria-hidden="true"
                        className="hidden min-[360px]:block"
                    />
                    {isEncoding ? 'Đang chuẩn bị…' : 'Dùng vùng đã chọn'}
                </Button>
            </DialogFooter>
        </DialogContent>
    );
}
