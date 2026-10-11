import {describe,it,expect,vi} from 'vitest';
import {PostgresOwnedCmsAccessRepository} from '../src/infrastructure/postgres-owned-cms-access-repository';

const hash='sha256:'+'a'.repeat(64);
const account={actor_id:'weact:staff-17',identity_version:hash,disabled:false,capabilities:{read:true,edit_posts:true},cms_policy:{version:1,resources:{'stories.rescue':{view:true,create:false,edit:true,delete:false,publish:false}}}};
function source(rows:Record<string,unknown>[]=[account]){
 const query=vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows,rowCount:rows.length}));
 return {repository:new PostgresOwnedCmsAccessRepository({query}),query};
}

describe('PostgresOwnedCmsAccessRepository',()=>{
 it('returns only explicit current per-resource grants and ignores role names',async()=>{
  const {repository,query}=source();
  await expect(repository.resolve('weact:staff-17','stories.rescue')).resolves.toEqual({actorId:'weact:staff-17',resource:'stories.rescue',view:true,fullRead:false,create:false,edit:true,delete:false,publish:false});
  expect(query).toHaveBeenCalledWith(expect.stringContaining('cms_policy'),['weact:staff-17']);
  const sql=query.mock.calls[0]?.[0] as string;
  expect(sql).toContain('i.disabled=false');
  expect(sql).not.toContain('a.disabled');
 });
 it('resolves popup permissions only from the exact migrated popups policy',async()=>{
  const popupAccount={...account,cms_policy:{version:1,resources:{popups:{view:true,create:true,edit:false}}}};
  await expect(source([popupAccount]).repository.resolve('weact:staff-17','popups')).resolves.toEqual({actorId:'weact:staff-17',resource:'popups',view:true,fullRead:false,create:true,edit:false,delete:false,publish:false});
 });
 it('resolves animal management only from an explicit native animals policy',async()=>{
  const animalAccount={...account,cms_policy:{version:1,resources:{animals:{view:true,edit:true}}}};
  await expect(source([animalAccount]).repository.resolve('weact:staff-17','animals')).resolves.toEqual({actorId:'weact:staff-17',resource:'animals',view:true,fullRead:false,create:false,edit:true,delete:false,publish:false});
 });
 it('resolves board-layout management only from its explicit native ACL resource',async()=>{
  const boardAccount={...account,cms_policy:{version:1,resources:{board_layouts:{view:true,edit:true}}}};
  await expect(source([boardAccount]).repository.resolve('weact:staff-17','board_layouts')).resolves.toEqual({actorId:'weact:staff-17',resource:'board_layouts',view:true,fullRead:false,create:false,edit:true,delete:false,publish:false});
 });
 it('preserves unrelated legacy policy entries while granting only the requested Next resource',async()=>{
  const legacyAccount={...account,cms_policy:{version:1,resources:{home:{view:true,edit:true},adopt:{view:true,create:true},'stories.rescue':{view:true,create:true,edit:true,delete:false},'stories.press':{view:false}},accounts:{create:false,delete:false},donations:false}};
  await expect(source([legacyAccount]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toEqual({actorId:'weact:staff-17',resource:'stories.rescue',view:true,fullRead:false,create:true,edit:true,delete:false,publish:false});
  await expect(source([legacyAccount]).repository.resolve('weact:staff-17','animals')).resolves.toEqual({actorId:'weact:staff-17',resource:'animals',view:false,fullRead:false,create:false,edit:false,delete:false,publish:false});
 });
 it('maps explicit effective WordPress capabilities only to legacy content resources when no personal policy exists',async()=>{
  const staff={...account,capabilities:{read:true,edit_weact_contents:true,delete_weact_contents:false,publish_weact_contents:true,read_private_weact_contents:true},cms_policy:null};
  await expect(source([staff]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toEqual({actorId:'weact:staff-17',resource:'stories.rescue',view:true,fullRead:true,create:true,edit:true,delete:false,publish:true});
  await expect(source([staff]).repository.resolve('weact:staff-17','about')).resolves.toEqual({actorId:'weact:staff-17',resource:'about',view:true,fullRead:true,create:false,edit:true,delete:false,publish:false});
  await expect(source([staff]).repository.resolve('weact:staff-17','animals')).resolves.toEqual({actorId:'weact:staff-17',resource:'animals',view:false,fullRead:false,create:false,edit:false,delete:false,publish:false});
 });
 it('denies absent, disabled, identity-stale, or unconfigured accounts without inferring from roles',async()=>{
  await expect(source([{...account,disabled:true}]).repository.resolve('weact:staff-17','stories.rescue')).rejects.toThrow();
  await expect(source([]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toBeNull();
  await expect(source([]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toBeNull();
  await expect(source([{...account,capabilities:{read:false},cms_policy:null}]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toEqual({actorId:'weact:staff-17',resource:'stories.rescue',view:false,fullRead:false,create:false,edit:false,delete:false,publish:false});
 });
 it('denies malformed or missing resource grants rather than applying another resource policy',async()=>{
  await expect(source([{...account,cms_policy:{version:1,resources:{'stories.press':{view:true,edit:true}}}}]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toEqual({actorId:'weact:staff-17',resource:'stories.rescue',view:false,fullRead:false,create:false,edit:false,delete:false,publish:false});
  await expect(source([{...account,cms_policy:{version:2,resources:{'stories.rescue':{view:true,edit:true}}}}]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toEqual({actorId:'weact:staff-17',resource:'stories.rescue',view:false,fullRead:false,create:false,edit:false,delete:false,publish:false});
 });
 it('grants restricted-status reads only when the exact resource policy explicitly says fullRead',async()=>{
  const row={...account,cms_policy:{version:1,resources:{'stories.rescue':{view:true,fullRead:true,edit:false}}}};
  await expect(source([row]).repository.resolve('weact:staff-17','stories.rescue')).resolves.toMatchObject({view:true,fullRead:true});
  await expect(source([row]).repository.resolve('weact:staff-17','stories.press')).resolves.toMatchObject({view:false,fullRead:false});
 });
 it('rejects malformed actor, resource, and SQL result before granting access',async()=>{
  const {repository,query}=source();
  await expect(repository.resolve('../other','stories.rescue')).rejects.toThrow();
  await expect(repository.resolve('weact:staff-17','stories/../press')).rejects.toThrow();
  query.mockResolvedValueOnce({rows:[account,account],rowCount:2});
  await expect(repository.resolve('weact:staff-17','stories.rescue')).rejects.toThrow();
 });
});
