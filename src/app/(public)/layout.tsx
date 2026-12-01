// Layout công khai bố trí Header, nội dung và Footer; context dùng chung lấy từ root layout.

import { Header } from '@/components/layout/shared/header';
import { Footer } from '@/components/layout/shared/footer';

// Dùng cùng Header với khu vực tài khoản để khách tìm sản phẩm từ mọi trang công khai.
export default function PublicLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="flex min-h-screen flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
        </div>
    );
}
