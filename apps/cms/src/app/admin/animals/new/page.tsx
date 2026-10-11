import {headers} from 'next/headers';
import {OwnedAnimalEditor} from '@/components/OwnedAnimalWorkspace';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsAnimalRuntime} from '@/server/owned-cms-animal-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {OwnedAnimalServiceError} from '@/application/owned-animal-service';
export const dynamic='force-dynamic';
export const metadata={title:'새 구조 동물 기록'};
function Entry({message,login=false}:{message:string;login?:boolean}){return <main id="main" className="entry"><h1>새 구조 동물 기록</h1><p role={login?'status':'alert'}>{message}</p><a className="button" href={login?'/admin/login':'/admin/animals'}>{login?'CMS 계정으로 로그인':'개체 목록으로 돌아가기'}</a></main>}
export default async function NewAnimalPage(){const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/animals/new',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)return <Entry message="로그인이 필요합니다." login/>;try{const page=await ownedCmsAnimalRuntime.list(token);if(!page.operations.create)return <Entry message="이 계정에는 새 동물 초안 작성 권한이 없습니다."/>;return <OwnedAnimalEditor record={null} canEdit/>;}catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Entry message="로그인이 필요합니다." login/>;if(error instanceof OwnedAnimalServiceError&&error.code==='FORBIDDEN')return <Entry message="개체관리 조회 권한을 확인할 수 없습니다."/>;return <Entry message="개체관리 권한을 확인하지 못했습니다."/>;}}
