// Thẻ tìm ảnh trong popup, hiển thị đúng ảnh hoặc vùng sẽ được gửi khi khách bấm tìm.
'use client';

import Image from 'next/image';
import { Check, Crop, ImagePlus, ScanSearch, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { SearchBoxImagePickerProps } from '../../types/image-search.types';

// Gom preview và thao tác khoanh vùng để khách biết ảnh nào sẽ dùng.
// Hàng nút xếp theo chiều rộng popup thực tế vì ô tìm kiếm đổi cỡ khi focus.
// Ảnh minh họa WebP nhỏ được tải nguyên bản để giữ chi tiết khi cắt vào ô vuông.
export function SearchBoxImagePicker({
    draft,
    error,
    onPick,
    onCrop,
    onClear,
    onSearch,
}: SearchBoxImagePickerProps) {
    return (
        <div className="@container mb-2 overflow-hidden rounded-2xl border border-neutral-200/90 bg-linear-to-b from-neutral-50 to-white shadow-xs">
            <div
                className={cn(
                    'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3 p-3 @min-[34rem]:grid-cols-[auto_minmax(0,1fr)_auto] @min-[34rem]:gap-x-4 @min-[34rem]:p-3.5',
                    !draft &&
                        '@min-[22rem]:grid-cols-[auto_minmax(0,1fr)_auto]',
                )}
            >
                <div className="relative size-[3.75rem] overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
                    {draft ? (
                        <Image
                            src={draft.crop?.previewUrl ?? draft.previewUrl}
                            alt={
                                draft.crop
                                    ? 'Vùng ảnh sẽ dùng để tìm'
                                    : 'Ảnh bạn chọn để tìm sản phẩm tương tự'
                            }
                            fill
                            unoptimized
                            sizes="60px"
                            className="object-contain p-1"
                        />
                    ) : (
                        <Image
                            src="/images/search/image-search-visual.webp"
                            alt=""
                            width={480}
                            height={320}
                            unoptimized
                            className="size-full object-cover object-left"
                        />
                    )}
                </div>
                <div className="flex min-w-0 items-start justify-between gap-1">
                    <div className="min-w-0">
                        <p className="text-sm leading-tight font-semibold tracking-tight text-neutral-950">
                            Tìm sản phẩm bằng hình ảnh
                        </p>
                        {draft ? (
                            <>
                                <p
                                    className="mt-1 truncate text-xs text-neutral-600"
                                    title={draft.file.name}
                                >
                                    {draft.file.name}
                                </p>
                                <p
                                    className="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-xs leading-tight font-medium text-neutral-600"
                                    role="status"
                                >
                                    {draft.crop ? (
                                        <>
                                            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-neutral-900 text-white">
                                                <Check
                                                    aria-hidden="true"
                                                    className="size-2.5"
                                                />
                                            </span>
                                            Đã chọn vùng sản phẩm
                                        </>
                                    ) : (
                                        'Ảnh nhiều món? Khoanh món bạn cần tìm.'
                                    )}
                                </p>
                            </>
                        ) : (
                            <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                                JPG, PNG hoặc WebP · tối đa 5 MB
                            </p>
                        )}
                    </div>
                    {draft ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Bỏ ảnh đã chọn"
                            className="-mt-1 -mr-1 rounded-full text-neutral-500 hover:text-neutral-900"
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={onClear}
                        >
                            <X aria-hidden="true" />
                        </Button>
                    ) : null}
                </div>
                {draft ? (
                    <div className="col-span-full flex flex-wrap items-center gap-1.5 rounded-xl bg-neutral-100/70 p-1.5 @min-[34rem]:col-span-1 @min-[34rem]:bg-transparent @min-[34rem]:p-0">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-haspopup="dialog"
                            className="h-9 rounded-lg border-neutral-200 bg-white px-2.5 font-medium shadow-xs hover:border-neutral-400 @min-[34rem]:px-3"
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={onCrop}
                        >
                            <Crop aria-hidden="true" />
                            {draft.crop
                                ? 'Chỉnh vùng đã chọn'
                                : 'Khoanh vùng sản phẩm'}
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-9 rounded-lg px-2.5 text-neutral-600 hover:text-neutral-950"
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={onPick}
                        >
                            Thay ảnh
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            className="ml-auto h-9 flex-1 rounded-lg px-2.5 shadow-xs @min-[22rem]:flex-none @min-[34rem]:px-3"
                            disabled={Boolean(error)}
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={onSearch}
                        >
                            <ScanSearch aria-hidden="true" />
                            Tìm tương tự
                        </Button>
                    </div>
                ) : (
                    <Button
                        type="button"
                        size="sm"
                        className="col-span-full h-9 w-full rounded-lg px-4 shadow-xs @min-[22rem]:col-span-1 @min-[22rem]:w-auto @min-[22rem]:justify-self-end"
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={onPick}
                    >
                        <ImagePlus aria-hidden="true" />
                        Chọn ảnh
                    </Button>
                )}
            </div>
            {error ? (
                <p
                    role="alert"
                    className="border-t border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                    {error}
                </p>
            ) : null}
        </div>
    );
}
