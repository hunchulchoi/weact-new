import { NativeAdminSection } from '../native-admin-section';
export const dynamic='force-dynamic';
export default function AnimalPage(_props?:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){return <NativeAdminSection title="개체관리" description="구조 동물 자료를 관리합니다."/>;}
