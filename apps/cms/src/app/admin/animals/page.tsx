import { NativeAdminSection } from '../native-admin-section';
import {headers} from 'next/headers';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';
import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
export const dynamic='force-dynamic';
function Denied({login=false}:{login?:boolean}){return <main id="main" className="entry"><h1>개체관리</h1><p role="status">{login?'로그인이 필요합니다.':'개체관리 권한을 확인할 수 없습니다.'}</p><a className="button" href="/admin/login">CMS 계정으로 로그인</a></main>;}
export default async function AnimalPage(_props?:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 const cookie=(await headers()).get('cookie');
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/animals',{headers:{cookie:cookie??''}}));
 if(!token)return <Denied login/>;
 try{
  const session=await ownedCmsSessionRuntime.resolve(token),grant=await cmsPostgresRuntime().access.resolve(session.actorId,'animals');
  if(grant?.actorId!==session.actorId||grant.resource!=='animals'||grant.view!==true)return <Denied/>;
  return <NativeAdminSection title="개체관리" description="구조 동물 자료를 관리합니다."/>;
 }catch{return <Denied/>;}
}
