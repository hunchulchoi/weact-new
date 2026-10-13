import {CmsPagination} from '@/components/CmsPagination';
import {CmsLiveFilters} from '@/components/CmsLiveFilters';
import {cmsAnimalSort} from '@/lib/cms-animal-sort';
import {CmsAnimalGrid} from '@/components/CmsAnimalGrid';
import {headers} from 'next/headers';
import {redirect} from 'next/navigation';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';
import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {parsePublicAnimalsPageQuery} from '@/server/public-animals-page';
import type {PublicAnimalTab} from '@/contracts/public-animals';
import {CmsSessionError} from '@/application/cms-session-resolver';
export const dynamic='force-dynamic';
export const metadata={title:'개체관리'};
const tabs:Record<PublicAnimalTab,string>={available:'입양 모집',preparing:'입양 준비',adopted:'입양 완료',honorary:'명예의 전당'};
export default async function AnimalPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/animals',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)redirect('/admin/login');
 try{
  const proof=await ownedCmsSessionRuntime.resolve(token),db=cmsPostgresRuntime(),grant=await db.access.resolve(proof.actorId,'animals');
  if(grant?.actorId!==proof.actorId||grant.resource!=='animals'||!grant.view)return <main id="main" className="cms-catalog"><h1>개체관리</h1><p role="alert">개체관리 조회 권한이 없습니다.</p></main>;
  const {sort:rawSort,...filters}=await searchParams,sort=cmsAnimalSort(rawSort),query=parsePublicAnimalsPageQuery(filters),page=await new PostgresLegacyPublicReadRepository(db.pool).animals(query,sort);
  const current=await ownedCmsSessionRuntime.resolve(token);if(current.identityVersion!==proof.identityVersion)throw new CmsSessionError('AUTH_REQUIRED');
  const href=(tab:PublicAnimalTab,p=1)=>'/admin/animals?'+new URLSearchParams({tab,page:String(p),sort,...(query.q?{q:query.q}:{}),...(query.species?{species:query.species}:{}),...(query.sex?{sex:query.sex}:{})});
  return <main id="main" className="cms-catalog"><div className="cms-catalog-heading"><div><p className="cms-eyebrow">ANIMAL RECORDS</p><h1>개체관리</h1><p>기존 공개 개체의 보호·입양 정보를 확인합니다.</p></div><div className="cms-catalog-actions">{grant.create&&<a className="button button-primary" href="/admin/animals/new">새 구조 동물 기록</a>}<a className="button" href="/admin/animals/drafts">비공개 개체 초안</a></div></div>
   <nav className="cms-catalog-tabs" aria-label="개체 분류">{(Object.keys(tabs) as PublicAnimalTab[]).map(tab=><a key={tab} href={href(tab)} aria-current={query.tab===tab?'page':undefined}>{tabs[tab]}</a>)}</nav>
   <CmsLiveFilters action="/admin/animals" hidden={{tab:query.tab}} fields={[
    {name:'q',label:'이름으로 검색',value:query.q},
    {name:'species',label:'동물 종류',value:query.species??'',options:[{value:'',label:'전체 종류'},{value:'dog',label:'개'},{value:'cat',label:'고양이'},{value:'rabbit',label:'토끼'},{value:'goat',label:'염소'},{value:'unknown',label:'기타'}]},
    {name:'sex',label:'성별',value:query.sex??'',options:[{value:'',label:'전체 성별'},{value:'female',label:'암컷'},{value:'male',label:'수컷'},{value:'unknown',label:'미상'}]},
    {name:'sort',label:'정렬',value:sort,options:[{value:'name_asc',label:'이름 오름차순'},{value:'name_desc',label:'이름 내림차순'},{value:'age_asc',label:'나이 오름차순'},{value:'age_desc',label:'나이 내림차순'},{value:'weight_asc',label:'체중 오름차순'},{value:'weight_desc',label:'체중 내림차순'}]},
   ]}/>
   <p className="cms-catalog-count">{tabs[query.tab]} 총 {page.total.toLocaleString('ko-KR')}마리 · {page.page}페이지</p><CmsAnimalGrid items={page.items} sort={sort} query={query}/>
   <CmsPagination page={page.page} total={page.total} perPage={page.perPage} label="개체 페이지" href={target=>href(query.tab,target)}/>
  </main>;
 }catch(e){if(e instanceof CmsSessionError&&e.code==='AUTH_REQUIRED')redirect('/admin/login');return <main id="main" className="cms-catalog"><h1>개체관리</h1><p role="alert">개체 정보를 불러오지 못했습니다. 검색 조건을 확인하고 다시 시도해 주세요.</p><a className="button" href="/admin/animals">목록 다시 불러오기</a></main>;}
}
