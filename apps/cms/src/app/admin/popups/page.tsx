import { NativeAdminSection } from '../native-admin-section';
export const dynamic='force-dynamic';
export default function PopupPage(_props?:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){return <NativeAdminSection title="팝업 관리" description="사이트 팝업을 관리합니다."/>;}
