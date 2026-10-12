import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {OwnedCmsLoginForm} from '../src/components/OwnedCmsLoginForm';

vi.mock('next/navigation',()=>({useRouter:()=>({replace:vi.fn(),refresh:vi.fn()})}));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

const credentialBody=async(promise:unknown)=>{
 const input=await promise as string;
 return JSON.parse(input) as {login:string,password:string};
};

it('hides the demo button without a configured demo account',()=>{
 render(<OwnedCmsLoginForm/>);
 expect(screen.queryByRole('button',{name:'데모 계정으로 로그인'})).toBeNull();
});

it('posts the configured demo credential through the same login endpoint',async()=>{
 const demo={login:'demo-account',password:'demo-secret'};
 const fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:200}));
 vi.stubGlobal('fetch',fetcher);
 render(<OwnedCmsLoginForm demo={demo}/>);
 fireEvent.click(screen.getByRole('button',{name:'데모 계정으로 로그인'}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());
 const [url,init]=fetcher.mock.calls[0] as [string,RequestInit];
 expect(url).toBe('/api/cms/login');expect(init.method).toBe('POST');
 expect(await credentialBody(init.body)).toEqual(demo);
});

it('shows the wrong-credential message on 401 and keeps the form',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:401})));
 render(<OwnedCmsLoginForm demo={{login:'demo',password:'x'}}/>);
 fireEvent.click(screen.getByRole('button',{name:'데모 계정으로 로그인'}));
 await screen.findByText('아이디 또는 비밀번호를 확인해 주세요.');
});
