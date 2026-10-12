import {headers} from 'next/headers';
import {redirect} from 'next/navigation';
import {CmsCatalogWorkspace} from '@/components/CmsCatalogWorkspace';
import {catalogSelection} from '@/lib/catalog-selection';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';
import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
export const dynamic='force-dynamic';
export const metadata={title:'활동 소식 관리'};
export default async function ContentPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/content',{headers:{cookie:(await headers()).get('cookie')??''}}));
 if(!token)redirect('/admin/login');
 try{
  const proof=await ownedCmsSessionRuntime.resolve(token),reader=cmsPostgresRuntime().legacyCmsReads;
  const workspace=await reader.workspace(proof.actorId),resources=workspace.resources.filter(r=>r.type==='stories'&&r.operations.view);
  const selection=catalogSelection(await searchParams,resources.map(r=>r.id));
  const page=await reader.items(proof.actorId,{resource:selection.resource!,...selection.filters,page:selection.page,perPage:20});
  const document=selection.id?await reader.detail(proof.actorId,selection.resource!,selection.id):null;
  const current=await ownedCmsSessionRuntime.resolve(token);if(current.identityVersion!==proof.identityVersion)throw new CmsSessionError('AUTH_REQUIRED');
  return <CmsCatalogWorkspace resources={resources} selection={selection} page={page} initialDocument={document}/>;
 }catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')redirect('/admin/login');return <main id="main" className="cms-catalog"><h1>활동 소식</h1><p role="alert">활동 소식을 불러오지 못했습니다. 검색 조건과 접근 권한을 확인해 주세요.</p><a className="button" href="/admin/content">목록 다시 불러오기</a></main>;}
}
