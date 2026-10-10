import {StrictMode} from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ClientAccountList} from '@/components/ClientAccountList';
import {EditorRequestError} from '@/lib/editor/request-error';
import type {ClientAccountPage} from '@/contracts/client-accounts';
const source:ClientAccountPage={actor:{id:7,label:'현재 관리자'},version:'sha256:'+'a'.repeat(64),canEdit:false,delegation:{create:true,delete:false},clients:[{id:7,label:'담당자 하나',disabled:false,delegation:{create:true,delete:false},protectedReasons:['self','last_account_manager']},{id:8,label:'담당자 둘',disabled:true,delegation:{create:false,delete:false},protectedReasons:[]}]};
const reload=()=>screen.getByRole('button',{name:'계정 목록 새로고침'});
function setup(onRead?: (signal:AbortSignal)=>Promise<ClientAccountPage>){return render(<ClientAccountList initialPage={source} scopeToken="actor-scope-1" onRead={onRead}/>);}
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('read-only client account list and independent delegation',()=>{
 it('shows only client labels, status and separate account permissions with server protection reasons',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();expect(screen.getByRole('heading',{name:'클라이언트 계정',level:2})).toBeTruthy();expect(screen.getByText('담당자 하나')).toBeTruthy();expect(screen.getByText('담당자 둘')).toBeTruthy();
  const delegation=screen.getByRole('region',{name:'현재 계정의 계정 관리 위임'});expect(delegation.textContent).toContain('계정 추가 허용');expect(delegation.textContent).toContain('계정 삭제 허용 안 됨');
  expect(screen.getByText('자기 계정 보호')).toBeTruthy();expect(screen.getByText('마지막 계정 관리 담당자 보호')).toBeTruthy();expect(screen.getByText('비활성')).toBeTruthy();expect(document.body.textContent).toContain('개발자 계정은 이 목록에 포함되지 않습니다.');
  expect(screen.queryByRole('button',{name:/계정 추가|계정 삭제|권한 저장/})).toBeNull();expect(screen.queryByRole('checkbox')).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([[false,false],[true,false],[false,true],[true,true]])('preserves independent actor create=%s delete=%s without inventing content permissions', (create,remove)=>{
  const grants={create,delete:remove},clients=[{...source.clients[0],delegation:grants,protectedReasons:(create||remove?['self','last_account_manager']:['self']) as ClientAccountPage['clients'][number]['protectedReasons']},source.clients[1]];
  render(<ClientAccountList initialPage={{...source,delegation:grants,clients}} scopeToken="same"/>);const delegation=screen.getByRole('region',{name:'현재 계정의 계정 관리 위임'});
  expect(within(delegation).getByText(create?'계정 추가 허용':'계정 추가 허용 안 됨')).toBeTruthy();expect(within(delegation).getByText(remove?'계정 삭제 허용':'계정 삭제 허용 안 됨')).toBeTruthy();expect(screen.queryByRole('button',{name:/계정 삭제/})).toBeNull();
 });
 it('shows an exact empty client scope without a fake account or automatic read',()=>{
  const read=vi.fn();render(<ClientAccountList initialPage={{...source,clients:[]}} scopeToken="same" onRead={read}/>);expect(screen.getByText('표시할 클라이언트 계정이 없습니다.')).toBeTruthy();expect(read).not.toHaveBeenCalled();
 });
 it('escapes labels as text and has no private account links or injected markup',()=>{
  setup();const bad={...source,clients:[{...source.clients[0],label:'<img src="https://bad.invalid/private">'}]};const view=render(<ClientAccountList initialPage={bad} scopeToken="other"/>);
  expect(screen.getByText(bad.clients[0].label)).toBeTruthy();expect(view.container.querySelector('img,a,iframe')).toBeNull();
 });
 it('refreshes through only the trusted callback, replacing grants and preserving a keyboard trigger',async()=>{
  const fresh={...source,version:'sha256:'+'b'.repeat(64),delegation:{create:false,delete:true},clients:[{...source.clients[1],label:'새 목록',disabled:false}]};const read=vi.fn(async()=>fresh);setup(read);const user=userEvent.setup();reload().focus();await user.keyboard('{Enter}');
  expect(read).toHaveBeenCalledTimes(1);expect(screen.queryByText('담당자 하나')).toBeNull();expect(screen.getByText('새 목록')).toBeTruthy();expect(document.activeElement).toBe(reload());expect(read.mock.calls[0]?.length).toBe(1);
 });
 it('hides old private rows during a pending refresh and prevents duplicate requests',async()=>{
  const read=vi.fn((_signal:AbortSignal)=>new Promise<ClientAccountPage>(()=>{}));setup(read);fireEvent.click(reload());expect(screen.queryByText('담당자 하나')).toBeNull();expect(screen.getByRole('status').textContent).toContain('불러오는 중');expect((reload() as HTMLButtonElement).disabled).toBe(true);fireEvent.click(reload());expect(read).toHaveBeenCalledTimes(1);
 });
 it.each(['AUTH_REQUIRED','FORBIDDEN'])('clears private accounts on current %s and notifies the parent once without retrying',async(code)=>{
  const denied=vi.fn(),read=vi.fn(async()=>{throw new EditorRequestError(code,'private cookie sql');});render(<ClientAccountList initialPage={source} scopeToken="same" onRead={read} onAuthorityDenied={denied}/>);await act(async()=>{fireEvent.click(reload());});
  expect(screen.queryByText('담당자 하나')).toBeNull();expect(screen.queryByText('현재 관리자')).toBeNull();expect(screen.queryByRole('button',{name:'계정 목록 새로고침'})).toBeNull();expect(denied).toHaveBeenCalledWith(code==='AUTH_REQUIRED'?401:403);expect(denied).toHaveBeenCalledTimes(1);expect(document.body.textContent).not.toContain('private cookie sql');
 });
 it('recovers generic read failure only through an explicit new GET callback',async()=>{
  const read=vi.fn().mockRejectedValueOnce(new Error('native sql cookie')).mockResolvedValueOnce(source);setup(read);await act(async()=>{fireEvent.click(reload());});expect(screen.getByRole('alert').textContent).toBe('계정 목록을 불러오지 못했습니다. 다시 시도해 주세요.');expect(screen.queryByText('담당자 하나')).toBeNull();
  await act(async()=>{fireEvent.click(reload());});expect(screen.getByText('담당자 하나')).toBeTruthy();expect(read).toHaveBeenCalledTimes(2);expect(document.body.textContent).not.toContain('native sql cookie');
 });
 it('enforces a whole fifteen-second callback deadline and ignores a late success',async()=>{
  vi.useFakeTimers();let finish!:(page:ClientAccountPage)=>void;let signal!:AbortSignal;setup(incoming=>{signal=incoming;return new Promise(resolve=>{finish=resolve;});});fireEvent.click(reload());await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
  expect(signal.aborted).toBe(true);expect(screen.getByRole('alert')).toBeTruthy();expect((reload() as HTMLButtonElement).disabled).toBe(false);await act(async()=>{finish(source);});expect(screen.queryByText('담당자 하나')).toBeNull();
 });
 it('discards old late deny on scope/actor replacement without wiping the new private list',async()=>{
  let fail!:(error:Error)=>void;let signal!:AbortSignal;const denied=vi.fn(),read=(incoming:AbortSignal)=>{signal=incoming;return new Promise<ClientAccountPage>((_,reject)=>{fail=reject;});};const view=render(<ClientAccountList initialPage={source} scopeToken="old" onRead={read} onAuthorityDenied={denied}/>);fireEvent.click(reload());
  const next={...source,actor:{id:9,label:'새 관리자'},clients:[{...source.clients[1],label:'새 계정'}]};view.rerender(<ClientAccountList initialPage={next} scopeToken="new" onRead={read} onAuthorityDenied={denied}/>);expect(signal.aborted).toBe(true);expect(screen.getByText('새 계정')).toBeTruthy();
  await act(async()=>{fail(new EditorRequestError('FORBIDDEN'));});expect(screen.getByText('새 계정')).toBeTruthy();expect(denied).not.toHaveBeenCalled();
 });
 it('does not reclassify a reused old receipt as fresh when scope alone changes',async()=>{
  const read=vi.fn(async()=>source),view=setup(read);view.rerender(<ClientAccountList initialPage={source} scopeToken="new-session" onRead={read}/>);
  expect(screen.queryByText('담당자 하나')).toBeNull();expect(screen.queryByText('현재 계정: 현재 관리자')).toBeNull();expect(read).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(reload());});expect(screen.getByText('담당자 하나')).toBeTruthy();expect(read).toHaveBeenCalledTimes(1);
 });
 it('wipes a reused receipt when the read source callback changes before explicit revalidation',async()=>{
  const read=vi.fn(async()=>source),replacement=vi.fn(async()=>source),view=setup(read);view.rerender(<ClientAccountList initialPage={source} scopeToken="actor-scope-1" onRead={replacement}/>);
  expect(screen.queryByText('담당자 하나')).toBeNull();expect(read).not.toHaveBeenCalled();expect(replacement).not.toHaveBeenCalled();await act(async()=>{fireEvent.click(reload());});expect(screen.getByText('담당자 하나')).toBeTruthy();
 });
 it('aborts on updated authoritative source, unmount and callback replacement',async()=>{
  const signals:AbortSignal[]=[],read=(signal:AbortSignal)=>{signals.push(signal);return new Promise<ClientAccountPage>(()=>{});};const view=setup(read);fireEvent.click(reload());view.rerender(<ClientAccountList initialPage={{...source,version:'sha256:'+'b'.repeat(64)}} scopeToken="actor-scope-1" onRead={read}/>);expect(signals[0].aborted).toBe(true);
  fireEvent.click(reload());const replacement=(signal:AbortSignal)=>{signals.push(signal);return new Promise<ClientAccountPage>(()=>{});};view.rerender(<ClientAccountList initialPage={source} scopeToken="actor-scope-1" onRead={replacement}/>);expect(signals[1].aborted).toBe(true);fireEvent.click(reload());view.unmount();expect(signals[2].aborted).toBe(true);
 });
 it('refuses a different actor receipt returned by a still-current read callback',async()=>{
  setup(async()=>({...source,actor:{id:88,label:'foreign'}}));await act(async()=>{fireEvent.click(reload());});expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByText('foreign')).toBeNull();expect(screen.queryByText('담당자 하나')).toBeNull();
 });
 it('guards refresh while inert, aria-disabled or composing',async()=>{
  const read=vi.fn(async()=>source);const view=setup(read),host=view.container;for(const attribute of ['inert','aria-disabled']){host.setAttribute(attribute,attribute==='inert'?'':'true');fireEvent.click(reload());host.removeAttribute(attribute);}expect(read).not.toHaveBeenCalled();
  fireEvent.compositionStart(reload());fireEvent.click(reload());expect(read).not.toHaveBeenCalled();fireEvent.compositionEnd(reload());await act(async()=>{fireEvent.click(reload());});expect(read).toHaveBeenCalledTimes(1);
 });
 it('keeps refresh usable after StrictMode cleanup without automatically calling the reader',async()=>{
  const read=vi.fn(async()=>source);render(<StrictMode><ClientAccountList initialPage={source} scopeToken="same" onRead={read}/></StrictMode>);expect(read).not.toHaveBeenCalled();await act(async()=>{fireEvent.click(reload());});expect(screen.getByText('담당자 하나')).toBeTruthy();expect(read).toHaveBeenCalledTimes(1);
 });
 it.each([
  {...source,canEdit:true},{...source,role:'developer'},{...source,version:'v1'}, {...source,actor:{...source.actor,id:'7'}}, {...source,clients:[source.clients[0],source.clients[0]]},
  {...source,clients:[{...source.clients[0],email:'private@example.invalid'}]}, {...source,clients:[{...source.clients[0],role:'developer'}]}, {...source,clients:[{...source.clients[0],protectedReasons:['developer']}]},
  {...source,clients:[{...source.clients[0],protectedReasons:['self','self']}]}, {...source,clients:[{...source.clients[0],delegation:{create:1,delete:false}}]}, {...source,clients:[{...source.clients[0],label:'bad\u0000label'}]},
 ])('rejects malformed or out-of-scope account snapshots without showing private rows %#',value=>{
  render(<ClientAccountList initialPage={value as unknown as ClientAccountPage} scopeToken="same"/>);expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByText('담당자 하나')).toBeNull();expect(document.body.textContent).not.toContain('private@example.invalid');
 });
 it('accepts all 1000 exact clients but fails an over-limit snapshot without silent partial rows',()=>{
  const clients=Array.from({length:1000},(_,i)=>({id:i+20,label:'고객 '+i,disabled:false,delegation:{create:false,delete:false},protectedReasons:[]}));const view=render(<ClientAccountList initialPage={{...source,clients}} scopeToken="same"/>);expect(screen.getByText('고객 999')).toBeTruthy();view.rerender(<ClientAccountList initialPage={{...source,clients:[...clients,{...clients[0],id:9999}]}} scopeToken="same"/>);expect(screen.queryByText('고객 999')).toBeNull();expect(screen.getByRole('alert')).toBeTruthy();
 });
 it.each([
  {...source,clients:[source.clients[1],source.clients[0]]},
  {...source,clients:[{...source.clients[0],protectedReasons:['last_account_manager']}]},
  {...source,clients:[{...source.clients[0],protectedReasons:['self']}]},
  {...source,clients:[source.clients[0],{...source.clients[1],disabled:false,delegation:{create:false,delete:true}}]},
  {...source,clients:[{...source.clients[0],disabled:true}]},
  {...source,clients:[{...source.clients[0],protectedReasons:['last_account_manager','self']}]},
  {...source,delegation:{create:false,delete:false}},
  {...source,clients:[{...source.clients[0],disabled:true,protectedReasons:['self']}]},
 ])('rejects reordered or fabricated protection receipts %#',value=>{
  render(<ClientAccountList initialPage={value as ClientAccountPage} scopeToken="same"/>);expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByText('담당자 하나')).toBeNull();
 });
 it('preserves empty native display names while showing only an explicit name-missing label and safe ID',()=>{
  const value={...source,actor:{id:7,label:''},clients:[{...source.clients[0],label:''}]};render(<ClientAccountList initialPage={value} scopeToken="same"/>);
  expect(screen.getByRole('rowheader').textContent).toBe('표시 이름 없음 (계정 7)');expect(document.body.textContent).toContain('현재 계정: 표시 이름 없음 (계정 7)');expect(value.actor.label).toBe('');expect(value.clients[0].label).toBe('');
 });
 it('preserves 250 Unicode scalar labels including 1000-byte emoji and does not trim raw spaces',()=>{
  const value={...source,actor:{id:7,label:'  현재  '},clients:[{...source.clients[0],label:'🐶'.repeat(250)}]};render(<ClientAccountList initialPage={value} scopeToken="same"/>);expect(screen.getByRole('rowheader').textContent).toBe(value.clients[0].label);expect(document.body.textContent).toContain('현재 계정:   현재  ');
 });
});
