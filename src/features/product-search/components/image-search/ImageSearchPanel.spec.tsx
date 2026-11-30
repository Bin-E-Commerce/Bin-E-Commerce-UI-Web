// Kiểm tra chọn ảnh, trạng thái tìm, fallback và lỗi của UI mà không gọi API hoặc mở file picker thật.
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { useState } from 'react';
import { ImageSearchPanel } from './ImageSearchPanel';
import type { ImageSearchPanelProps } from '../../types/image-search.types';
import { createImageRegionFile } from '../../utils/image-search-region';

// Giữ thuật toán tọa độ thật và chỉ mô phỏng encoder Canvas của trình duyệt.
jest.mock('../../utils/image-search-region', () => ({
    ...jest.requireActual<typeof import('../../utils/image-search-region')>(
        '../../utils/image-search-region',
    ),
    createImageRegionFile: jest.fn(),
}));

// Mô phỏng trang cha giữ trạng thái dialog để test được đường mở và đóng thực tế.
function ControlledImageSearchPanel(props: ImageSearchPanelProps) {
    const [isCropDialogOpen, onCropDialogOpenChange] = useState(false);
    return (
        <ImageSearchPanel
            {...props}
            isCropDialogOpen={isCropDialogOpen}
            onCropDialogOpenChange={onCropDialogOpenChange}
        />
    );
}

