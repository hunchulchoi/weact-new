import { NativeAdminSection } from '../native-admin-section';
export const dynamic='force-dynamic';
export default function ClientPermissionsPage(_props?:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){return <NativeAdminSection title="메뉴 권한" description="CMS 관리 메뉴 접근 권한을 설정합니다."/>;}
