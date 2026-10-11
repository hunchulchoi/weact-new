// @vitest-environment node
import {beforeAll,expect,it,vi} from 'vitest';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {PublicAnimalPhotoSource} from '@/server/public-animal-photo-source';
const id='abcdef12-1234-4234-8234-123456789012',asset='abcdef12-1234-4234-8234-123456789013';
const env={WEACT_S3_ENDPOINT:'http://minio:9000',WEACT_ALLOW_STAGE_INTERNAL_S3:'1',WEACT_ALLOW_STAGE_HTTP:'1',WEACT_DATA_SCOPE:'weact-new',WEACT_S3_KEY_PREFIX:'weact-new/',WEACT_S3_FORCE_PATH_STYLE:'true',WEACT_S3_ACCESS_KEY:'test-access-key',WEACT_S3_SECRET_KEY:'test-secret-key',WEACT_S3_BUCKET_STAGING:'weact-staging',WEACT_S3_BUCKET_ORIGINALS:'weact-originals',WEACT_S3_BUCKET_DERIVATIVES:'weact-derivatives'};
let bytes:Buffer,sha:string;
beforeAll(async()=>{bytes=await sharp({create:{width:640,height:400,channels:3,background:'#146d63'}}).webp().toBuffer();sha=createHash('sha256').update(bytes).digest('hex');});
function media(){return {owner_id:id,position:0,alt_text:'나무 사진',asset_id:asset,asset_version:2,source_object_key:'animals/source/old-key.jpg',object_key_320:'weact-new/animals/'+asset+'/v2/card_320.webp',object_key_640:'weact-new/animals/'+asset+'/v2/card_640.webp',sha256_320:'c'.repeat(64),sha256_640:sha,width_320:320,height_320:200,width_640:640,height_640:400,publication_status:'published',rights_status:'authorized',rights_evidence:'approval:media-77'};}
function makeSource(options:{rows?:Record<string,unknown>[];read?:()=>Promise<unknown>}={}){
 const query=vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:options.rows??[media()],rowCount:1}));
 const readObject=vi.fn(async()=>({body:new Uint8Array(bytes),contentType:'image/webp',contentLength:bytes.length}));
 const source=new PublicAnimalPhotoSource(undefined,{env,pool:{query} as never,readObject:options.read?options.read as never:readObject as never});
 return {source,query,readObject};
}
it('reads the exact current rights-granted derivative object from the approved S3 bucket and verifies bytes/dimensions',async()=>{
 const {source,query,readObject}=makeSource(),result=await source.read({publicId:id,variant:'card_640'});
 expect(result).toMatchObject({bytes:new Uint8Array(bytes),mime:'image/webp',width:640,height:400,alt:'나무 사진',sha});
 expect(readObject).toHaveBeenCalledWith(expect.objectContaining({bucket:'weact-derivatives',key:media().object_key_640,signal:expect.any(AbortSignal)}));
 expect(query).toHaveBeenCalledTimes(2);expect(query.mock.calls[0]?.[0]).toContain("rights_status IN ('authorized','self_created')");
 expect(JSON.stringify(query.mock.calls[0]?.[1])).not.toMatch(/PRIVATE|cookie|token/);
});
it('requires published animal and affirmative recorded media rights before S3 access',async()=>{
 const unauthorized:Record<string,unknown>=media();unauthorized.rights_status='pending';unauthorized.rights_evidence=null;
 const {source,readObject}=makeSource({rows:[unauthorized]});
 await expect(source.read({publicId:id,variant:'card_640'})).rejects.toMatchObject({status:503});expect(readObject).not.toHaveBeenCalled();
});
it('returns not found for unmigrated animals and does not guess source keys',async()=>{
 const {source,readObject}=makeSource({rows:[]});await expect(source.read({publicId:id,variant:'card_640'})).rejects.toMatchObject({status:404});expect(readObject).not.toHaveBeenCalled();
});
it.each(['../outside.webp','weact-new/../outside.webp','weact-new/animals//file.webp','https://evil/object','animals/unscoped.webp'])('refuses out-of-scope database keys before S3 fetch: %s',async objectKey=>{
 const row=media();row.object_key_640=objectKey;const {source,readObject}=makeSource({rows:[row]});
 await expect(source.read({publicId:id,variant:'card_640'})).rejects.toMatchObject({status:503});expect(readObject).not.toHaveBeenCalled();
});
it('rejects a changed gallery proof before object retrieval',async()=>{
 const {source,readObject}=makeSource();await expect(source.read({publicId:id,variant:'card_640',position:0,galleryVersion:'0'.repeat(64)})).rejects.toMatchObject({status:409});expect(readObject).not.toHaveBeenCalled();
});
it('verifies object checksum before rechecking the current rights grant',async()=>{
 const {source,query,readObject}=makeSource();readObject.mockResolvedValue({body:new Uint8Array([1,2,3]),contentType:'image/webp',contentLength:3} as never);
 await expect(source.read({publicId:id,variant:'card_640'})).rejects.toMatchObject({status:503});expect(query).toHaveBeenCalledOnce();
});
it('does not expose database or MinIO failures',async()=>{
 const source=new PublicAnimalPhotoSource(undefined,{env,pool:{query:async()=>{throw new Error('PRIVATE SQL password');}} as never,readObject:async()=>{throw new Error('PRIVATE S3 credential');}} as never);
 await expect(source.read({publicId:id,variant:'card_640'})).rejects.toMatchObject({status:503});
});
