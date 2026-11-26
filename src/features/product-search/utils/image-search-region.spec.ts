// Kiểm tra tọa độ pixel và định dạng crop ở biên Canvas mà không gửi ảnh lên API.
import { createImageRegionFile } from './image-search-region';

const region = { left: 0.25, top: 0.25, width: 0.75, height: 0.5 };

// JSDOM không decode ảnh; đặt kích thước tự nhiên để thử cùng quy tắc cắt của trình duyệt.
function createSourceImage(width: number, height: number): HTMLImageElement {
    const source = document.createElement('img');
    Object.defineProperties(source, {
        naturalWidth: { value: width },
        naturalHeight: { value: height },
    });
    return source;
}

describe('createImageRegionFile', () => {
    // Khôi phục prototype Canvas để các test khác có thể cung cấp encoder riêng.
    afterEach(() => jest.restoreAllMocks());

    // Ảnh nguồn lớn được cắt theo pixel thật, thu nhỏ giữ tỷ lệ và mã hóa PNG.
    it('should preserve the selected bounds and encode a bounded PNG', async () => {
        // Arrange
        const target = createImageRegionFile;
        const image = createSourceImage(3200, 1600);
        const mockCanvasContext = { fillRect: jest.fn(), drawImage: jest.fn() };
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
            mockCanvasContext as unknown as CanvasRenderingContext2D,
        );
        const mockEncode = jest
            .spyOn(HTMLCanvasElement.prototype, 'toBlob')
            .mockImplementation((callback) =>
                callback(new Blob(['PNG'], { type: 'image/png' })),
            );

        // Act
        const file = await target(image, region);

        // Assert
        expect(mockCanvasContext.drawImage).toHaveBeenCalledWith(
            image,
            800,
            400,
            2400,
            800,
            0,
            0,
            1120,
            373,
        );
        expect(mockEncode).toHaveBeenCalledWith(
            expect.any(Function),
            'image/png',
        );
        expect(file.name).toBe('vung-anh.png');
        expect(file.type).toBe('image/png');
    });

    // Vùng không đủ pixel dừng trước khi cấp phát canvas hoặc tạo file tải lên.
    it('should reject an undecoded image before requesting a canvas', async () => {
        // Arrange
        const target = createImageRegionFile;
        const image = createSourceImage(0, 0);
        const mockCanvasContext = jest.spyOn(
            HTMLCanvasElement.prototype,
            'getContext',
        );

        // Act & Assert
        await expect(target(image, region)).rejects.toThrow(
            'IMAGE_SEARCH_REGION_TOO_SMALL',
        );
        expect(mockCanvasContext).not.toHaveBeenCalled();
    });
});
