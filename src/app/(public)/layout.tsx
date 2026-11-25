import { Header } from '@/components/layout/shared/header';
import { Footer } from '@/components/layout/shared/footer';
import { ImageSearchIntentProvider } from '@/features/product-search/components/image-search/ImageSearchIntentProvider';

// Giữ file ảnh tìm kiếm trong bộ nhớ xuyên route từ ô header đến trang sản phẩm.
export default function PublicLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <ImageSearchIntentProvider>
            <div className="flex min-h-screen flex-col">
                <Header />
                <main className="flex-1">{children}</main>
                <Footer />
            </div>
        </ImageSearchIntentProvider>
    );
}
