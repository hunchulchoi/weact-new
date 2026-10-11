import {headers} from 'next/headers';
import {AnimalWorkspace} from '@/components/AnimalWorkspace';
import {EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters} from '@/contracts/domain-animals';
import {animalFilters} from '@/server/animal-value';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {animalManagementRuntime} from '@/server/animal-management-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {AnimalManagementServiceError} from '@/application/animal-management-service';
export const dynamic='force-dynamic';
export const metadata={title:'개체관리'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Search=Record<string,string|string[]|undefined>;
function filters(query:Search):{filters:DomainAnimalFilters;id:string|null}{
 const allowed=new Set(['q','offset','protection','adoption','application','publication','publicTab','id']);
 if(Object.keys(query).some(key=>!allowed.has(key)))throw new AnimalManagementServiceError('INVALID_REQUEST');
 const raw:Record<string,unknown>={...EMPTY_ANIMAL_FILTERS};let id:string|null=null;
 for(const [key,value] of Object.entries(query)){
  if(typeof value!=='string')throw new AnimalManagementServiceError('INVALID_REQUEST');
  if(key==='id'){if(!UUID.test(value))throw new AnimalManagementServiceError('INVALID_REQUEST');id=value;continue;}
  if(key==='offset'){if(!/^(?:0|[1-9][0-9]*)$/.test(value))throw new AnimalManagementServiceError('INVALID_REQUEST');raw.offset=Number(value);continue;}
  raw[key]=value;
 }
 try{return {filters:animalFilters(raw),id};}catch{return (()=>{throw new AnimalManagementServiceError('INVALID_REQUEST')})();}
}
function Entry({message,login=false}:{message:string;login?:boolean}){return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>개체관리</h1><p role={login?'status':'alert'}>{message}</p><p><a className="button" href={login?'/admin/login':'/admin'}>{login?'CMS 계정으로 로그인':'관리 메뉴로 돌아가기'}</a></p></main>}
export default async function AnimalPage({searchParams}:{searchParams?:Promise<Search>}={}){
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/animals',{headers:{cookie:(await headers()).get('cookie')??''}}));
 if(!token)return <Entry message="로그인이 필요합니다." login/>;
 try{
  const initial=filters(searchParams?await searchParams:{});
  const [initialPage,initialDetail]=await Promise.all([animalManagementRuntime.list(token,initial.filters),initial.id?animalManagementRuntime.detail(token,initial.id):Promise.resolve(null)]);
  return <AnimalWorkspace actorLabel="CMS 담당자" initialPage={initialPage} initialFilters={initial.filters} initialDetail={initialDetail} photosEnabled={false}/>;
 }catch(error){
  if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Entry message="로그인이 필요합니다." login/>;
  if(error instanceof AnimalManagementServiceError&&error.code==='FORBIDDEN')return <Entry message="이 계정에는 개체관리 조회 권한이 없습니다."/>;
  return <Entry message="개체 자료를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."/>;
 }
}
