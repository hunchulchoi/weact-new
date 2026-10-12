import {OwnedCmsLoginForm} from '@/components/OwnedCmsLoginForm';
import {headers} from 'next/headers';
import {redirect} from 'next/navigation';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';
export const dynamic='force-dynamic';
export const metadata={title:'로그인'};
export default async function LoginPage(){
 const cookie=(await headers()).get('cookie');
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/login',{headers:{cookie:cookie??''}}));
 if(token){let authenticated=false;try{await ownedCmsSessionRuntime.resolve(token);authenticated=true;}catch{}if(authenticated)redirect('/admin');}
 const demoLogin=process.env.WEACT_CMS_DEMO_LOGIN_ID,demoPassword=process.env.WEACT_CMS_DEMO_LOGIN_PASSWORD;
 return <main id="main"><OwnedCmsLoginForm demo={demoLogin&&demoPassword?{login:demoLogin,password:demoPassword}:undefined}/></main>;
}
