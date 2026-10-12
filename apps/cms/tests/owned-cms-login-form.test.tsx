import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {OwnedCmsLoginForm} from '../src/components/OwnedCmsLoginForm';

vi.mock('next/navigation',()=>({useRouter:()=>({replace:vi.fn(),refresh:vi.fn()})}));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('hides the demo button when the server has no configured demo account',()=>{
 render(<OwnedCmsLoginForm demoEnabled={false}/>);
 expect(screen.queryByRole('button',{name:'데모 계정으로 로그인'})).toBeNull();
});

it('requests server-side demo login without serializing credentials into the browser',async()=>{
 const fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:200}));
 vi.stubGlobal('fetch',fetcher);
 render(<OwnedCmsLoginForm demoEnabled/>);
 fireEvent.click(screen.getByRole('button',{name:'데모 계정으로 로그인'}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());
 const [url,init]=fetcher.mock.calls[0] as [string,RequestInit];
 expect(url).toBe('/api/cms/login');expect(init.method).toBe('POST');
 expect(JSON.parse(init.body as string)).toEqual({demo:true});
 expect(init.body).not.toContain('password');
});

it('shows the wrong-credential message on 401 and keeps the form',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:401})));
 render(<OwnedCmsLoginForm demoEnabled/>);
 fireEvent.click(screen.getByRole('button',{name:'데모 계정으로 로그인'}));
 await screen.findByText('아이디 또는 비밀번호를 확인해 주세요.');
});
