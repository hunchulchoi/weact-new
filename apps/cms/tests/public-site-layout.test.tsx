import {describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import PublicLayout from '../src/app/public/layout';
import RootLayout from '../src/app/layout';
import {readFileSync} from 'node:fs';
vi.mock('next/navigation',()=>({usePathname:()=>'/public/stories'}));
vi.mock('@/server/PublicPopupPlacement',()=>({PublicPopupPlacement:()=>null}));
describe('public pilot layout',()=>{
 it('wraps children in the real header without creating another main or skip link',()=>{const html=renderToStaticMarkup(<RootLayout><PublicLayout><main id="main"><h1>활동 소식</h1></main></PublicLayout></RootLayout>);const tree=new DOMParser().parseFromString(html,'text/html');expect(tree.querySelectorAll('header')).toHaveLength(1);expect(tree.querySelectorAll('main#main')).toHaveLength(1);expect(tree.querySelectorAll('a[href="#main"]')).toHaveLength(1);expect(tree.querySelector('header')).toBe(tree.querySelector('main')?.previousElementSibling);expect(tree.querySelector('nav a[aria-current="page"]')?.getAttribute('href')).toBe('/public/stories');expect(tree.querySelector('h1')?.textContent).toBe('활동 소식');});
 it('keeps segment layout free of request/auth/source/metadata/cutover logic',()=>{const source=readFileSync('src/app/public/layout.tsx','utf8');expect(source).not.toMatch(/fetch\(|cookies\(|headers\(|metadata|<main|skip-link|redirect\(/);expect(source).toContain('PublicSiteHeader');expect(source).toContain('children');});
});
