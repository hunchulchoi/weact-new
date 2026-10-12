// @vitest-environment node
import {expect,it,vi} from 'vitest';
import sharp from 'sharp';
import {readLegacyEditorPhoto} from '@/server/legacy-editor-photo-source';
const url='https://weactkorea.org/base/component/board/board_16/u_image/192/photo.jpg';
it('decodes the exact imported source into a bounded WebP without following redirects or cropping',async()=>{
 const original=await sharp({create:{width:750,height:1000,channels:3,background:'#abc'}}).jpeg().toBuffer();
 const fetcher=vi.fn(async(_url:string,_options?:RequestInit)=>new Response(original,{headers:{'Content-Type':'image/jpeg'}}));
 const result=await readLegacyEditorPhoto({source_url:url,rights_status:'pending'},AbortSignal.timeout(3000),fetcher as typeof fetch);
 expect(fetcher.mock.calls[0]?.[0]).toBe(url);expect(fetcher.mock.calls[0]?.[1]).toMatchObject({redirect:'error',cache:'no-store'});
 expect(await sharp(result.bytes).metadata()).toMatchObject({format:'webp',width:640,height:853});
});
it('rejects foreign origins, credentials, rejected rights, malformed paths and redirects before returning bytes',async()=>{
 const fetcher=vi.fn(async()=>new Response('redirect',{status:302}));
 for(const source_url of ['https://evil.test/photo.jpg',url+'?proxy=1',url.replace('weactkorea.org','user@weactkorea.org'),url.replace('/u_image/','/../../')])await expect(readLegacyEditorPhoto({source_url},AbortSignal.timeout(3000),fetcher as typeof fetch)).rejects.toMatchObject({status:404});
 await expect(readLegacyEditorPhoto({source_url:url,rights_status:'rejected'},AbortSignal.timeout(3000),fetcher as typeof fetch)).rejects.toMatchObject({status:404});expect(fetcher).not.toHaveBeenCalled();
 await expect(readLegacyEditorPhoto({source_url:url},AbortSignal.timeout(3000),fetcher as typeof fetch)).rejects.toMatchObject({status:503});
});
it('fails closed on nonimages, oversized responses and corrupt image bytes',async()=>{
 for(const response of [new Response('html',{headers:{'Content-Type':'text/html'}}),new Response('too large',{headers:{'Content-Type':'image/jpeg','Content-Length':String(21*1024*1024)}}),new Response('corrupt',{headers:{'Content-Type':'image/jpeg'}})])await expect(readLegacyEditorPhoto({source_url:url},AbortSignal.timeout(3000),vi.fn(async()=>response) as typeof fetch)).rejects.toMatchObject({status:503});
});
