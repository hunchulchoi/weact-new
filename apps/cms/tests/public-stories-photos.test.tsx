import {render,screen} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {describe,it,expect,vi} from 'vitest';
import type {PublicStoriesPage} from '@/contracts/public-stories';
import {PublicStoriesView} from '@/components/PublicStoriesView';
const id='abcdef12-1234-4234-8234-123456789012',version='sha256:'+'a'.repeat(64);
const page=(layout:PublicStoriesPage['layout']):PublicStoriesPage=>({category:'rescue',layout,page:1,perPage:24,hasMore:false,items:[{publicId:id,version,kind:'story',category:'rescue',title:'구조 이야기',summary:'현장 소식',publishedAt:null,modifiedAt:'2026-01-01T00:00:00Z',publication:'published',url:'/?content='+id,textOnly:true}]});
describe('public list current-document photos',()=>{
 it.each(['gallery','feed'] as const)('uses only current identity and the %s image size',layout=>{
  render(<PublicStoriesView page={page(layout)}/>);const img=document.querySelector('img');expect(img).not.toBeNull();expect(img?.getAttribute('src')).toBe('/public/photos/'+id+'?'+new URLSearchParams({documentVersion:version,variant:layout==='gallery'?'card_640':'card_320'}));expect(img?.getAttribute('alt')).toBe('');expect(img?.getAttribute('loading')).toBe('lazy');expect(screen.getByRole('link',{name:'구조 이야기'})).toBeTruthy();expect(img?.closest('.weact-public-story-photo')?.classList.contains('weact-public-story-photo--'+(layout==='gallery'?'card_640':'card_320'))).toBe(true);
 });
 it('keeps the board text-only without image requests',()=>{render(<PublicStoriesView page={page('board')}/>);expect(document.querySelector('img')).toBeNull();expect(screen.getByRole('table')).toBeTruthy();});
 it('keeps changed public identity and arbitrary image URL out of the UI',()=>{const value=page('gallery');value.items[0].publicId='../PRIVATE';render(<PublicStoriesView page={value}/>);expect(document.querySelector('img')).toBeNull();expect(screen.getByRole('alert')).toBeTruthy();});
 it('emits escaped SSR text without a photo src until hydrated viewport activation',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);try{const value=page('feed');value.items[0].title='<img src=evil>';const html=renderToStaticMarkup(<PublicStoriesView page={value}/>);expect(html).toContain('&lt;img src=evil&gt;');expect(html).not.toContain('/public/photos/'+id);expect(html).not.toMatch(/<img[^>]*\ssrc=/);expect(html).not.toContain('src="evil"');expect(fetcher).not.toHaveBeenCalled();}finally{vi.unstubAllGlobals();}});
 it('uses a compact side photo above500px and a stacked photo at500px',()=>{const css=readFileSync('src/components/public-stories-view.css','utf8');expect(css).toMatch(/grid-template-columns:\s*160px\s+minmax\(0,\s*1fr\)/);expect(css).toMatch(/@media\s*\(max-width:\s*500px\)/);expect(css).toMatch(/\.weact-public-stories__feed[^{}]*\.weact-public-stories__card\s*{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);});
});
