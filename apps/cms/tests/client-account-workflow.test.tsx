import {afterEach,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {AuthenticatedClientAccounts} from '@/components/AuthenticatedClientAccounts';
import type {ClientAccountPage} from '@/contracts/client-accounts';
const version='sha256:'+'a'.repeat(64),next='sha256:'+'b'.repeat(64);
const page=():ClientAccountPage=>({actor:{id:1,label:'개발자'},version,canEdit:false,delegation:{create:true,delete:true},clients:[{id:2,label:'담당자',disabled:false,delegation:{create:false,delete:false},protectedReasons:[]}]});
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
afterEach(()=>vi.unstubAllGlobals());
function review(){fireEvent.click(screen.getByRole('button',{name:'생성 변경안 작성'}));fireEvent.change(screen.getByLabelText('사용자명'),{target:{value:'member'}});fireEvent.change(screen.getByLabelText('표시 이름'),{target:{value:'신규 담당자'}});fireEvent.change(screen.getByLabelText('새 계정 비밀번호'),{target:{value:'discarded review password'}});fireEvent.click(screen.getByRole('button',{name:'변경안 검토'}));fireEvent.click(screen.getByRole('button',{name:'저장 확인'}));}
it('connects real draft, confirmation, one POST, verified GET and updated account list',async()=>{
 const f=vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/change')){const input=JSON.parse(init!.body as string);return response({actorId:1,operation:'create',targetId:3,version:next,mutationId:input.mutationId,replayed:false});}
  return response({...page(),version:next,clients:[...page().clients,{id:3,label:'신규 담당자',disabled:false,delegation:{create:false,delete:false},protectedReasons:[]}]});
 });vi.stubGlobal('fetch',f);render(<AuthenticatedClientAccounts initialPage={page()} writesEnabled/>);review();
 expect(f).not.toHaveBeenCalled();expect((screen.getByLabelText('새 계정 비밀번호') as HTMLInputElement).value).toBe('');
 fireEvent.change(screen.getByLabelText('새 계정 비밀번호'),{target:{value:'raw new '}});fireEvent.change(screen.getByLabelText('현재 내 계정 비밀번호'),{target:{value:' actor raw'}});fireEvent.click(screen.getByRole('button',{name:'계정 생성 저장'}));
 await act(async()=>{});expect(f).toHaveBeenCalledTimes(2);expect(f.mock.calls.map(c=>c[0])).toEqual(['/api/cms/client-accounts/change','/api/cms/client-accounts']);
 expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toMatchObject({password:'raw new ',reauthPassword:' actor raw'});
 expect(screen.getByRole('rowheader',{name:'신규 담당자'})).toBeTruthy();expect(screen.queryByLabelText('현재 내 계정 비밀번호')).toBeNull();
 expect(document.body.innerHTML).not.toMatch(/discarded review password|raw new|actor raw/);
});
it('keeps the deployed default review credential-free and uses GET for an actual refresh',async()=>{
 const f=vi.fn(async(_url:string)=>response(page()));vi.stubGlobal('fetch',f);render(<AuthenticatedClientAccounts initialPage={page()}/>);
 fireEvent.click(screen.getByRole('button',{name:'계정 목록 새로고침'}));await act(async()=>{});expect(f).toHaveBeenCalledOnce();expect(f.mock.calls[0][0]).toBe('/api/cms/client-accounts');expect(screen.queryByRole('button',{name:'저장 확인'})).toBeNull();
});
it('confirms disable separately and keeps the account and authored-content policy visible',async()=>{
 const f=vi.fn(async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/change')){const input=JSON.parse(init!.body as string);return response({actorId:1,operation:'delete',targetId:2,version:next,mutationId:input.mutationId,replayed:false});}
  const p=page();p.version=next;p.clients[0].disabled=true;return response(p);
 });vi.stubGlobal('fetch',f);render(<AuthenticatedClientAccounts initialPage={page()} writesEnabled/>);
 fireEvent.click(screen.getByRole('button',{name:'비활성화 변경안 작성'}));fireEvent.change(screen.getByLabelText('비활성화할 클라이언트 계정'),{target:{value:'2'}});fireEvent.click(screen.getByRole('button',{name:'변경안 검토'}));fireEvent.click(screen.getByRole('button',{name:'저장 확인'}));
 expect(screen.getByText('로그인 접근 차단, 작성 자료는 보존됩니다.')).toBeTruthy();fireEvent.change(screen.getByLabelText('현재 내 계정 비밀번호'),{target:{value:'raw actor'}});fireEvent.click(screen.getByRole('button',{name:'계정 비활성화 저장'}));await act(async()=>{});
 expect(f).toHaveBeenCalledTimes(2);expect(screen.getByRole('rowheader',{name:'담당자'})).toBeTruthy();expect(screen.getByRole('cell',{name:'비활성'})).toBeTruthy();expect(JSON.parse(f.mock.calls[0][1]!.body as string)).not.toHaveProperty('password');
});
