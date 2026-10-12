import {describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import PublicLayout from '../src/app/public/layout';
import RootLayout from '../src/app/layout';
vi.mock('next/navigation',()=>({usePathname:()=>'/public/stories'}));
vi.mock('@/server/PublicPopupPlacement',()=>({PublicPopupPlacement:()=>null}));
describe('public footer segment integration',()=>{
 it('places one official footer after the existing page main and preserves header/skip',()=>{const html=renderToStaticMarkup(<RootLayout><PublicLayout><main id="main"><h1>활동 소식</h1><p>검증된 본문</p></main></PublicLayout></RootLayout>);const tree=new DOMParser().parseFromString(html,'text/html');expect(tree.querySelectorAll('footer')).toHaveLength(1);expect(tree.querySelectorAll('header')).toHaveLength(1);expect(tree.querySelectorAll('main')).toHaveLength(1);expect(tree.querySelectorAll('a[href="#main"]')).toHaveLength(1);expect(tree.querySelector('main')?.nextElementSibling).toBe(tree.querySelector('footer'));expect(tree.querySelector('main')?.previousElementSibling).toBe(tree.querySelector('header'));expect(tree.querySelector('main')?.textContent).toContain('검증된 본문');expect(tree.querySelector('footer a[href="/admin"]')).toBeTruthy();expect(tree.querySelector('header nav [aria-current]')?.textContent).toBe('우리의 활동');});
});
