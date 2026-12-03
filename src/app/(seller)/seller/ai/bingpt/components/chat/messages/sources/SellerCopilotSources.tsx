// Component ghi nguồn tài liệu thành nhãn ngắn và badge tên tài liệu dưới câu trả lời, không dựng card lớn.
// Nguồn mới dùng title có cấu trúc; label cũ được phân tích làm phương án tương thích dữ liệu lịch sử.
'use client';

import { Button } from '@/components/ui/button';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import type { SellerCopilotSourcesProps } from '../../../../types/chat/seller-copilot-chat.types';
import type { SellerCopilotCitation } from '@/services/seller/types/seller-copilot.types';

// Gom các citation theo tài liệu để nhiều đoạn từ cùng một file chỉ tạo một badge.
// Hàm chỉ chuẩn hóa tên hiển thị; không biến section, excerpt hay nội dung retrieval thành nguồn mới.
function groupCitationSources(citations: SellerCopilotCitation[]) {
    const documents = new Map<
        string,
        { title: string; citations: SellerCopilotCitation[] }
    >();

    for (const citation of citations) {
        const title = resolveCitationTitle(citation);
        const documentId = citation.documentId || title;
        const document = documents.get(documentId) ?? {
            title,
            citations: [],
        };
        document.citations.push(citation);
        documents.set(documentId, document);
    }

    return [...documents.entries()].map(([id, document]) => ({
        id,
        title: document.title,
        citations: document.citations,
    }));
}

// Ưu tiên tên tài liệu có cấu trúc; citation cũ chỉ có label theo dạng `Tên tài liệu · Đường dẫn mục`.
function resolveCitationTitle(citation: SellerCopilotCitation): string {
    const legacyTitle = citation.label.split(' · ')[0]?.trim();
    return citation.title?.trim() || legacyTitle || citation.label.trim();
}

// Mở đúng đoạn nguồn đã dùng cho câu trả lời; tài liệu cũ chỉ có title vẫn hiển thị được.
export function SellerCopilotSources({ citations }: SellerCopilotSourcesProps) {
    if (!citations.length) return null;

    const documents = groupCitationSources(citations);

    return (
        <div
            aria-label="Nguồn thông tin"
            className="mt-3 flex flex-wrap items-center gap-2 text-xs leading-5 text-zinc-500"
        >
            <span className="font-medium text-zinc-600">Nguồn:</span>
            {documents.map((document) => (
                <Popover key={document.id}>
                    <PopoverTrigger asChild>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-auto max-w-full whitespace-normal py-1 text-left text-xs"
                        >
                            {document.title}
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent
                        align="start"
                        aria-label={document.title}
                        className="max-h-[55dvh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto p-4"
                    >
                        <h3 className="mb-3 font-semibold">{document.title}</h3>
                        {document.citations.map((citation) => (
                            <div
                                key={citation.id}
                                className="mb-3 break-words text-sm last:mb-0"
                            >
                                <p className="font-medium">
                                    {citation.sectionPath?.join(' › ')}
                                </p>
                                <p className="whitespace-pre-wrap">
                                    {citation.content ||
                                        citation.excerpt ||
                                        citation.label}
                                </p>
                            </div>
                        ))}
                    </PopoverContent>
                </Popover>
            ))}
        </div>
    );
}
