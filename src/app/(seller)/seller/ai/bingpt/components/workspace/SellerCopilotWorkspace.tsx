// File này là composition root của Seller Copilot: ghép chat, composer và history.
// Auth, permission, shop scope và dữ liệu nguồn vẫn thuộc layout, hook và backend.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, LoaderCircle, PanelRightOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerTitle,
} from '@/components/ui/drawer';
import { ConversationHistoryPanel } from '../history/panel/ConversationHistoryPanel';
import { ConversationHistoryRail } from '../history/rail/ConversationHistoryRail';
import { SellerCopilotComposer } from '../chat/composer/SellerCopilotComposer';
import { SellerCopilotEmptyState } from '../chat/empty/SellerCopilotEmptyState';
import { SellerCopilotMessageList } from '../chat/messages/SellerCopilotMessageList';
import { useSellerCopilot } from '../../hooks/use-seller-copilot';
import type { SellerCopilotWorkspaceProps } from '../../types/workspace.types';

const SELLER_COPILOT_PATH = '/seller/ai/bingpt';

// Điều phối layout responsive và nối callback giữa hook Seller Copilot với các component trình bày.
// Route gốc tạo phiên mới; route con truyền ID để khôi phục đúng conversation khi mở link hoặc tải lại trang.
export default function SellerCopilotWorkspace({
    initialConversationId,
}: SellerCopilotWorkspaceProps) {
    const router = useRouter();
    const [isHistoryOpen, setIsHistoryOpen] = useState(true);
    const [isMobileViewport, setIsMobileViewport] = useState<boolean | null>(
        null,
    );
    const [isAtLatestMessage, setIsAtLatestMessage] = useState(true);
    const messageScrollRef = useRef<HTMLDivElement>(null);
    const composerRootRef = useRef<HTMLDivElement>(null);
    const shouldFollowGeneratedContentRef = useRef(true);
    const isProgrammaticScrollRef = useRef(false);
    const previousRouteConversationIdRef = useRef(initialConversationId);
    const {
        authSessionKey,
        messages,
        conversations,
        conversationId,
        interactionMode,
        setInteractionMode,
        isModeChanging,
        isStreaming,
        isLoadingHistory,
        isLoadingMoreHistory,
        hasMoreHistory,
        isLoadingMoreMessages,
        isLoadingConversation,
        hasMoreMessages,
        error,
        sendMessage,
        confirmAction,
        confirmActions,
        cancelActions,
        reviseAction,
        stop,
        loadConversation,
        loadMoreConversationMessages,
        loadMoreConversations,
        searchConversations,
        setConversationPinned,
        renameConversation,
        deleteConversation,
        startNewConversation,
    } = useSellerCopilot();
    const hasMessages = messages.length > 0;
    const isOpeningRoutedConversation =
        Boolean(initialConversationId) &&
        !error &&
        (conversationId !== initialConversationId || isLoadingConversation);

    const loadConversationRef = useRef(loadConversation);

    // Chuyển lịch sử sang Drawer khi viewport nhỏ; matchMedia bám đúng breakpoint xl của layout.
    useEffect(() => {
        const mobileViewport = window.matchMedia('(max-width: 1279px)');
        const syncViewport = () => {
            setIsMobileViewport(mobileViewport.matches);
            if (mobileViewport.matches) setIsHistoryOpen(false);
        };
        syncViewport();
        mobileViewport.addEventListener('change', syncViewport);
        return () => mobileViewport.removeEventListener('change', syncViewport);
    }, []);

    // Callback tải conversation đổi identity khi trạng thái stream đổi; ref giữ phiên bản mới nhất mà không kích hoạt nạp lại.
    useEffect(() => {
        loadConversationRef.current = loadConversation;
    }, [loadConversation]);

    // Tải lại khi đổi chat hoặc phiên owner, kể cả khi chứng thực vừa sẵn sàng sau lần render đầu.
    // Khi quay từ conversation về route gốc thì xóa session đang mở; lần vào trang gốc đầu tiên không reset thừa.
    useEffect(() => {
        if (initialConversationId && authSessionKey) {
            void loadConversationRef.current(initialConversationId);
        } else if (previousRouteConversationIdRef.current) {
            startNewConversation();
        }
        previousRouteConversationIdRef.current = initialConversationId;
    }, [initialConversationId, authSessionKey, startNewConversation]);

    // Tạo phiên sạch rồi trở về route gốc; drawer mobile được đóng để seller thấy ngay khung chat mới.
    const handleNewConversation = useCallback(() => {
        // Không reset conversation khi server đang lưu mode; hook vẫn bảo vệ trường hợp route đổi từ browser history.
        if (isModeChanging) return;
        startNewConversation();
        if (isMobileViewport) setIsHistoryOpen(false);
        if (conversationId) {
            router.push(SELLER_COPILOT_PATH, { scroll: false });
        }
    }, [
        conversationId,
        isMobileViewport,
        isModeChanging,
        router,
        startNewConversation,
    ]);

    // Chuyển conversation thành URL có ID riêng và đóng drawer mobile để nội dung vừa chọn không bị che.
    const handleSelectConversation = useCallback(
        (targetConversationId: string) => {
            // Chặn chọn từ history trong lúc mode session của conversation hiện tại chưa được xác nhận.
            if (isModeChanging) return;
            if (isMobileViewport) setIsHistoryOpen(false);
            router.push(
                `${SELLER_COPILOT_PATH}/${encodeURIComponent(targetConversationId)}`,
                { scroll: false },
            );
        },
        [isMobileViewport, isModeChanging, router],
    );

    // Nếu xóa phiên đang mở, điều hướng khỏi URL không còn hợp lệ sau khi backend xác nhận xóa thành công.
    const handleDeleteConversation = useCallback(
        async (targetConversationId: string) => {
            await deleteConversation(targetConversationId);
            if (targetConversationId === conversationId) {
                router.replace(SELLER_COPILOT_PATH, { scroll: false });
            }
        },
        [conversationId, deleteConversation, router],
    );

    // Giữ callback tải trang ổn định để danh sách history không đổi props theo mỗi token stream.
    const handleLoadMoreConversations = useCallback(() => {
        void loadMoreConversations();
    }, [loadMoreConversations]);

    // Gói thao tác pin thành callback ổn định; API chỉ được gọi từ hành động chủ động trong panel.
    const handleSetConversationPinned = useCallback(
        (id: string, isPinned: boolean) => {
            void setConversationPinned(id, isPinned);
        },
        [setConversationPinned],
    );

    // Đóng history theo cùng một callback cho drawer mobile và panel desktop.
    const handleCloseHistory = useCallback(() => {
        setIsHistoryOpen(false);
    }, []);

    // Drawer mobile và panel desktop dùng cùng dữ liệu/callback để giữ một hành vi lịch sử nhất quán.
    const historyPanelProps = {
        conversations,
        activeConversationId: conversationId,
        isLoading: isLoadingHistory,
        isLoadingMore: isLoadingMoreHistory,
        hasMore: hasMoreHistory,
        disabled: isStreaming || isModeChanging,
        onNewConversation: handleNewConversation,
        onSelectConversation: handleSelectConversation,
        onLoadMore: handleLoadMoreConversations,
        onSetConversationPinned: handleSetConversationPinned,
        onRenameConversation: renameConversation,
        onDeleteConversation: handleDeleteConversation,
        onSearch: searchConversations,
        onClose: handleCloseHistory,
    };

    // Bật lại chế độ bám cuối trước khi gửi câu hỏi mới để seller luôn nhìn thấy prompt,
    // placeholder assistant và token đầu tiên; thao tác cuộn thủ công sau đó vẫn có quyền tắt chế độ này.
    const handleSendMessage = useCallback(
        (message: string, selectedMode = interactionMode) => {
            shouldFollowGeneratedContentRef.current = true;
            setIsAtLatestMessage(true);
            void sendMessage(message, selectedMode);
        },
        [interactionMode, sendMessage],
    );

    // Nạp trang message cũ và bù lại độ cao đã thêm để dòng seller đang đọc giữ nguyên vị trí.
    // Nếu không bù scrollTop, mỗi lần load sẽ đẩy nội dung đang xem xuống và gây cảm giác giật.
    const loadOlderMessages = useCallback(async () => {
        const element = messageScrollRef.current;
        if (!element) return;

        const previousScrollHeight = element.scrollHeight;
        const previousScrollTop = element.scrollTop;
        await loadMoreConversationMessages();
        requestAnimationFrame(() => {
            const currentElement = messageScrollRef.current;
            if (!currentElement) return;
            currentElement.scrollTop =
                currentElement.scrollHeight -
                previousScrollHeight +
                previousScrollTop;
        });
    }, [loadMoreConversationMessages]);

    // Chỉ hiện nút quay xuống cuối khi seller đang xem phần tin nhắn cũ,
    // đồng thời kích hoạt tải thêm khi chạm vùng đầu của conversation.
    const handleMessageScroll = useCallback(
        (
            element: HTMLDivElement,
            shouldLoadOlder = true,
            shouldTrackUserIntent = true,
        ) => {
            const distanceToLatest =
                element.scrollHeight - element.scrollTop - element.clientHeight;
            const isAtLatest = distanceToLatest <= 24;

            // Sự kiện do code tạo ra khi bám token không được xem là người dùng rời đáy;
            // ngược lại, scroll event thật ở phía trên phải ngắt auto-follow để không kéo seller xuống lại.
            if (shouldTrackUserIntent && !isProgrammaticScrollRef.current) {
                shouldFollowGeneratedContentRef.current = isAtLatest;
            }
            setIsAtLatestMessage(isAtLatest);
            if (!shouldLoadOlder) return;
            if (
                element.scrollTop <= 120 &&
                hasMoreMessages &&
                !isLoadingMoreMessages
            ) {
                void loadOlderMessages();
            }
        },
        [hasMoreMessages, isLoadingMoreMessages, loadOlderMessages],
    );

    // Cuộn về tin nhắn mới nhất mà không gọi API; cờ programmatic ngăn event scroll nội bộ
    // vô tình tắt auto-follow trong lúc component đang đưa seller về cuối vùng đọc.
    const scrollToLatestMessage = useCallback(
        (behavior: ScrollBehavior = 'auto') => {
            const element = messageScrollRef.current;
            if (!element) return;
            isProgrammaticScrollRef.current = true;
            shouldFollowGeneratedContentRef.current = true;
            element.scrollTo({
                top: element.scrollHeight,
                behavior,
            });

            // Với behavior auto event thường chạy ngay; requestAnimationFrame vẫn giữ cờ qua một vòng render.
            requestAnimationFrame(() => {
                isProgrammaticScrollRef.current = false;
            });
        },
        [],
    );

    // Mỗi lần token làm message cao thêm, chỉ bám xuống cuối nếu seller chưa chủ động rời vị trí đó.
    // Hiệu ứng chạy theo toàn bộ messages thay vì chỉ messages.length để bắt cả token streaming trong cùng assistant.
    useEffect(() => {
        if (!hasMessages || !shouldFollowGeneratedContentRef.current) return;
        const frameId = requestAnimationFrame(() =>
            scrollToLatestMessage('auto'),
        );
        return () => cancelAnimationFrame(frameId);
    }, [hasMessages, isStreaming, messages, scrollToLatestMessage]);

    // Sau khi click một conversation, đưa vùng đọc về message mới nhất thay vì giữ scrollTop của phiên trước.
    // requestAnimationFrame bảo đảm danh sách message đã được render xong rồi mới đo scrollHeight.
    useEffect(() => {
        if (!conversationId || !hasMessages) return;
        shouldFollowGeneratedContentRef.current = true;
        const frameId = requestAnimationFrame(() =>
            scrollToLatestMessage('auto'),
        );
        return () => cancelAnimationFrame(frameId);
    }, [conversationId, hasMessages, scrollToLatestMessage]);

    // Đồng bộ trạng thái nút sau khi danh sách message thay đổi chiều cao do message mới hoặc streaming.
    useEffect(() => {
        const element = messageScrollRef.current;
        if (!element) return;
        handleMessageScroll(element, false, false);
    }, [handleMessageScroll, messages, isStreaming]);

    // Để nội dung cuối cuộn lên phía trên composer đang nổi; ResizeObserver theo cả textarea, banner Agent và cảnh báo nhập.
    useEffect(() => {
        const scrollElement = messageScrollRef.current;
        const composerElement = composerRootRef.current;
        if (!scrollElement || !composerElement) return;

        // Đo chiều cao thực tế để textarea và các dòng trạng thái không che message cuối.
        const syncComposerClearance = () => {
            const composerHeight = Math.ceil(
                composerElement.getBoundingClientRect().height,
            );
            scrollElement.style.paddingBottom = `${composerHeight + 16}px`;
        };
        // Khi panel tăng chiều cao và seller vẫn đang ở cuối, giữ câu trả lời mới nhất khỏi bị đẩy khuất.
        const handleComposerResize = () => {
            syncComposerClearance();
            if (!shouldFollowGeneratedContentRef.current) return;
            requestAnimationFrame(() => scrollToLatestMessage());
        };
        syncComposerClearance();
        const observer = new ResizeObserver(handleComposerResize);
        observer.observe(composerElement);
        return () => observer.disconnect();
    }, [scrollToLatestMessage]);

    return (
        <div
            className={`grid h-full min-h-0 w-full min-w-0 overflow-hidden bg-white pb-0 pl-4 pr-0 sm:pl-6 lg:pl-8 ${
                isHistoryOpen
                    ? 'gap-5 xl:grid-cols-[minmax(0,1fr)_270px]'
                    : 'gap-0 xl:grid-cols-[minmax(0,1fr)_56px]'
            }`}
        >
            <section className="relative flex min-h-0 min-w-0 flex-col bg-white">
                {!isHistoryOpen ? (
                    <div className="absolute right-4 top-3 z-10">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 rounded-lg bg-white/95 text-zinc-500 shadow-sm backdrop-blur hover:bg-zinc-100 hover:text-zinc-950 xl:hidden"
                            aria-label="Mở lịch sử trò chuyện"
                            title="Mở lịch sử trò chuyện"
                            onClick={() => setIsHistoryOpen(true)}
                        >
                            <PanelRightOpen className="size-4" />
                        </Button>
                    </div>
                ) : null}

                <div className="relative min-h-0 flex-1">
                    <div
                        ref={messageScrollRef}
                        onScroll={(event) =>
                            handleMessageScroll(event.currentTarget)
                        }
                        className="h-full overflow-y-auto overscroll-contain px-4 pr-5 pt-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-5 sm:pt-8"
                    >
                        {isLoadingMoreMessages ? (
                            <p className="pb-3 text-center text-xs text-zinc-400">
                                Đang tải thêm tin nhắn cũ...
                            </p>
                        ) : null}
                        {hasMessages ? (
                            <SellerCopilotMessageList
                                messages={messages}
                                isStreaming={isStreaming}
                                onSendMessage={handleSendMessage}
                                onConfirmAction={(messageId, proposal) =>
                                    void confirmAction(messageId, proposal)
                                }
                                onCancelActions={(messageId, ids) =>
                                    void cancelActions(messageId, ids)
                                }
                                onConfirmActions={(messageId, proposals) =>
                                    void confirmActions(messageId, proposals)
                                }
                                onReviseAction={(
                                    messageId,
                                    proposal,
                                    nextAvailable,
                                ) =>
                                    void reviseAction(
                                        messageId,
                                        proposal,
                                        nextAvailable,
                                    )
                                }
                            />
                        ) : isLoadingConversation ||
                          isOpeningRoutedConversation ? (
                            <div
                                className="flex min-h-[calc(100dvh-13rem)] items-center justify-center gap-2 text-sm text-zinc-500"
                                role="status"
                                aria-live="polite"
                            >
                                <LoaderCircle className="size-4 animate-spin" />
                                <span>Đang mở cuộc trò chuyện...</span>
                            </div>
                        ) : conversationId || initialConversationId ? (
                            <div className="flex min-h-[calc(100dvh-13rem)] flex-col items-center justify-center gap-3 px-4 text-center text-sm text-zinc-500">
                                <p>
                                    {error
                                        ? 'Không thể tải nội dung cuộc trò chuyện.'
                                        : 'Cuộc trò chuyện này chưa có tin nhắn.'}
                                </p>
                                {error ? (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            const targetId =
                                                initialConversationId ??
                                                conversationId;
                                            if (targetId)
                                                void loadConversation(targetId);
                                        }}
                                    >
                                        Thử mở lại
                                    </Button>
                                ) : null}
                            </div>
                        ) : (
                            <SellerCopilotEmptyState
                                interactionMode={interactionMode}
                                onSelectPrompt={(prompt) =>
                                    handleSendMessage(prompt)
                                }
                            />
                        )}
                    </div>

                    {/* Khi auto-follow đang bật, trạng thái scroll tạm thời trong một frame không được làm nháy nút; */}
                    {/* nút chỉ xuất hiện sau khi seller thật sự rời khỏi cuối vùng đọc. */}
                    {hasMessages &&
                    !isAtLatestMessage &&
                    !shouldFollowGeneratedContentRef.current ? (
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="absolute bottom-[7.25rem] left-1/2 z-30 size-9 -translate-x-1/2 rounded-full border-zinc-300 bg-white/95 text-zinc-700 shadow-md backdrop-blur transition-transform hover:-translate-x-1/2 hover:-translate-y-0.5 hover:bg-white"
                            aria-label="Cuộn xuống tin nhắn mới nhất"
                            title="Cuộn xuống tin nhắn mới nhất"
                            onClick={() => scrollToLatestMessage()}
                        >
                            <ArrowDown className="size-4" />
                        </Button>
                    ) : null}

                    {/* Composer nổi trên message layer; vùng nền mờ giữ phần nội dung phía sau vẫn nhận diện được. */}
                    <SellerCopilotComposer
                        rootRef={composerRootRef}
                        interactionMode={interactionMode}
                        isStreaming={isStreaming}
                        isModeChanging={isModeChanging}
                        isConversationLoading={
                            isLoadingConversation || isOpeningRoutedConversation
                        }
                        showNotice={hasMessages && isAtLatestMessage}
                        onInteractionModeChange={setInteractionMode}
                        onSendMessage={handleSendMessage}
                        onStop={stop}
                    />
                    {error ? (
                        <p
                            role="alert"
                            className="absolute bottom-1 left-0 right-0 z-30 text-center text-xs text-red-600"
                        >
                            {error}
                        </p>
                    ) : null}
                </div>
            </section>

            {isMobileViewport === null ? (
                // Chưa đọc breakpoint: ẩn panel ở mobile nhưng vẫn giữ panel desktop ngay trong lần paint đầu.
                <div className="hidden h-full xl:block">
                    <ConversationHistoryPanel {...historyPanelProps} />
                </div>
            ) : isMobileViewport ? (
                <Drawer
                    open={isHistoryOpen}
                    onOpenChange={setIsHistoryOpen}
                    swipeDirection="right"
                >
                    <DrawerContent className="w-[min(86vw,320px)] sm:w-80">
                        <div className="sr-only">
                            <DrawerTitle>Lịch sử trò chuyện BinGPT</DrawerTitle>
                            <DrawerDescription>
                                Tìm, mở hoặc tạo cuộc trò chuyện với trợ lý bán
                                hàng.
                            </DrawerDescription>
                        </div>
                        <ConversationHistoryPanel
                            {...historyPanelProps}
                            isDrawer
                        />
                    </DrawerContent>
                </Drawer>
            ) : isHistoryOpen ? (
                <ConversationHistoryPanel {...historyPanelProps} />
            ) : (
                // Rail thu gọn dùng cùng handler tạo phiên để URL cũng trở về route gốc nếu đang ở conversation detail.
                <ConversationHistoryRail
                    onOpen={() => setIsHistoryOpen(true)}
                    onNewConversation={() => {
                        handleNewConversation();
                        setIsHistoryOpen(true);
                    }}
                />
            )}
        </div>
    );
}
