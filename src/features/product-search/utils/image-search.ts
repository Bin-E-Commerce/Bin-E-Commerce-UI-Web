// Chia sẻ quy tắc kiểm tra ảnh ở dropdown và panel; server vẫn kiểm tra lại bytes thật.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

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
