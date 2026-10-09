import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: { default: '위액트 CMS', template: '%s · 위액트 CMS' },
  description: '위액트의 안내와 활동 소식을 관리합니다.',
  robots: { index: false, follow: false },
  icons: { icon: '/favicon.ico' },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body><a className="skip-link" href="#main">본문으로 바로가기</a>{children}</body></html>;
}
