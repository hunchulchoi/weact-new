import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {OwnedCmsLoginForm} from '../src/components/OwnedCmsLoginForm';
const router=vi.hoisted(()=>({replace:vi.fn(),refresh:vi.fn()}));
vi.mock('next/navigation',()=>({useRouter:()=>router}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();vi.useRealTimers();});
function fill(){fireEvent.change(screen.getByLabelText('아이디'),{target:{value:'operator'}});fireEvent.change(screen.getByLabelText('비밀번호'),{target:{value:'synthetic-password'}});}
describe('native Next login user flow',()=>{
 it('clears credential DOM immediately, sends exactly one native request and validates success',async()=>{let resolve!:(value:Response)=>void;const fetcher=vi.fn((_url:RequestInfo|URL,_init?:RequestInit)=>new Promise<Response>(done=>resolve=done));vi.stubGlobal('fetch',fetcher);render(<OwnedCmsLoginForm/>);fill();fireEvent.click(screen.getByRole('button',{name:'로그인'}));expect((screen.getByLabelText('비밀번호') as HTMLInputElement).value).toBe('');fireEvent.submit(screen.getByRole('button',{name:'로그인 중…'}).closest('form')!);expect(fetcher).toHaveBeenCalledOnce();expect(fetcher.mock.calls[0]?.[0]).toBe('/api/cms/login');resolve(Response.json({authenticated:true,expiresAt:new Date(Date.now()+60000).toISOString()}));await waitFor(()=>expect(router.replace).toHaveBeenCalledWith('/admin/owned-drafts'));});
 it('a 200 HTML page or malformed JSON cannot authenticate the browser',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>new Response('<html>private</html>')));render(<OwnedCmsLoginForm/>);fill();fireEvent.click(screen.getByRole('button',{name:'로그인'}));await screen.findByRole('alert');expect(router.replace).not.toHaveBeenCalled();expect((screen.getByLabelText('비밀번호') as HTMLInputElement).value).toBe('');expect(screen.getByRole('alert').textContent).not.toContain('private');});
 it('IME submit cannot send credentials',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<OwnedCmsLoginForm/>);fill();fireEvent.compositionStart(screen.getByLabelText('아이디'));fireEvent.submit(screen.getByRole('button',{name:'로그인'}).closest('form')!);expect(fetcher).not.toHaveBeenCalled();});
 it('unmount discards a late successful response and aborts the owned request',async()=>{let resolve!:(value:Response)=>void;const fetcher=vi.fn((_url:RequestInfo|URL,_init?:RequestInit)=>new Promise<Response>(done=>resolve=done));vi.stubGlobal('fetch',fetcher);const view=render(<OwnedCmsLoginForm/>);fill();fireEvent.click(screen.getByRole('button',{name:'로그인'}));const signal=fetcher.mock.calls[0]![1]!.signal;view.unmount();expect(signal?.aborted).toBe(true);resolve(Response.json({authenticated:true,expiresAt:new Date(Date.now()+60000).toISOString()}));await Promise.resolve();expect(router.replace).not.toHaveBeenCalled();});
 it('whole deadline settles even when fetch ignores abort, with no automatic retry',async()=>{const deadline=new AbortController();vi.spyOn(AbortSignal,'timeout').mockReturnValue(deadline.signal);const fetcher=vi.fn(()=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetcher);render(<OwnedCmsLoginForm/>);fill();fireEvent.click(screen.getByRole('button',{name:'로그인'}));deadline.abort();await screen.findByRole('alert');expect(fetcher).toHaveBeenCalledOnce();expect(screen.getByRole('button',{name:'로그인'})).not.toHaveProperty('disabled',true);expect(router.replace).not.toHaveBeenCalled();});

});

describe('demo account button',()=>{
 it('is hidden without a configured demo account',()=>{render(<OwnedCmsLoginForm/>);expect(screen.queryByRole('button',{name:'데모 계정으로 로그인'})).toBeNull();});
 it('posts the configured demo credential through the same login endpoint',async()=>{
  const demo={login:'demo-account',password:'demo-secret'},fetcher=vi.fn(async()=>new Response(JSON.stringify({authenticated:true,expiresAt:new Date(Date.now()+60000).toISOString()}),{status:200,headers:{'Content-Type':'application/json'}}));vi.stubGlobal('fetch',fetcher);
  render(<OwnedCmsLoginForm demo={demo}/>);fireEvent.click(screen.getByRole('button',{name:'데모 계정으로 로그인'}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());const [url,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('/api/cms/login');expect(init.method).toBe('POST');expect(JSON.parse(init.body as string)).toEqual(demo);
 });
});

