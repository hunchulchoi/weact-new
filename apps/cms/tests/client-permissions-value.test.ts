// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {clientPermissionsValue,clientPermissionsJson} from '../src/server/client-permissions-value';
import {CLIENT_PERMISSION_RESOURCES} from '../src/contracts/client-permissions';
const ops=(page:boolean)=>({view:'unset',create:page?'na':'unset',edit:'unset',delete:page?'na':'unset'});
const resources=()=>CLIENT_PERMISSION_RESOURCES.map(id=>({id,label:'안내',type:id.startsWith('stories.')&&id!=='stories.intro'?'stories':'page',operations:ops(!(id.startsWith('stories.')&&id!=='stories.intro'))}));
const client=(id=11)=>({id,label:'관리자',disabled:false,resources:resources().map(({id,operations})=>({id,operations})),accounts:{create:false,delete:false}});
export const page=()=>({actor:{id:7,label:'개발자'},version:'sha256:'+'a'.repeat(64),canEdit:false,resources:resources(),clients:[client()]});
const bytes=(s:string)=>new TextEncoder().encode(s);
describe('native developer permission matrix read contract',()=>{
 it('preserves stored explicit deny/unset/allow independently from executable authority',()=>{
  const p=page();p.clients[0]!.resources[4]!.operations={view:'deny',create:'allow',edit:'allow',delete:'unset'};
  expect(clientPermissionsValue(p,7)).toEqual(p);
 });
 it('uses the actual nine content resources and accepts empty clients',()=>{expect(CLIENT_PERMISSION_RESOURCES).toHaveLength(9);expect(clientPermissionsValue({...page(),clients:[]},7).clients).toEqual([]);});
 it.each([false,true])('rejects developer actor in client-only cohort, disabled=%s',disabled=>{
  const p={...page(),clients:[{...client(7),disabled}]};expect(()=>clientPermissionsValue(p,7)).toThrow('Invalid client permissions');
 });
 it('returns independent arrays without retaining unknown or secret fields',()=>{const p=page();const result=clientPermissionsValue(p,7);p.clients[0]!.label='changed';expect(result.clients[0]!.label).toBe('관리자');expect(result).not.toBe(p);});
 it.each(['actor','version','canEdit','resources','clients'])('rejects missing %s',key=>{const p:Record<string,unknown>=page();delete p[key];expect(()=>clientPermissionsValue(p,7)).toThrow();});
 it.each([{role:'developer'},{restNonce:'private'},{canEdit:true},{version:'1'},{version:'sha256:'+'A'.repeat(64)},{actor:{id:8,label:'다른 사람'}}])('rejects unknown fields/authority mismatch %#',patch=>expect(()=>clientPermissionsValue({...page(),...patch},7)).toThrow());
 it.each(['email','login','roles','caps','policy','nonce'])('rejects private/extra client field %s',key=>expect(()=>clientPermissionsValue({...page(),clients:[{...client(),[key]:'private'}]},7)).toThrow());
 it('enforces complete native catalog order and unique increasing client IDs',()=>{
  const p=page();for(const rs of [p.resources.slice(1),[...p.resources,p.resources[0]!],[...p.resources].reverse()])expect(()=>clientPermissionsValue({...p,resources:rs},7)).toThrow();
  for(const clients of [[client(12),client(11)],[client(),client()],[client(0)],[client(Number.MAX_SAFE_INTEGER+1)]])expect(()=>clientPermissionsValue({...p,clients},7)).toThrow();
 });
 it('rejects nonboolean flags, unknown states and misplaced N/A',()=>{
  for(const change of [{disabled:'false'},{accounts:{create:1,delete:false}},{resources:resources().map(({id,operations})=>({id,operations:{...operations,edit:'yes'}}))}])expect(()=>clientPermissionsValue({...page(),clients:[{...client(),...change}]},7)).toThrow();
  const p=page();p.clients[0]!.resources[0]!.operations.create='deny';expect(()=>clientPermissionsValue(p,7)).toThrow();
  const q=page();q.clients[0]!.resources[4]!.operations.edit='na';expect(()=>clientPermissionsValue(q,7)).toThrow();
  const r=page();r.resources[0]!.operations.edit='allow';expect(()=>clientPermissionsValue(r,7)).toThrow();
 });
 it('bounds labels to250scalars/1000bytes while preserving legitimate Unicode',()=>{
  const p=page();p.actor.label='🐶'.repeat(250);expect(clientPermissionsValue(p,7).actor.label).toBe(p.actor.label);
  for(const label of ['x'.repeat(251),'bad\nlabel','\ud800'])expect(()=>clientPermissionsValue({...page(),actor:{id:7,label}},7)).toThrow();
 });
 it('supports max1000 exact rows and fails rather than truncating1001',()=>{
  const clients=Array.from({length:1000},(_,i)=>client(i+8));expect(clientPermissionsValue({...page(),clients},7).clients).toHaveLength(1000);
  expect(()=>clientPermissionsValue({...page(),clients:[...clients,client(1008)]},7)).toThrow();
 });
 it.each(['{"id":1,"id":2}','{"id":1,"\\u0069d":2}','{"id":1.0}','{"id":1e0}','{"id":9007199254740992}','\ufeff{}','{}{}'])('strict JSON rejects malformed/ambiguous numeric wire %s',raw=>expect(()=>clientPermissionsJson(bytes(raw))).toThrow());
 it('does not mistake numeric JSON-looking label strings for tokens',()=>expect(clientPermissionsJson(bytes('{"label":"1e0 \\"id\\":1.0","id":7}'))).toEqual({label:'1e0 "id":1.0',id:7}));
 it('rejects malformed UTF8 and4MiB+1 envelopes',()=>{expect(()=>clientPermissionsJson(new Uint8Array([0xff]))).toThrow();expect(()=>clientPermissionsJson(bytes('"'+'a'.repeat(4*1024*1024-1)+'"'))).toThrow();});
});
