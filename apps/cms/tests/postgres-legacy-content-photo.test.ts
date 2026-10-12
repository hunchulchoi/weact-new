import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {PostgresLegacyPublicReadRepository} from '../src/infrastructure/postgres-legacy-public-read-repository';
const id='abcdef12-1234-4234-8234-123456789012',asset='abcdef12-1234-4234-8234-123456789013';
const row={public_id:id,document_version:'sha256:'+'a'.repeat(64),source_owner_id:'7',source_attachment_id:'19',source_uuid:asset,asset_version:'2',object_key:'weact-new/content/'+id+'/v2/card_640.webp',sha256:'b'.repeat(64),width:640,height:400,byte_size:1024,alt:'구조 사진'};
function repository(rows:Record<string,unknown>[]=[row]){const query=vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows,rowCount:rows.length}));return {repository:new PostgresLegacyPublicReadRepository({query} as never),query};}
describe('PostgreSQL public content photo manifest',()=>{
 it('returns a normalized derivative from a current published article while retaining pending rights status',async()=>{const {repository:r,query}=repository();await expect(r.contentPhoto(id,'card_640')).resolves.toEqual({publicId:id,documentVersion:row.document_version,sourceOwner:7,sourceAttachment:19,sourceUuid:asset,assetVersion:2,objectKey:row.object_key,sha256:row.sha256,width:640,height:400,byteSize:1024,alt:'구조 사진'});const sql=query.mock.calls[0]![0];expect(sql).toContain('m.source_reference=(c.media_references -> m.reference_ordinal)');expect(sql).toContain('m.document_version=c.projection_sha256');expect(sql).toContain("m.rights_status <> 'rejected'");expect(sql).toContain("m.publication_status='published'");expect(sql).toContain("c.publication_status='published'");expect(sql).toContain('cms_owned_publications');expect(sql).toContain('cms_owned_drafts');expect(query.mock.calls[0]![1]).toEqual([id,null]);});
 it('uses a fixed variant column mapping and returns null for not-public/unmigrated content',async()=>{const missing=repository([]);await expect(missing.repository.contentPhoto(id,'card_320')).resolves.toBeNull();const sql=missing.query.mock.calls[0]![0];expect(sql).toContain('m.object_key_320 AS object_key');expect(sql).toContain('m.byte_size_320 AS byte_size');await expect(missing.repository.contentPhoto('not-a-uuid','card_320')).rejects.toMatchObject({status:400});});
 it.each([{object_key:'../escape.webp'},{sha256:'bad'},{source_uuid:'invalid'},{width:641},{byte_size:20971521},{alt:'bad\u0000alt'}])('fails closed on malformed indexed manifests %j',async patch=>{const f=repository([{...row,...patch}]);await expect(f.repository.contentPhoto(id,'card_640')).rejects.toMatchObject({status:503});});
 it('rejects ambiguous multiple manifest rows and database failures',async()=>{const many=repository([row,row]);await expect(many.repository.contentPhoto(id,'card_640')).rejects.toMatchObject({status:503});const failing=new PostgresLegacyPublicReadRepository({query:async()=>{throw new Error('secret')}} as never);await expect(failing.contentPhoto(id,'card_640')).rejects.toMatchObject({status:503});});
 it('keeps new mappings hidden by default and installs the explicit publication override',()=>{const initial=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_010_legacy_public_content_media.sql'),'utf8');const override=readFileSync(resolve(process.cwd(),'../../db/migrations/20261012_015_legacy_content_media_publication_override.sql'),'utf8');expect(initial).toContain('CREATE TABLE weact_cms.cms_legacy_public_content_media');expect(initial).toContain('source_reference jsonb NOT NULL');expect(initial).toContain('document_version text NOT NULL');expect(initial).toContain('PRIMARY KEY (content_id, reference_ordinal)');expect(initial).toContain("rights_status text NOT NULL DEFAULT 'pending'");expect(initial).toContain("publication_status text NOT NULL DEFAULT 'hidden'");expect(override).toContain("rights_status IN ('authorized','self_created','pending')");for(const variant of ['320','640','960','1600']){expect(initial).toContain('object_key_'+variant);expect(initial).toContain('sha256_'+variant);expect(initial).toContain('byte_size_'+variant);expect(initial).toContain('width_'+variant);expect(initial).toContain('height_'+variant);}expect(initial).toContain('cms_legacy_public_content_media_key_idx');expect(override).not.toMatch(/DELETE FROM|UPDATE |GRANT |CREATE ROLE/i);});
 it('serves preserved legacy media keys from the current published source reference while keeping rights pending',async()=>{
  const source={source_owner_id:'7',source_attachment_id:'19',source_uuid:asset,asset_version:'2',object_key:'weact-new/content/'+id+'/v2/detail_960.webp',sha256:'b'.repeat(64),width:960,height:600,byte_size:4096,alt:'구조 사진'};
  const f=repository([source]);
  const actual=await (f.repository as unknown as {legacyMedia(input:unknown):Promise<unknown>}).legacyMedia({owner:7,attachment:19,uuid:asset,version:2,sha:'b'.repeat(64),variant:'detail_960'});expect(actual).toEqual({sourceOwner:7,sourceAttachment:19,sourceUuid:asset,assetVersion:2,objectKey:source.object_key,sha256:source.sha256,width:960,height:600,byteSize:4096,alt:'구조 사진'});
  const sql=f.query.mock.calls[0]![0];
  expect(sql).toContain('m.source_reference=(c.media_references -> m.reference_ordinal)');
  expect(sql).toContain("c.publication_status='published'");
  expect(sql).toContain("m.rights_status <> 'rejected'");
  expect(sql).toContain("m.publication_status='published'");
  expect(sql).toContain("m.source_owner_id=$1");
  expect(f.query.mock.calls[0]![1]).toEqual([7,19,asset,2,'b'.repeat(64)]);
 });
});

it('selects an exact imported image ordinal without losing publication and reference ownership checks',async()=>{
 const f=repository();await f.repository.contentPhoto(id,'card_640',5);expect(f.query.mock.calls[0]![1]).toEqual([id,5]);expect(f.query.mock.calls[0]![0]).toContain('m.reference_ordinal=$2');
 for(const ordinal of [-1,0.5,10000])await expect(f.repository.contentPhoto(id,'card_640',ordinal)).rejects.toMatchObject({status:400});
 expect(f.query).toHaveBeenCalledTimes(1);
});
