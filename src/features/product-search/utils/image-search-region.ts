// Chuyển vùng tương đối trên preview sang ảnh PNG cục bộ cho API tìm ảnh.
import type { ImageSearchRegion } from '../types/image-search.types';

const MIN_SOURCE_EDGE = 32;
// 1120² pixel RGBA vẫn dưới 5 MiB cùng phần đầu và bộ lọc hàng của PNG.
const MAX_OUTPUT_EDGE = 1120;
// Chừa bối cảnh quanh sản phẩm mà vẫn giới hạn mức thay đổi sau mỗi lần nới.
const REGION_MARGIN_FRACTION = 0.12;

// Nới đều theo kích thước vùng hiện tại và kẹp trong ảnh gốc. Hộp thoại dùng kết quả này cho cả preview và file cắt.
export function expandImageSearchRegion(
    region: ImageSearchRegion,
): ImageSearchRegion {
    const horizontalMargin = region.width * REGION_MARGIN_FRACTION;
    const verticalMargin = region.height * REGION_MARGIN_FRACTION;
    const left = Math.max(0, region.left - horizontalMargin);
    const top = Math.max(0, region.top - verticalMargin);
    const right = Math.min(1, region.left + region.width + horizontalMargin);
    const bottom = Math.min(1, region.top + region.height + verticalMargin);
    return { left, top, width: right - left, height: bottom - top };
}

// Cắt theo pixel thật của ảnh đã decode để vùng chọn đúng ở mọi kích thước màn hình.
// Giới hạn độ phân giải đầu ra để tránh canvas quá lớn; server vẫn xác thực file.
// Trả lỗi nếu ảnh chưa tải xong, vùng quá nhỏ hoặc trình duyệt không mã hóa được.
export async function createImageRegionFile(
    image: HTMLImageElement,
    region: ImageSearchRegion,
): Promise<File> {
    const left = Math.floor(region.left * image.naturalWidth);
    const top = Math.floor(region.top * image.naturalHeight);
    const width = Math.min(
        image.naturalWidth - left,
        Math.ceil(region.width * image.naturalWidth),
    );
    const height = Math.min(
        image.naturalHeight - top,
        Math.ceil(region.height * image.naturalHeight),
    );
    if (width < MIN_SOURCE_EDGE || height < MIN_SOURCE_EDGE) {
        throw new Error('IMAGE_SEARCH_REGION_TOO_SMALL');
    }

    const scale = Math.min(1, MAX_OUTPUT_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('IMAGE_SEARCH_REGION_CANVAS_UNAVAILABLE');

    // Giữ nền sáng nhất quán cho vùng trong suốt khi canvas dựng lại ảnh.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
        image,
        left,
        top,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
    );

    // Giữ chi tiết màu và hoa văn nhỏ vì nén JPEG lần nữa có thể làm tụt điểm ảnh.
    const imageBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
    );
    if (imageBlob?.type !== 'image/png') {
        throw new Error('IMAGE_SEARCH_REGION_ENCODE_FAILED');
    }
    return new File([imageBlob], 'vung-anh.png', { type: imageBlob.type });
}