describe('ImageSearchPanel', () => {
    let mockProps: ImageSearchPanelProps;

    // Mỗi test có callback mới để kiểm tra tương tác mà không chia sẻ trạng thái giữa các trường hợp.
    beforeEach(() => {
        mockProps = {
            selectedImage: null,
            previewUrl: null,
            isSearching: false,
            hasActiveSearch: false,
            hasImageCrop: false,
            isCropDialogOpen: false,
            errorMessage: null,
            retryLabel: null,
            fallbackMode: false,
            mode: null,
            onSelectImage: jest.fn(),
            onCropImage: jest.fn(),
            onCropDialogOpenChange: jest.fn(),
            onStartSearch: jest.fn(),
            onClearImage: jest.fn(),
            onRetry: jest.fn(),
        };
    });

    // Bàn phím chọn được vùng. Xác nhận chỉ lưu file cục bộ, còn bấm tìm mới gửi ảnh.
    it('should select a region with the keyboard without starting a search', async () => {
        // Arrange
        const original = new File(['photo'], 'original.png', {
            type: 'image/png',
        });
        const cropped = new File(['crop'], 'vung-anh.png', {
            type: 'image/png',
        });
        jest.mocked(createImageRegionFile).mockResolvedValue(cropped);
        jest.mocked(mockProps.onCropImage).mockReturnValue(true);
        renderTarget({
            selectedImage: original,
            previewUrl: 'blob:test-preview',
        });

        // Act
        fireEvent.click(screen.getByRole('button', { name: 'Chọn vùng ảnh' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.keyDown(
            within(dialog).getByRole('button', {
                name: 'Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự',
            }),
            { key: 'ArrowRight' },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Dùng vùng đã chọn' }),
        );

        // Assert
        await waitFor(() =>
            expect(mockProps.onCropImage).toHaveBeenCalledWith(
                {
                    file: cropped,
                    region: { left: 0.3, top: 0.25, width: 0.5, height: 0.5 },
                },
                'blob:test-preview',
            ),
        );
        expect(createImageRegionFile).toHaveBeenCalledWith(
            expect.any(HTMLImageElement),
            {
                left: 0.3,
                top: 0.25,
                width: 0.5,
                height: 0.5,
            },
        );
        expect(mockProps.onStartSearch).not.toHaveBeenCalled();
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Tìm tương tự' }),
            ).toHaveFocus(),
        );
    });

    // Mô phỏng thao tác chạm của trình duyệt khi JSDOM chưa cung cấp PointerEvent.
    function dispatchPointer(
        target: HTMLElement,
        type: 'pointerdown' | 'pointermove' | 'pointerup',
        x: number,
        y: number,
        pointerId = 1,
    ): void {
        const event = new MouseEvent(type, {
            bubbles: true,
            button: 0,
            clientX: x,
            clientY: y,
        });
        Object.defineProperties(event, {
            pointerId: { value: pointerId },
            isPrimary: { value: true },
            pointerType: { value: 'touch' },
        });
        fireEvent(target, event);
    }

    // Dựng ảnh ngang đã giải mã trong JSDOM để kiểm tọa độ pointer theo tỷ lệ thật.
    async function openCropForPointerTest() {
        const original = new File(['photo'], 'two-items.png', {
            type: 'image/png',
        });
        const cropped = new File(['crop'], 'vung-anh.png', {
            type: 'image/png',
        });
        jest.mocked(createImageRegionFile).mockResolvedValue(cropped);
        jest.mocked(mockProps.onCropImage).mockReturnValue(true);
        renderTarget({
            selectedImage: original,
            previewUrl: 'blob:test-preview',
        });
        fireEvent.click(screen.getByRole('button', { name: 'Chọn vùng ảnh' }));

        const dialog = screen.getByRole('dialog');
        const canvas = within(dialog).getByRole('button', {
            name: 'Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự',
        }) as HTMLButtonElement;
        const source = within(canvas).getByRole('img');
        Object.defineProperties(source, {
            naturalWidth: { value: 800 },
            naturalHeight: { value: 400 },
        });
        Object.defineProperty(canvas, 'setPointerCapture', {
            value: jest.fn(),
        });
        jest.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
            x: 0,
            y: 0,
            left: 0,
            top: 0,
            width: 400,
            height: 200,
            right: 400,
            bottom: 200,
            toJSON: () => ({}),
        });
        // Next Image gọi onLoad sau bước decode, kể cả khi test không tải ảnh thật.
        await act(async () => {
            fireEvent.load(source);
        });
        return { dialog, canvas, cropped };
    }

    // Chạm hai món khác nhau trước khi xác nhận phải dùng vùng của lần chạm cuối và chưa gửi ảnh.
    it('should let the user tap another item and shrink the preview before confirming', async () => {
        // Arrange
        const { dialog, canvas, cropped } = await openCropForPointerTest();

        // Act
        dispatchPointer(canvas, 'pointerdown', 100, 100);
        dispatchPointer(canvas, 'pointerup', 102, 99);
        dispatchPointer(canvas, 'pointerdown', 300, 100);
        dispatchPointer(canvas, 'pointerup', 300, 100);
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Thu khung' }),
        );

        // Assert
        expect(createImageRegionFile).not.toHaveBeenCalled();
        expect(
            within(dialog).getByRole('img', {
                name: 'Xem trước vùng ảnh sẽ dùng để tìm',
            }),
        ).toBeInTheDocument();
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Dùng vùng đã chọn' }),
        );
        await waitFor(() =>
            expect(mockProps.onCropImage).toHaveBeenCalledWith(
                {
                    file: cropped,
                    region: {
                        left: expect.closeTo(0.5714),
                        top: expect.closeTo(0.1428),
                        width: expect.closeTo(0.3572),
                        height: expect.closeTo(0.7144),
                    },
                },
                'blob:test-preview',
            ),
        );
        expect(mockProps.onStartSearch).not.toHaveBeenCalled();
    });

    // Chạm trong khung dời tâm nhưng giữ cỡ. Chạm hoặc nhả pointer khác trên tay nắm không sửa vùng.
    it('should recenter an existing region and keep its size on a corner tap', async () => {
        // Arrange
        const { dialog, canvas, cropped } = await openCropForPointerTest();
        const controls = within(dialog);
        const shrinkButton = controls.getByRole('button', {
            name: 'Thu khung',
        });
        expect(shrinkButton).toBeDisabled();

        // Act
        dispatchPointer(canvas, 'pointerdown', 100, 100);
        dispatchPointer(canvas, 'pointerup', 100, 100);
        dispatchPointer(canvas, 'pointerdown', 155, 100);
        dispatchPointer(canvas, 'pointerup', 250, 100, 2);
        dispatchPointer(canvas, 'pointerup', 155, 100);
        const handle = canvas.querySelector<HTMLElement>(
            '[data-crop-corner="top-left"]',
        )!;
        dispatchPointer(handle, 'pointerdown', 68, 12);
        dispatchPointer(canvas, 'pointerup', 68, 12);

        // Assert
        expect(controls.getByRole('button', { name: 'Thu khung' })).toBe(
            shrinkButton,
        );
        expect(shrinkButton).toBeEnabled();
        fireEvent.click(
            controls.getByRole('button', { name: 'Dùng vùng đã chọn' }),
        );
        await waitFor(() =>
            expect(mockProps.onCropImage).toHaveBeenCalledWith(
                {
                    file: cropped,
                    region: {
                        left: expect.closeTo(0.1525),
                        top: expect.closeTo(0.03),
                        width: expect.closeTo(0.47),
                        height: expect.closeTo(0.94),
                    },
                },
                'blob:test-preview',
            ),
        );
        expect(mockProps.onStartSearch).not.toHaveBeenCalled();
    });

    // Kéo từ sát mép ra ngoài tạo vùng quá nhỏ. Tọa độ kẹp trong ảnh không được biến lần kéo thành chạm.
    it('should not select a product when a drag starts at the edge and leaves the image', async () => {
        // Arrange
        const { dialog, canvas } = await openCropForPointerTest();

        // Act
        dispatchPointer(canvas, 'pointerdown', 2, 100);
        dispatchPointer(canvas, 'pointermove', -36, 100);
        dispatchPointer(canvas, 'pointerup', -50, 100);

        // Assert
        expect(
            within(dialog).getByRole('button', { name: 'Dùng vùng đã chọn' }),
        ).toBeDisabled();
        expect(createImageRegionFile).not.toHaveBeenCalled();
    });

    // Có thể quay lại toàn ảnh từ cùng hộp thoại và giữ nguyên ảnh gốc ở preview.
    it('should clear the applied region when the user chooses the whole image', () => {
        // Arrange
        const original = new File(['photo'], 'original.png', {
            type: 'image/png',
        });
        jest.mocked(mockProps.onCropImage).mockReturnValue(true);
        renderTarget({
            selectedImage: original,
            previewUrl: 'blob:test-preview',
            hasImageCrop: true,
        });

        // Act
        fireEvent.click(
            screen.getByRole('button', { name: 'Đổi vùng đã chọn' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Dùng toàn ảnh' }));

        // Assert
        expect(mockProps.onCropImage).toHaveBeenCalledWith(
            null,
            'blob:test-preview',
        );
        expect(mockProps.onStartSearch).not.toHaveBeenCalled();
    });

    // Xóa spy call giữa test để mỗi assertion chỉ phản ánh đúng một thao tác.
    afterEach(() => {
        jest.clearAllMocks();
    });

    // Render với prop override để test các trạng thái controlled do hook cung cấp.
    function renderTarget(
        overrides: Partial<ImageSearchPanelProps> = {},
    ): void {
        render(<ControlledImageSearchPanel {...mockProps} {...overrides} />);
    }

    // Ảnh chưa chọn thì nút tìm bị khóa và input chỉ nhận đúng ba MIME public.
    it('should show the empty picker and disable search before an image is selected', () => {
        // Arrange

        // Act
        renderTarget();

        // Assert
        expect(screen.getByText('Kéo ảnh vào đây')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Tìm tương tự' }),
        ).toBeDisabled();
        expect(
            screen.getByLabelText('Chọn ảnh để tìm sản phẩm tương tự'),
        ).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    });

    // Không để React truyền MouseEvent vào callback upload vốn chỉ nhận file đã lưu trong hook.
    it('should call image search without forwarding the button click event', () => {
        // Arrange
        const selectedImage = new File(['shoe image'], 'giay.png', {
            type: 'image/png',
        });
        renderTarget({ selectedImage, previewUrl: 'blob:test-preview' });

        // Act
        fireEvent.click(screen.getByRole('button', { name: 'Tìm tương tự' }));

        // Assert
        expect(mockProps.onStartSearch).toHaveBeenCalledTimes(1);
        expect(mockProps.onStartSearch).toHaveBeenCalledWith();
    });

    // File picker chuyển duy nhất file đã chọn cho hook để validation và preview dùng cùng một nguồn.
    it('should pass a selected image to the upload owner', () => {
        // Arrange
        const file = new File(['shoe image'], 'giay.png', {
            type: 'image/png',
        });
        renderTarget();

        // Act
        fireEvent.change(
            screen.getByLabelText('Chọn ảnh để tìm sản phẩm tương tự'),
            { target: { files: [file] } },
        );

        // Assert
        expect(mockProps.onSelectImage).toHaveBeenCalledWith(file);
        expect(mockProps.onSelectImage).toHaveBeenCalledTimes(1);
    });

    // Tên screenshot quen thuộc mở gợi ý trước khi tìm, còn bấm gợi ý chỉ mở ảnh tại chỗ.
    it.each([
        'Screenshot20261126.png',
        'Screen Shot - shop.webp',
        'Ảnh chụp màn hình 2026.jpg',
    ])('should offer crop guidance for %s without uploading', (name) => {
        // Arrange
        const screenshot = new File(['screenshot'], name, {
            type: 'image/png',
        });
        renderTarget({
            selectedImage: screenshot,
            previewUrl: 'blob:original',
        });

        // Act
        fireEvent.click(
            screen.getByRole('button', { name: 'Khoanh ảnh sản phẩm' }),
        );

        // Assert
        expect(screen.getByRole('dialog')).toHaveTextContent(
            'Giữ trọn dáng món bạn cần tìm.',
        );
        expect(
            screen.getByText('Ảnh có vẻ là ảnh chụp màn hình.'),
        ).toBeInTheDocument();
        expect(mockProps.onCropImage).not.toHaveBeenCalled();
        expect(mockProps.onStartSearch).not.toHaveBeenCalled();
    });

    // Ảnh thường và ảnh đã được khoanh giữ tương tác cũ, tránh nhắc người dùng lặp lại thao tác.
    it.each([
        { name: 'aotest.webp', hasImageCrop: false, hasActiveSearch: false },
        {
            name: 'screenshotless.png',
            hasImageCrop: false,
            hasActiveSearch: false,
        },
        { name: 'screenshot.png', hasImageCrop: true, hasActiveSearch: false },
        { name: 'screenshot.png', hasImageCrop: false, hasActiveSearch: true },
    ])(
        'should suppress the pre-search hint for %j',
        ({ name, hasImageCrop, hasActiveSearch }) => {
            // Arrange
            const selectedImage = new File(['photo'], name, {
                type: 'image/png',
            });

            // Act
            renderTarget({
                selectedImage,
                previewUrl: 'blob:original',
                hasImageCrop,
                hasActiveSearch,
            });

            // Assert
            expect(
                screen.queryByText('Ảnh có vẻ là ảnh chụp màn hình.'),
            ).not.toBeInTheDocument();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(mockProps.onStartSearch).not.toHaveBeenCalled();
        },
    );

    // Preview hiển thị file hiện tại và thao tác xóa được chuyển về hook để thu hồi object URL/session.
    it('should render the selected preview and clear it on request', () => {
        // Arrange
        const selectedImage = new File(['shoe image'], 'giay.png', {
            type: 'image/png',
        });
        renderTarget({ selectedImage, previewUrl: 'blob:test-preview' });

        // Act
        fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh' }));

        // Assert
        expect(
            screen.getByRole('img', {
                name: 'Ảnh bạn chọn để tìm sản phẩm tương tự',
            }),
        ).toHaveAttribute('src', 'blob:test-preview');
        expect(screen.getByText('giay.png')).toBeInTheDocument();
        expect(mockProps.onClearImage).toHaveBeenCalledTimes(1);
    });

    // Ảnh nhỏ mở được trong Dialog để người dùng xem toàn bộ file trước/sau khi chuyển sang trang kết quả.
    it('should show the full selected image in a preview dialog', () => {
        // Arrange
        const target = renderTarget;
        const selectedImage = new File(['shoe image'], 'giay.png', {
            type: 'image/png',
        });
        target({ selectedImage, previewUrl: 'blob:test-preview' });

        // Act
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Mở ảnh đã chọn ở kích thước lớn',
            }),
        );

        // Assert
        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveTextContent('giay.png');
        expect(
            within(dialog).getByRole('img', {
                name: 'Ảnh đầy đủ bạn đã chọn để tìm sản phẩm tương tự',
            }),
        ).toHaveAttribute('src', 'blob:test-preview');
    });

    // Khi chờ, nút gửi bị khóa và nhãn kết quả cũ nhường chỗ cho thông báo tải của trang.
    it('should disable submit and hide previous results while searching', () => {
        // Arrange
        const selectedImage = new File(['shoe image'], 'giay.png', {
            type: 'image/png',
        });

        // Act
        renderTarget({
            selectedImage,
            previewUrl: 'blob:test-preview',
            isSearching: true,
            mode: 'IMAGE_AND_TEXT',
        });

        // Assert
        expect(
            screen.getByRole('button', { name: 'Đang tìm…' }),
        ).toBeDisabled();
        expect(
            screen.queryByText('Kết quả kết hợp ảnh và mô tả chữ.'),
        ).not.toBeInTheDocument();
    });

    // Lỗi/fallback có copy riêng và nút retry gọi đúng callback do hook chọn theo loại lỗi.
    it('should show fallback and retryable errors without hiding their meaning', () => {
        // Arrange
        renderTarget({
            errorMessage: 'Dịch vụ tìm bằng ảnh đang bận.',
            retryLabel: 'Thử tìm lại',
            fallbackMode: true,
        });

        // Act
        fireEvent.click(screen.getByRole('button', { name: 'Thử tìm lại' }));

        // Assert
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Dịch vụ tìm bằng ảnh đang bận.',
        );
        expect(screen.getByRole('status')).toHaveTextContent(
            'Đang dùng mô tả chữ và bộ lọc hiện tại.',
        );
        expect(mockProps.onRetry).toHaveBeenCalledTimes(1);
    });
});
