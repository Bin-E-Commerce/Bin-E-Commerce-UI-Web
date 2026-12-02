// Kiểm tra ô nhập chọn đúng chế độ từ lệnh đầu câu và chỉ gửi nội dung sau khi đổi mode.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SellerCopilotComposer } from './SellerCopilotComposer';

describe('SellerCopilotComposer', () => {
    // Lệnh giá tiếng Việt, kể cả Unicode tách dấu, phải chuyển từ Dữ liệu shop sang Agent trước khi gửi.
    it.each(['@giá', '@giá'.normalize('NFD'), '@gia'])(
        'should send the price command %s in Agent mode',
        async (command) => {
            // Arrange
            const onInteractionModeChange = jest.fn().mockResolvedValue(true);
            const onSendMessage = jest.fn();
            const message = `${command} đổi SKU DEMO-001 thành 150.000đ`;
            render(
                <SellerCopilotComposer
                    interactionMode="shop_data"
                    isStreaming={false}
                    isModeChanging={false}
                    isConversationLoading={false}
                    showNotice={false}
                    onInteractionModeChange={onInteractionModeChange}
                    onSendMessage={onSendMessage}
                    onStop={jest.fn()}
                />,
            );
            fireEvent.change(screen.getByRole('textbox'), {
                target: { value: message },
            });

            // Act
            fireEvent.click(
                screen.getByRole('button', { name: 'Gửi câu hỏi' }),
            );

            // Assert
            await waitFor(() => {
                expect(onInteractionModeChange).toHaveBeenCalledWith('agent');
                expect(onSendMessage).toHaveBeenCalledWith(message, 'agent');
            });
        },
    );

    // Tiền tố dài hơn không được tự bật Agent chỉ vì bắt đầu bằng cùng các ký tự.
    it('should keep Shop Data mode for a longer token', () => {
        // Arrange
        const onInteractionModeChange = jest.fn();
        const onSendMessage = jest.fn();
        const message = '@giá-thử Doanh thu 30 ngày qua';
        render(
            <SellerCopilotComposer
                interactionMode="shop_data"
                isStreaming={false}
                isModeChanging={false}
                isConversationLoading={false}
                showNotice={false}
                onInteractionModeChange={onInteractionModeChange}
                onSendMessage={onSendMessage}
                onStop={jest.fn()}
            />,
        );
        fireEvent.change(screen.getByRole('textbox'), {
            target: { value: message },
        });

        // Act
        fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }));

        // Assert
        expect(onInteractionModeChange).not.toHaveBeenCalled();
        expect(onSendMessage).toHaveBeenCalledWith(message, 'shop_data');
    });
});
