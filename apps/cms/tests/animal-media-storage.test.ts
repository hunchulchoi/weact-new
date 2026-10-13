import {beforeEach,describe,expect,it,vi} from 'vitest';
import sharp from 'sharp';
import {uploadAnimalMedia} from '@/server/animal-media';
const h=vi.hoisted(()=>({query:vi.fn(),put:vi.fn(),release:vi.fn()}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:{connect:async()=>({query:h.query,release:h.release})},access:{resolve:async()=>({actorId:'admin',resource:'animals',view:true,edit:true})}})}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:async()=>({actorId:'admin',identityVersion:'sha256:'+'a'.repeat(64)})}}));
vi.mock('@/infrastructure/s3-object-store',async importOriginal=>{
 const actual=await importOriginal<typeof import('@/infrastructure/s3-object-store')>();
 return {...actual,parseS3ObjectStoreConfig:()=>({}),S3ObjectStore:class extends actual.S3ObjectStore{constructor(){super({config:{endpoint:'https://storage.example.test',region:'us-east-1',forcePathStyle:true,accessKeyId:'fixture',secretAccessKey:'fixture',keyPrefix:'weact-new/',buckets:{staging:'weact',originals:'weact',derivatives:'weact'}},transport:{put:h.put,get:async()=>{throw new Error('No fixture read')}}});}}};
});
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
beforeEach(()=>{vi.clearAllMocks();h.put.mockResolvedValue(undefined);h.query.mockImplementation(async(sql:string)=>({rows:sql.startsWith('SELECT id FROM')?[{id}]:sql.startsWith('SELECT count')?[{count:0}]:[],rowCount:sql.startsWith('SELECT id FROM')||sql.startsWith('SELECT count')||sql.startsWith('INSERT')?1:0}));});
describe('animal uploads with the actual image processor and storage reference validator',()=>{
 it('writes a reencoded original and four hashed WebP variants with versioned object paths',async()=>{
  const png=await sharp({create:{width:32,height:24,channels:3,background:'#146d63'}}).png().toBuffer();const result=await uploadAnimalMedia({token:'a'.repeat(64),draftId:id,mutationId:id,mimeType:'image/png',bytes:png});expect(result.processingStatus).toBe('ready');expect(h.put).toHaveBeenCalledTimes(5);
  const keys=h.put.mock.calls.map(([value])=>value.key);expect(keys[0]).toBe(`weact-new/cms/originals/${result.assetId}/v1/source.png`);expect(keys.slice(1)).toEqual(['card_320','card_640','detail_960','detail_1600'].map(name=>`weact-new/cms/derivatives/${result.assetId}/v1/webp-v1/${name}.webp`));expect(h.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');expect(h.release).toHaveBeenCalledOnce();
 });
});
