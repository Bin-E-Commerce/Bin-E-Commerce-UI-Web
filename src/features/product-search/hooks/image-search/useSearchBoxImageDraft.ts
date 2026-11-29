// Sở hữu ảnh tạm trong ô tìm kiếm và các URL xem trước chỉ dùng trên thiết bị.
'use client';

import { useEffect, useRef, useState } from 'react';
import type {
    ImageSearchCrop,
    ImageSearchDraft,
} from '../../types/image-search.types';
import { validateImageSearchFile } from '../../utils/image-search';

// Thu hồi cả hai URL khi bỏ hoặc thay ảnh để bộ nhớ không giữ lượt chọn cũ.
function revokeDraft(draft: ImageSearchDraft | null): void {
    if (!draft) return;
    URL.revokeObjectURL(draft.previewUrl);
    if (draft.crop) URL.revokeObjectURL(draft.crop.previewUrl);
}

// Giữ ảnh gốc để chỉnh vùng. Chỉ chuyển File và tọa độ sang trang kết quả khi bấm tìm.
export function useSearchBoxImageDraft() {
    const [draft, setDraft] = useState<ImageSearchDraft | null>(null);
    const [error, setError] = useState<string | null>(null);
    const draftRef = useRef<ImageSearchDraft | null>(null);

    // Wrapper có thể unmount khi khách rời storefront trong lúc còn giữ ảnh nháp.
    useEffect(() => () => revokeDraft(draftRef.current), []);

    // Ảnh thay thế không hợp lệ chỉ cập nhật lỗi, giữ nguyên ảnh và vùng cắt đang xem.
    function selectImage(file: File): void {
        const fileError = validateImageSearchFile(file);
        setError(fileError);
        if (fileError) return;

        const next = { file, previewUrl: URL.createObjectURL(file) };
        revokeDraft(draftRef.current);
        draftRef.current = next;
        setDraft(next);
    }

    // Canvas trả bất đồng bộ. Chỉ áp dụng kết quả cho đúng ảnh gốc còn được chọn.
    function applyCrop(
        crop: ImageSearchCrop | null,
        sourcePreviewUrl: string,
    ): boolean {
        const current = draftRef.current;
        if (!current || current.previewUrl !== sourcePreviewUrl) return false;
        if (crop && validateImageSearchFile(crop.file)) return false;

        const next = {
            ...current,
            crop: crop
                ? { ...crop, previewUrl: URL.createObjectURL(crop.file) }
                : undefined,
        };
        if (current.crop) URL.revokeObjectURL(current.crop.previewUrl);
        draftRef.current = next;
        setDraft(next);
        setError(null);
        return true;
    }

    // Giải phóng các preview đã dùng và xóa luôn lỗi ở lượt chọn vừa kết thúc.
    function clearImage(): void {
        revokeDraft(draftRef.current);
        draftRef.current = null;
        setDraft(null);
        setError(null);
    }

    return { draft, error, selectImage, applyCrop, clearImage };
}
