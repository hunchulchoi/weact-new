import { NativeAdminSection } from '../native-admin-section';
export const dynamic='force-dynamic';
export default async function ClientAccountsPage(_props?:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){return await NativeAdminSection({title:'클라이언트 계정',description:'관리자 계정과 클라이언트 접근을 관리합니다.'});}
