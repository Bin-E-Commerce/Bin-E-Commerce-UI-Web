// Kiểm tra file trước khi tạo preview và đọc tên file để gợi ý crop trên thiết bị.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

const SCREENSHOT_FILENAME =
    /(?:^|[^\p{L}\p{N}])(?:screen[ _-]*(?:shot|capture)|chup[ _-]+man[ _-]+hinh)(?=$|[^\p{L}])/iu;

// Chặn sớm MIME và dung lượng sai để UI không tạo preview hoặc gửi file không hỗ trợ.
export function validateImageSearchFile(file: File): string | null {
    if (!SUPPORTED_IMAGE_TYPES.has(file.type.toLowerCase())) {
        return 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP. Hãy chọn một ảnh khác.';
    }
    if (file.size < 1 || file.size > MAX_IMAGE_BYTES) {
        return 'Ảnh phải có dung lượng từ 1 byte đến 5 MB.';
    }
    return null;
}

// Chỉ dùng tên quen thuộc của ảnh chụp màn hình để gợi ý sớm.
// Độ dài hay tỷ lệ ảnh không đủ để phân biệt screenshot với ảnh sản phẩm bình thường.
export function isScreenshotFileName(fileName: string): boolean {
    const normalizedName = fileName.normalize('NFD').replace(/\p{M}/gu, '');
    return SCREENSHOT_FILENAME.test(normalizedName);
}
