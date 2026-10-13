'use client';
import {useRouter} from 'next/navigation';
import {useState} from 'react';

export function OwnedCmsLoginForm({demoEnabled=false}:{demoEnabled?:boolean}){
 const router=useRouter(),[login,setLogin]=useState(''),[password,setPassword]=useState(''),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 async function authenticate(body:{login:string,password:string}|{demo:true}){if(pending)return;setPending(true);setMessage('');
  try{const response=await fetch('/api/cms/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok){setMessage(response.status===401?'아이디 또는 비밀번호를 확인해 주세요.':response.status===503&&'demo'in body?'데모 계정을 사용할 수 없습니다. 관리자에게 확인해 주세요.':'로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');return;}
   setPassword('');router.replace('/admin');router.refresh();
  }catch{setMessage('로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');}finally{setPending(false);}
 }
 async function submit(event:React.FormEvent<HTMLFormElement>){event.preventDefault();await authenticate({login,password});}
 return <div className="cms-login-layout"><section className="cms-login-story" aria-label="위액트 CMS 소개"><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" width="149" height="81" alt="WEACT"/></a><div><p className="cms-eyebrow">WEACT WORKSPACE</p><h2>변화를 만드는 이야기,<br/>여기서 시작합니다.</h2><p>위액트의 소식과 동물 기록, 운영 일정을<br/>한곳에서 차분하게 관리하세요.</p></div><p className="cms-login-story-footer">함께 행동하는 사람들의 공간</p></section><div className="cms-login-panel"><form className="entry owned-login" onSubmit={submit}>
  <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
  <p className="cms-eyebrow">WELCOME BACK</p><h1>관리자 로그인</h1><p>위액트 CMS 계정으로 워크스페이스에 접속하세요.</p>
  {demoEnabled&&<div className="cms-login-demo"><p className="cms-login-demo__label">스테이지 체험</p><p className="cms-login-demo__help">아이디·비밀번호 없이 바로 들어갑니다.</p><button className="cms-login-demo__button" type="button" disabled={pending} onClick={()=>authenticate({demo:true})}>{pending?'로그인 중…':'데모 계정으로 로그인'}</button></div>}
  <label>아이디<input name="username" value={login} onChange={event=>setLogin(event.target.value)} autoComplete="username" autoCapitalize="none" required maxLength={60}/></label>
  <label>비밀번호<input name="password" type="password" value={password} onChange={event=>setPassword(event.target.value)} autoComplete="current-password" required maxLength={4096}/></label>
  <p role={message?'alert':'status'} aria-live="polite">{message}</p><button className="button button-primary" type="submit" disabled={pending}>{pending?'로그인 중…':'로그인'}</button>
 <p className="cms-login-back"><a href="/">← 위액트 홈페이지로 돌아가기</a></p>
 </form></div></div>;
}
