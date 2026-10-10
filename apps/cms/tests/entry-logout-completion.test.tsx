import {act,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {EntryLogout} from '../src/components/EntryLogout';
const holder=vi.hoisted(()=>({navigate:vi.fn()}));
vi.mock('../src/lib/logout-client',async original=>({...await original<typeof import('../src/lib/logout-client')>(),navigateAfterLogout:holder.navigate}));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();holder.navigate.mockReset();});

it('offers a fixed login fallback after confirmed native logout even if navigation throws',async()=>{
 const fetcher=vi.fn(async()=>Response.json({loggedOut:true})),busy=vi.fn();vi.stubGlobal('fetch',fetcher);holder.navigate.mockImplementation(()=>{throw new Error('PRIVATE_NAV_ERROR');});
 render(<EntryLogout onBusyChange={busy}/>);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));
 const link=await screen.findByRole('link',{name:'로그인 화면으로 이동'});expect(link.getAttribute('href')).toBe('/admin');
 expect(screen.getByRole('button',{name:'로그아웃 완료'})).toHaveProperty('disabled',true);
 expect(screen.getByRole('status',{name:'로그아웃 상태'}).textContent).toBe('로그아웃되었습니다. 로그인 화면으로 이동해 주세요.');
 expect(screen.queryByRole('alert')).toBeNull();expect(document.body.textContent).not.toContain('PRIVATE_NAV_ERROR');
 expect(busy).toHaveBeenCalledTimes(1);expect(busy).toHaveBeenLastCalledWith(true);expect(holder.navigate).toHaveBeenCalledOnce();
 fireEvent.click(screen.getByRole('button',{name:'로그아웃 완료'}));expect(fetcher).toHaveBeenCalledOnce();
});

it('shows completion and a keyboard accessible same-context fallback while automatic navigation is pending',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({loggedOut:true})));render(<EntryLogout/>);
 expect(screen.queryByRole('link',{name:'로그인 화면으로 이동'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));
 const link=await screen.findByRole('link',{name:'로그인 화면으로 이동'});link.focus();expect(document.activeElement).toBe(link);
 expect(link.getAttribute('target')).toBeNull();expect(link.getAttribute('href')).toBe('/admin');expect(holder.navigate).toHaveBeenCalledOnce();
 expect(screen.queryByText('로그아웃하는 중입니다…')).toBeNull();
 const button=screen.getByRole('button',{name:'로그아웃 완료'});expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toContain('로그아웃되었습니다.');
});

it('preserves the terminal receipt across parent rerenders and never sends a second native command',async()=>{
 const fetcher=vi.fn(async()=>Response.json({loggedOut:true})),first=vi.fn(),latest=vi.fn();vi.stubGlobal('fetch',fetcher);
 const view=render(<EntryLogout onBusyChange={first}/>);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));await screen.findByRole('link',{name:'로그인 화면으로 이동'});
 view.rerender(<EntryLogout blocked onBusyChange={latest}/>);view.rerender(<EntryLogout onBusyChange={latest}/>);
 fireEvent.click(screen.getByRole('button',{name:'로그아웃 완료'}));expect(fetcher).toHaveBeenCalledOnce();expect(holder.navigate).toHaveBeenCalledOnce();
 expect(latest).not.toHaveBeenCalled();view.unmount();expect(latest).toHaveBeenLastCalledWith(false);
});

it('keeps actual logout failure retryable without claiming session completion',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(Response.json({error:{message:'PRIVATE_COOKIE'}},{status:503})).mockResolvedValueOnce(Response.json({loggedOut:true}));vi.stubGlobal('fetch',fetcher);
 render(<EntryLogout/>);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));
 expect((await screen.findByRole('alert')).textContent).toBe('로그아웃하지 못했습니다. 다시 시도해 주세요.');expect(screen.queryByRole('link',{name:'로그인 화면으로 이동'})).toBeNull();expect(holder.navigate).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));await screen.findByRole('link',{name:'로그인 화면으로 이동'});expect(fetcher).toHaveBeenCalledTimes(2);expect(screen.queryByRole('alert')).toBeNull();
});

it('ignores an old successful command after unmount and a new login-entry mount',async()=>{
 let finish!:(response:Response)=>void;let signal!:AbortSignal;vi.stubGlobal('fetch',vi.fn((_url:string,init?:RequestInit)=>new Promise<Response>(resolve=>{finish=resolve;signal=init!.signal!;})));
 const old=render(<EntryLogout/>);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));old.unmount();expect(signal.aborted).toBe(true);
 render(<EntryLogout/>);await act(async()=>finish(Response.json({loggedOut:true})));expect(holder.navigate).not.toHaveBeenCalled();expect(screen.queryByRole('link',{name:'로그인 화면으로 이동'})).toBeNull();expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',false);
});

it('associates each concurrent entry status with its own button',async()=>{
 vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(()=>{})));render(<><EntryLogout/><EntryLogout/></>);
 const sections=screen.getAllByRole('region',{name:'현재 로그인 종료'});for(const section of sections)fireEvent.click(within(section).getByRole('button',{name:'로그아웃'}));
 const ids=sections.map(section=>within(section).getByRole('button',{name:'로그아웃 중…'}).getAttribute('aria-describedby'));
 expect(ids[0]).not.toBe(ids[1]);for(const id of ids)expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
});
