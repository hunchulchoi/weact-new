import {headers} from 'next/headers';
import {OwnedAnimalList} from '@/components/OwnedAnimalWorkspace';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsAnimalRuntime} from '@/server/owned-cms-animal-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {OwnedAnimalServiceError} from '@/application/owned-animal-service';
export const dynamic='force-dynamic';
export const metadata={title:'개체관리'};
function Entry({message,login=false}:{message:string;login?:boolean}){return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>개체관리</h1><p role={login?'status':'alert'}>{message}</p><p><a className="button" href={login?'/admin/login':'/admin'}>{login?'CMS 계정으로 로그인':'관리 메뉴로 돌아가기'}</a></p></main>}
export default async function AnimalPage(){const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/animals',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)return <Entry message="로그인이 필요합니다." login/>;try{return <OwnedAnimalList page={await ownedCmsAnimalRuntime.list(token)}/>;}catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Entry message="로그인이 필요합니다." login/>;if(error instanceof OwnedAnimalServiceError&&error.code==='FORBIDDEN')return <Entry message="이 계정에는 개체관리 조회 권한이 없습니다."/>;return <Entry message="개체 초안을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."/>;}}
