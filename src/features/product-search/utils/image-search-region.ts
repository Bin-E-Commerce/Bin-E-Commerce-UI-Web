// Chuyển vùng tương đối trên preview sang ảnh PNG cục bộ cho API tìm ảnh.
import type {
    ImageSearchRegion,
    ImageSearchRegionPoint,
} from '../types/image-search.types';

const MIN_SOURCE_EDGE = 32;
// 1120² pixel RGBA vẫn dưới 5 MiB cùng phần đầu và bộ lọc hàng của PNG.
const MAX_OUTPUT_EDGE = 1120;
export const MIN_REGION_FRACTION = 0.05;
// Chừa bối cảnh quanh sản phẩm mà vẫn giới hạn mức thay đổi sau mỗi lần nới.
const REGION_MARGIN_FRACTION = 0.12;

// Căn khung quanh điểm được chỉ và giữ nguyên kích thước, kể cả khi cần kẹp vào mép ảnh.
export function centerImageSearchRegion(
    point: ImageSearchRegionPoint,
    { width, height }: Pick<ImageSearchRegion, 'width' | 'height'>,
): ImageSearchRegion {
    return {
        left: Math.max(0, Math.min(1 - width, point.x - width / 2)),
        top: Math.max(0, Math.min(1 - height, point.y - height / 2)),
        width,
        height,
    };
}

// Đặt khung quanh vị trí do khách chỉ. Ảnh dài chỉ giữ một phần trục dài để tránh lấy cả hai món.
// Khung là điểm bắt đầu có thể chỉnh; kẹp trong ảnh để giữ món ở sát mép.
export function getImageSearchTapRegion(
    point: ImageSearchRegionPoint,
    aspect: number,
): ImageSearchRegion {
    const isWide = aspect > 1.25;
    const isTall = aspect < 0.8;
    const width = isWide
        ? Math.max(MIN_REGION_FRACTION, Math.min(0.48, 0.94 / aspect))
        : isTall
          ? 0.94
          : 0.62;
    const height = isTall
        ? Math.max(MIN_REGION_FRACTION, Math.min(0.48, 0.94 * aspect))
        : isWide
          ? 0.94
          : 0.62;
    return centerImageSearchRegion(point, { width, height });
}

// Thu quanh tâm vùng đã chọn để bỏ món kế bên mà không làm khung trượt khỏi món chính.
export function shrinkImageSearchRegion(
    region: ImageSearchRegion,
): ImageSearchRegion {
    const scale = 1 - 2 * REGION_MARGIN_FRACTION;
    const width = Math.max(MIN_REGION_FRACTION, region.width * scale);
    const height = Math.max(MIN_REGION_FRACTION, region.height * scale);
    return {
        left: region.left + (region.width - width) / 2,
        top: region.top + (region.height - height) / 2,
        width,
        height,
    };
}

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
