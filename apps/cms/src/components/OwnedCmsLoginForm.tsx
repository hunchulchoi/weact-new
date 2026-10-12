'use client';
import {useRouter} from 'next/navigation';
import {useState} from 'react';

export function OwnedCmsLoginForm({demoEnabled=false}:{demoEnabled?:boolean}){
 const router=useRouter(),[login,setLogin]=useState(''),[password,setPassword]=useState(''),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 async function authenticate(body:{login:string,password:string}|{demo:true}){if(pending)return;setPending(true);setMessage('');
  try{const response=await fetch('/api/cms/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok){setMessage(response.status===401?'아이디 또는 비밀번호를 확인해 주세요.':response.status===503&&'demo'in body?'데모 계정을 사용할 수 없습니다. 관리자에게 확인해 주세요.':'로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');return;}
   setPassword('');router.replace('/admin/owned-drafts');router.refresh();
  }catch{setMessage('로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');}finally{setPending(false);}
 }
 async function submit(event:React.FormEvent<HTMLFormElement>){event.preventDefault();await authenticate({login,password});}
 return <form className="entry owned-login" onSubmit={submit}>
  <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
  <h1>위액트 CMS 로그인</h1><p>승인된 위액트 CMS 계정으로 로그인합니다.</p>
  <label>아이디<input name="username" value={login} onChange={event=>setLogin(event.target.value)} autoComplete="username" autoCapitalize="none" required maxLength={60}/></label>
  <label>비밀번호<input name="password" type="password" value={password} onChange={event=>setPassword(event.target.value)} autoComplete="current-password" required maxLength={4096}/></label>
  <p role={message?'alert':'status'} aria-live="polite">{message}</p><button className="button button-primary" type="submit" disabled={pending}>{pending?'로그인 중…':'로그인'}</button>
 {demoEnabled&&<button className="button" type="button" disabled={pending} onClick={()=>authenticate({demo:true})}>{pending?'로그인 중…':'데모 계정으로 로그인'}</button>}
 <p><a href="/">CMS 첫 화면</a></p>
 </form>;
}
