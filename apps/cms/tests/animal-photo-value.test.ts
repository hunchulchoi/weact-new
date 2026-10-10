// @vitest-environment node
import {describe,it,expect,beforeAll} from 'vitest';
import {animalPhotosValue,animalPhotoIdentity} from '../src/server/animal-photo-value';
import {ANIMAL_PHOTO_PROCESSING} from '../src/contracts/domain-animal-photos';
import {photoFixture,id,assetId} from './animal-photo-fixtures';
let f:Awaited<ReturnType<typeof photoFixture>>;beforeAll(async()=>{f=await photoFixture();});
describe('domain linked animal photos',()=>{
 it('preserves independent owner/asset versions and derivative SHA manifest',()=>expect(animalPhotosValue(f.page,id,7)).toEqual(f.page));
 it('allows nullable500scalar alt preservingLF TAB CR',()=>{for(const alt of [null,'','🐶'.repeat(500),'x\r\n\ty'])expect(animalPhotosValue({...f.page,items:[{...f.item,alt}]},id,7).items[0].alt).toBe(alt);});
 it.each(ANIMAL_PHOTO_PROCESSING.filter(s=>s!=='ready'))('requires placeholder variants null for %s',processingStatus=>{expect(animalPhotosValue({...f.page,items:[{...f.item,processingStatus,variants:null}]},id,7).items[0].variants).toBeNull();expect(()=>animalPhotosValue({...f.page,items:[{...f.item,processingStatus}]},id,7)).toThrow();});
 it.each([{id:'wp:7'},{id:id.toUpperCase()},{version:8},{version:'7'},{items:null},{items:Array(41).fill(null)},{actor_ref:'private'}])('rejects invalid or private envelope %j',patch=>expect(()=>animalPhotosValue({...f.page,...patch},id,7)).toThrow());
 it.each([{assetId:'wp:9'},{assetVersion:0},{assetVersion:'2'},{assetVersion:9007199254740992},{alt:'🐶'.repeat(501)},{alt:'\ud800'},{alt:'\u0000'},{processingStatus:'unsupported'},{rightsStatus:'unsupported'},{rights_evidence:'private'},{url:'https://private'},{variants:null}])('rejects invalid/private asset %j',patch=>expect(()=>animalPhotosValue({...f.page,items:[{...f.item,...patch}]},id,7)).toThrow());
 it.each([{sha:'A'.repeat(64)},{width:0},{width:321},{height:0},{height:321},{byteSize:11},{byteSize:20971521},{byteSize:'12'},{object_key:'secret'}])('rejects malformed derivative %j',patch=>expect(()=>animalPhotosValue({...f.page,items:[{...f.item,variants:{...f.item.variants,card_320:{...f.manifest,...patch}}}]},id,7)).toThrow());
 it('requires exacttwo manifests and unique linked UUIDs',()=>{for(const variants of [{card_320:f.manifest},{...f.item.variants,detail_1600:f.manifest}])expect(()=>animalPhotosValue({...f.page,items:[{...f.item,variants}]},id,7)).toThrow();expect(()=>animalPhotosValue({...f.page,items:[f.item,f.item]},id,7)).toThrow();});
 it('validates binary identity before URLs can be constructed',()=>{expect(animalPhotoIdentity(id,7,assetId,2,'card_320',f.manifest.sha)).toEqual({id,version:7,assetId,assetVersion:2,variant:'card_320',sha:f.manifest.sha});for(const values of [['wp:7',7,assetId,2,'card_320',f.manifest.sha],[id,0,assetId,2,'card_320',f.manifest.sha],[id,7,assetId,2,'original',f.manifest.sha],[id,7,assetId,2,'card_320','x']])expect(()=>animalPhotoIdentity(...values as [string,number,string,number,string,string])).toThrow();});
});

describe('animal photo producer dimensions',()=>{
 it('preserves tall detail images without enlarging or imposing a960heightcap',()=>{const variants={...f.item.variants,detail_960:{...f.manifest,width:960,height:1280}};expect(animalPhotosValue({...f.page,items:[{...f.item,variants}]},id,7).items[0].variants?.detail_960.height).toBe(1280);});
 it.each([{width:961,height:1},{width:1,height:16385},{width:320,height:319}])('rejects producer dimension mismatch %j',dims=>{const key=dims.width===320?'card_320':'detail_960';expect(()=>animalPhotosValue({...f.page,items:[{...f.item,variants:{...f.item.variants,[key]:{...f.manifest,...dims}}}]},id,7)).toThrow();});
 it('accepts40 distinct linkedassets but rejects41',()=>{const items=Array.from({length:40},(_,i)=>({...f.item,assetId:`${i.toString(16).padStart(8,'0')}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`}));expect(animalPhotosValue({...f.page,items},id,7).items).toHaveLength(40);expect(()=>animalPhotosValue({...f.page,items:[...items,{...f.item,assetId}]},id,7)).toThrow();});
});
