import {afterEach,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {PublicArticlePhoto} from '@/components/PublicArticlePhoto';
const proof={publicId:'abcdef12-1234-4234-8234-123456789012',documentVersion:'sha256:'+'a'.repeat(64)};
const src='/public/photos/'+proof.publicId+'?'+new URLSearchParams({documentVersion:proof.documentVersion,variant:'card_640'});
function decoded(img:HTMLImageElement,width=640,height=960,decode=()=>Promise.resolve()){
 Object.defineProperties(img,{naturalWidth:{value:width,configurable:true},naturalHeight:{value:height,configurable:true},decode:{value:decode,configurable:true}});return img;
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
describe('verified selected article photo',()=>{
 it('uses only the fixed current-proof card640 route with empty decorative ALT and a real loading state',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const view=render(<PublicArticlePhoto {...proof}/>);const img=view.container.querySelector('img')!;
  expect(img.getAttribute('src')).toBe(src);expect(img.getAttribute('alt')).toBe('');expect(img.getAttribute('loading')).toBe('lazy');expect(img.getAttribute('decoding')).toBe('async');expect(screen.getByRole('status').textContent).toBe('글 사진을 불러오는 중…');expect(screen.getByRole('figure',{name:'글 사진'})).toBeTruthy();expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([[640,960],[640,320],[320,320]] as const)('accepts fully decoded portrait/landscape %dx%d without cropping',async(width,height)=>{
  const view=render(<PublicArticlePhoto {...proof}/>),img=decoded(view.container.querySelector('img')!,width,height);fireEvent.load(img);
  await waitFor(()=>expect(screen.queryByRole('status')).toBeNull());expect(img.getAttribute('width')).toBe(String(width));expect(img.getAttribute('height')).toBe(String(height));expect(screen.queryByText(/불러올 수 없습니다/)).toBeNull();
 });
 it('does not reveal readiness before a complete image decode settles',async()=>{
  let resolve!:()=>void;const view=render(<PublicArticlePhoto {...proof}/>),img=decoded(view.container.querySelector('img')!,640,960,()=>new Promise<void>(r=>{resolve=r;}));fireEvent.load(img);expect(screen.getByRole('status')).toBeTruthy();expect(img.getAttribute('width')).toBeNull();await act(async()=>resolve());expect(screen.queryByRole('status')).toBeNull();
 });
 it.each([[0,960],[641,960],[320,0],[640,16385],[1.5,1]] as const)('rejects noncanonical decoded intrinsic dimensions %dx%d',async(width,height)=>{
  const view=render(<PublicArticlePhoto {...proof}/>);fireEvent.load(decoded(view.container.querySelector('img')!,width,height));await screen.findByText('글 사진을 불러올 수 없습니다.');expect(view.container.querySelector('img')).toBeNull();
 });
 it('falls back safely on image retrieval or full decode failure without printing a reason',async()=>{
  const view=render(<PublicArticlePhoto {...proof}/>);fireEvent.load(decoded(view.container.querySelector('img')!,640,960,()=>Promise.reject(new Error('private bytes key'))));await screen.findByText('글 사진을 불러올 수 없습니다.');expect(document.body.textContent).not.toContain('private');
 });
 it('does not revive an errored image when an earlier decode completes',async()=>{
  let resolve!:()=>void;const view=render(<PublicArticlePhoto {...proof}/>),img=decoded(view.container.querySelector('img')!,640,960,()=>new Promise<void>(r=>{resolve=r;}));fireEvent.load(img);fireEvent.error(img);await act(async()=>resolve());expect(view.container.querySelector('img')).toBeNull();expect(screen.getByText('글 사진을 불러올 수 없습니다.')).toBeTruthy();
 });
 it('discards a previous owner/version decode and resets loading for the current proof',async()=>{
  let resolve!:()=>void;const view=render(<PublicArticlePhoto {...proof}/>),old=decoded(view.container.querySelector('img')!,640,960,()=>new Promise<void>(r=>{resolve=r;}));fireEvent.load(old);
  const next={...proof,documentVersion:'sha256:'+'b'.repeat(64)};view.rerender(<PublicArticlePhoto {...next}/>);await act(async()=>resolve());const img=view.container.querySelector('img')!;expect(img).not.toBe(old);expect(img.getAttribute('src')).toContain(encodeURIComponent(next.documentVersion));expect(img.getAttribute('width')).toBeNull();expect(screen.getByRole('status')).toBeTruthy();
 });
 it.each([{publicId:'https://evil.example/image'},{publicId:proof.publicId.toUpperCase()},{publicId:proof.publicId+'?other=1'},{documentVersion:'sha256:bad'},{documentVersion:proof.documentVersion+'\n'}])('never requests invalid current proof %j',change=>{
  const view=render(<PublicArticlePhoto {...proof} {...change}/>);expect(view.container.querySelector('img')).toBeNull();expect(screen.getByText('글 사진을 불러올 수 없습니다.')).toBeTruthy();
 });
 it('ignores arbitrary source/ALT/caption claims, including during inert server rendering',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const props={...proof,src:'https://evil.example',alt:'원본 ALT라는 주장',caption:'PRIVATE_CAPTION'};const html=renderToStaticMarkup(<PublicArticlePhoto {...props}/>);expect(html).toContain('alt=""');expect(html).toContain('/public/photos/');expect(html).not.toMatch(/evil|PRIVATE|원본 ALT|<script|<iframe/);expect(fetcher).not.toHaveBeenCalled();
 });
 it('bounds a decoder that never settles and removes the image',async()=>{
  vi.useFakeTimers();const view=render(<PublicArticlePhoto {...proof}/>),img=decoded(view.container.querySelector('img')!,640,960,()=>new Promise<void>(()=>{}));fireEvent.load(img);await act(async()=>vi.advanceTimersByTimeAsync(5000));expect(view.container.querySelector('img')).toBeNull();expect(screen.getByText('글 사진을 불러올 수 없습니다.')).toBeTruthy();
 });
 it('keeps natural aspect ratio/max640 and full mobile width without a crop or fixed square',()=>{
  const css=readFileSync('src/components/public-article-photo.css','utf8');expect(css).toMatch(/max-width:\s*640px/);expect(css).toMatch(/max-width:\s*500px/);expect(css).toMatch(/height:\s*auto/);expect(css).toMatch(/object-fit:\s*contain/);expect(css).not.toMatch(/object-fit:\s*cover|aspect-ratio:\s*1/);expect(css).toMatch(/overflow-wrap:\s*anywhere/);
 });
});
