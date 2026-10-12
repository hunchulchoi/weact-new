// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {createPublicStoryPhotoHandler} from '@/server/public-story-photo-http';
import {PublicContentSourceError} from '@/server/public-content-error';
const id='7f2c1dd0-ee14-4f91-86b9-e403868d0579',version='sha256:'+'a'.repeat(64),reference={source_url:'https://weactkorea.org/base/component/board/board_16/u_image/192/photo.jpg',rights_status:'pending'};
const image={bytes:new Uint8Array(24),mime:'image/webp',width:640,height:800};
const request=(extra='')=>new Request('https://weact-next.devfor.link/public/story-photos/'+id+'?'+new URLSearchParams({documentVersion:version,ordinal:'2'})+extra);
it('reads the exact current publicly authorized reference and rechecks publication after bytes arrive',async()=>{
 const lookup=vi.fn(async()=>reference),read=vi.fn(async()=>image),response=await createPublicStoryPhotoHandler({lookup,read})(request(),Promise.resolve({id}));
 expect(response.status).toBe(200);expect(response.headers.get('Content-Type')).toBe('image/webp');expect(response.headers.get('X-Weact-Image-Height')).toBe('800');expect(lookup).toHaveBeenCalledTimes(2);expect(lookup).toHaveBeenCalledWith(id,version,2);expect(read).toHaveBeenCalledWith(reference,expect.any(AbortSignal));
});
it('never fetches an unpublished/missing photo and does not expose bytes after revocation or reference changes',async()=>{
 const read=vi.fn(async()=>image);let lookup=vi.fn().mockResolvedValue(null);
 expect((await createPublicStoryPhotoHandler({lookup,read})(request(),Promise.resolve({id}))).status).toBe(404);expect(read).not.toHaveBeenCalled();
 lookup=vi.fn().mockResolvedValueOnce(reference).mockResolvedValueOnce(null);expect((await createPublicStoryPhotoHandler({lookup,read})(request(),Promise.resolve({id}))).status).toBe(404);
 lookup=vi.fn().mockResolvedValueOnce(reference).mockResolvedValueOnce({...reference,rights_status:'rejected'});expect((await createPublicStoryPhotoHandler({lookup,read})(request(),Promise.resolve({id}))).status).toBe(409);
 lookup=vi.fn().mockRejectedValue(new PublicContentSourceError('CONFLICT',409));expect((await createPublicStoryPhotoHandler({lookup,read})(request(),Promise.resolve({id}))).status).toBe(409);
});
it('rejects invalid, ambiguous and unrelated photo query parameters before lookup',async()=>{
 const lookup=vi.fn();for(const suffix of ['&ordinal=3','&url=https://evil.test','&variant=card_640'])expect((await createPublicStoryPhotoHandler({lookup})(request(suffix),Promise.resolve({id}))).status).toBe(400);
 for(const raw of ['-1','01','1.1','10000']){const r=request();const u=new URL(r.url);u.searchParams.set('ordinal',raw);expect((await createPublicStoryPhotoHandler({lookup})(new Request(u),Promise.resolve({id}))).status).toBe(400);}expect(lookup).not.toHaveBeenCalled();
});
