// Kiểm tra tọa độ pixel và định dạng crop ở biên Canvas mà không gửi ảnh lên API.
import {
    createImageRegionFile,
    expandImageSearchRegion,
    getImageSearchTapRegion,
    shrinkImageSearchRegion,
} from './image-search-region';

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

describe('expandImageSearchRegion', () => {
    // Vùng ở sát biên chỉ nới về phía còn pixel và không làm mất phần đã chọn.
    it('should preserve the selected area while clamping the expanded frame to the original image', () => {
        // Arrange
        const target = expandImageSearchRegion;
        const selection = { left: 0.01, top: 0.2, width: 0.5, height: 0.79 };

        // Act
        const expanded = target(selection);

        // Assert
        expect(expanded.left).toBe(0);
        expect(expanded.top).toBeCloseTo(0.1052);
        expect(expanded.left + expanded.width).toBeCloseTo(0.57);
        expect(expanded.top + expanded.height).toBe(1);
    });
});

describe('getImageSearchTapRegion', () => {
    // Tỷ lệ ngang và dọc giới hạn trục đặt nhiều món; chạm sát mép vẫn giữ khung trong ảnh.
    it.each([
        ['left item', 2, 0.25, 0.5, 0.015, 0.03, 0.47, 0.94],
        ['right edge', 2, 0.98, 0.5, 0.53, 0.03, 0.47, 0.94],
        ['bottom item', 0.5, 0.5, 0.75, 0.03, 0.515, 0.94, 0.47],
        [
            'middle of a wide row',
            3,
            0.5,
            0.5,
            0.3433333333,
            0.03,
            0.3133333333,
            0.94,
        ],
        ['corner of a square photo', 1, 0.1, 0.95, 0, 0.38, 0.62, 0.62],
        ['item in a panorama', 25, 0.5, 0.5, 0.475, 0.03, 0.05, 0.94],
    ])(
        'should frame the %s',
        (_scenario, aspect, x, y, left, top, width, height) => {
            // Arrange
            const target = getImageSearchTapRegion;

            // Act
            const region = target({ x, y }, aspect);

            // Assert
            expect(region.left).toBeCloseTo(left);
            expect(region.top).toBeCloseTo(top);
            expect(region.width).toBeCloseTo(width);
            expect(region.height).toBeCloseTo(height);
        },
    );
});

describe('shrinkImageSearchRegion', () => {
    // Khi bỏ bớt phần lân cận, tâm và cạnh đã chạm mức tối thiểu vẫn giữ nguyên.
    it('should preserve the center while respecting the minimum edge', () => {
        // Arrange
        const target = shrinkImageSearchRegion;
        const original = { left: 0.3, top: 0.2, width: 0.05, height: 0.5 };

        // Act
        const region = target(original);

        // Assert
        expect(region.left).toBe(original.left);
        expect(region.width).toBe(0.05);
        expect(region.top).toBeCloseTo(0.26);
        expect(region.height).toBeCloseTo(0.38);
    });
});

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
