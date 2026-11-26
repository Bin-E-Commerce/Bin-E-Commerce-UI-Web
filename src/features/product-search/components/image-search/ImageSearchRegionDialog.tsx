// Cho khách khoanh món cần tìm trên ảnh gốc; chọn vùng chỉ chuẩn bị file trên thiết bị.
'use client';

import Image from 'next/image';
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Crop } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import type {
    ImageSearchRegion,
    ImageSearchRegionDialogProps,
    ImageSearchRegionPoint,
} from '../../types/image-search.types';
import { createImageRegionFile } from '../../utils/image-search-region';

const MIN_REGION_FRACTION = 0.05;
const KEYBOARD_STEP = 0.05;

// Dùng tọa độ tương đối vì cùng ảnh có thể thay đổi kích thước khi xoay hoặc thu màn hình.
function getRegionPoint(event: PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
        x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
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

// Tách crop khỏi panel để việc kéo vùng không render lại lưới kết quả hay phát sinh request.
export function ImageSearchRegionDialog({
    imageName,
    previewUrl,
    hasImageCrop,
    onCropImage,
    onClose,
}: ImageSearchRegionDialogProps) {
    const helpId = useId();
    const imageRef = useRef<HTMLImageElement>(null);
    const startRef = useRef<ImageSearchRegionPoint | null>(null);
    const encodingRef = useRef(false);
    const [region, setRegion] = useState<ImageSearchRegion | null>(null);
    const [isEncoding, setIsEncoding] = useState(false);
    const [hasError, setHasError] = useState(false);
    const hasRegion =
        region !== null &&
        region.width >= MIN_REGION_FRACTION &&
        region.height >= MIN_REGION_FRACTION;

    // Capture pointer để kéo tới sát mép hoặc ra khỏi ảnh vẫn kết thúc được vùng.
    function handleStart(event: PointerEvent<HTMLButtonElement>): void {
        if (!event.isPrimary || event.button !== 0 || encodingRef.current)
            return;
        if (!imageRef.current?.naturalWidth) return;
        startRef.current = getRegionPoint(event);
        setHasError(false);
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    // Tiến độ kéo chỉ thay lớp hiển thị trên ảnh, không mã hóa từng khung.
    function handleMove(event: PointerEvent<HTMLButtonElement>): void {
        if (event.isPrimary && startRef.current) {
            setRegion(toRegion(startRef.current, getRegionPoint(event)));
        }
    }

    // Click dùng để focus; chỉ cập nhật vùng nếu thao tác kéo tạo vùng đủ lớn.
    function handleEnd(event: PointerEvent<HTMLButtonElement>): void {
        if (!event.isPrimary || !startRef.current) return;
        const nextRegion = toRegion(startRef.current, getRegionPoint(event));
        startRef.current = null;
        if (
            nextRegion.width >= MIN_REGION_FRACTION &&
            nextRegion.height >= MIN_REGION_FRACTION
        )
            setRegion(nextRegion);
    }

    // Hủy thao tác dang dở khi thiết bị thu hồi pointer, ví dụ khi chuyển tab.
    function handleCancel(): void {
        startRef.current = null;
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
            if (onCropImage(file, previewUrl)) onClose();
            else setHasError(true);
        } catch {
            if (imageRef.current === image) setHasError(true);
        } finally {
            encodingRef.current = false;
            if (imageRef.current === image) setIsEncoding(false);
        }
    }

    // Dùng lại nguồn đã tải lên trước đó, phiên cũ được hủy qua đúng callback thay vùng.
    function useOriginal(): void {
        if (!hasImageCrop || onCropImage(null, previewUrl)) onClose();
    }

    return (
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader className="pr-8">
                <DialogTitle>Chọn vùng tìm kiếm</DialogTitle>
                <DialogDescription>
                    Giữ trọn dáng món bạn cần tìm. Nếu dùng ảnh chụp màn hình,
                    hãy bỏ phần chữ và thanh giao diện quanh ảnh sản phẩm.
                </DialogDescription>
                <p className="truncate text-xs text-neutral-600">{imageName}</p>
            </DialogHeader>
            <div className="grid justify-items-center gap-2 rounded-xl bg-neutral-100 px-2 py-3 sm:px-4">
                <Button
                    type="button"
                    variant="ghost"
                    aria-label="Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự"
                    aria-describedby={helpId}
                    disabled={isEncoding}
                    className="relative block h-auto max-w-full touch-none cursor-crosshair overflow-hidden rounded-lg border-0 p-0 active:not-aria-[haspopup]:scale-100"
                    onPointerDown={handleStart}
                    onPointerMove={handleMove}
                    onPointerUp={handleEnd}
                    onPointerCancel={handleCancel}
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
                        className="block h-auto max-h-[52dvh] w-auto max-w-full select-none"
                    />
                    {region ? (
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.5)]"
                            style={{
                                left: `${region.left * 100}%`,
                                top: `${region.top * 100}%`,
                                width: `${region.width * 100}%`,
                                height: `${region.height * 100}%`,
                            }}
                        />
                    ) : null}
                </Button>
                <p id={helpId} className="text-center text-xs text-neutral-600">
                    Kéo để khoanh vùng. Dùng phím mũi tên để di chuyển, thêm
                    Shift để đổi kích thước.
                </p>
            </div>
            {hasError ? (
                <p role="alert" className="text-sm text-destructive">
                    Chưa tạo được vùng ảnh. Hãy chọn vùng lớn hơn hoặc thử lại.
                </p>
            ) : null}
            <DialogFooter>
                <Button
                    type="button"
                    variant="outline"
                    onClick={useOriginal}
                    disabled={isEncoding}
                >
                    Dùng toàn ảnh
                </Button>
                <Button
                    type="button"
                    onClick={applyRegion}
                    disabled={!hasRegion || isEncoding}
                >
                    <Crop aria-hidden="true" />
                    {isEncoding ? 'Đang chuẩn bị…' : 'Dùng vùng đã chọn'}
                </Button>
            </DialogFooter>
        </DialogContent>
    );
}
