import { NativeAdminSection } from '../native-admin-section';
export const dynamic='force-dynamic';
export default function DashboardPage(_props?:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){return <NativeAdminSection title="관리자 대시보드" description="위액트 CMS 관리 메뉴를 확인합니다."/>;}
