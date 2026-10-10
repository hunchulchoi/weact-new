import {fireEvent,render,screen} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {PublicStoryPhoto} from '@/components/PublicStoryPhoto';
const props={publicId:'abcdef12-1234-4234-8234-123456789012',documentVersion:'sha256:'+'a'.repeat(64),variant:'card_320' as const,alt:'구조 후 안정을 찾은 동물'};
afterEach(()=>{vi.unstubAllGlobals();});
describe('public story image display',()=>{
 it('only creates fixed same-origin image route with exact approved identity query',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<PublicStoryPhoto {...props}/>);const img=screen.getByRole('img',{name:props.alt});
  expect(img.getAttribute('src')).toBe('/public/photos/'+props.publicId+'?'+new URLSearchParams({documentVersion:props.documentVersion,variant:props.variant}));expect(img.getAttribute('loading')).toBe('lazy');expect(img.getAttribute('decoding')).toBe('async');expect(screen.getByRole('status').textContent).toBe('사진을 불러오는 중…');expect(fetcher).not.toHaveBeenCalled();
 });
 it('removes loading status only when the image loads',()=>{render(<PublicStoryPhoto {...props}/>);fireEvent.load(screen.getByRole('img'));expect(screen.queryByRole('status')).toBeNull();expect(screen.queryByText('사진을 불러올 수 없습니다.')).toBeNull();});
 it('falls back on decode/network failures and removes broken image without auto-retry',()=>{render(<PublicStoryPhoto {...props}/>);fireEvent.error(screen.getByRole('img'));expect(screen.queryByRole('img')).toBeNull();expect(screen.getByText('사진을 불러올 수 없습니다.')).toBeTruthy();expect(screen.queryByRole('status')).toBeNull();expect(screen.queryByRole('button')).toBeNull();});
 it('discards old image state and ignores old callbacks when document version changes',()=>{const {rerender}=render(<PublicStoryPhoto {...props}/>),old=screen.getByRole('img');fireEvent.load(old);rerender(<PublicStoryPhoto {...props} documentVersion={'sha256:'+'b'.repeat(64)}/>);expect(screen.getByRole('status')).toBeTruthy();expect(screen.getByRole('img').getAttribute('src')).toContain('b'.repeat(64));fireEvent.error(old);expect(screen.getByRole('img')).toBeTruthy();expect(screen.queryByText('사진을 불러올 수 없습니다.')).toBeNull();});
 it('starts a new loading image when owner/variant changes after an error',()=>{const {rerender}=render(<PublicStoryPhoto {...props}/>);fireEvent.error(screen.getByRole('img'));rerender(<PublicStoryPhoto {...props} publicId='abcdef12-1234-4234-8234-123456789011' variant='card_640'/>);expect(screen.getByRole('status')).toBeTruthy();expect(screen.getByRole('img').getAttribute('src')).toContain('variant=card_640');});
 it('escapes supplied alt and never accepts arbitrary image URL/HTML/nonce properties',()=>{const alt='</img><script>plain</script>',html=renderToStaticMarkup(<PublicStoryPhoto {...props} alt={alt} {...{url:'https://evil/secret',html:'<iframe>',nonce:'PRIVATE'}}/>);expect(html).not.toContain('<script>');expect(html).not.toContain('evil');expect(html).not.toContain('PRIVATE');expect(html).toContain('&lt;/img&gt;');});
 it.each([{publicId:'../private'},{publicId:props.publicId.toUpperCase()},{documentVersion:'sha256:'+'A'.repeat(64)},{variant:'detail_960'},{alt:'\ud800'}])('refuses malformed display identity without a network destination %j',patch=>{render(<PublicStoryPhoto {...props} {...patch as Partial<typeof props>}/>);expect(screen.queryByRole('img')).toBeNull();expect(screen.getByText('사진을 불러올 수 없습니다.')).toBeTruthy();});
 it('uses verified green, small mobile square images and contained responsive sizing',()=>{const css=readFileSync('src/components/public-story-photo.css','utf8');expect(css).toContain('#146d63');expect(css).toMatch(/max-width:\s*500px/);expect(css).toMatch(/aspect-ratio:\s*1\s*\/\s*1/);expect(css).toMatch(/object-fit:\s*cover/);expect(css).toMatch(/width:\s*100%/);expect(css).not.toMatch(/min-width:\s*(?:600|960)px/);});
 it('supports 500 Unicode scalar alt text without UTF16 truncation',()=>{const alt='😀'.repeat(500);render(<PublicStoryPhoto {...props} alt={alt}/>);expect(screen.getByRole('img').getAttribute('alt')).toBe(alt);});
 it('rejects excessive alt text rather than silently truncating',()=>{render(<PublicStoryPhoto {...props} alt={'x'.repeat(501)}/>);expect(screen.queryByRole('img')).toBeNull();expect(screen.getByText('사진을 불러올 수 없습니다.')).toBeTruthy();});

});
