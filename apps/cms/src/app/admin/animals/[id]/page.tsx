import {headers} from 'next/headers';
import {OwnedAnimalEditor} from '@/components/OwnedAnimalWorkspace';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsAnimalRuntime} from '@/server/owned-cms-animal-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {OwnedAnimalServiceError} from '@/application/owned-animal-service';
export const dynamic='force-dynamic';
export const metadata={title:'구조 동물 기록'};
function Entry({message,login=false}:{message:string;login?:boolean}){return <main id="main" className="entry"><h1>구조 동물 기록</h1><p role={login?'status':'alert'}>{message}</p><a className="button" href={login?'/admin/login':'/admin/animals'}>{login?'CMS 계정으로 로그인':'개체 목록으로 돌아가기'}</a></main>}
export default async function AnimalDetailPage({params}:{params:Promise<{id:string}>}){const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/animals/detail',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)return <Entry message="로그인이 필요합니다." login/>;try{const {id}=await params;const [record,page]=await Promise.all([ownedCmsAnimalRuntime.detail(token,id),ownedCmsAnimalRuntime.list(token)]);return <OwnedAnimalEditor record={record} canEdit={page.operations.edit}/>;}catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Entry message="로그인이 필요합니다." login/>;if(error instanceof OwnedAnimalServiceError&&error.code==='NOT_FOUND')return <Entry message="동물 기록을 찾을 수 없습니다."/>;if(error instanceof OwnedAnimalServiceError&&error.code==='FORBIDDEN')return <Entry message="이 계정에는 개체관리 조회 권한이 없습니다."/>;return <Entry message="동물 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."/>;}}
