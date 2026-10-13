import {it,expect,vi} from 'vitest';
import {POST} from '@/app/api/cms/owned-animals/[id]/media/route';
const h=vi.hoisted(()=>({upload:vi.fn(async()=>({processingStatus:'ready'}))}));
vi.mock('@/server/animal-media',()=>({uploadAnimalMedia:h.upload}));
it('accepts existing UUIDv5 animal IDs while retaining image upload origin and mutation checks',async()=>{
 process.env.WEACT_CMS_PUBLIC_ORIGIN='https://cms.test';const id='aaaaaaaa-aaaa-5aaa-8aaa-aaaaaaaaaaaa';
 const request=()=>new Request(`https://cms.test/api/cms/owned-animals/${id}/media`,{method:'POST',body:Buffer.from('RIFF\x04\x00\x00\x00WEBP'),headers:{origin:'https://cms.test',cookie:'__Host-weact-cms='+'a'.repeat(64),'content-type':'image/webp','x-cms-mutation-id':'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}});
 expect((await POST(request(),{params:Promise.resolve({id})})).status).toBe(201);expect(h.upload).toHaveBeenCalledWith(expect.objectContaining({draftId:id}));
 const bad=request();bad.headers.set('origin','https://evil.test');expect((await POST(bad,{params:Promise.resolve({id})})).status).toBe(403);expect(h.upload).toHaveBeenCalledOnce();
});
