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
  const query=parsePublicAnimalsPageQuery(await searchParams),page=await new PostgresLegacyPublicReadRepository(db.pool).animals(query);
  const current=await ownedCmsSessionRuntime.resolve(token);if(current.identityVersion!==proof.identityVersion)throw new CmsSessionError('AUTH_REQUIRED');
  const href=(tab:PublicAnimalTab,p=1)=>'/admin/animals?'+new URLSearchParams({tab,page:String(p),...(query.q?{q:query.q}:{})});
  return <main id="main" className="cms-catalog"><div className="cms-catalog-heading"><div><p className="cms-eyebrow">ANIMAL RECORDS</p><h1>개체관리</h1><p>기존 공개 개체의 보호·입양 정보를 확인합니다.</p></div><a className="button" href="/admin/animals/drafts">비공개 개체 초안</a></div>
   <nav className="cms-catalog-tabs" aria-label="개체 분류">{(Object.keys(tabs) as PublicAnimalTab[]).map(tab=><a key={tab} href={href(tab)} aria-current={query.tab===tab?'page':undefined}>{tabs[tab]}</a>)}</nav>
   <form className="cms-catalog-filters" action="/admin/animals"><input type="hidden" name="tab" value={query.tab}/><label><span className="sr-only">개체 이름 검색</span><input name="q" defaultValue={query.q} placeholder="이름으로 검색" maxLength={100}/></label><button className="button">검색</button></form>
   <p className="cms-catalog-count">{tabs[query.tab]} 총 {page.total.toLocaleString('ko-KR')}마리 · {page.page}페이지</p><div className="cms-catalog-table"><table aria-label="개체 목록"><thead><tr><th>이름</th><th>종·품종</th><th>성별</th><th>입양 상태</th><th>신청 상태</th><th>상세</th></tr></thead><tbody>{page.items.map(a=><tr key={a.publicId}><td><a href={'/public/animals/'+a.publicId}>{a.name}</a></td><td>{a.breedLabel??(a.species==='dog'?'강아지':a.species==='cat'?'고양이':a.species)}</td><td>{a.sex==='female'?'암컷':a.sex==='male'?'수컷':'미상'}</td><td>{a.adoptionStatus==='adopted'?'입양 완료':'입양 대기'}</td><td>{a.applicationStatus==='open'?'신청 가능':a.applicationStatus==='under_review'?'심사 중':'마감'}</td><td><a href={'/public/animals/'+a.publicId}>프로필 보기 ↗</a></td></tr>)}</tbody></table>{page.items.length===0&&<p className="cms-catalog-empty">검색 조건에 맞는 개체가 없습니다.</p>}</div>
   <nav className="cms-catalog-pagination" aria-label="개체 페이지">{page.page>1&&<a className="button" href={href(query.tab,page.page-1)}>이전</a>}<span>{page.page}페이지</span>{page.hasMore&&<a className="button" href={href(query.tab,page.page+1)}>다음</a>}</nav>
  </main>;
 }catch(e){if(e instanceof CmsSessionError&&e.code==='AUTH_REQUIRED')redirect('/admin/login');return <main id="main" className="cms-catalog"><h1>개체관리</h1><p role="alert">개체 정보를 불러오지 못했습니다. 검색 조건을 확인하고 다시 시도해 주세요.</p><a className="button" href="/admin/animals">목록 다시 불러오기</a></main>;}
}
