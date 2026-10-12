import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import {AdminFrame} from '../src/components/AdminFrame';
import {EntryLogout} from '../src/components/EntryLogout';
vi.mock('next/navigation',()=>({usePathname:()=>'/admin/popups'}));
afterEach(()=>vi.unstubAllGlobals());
const links=[{href:'/admin',label:'관리 홈'},{href:'/admin/popups',label:'팝업 관리'}];
it('moves the page-owned logout into the shared header and retains its unsaved-input guard',()=>{
 const fetcher=vi.fn(),guard=vi.fn(()=>false);vi.stubGlobal('fetch',fetcher);
 render(<AdminFrame actor="weact-demo-admin" links={links}><main id="main"><EntryLogout onBeforeLogout={guard}/></main></AdminFrame>);
 const header=document.querySelector('.cms-topbar')!;
 expect(screen.getAllByRole('button',{name:'로그아웃'})).toHaveLength(1);
 fireEvent.click(within(header as HTMLElement).getByRole('button',{name:'로그아웃'}));
 expect(guard).toHaveBeenCalledOnce();expect(fetcher).not.toHaveBeenCalled();expect(document.querySelector('.cms-page button')).toBeNull();
});
it('keeps pending save protection on the header logout button',()=>{
 render(<AdminFrame actor="weact-demo-admin" links={links}><main id="main"><EntryLogout blocked/></main></AdminFrame>);
 expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',true);
});
it('provides a header logout on pages with no custom logout handler',()=>{
 render(<AdminFrame actor="weact-demo-admin" links={links}><main id="main">관리 화면</main></AdminFrame>);
 expect(within(document.querySelector('.cms-topbar') as HTMLElement).getByRole('button',{name:'로그아웃'})).toBeTruthy();
});
