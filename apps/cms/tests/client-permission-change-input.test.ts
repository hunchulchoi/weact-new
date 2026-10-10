// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {clientPermissionChangeInput,clientPermissionPatch,clientPermissionChangeJson,CLIENT_PERMISSION_CHANGE_MAX_BYTES} from '../src/server/client-permission-change-input';
import {CLIENT_PERMISSION_RESOURCES} from '../src/contracts/client-permissions';
const version='sha256:'+'a'.repeat(64),mutationId='b1421946-9047-4c01-b648-994433365967';
function input(){return{version,targetId:11,policyVersion:1,resources:Object.fromEntries(CLIENT_PERMISSION_RESOURCES.map(id=>[id,{view:false,create:false,edit:false,delete:false}])),accounts:{create:false,delete:false},reauthPassword:' SYNTHETIC 🐶 password ',mutationId};}
const bytes=(s:string)=>new TextEncoder().encode(s);
describe('strict tracked client policy change input',()=>{
 it('accepts exact approved seven-field request and preserves raw password bytes',()=>{
  const value=input();expect(clientPermissionChangeInput(value)).toEqual(value);expect(clientPermissionChangeInput(value).reauthPassword).toBe(value.reauthPassword);
 });
 it('accepts all animal/popup/schedule CRUD flags in the exact twelve-menu proposal',()=>{
  const v=input();for(const id of ['adopt','popups','schedules'])v.resources[id]={view:false,create:true,edit:true,delete:true};
  expect(clientPermissionChangeInput(v)).toEqual(v);expect(Object.keys(clientPermissionChangeInput(v).resources)).toHaveLength(12);
 });
 it.each(['adopt','popups','schedules'])('requires exact four boolean operations for %s and preserves arbitrary flag combinations',id=>{
  for(const field of ['view','create','edit','delete'] as const){const v=input();v.resources[id]![field]=true;expect(clientPermissionChangeInput(v)).toEqual(v);
   for(const malformed of [1,'allow',null,undefined]){const bad=input();(bad.resources[id] as Record<string,unknown>)[field]=malformed;expect(()=>clientPermissionChangeInput(bad)).toThrow();}}
  const v=input();(v.resources[id] as Record<string,unknown>).publish=true;expect(()=>clientPermissionChangeInput(v)).toThrow();
 });
 it('returns newly owned nested values without retaining the caller proposal',()=>{
  const v=input(),result=clientPermissionChangeInput(v);v.resources.about!.edit=true;v.accounts.create=true;expect(result.resources.about.edit).toBe(false);expect(result.accounts.create).toBe(false);
 });
 it('review patch excludes password and accepts exactly six fields',()=>{
  const {reauthPassword:_,...patch}=input();expect(clientPermissionPatch(patch)).toEqual(patch);expect(clientPermissionPatch(patch)).not.toHaveProperty('reauthPassword');expect(()=>clientPermissionPatch(input())).toThrow('Invalid client permission change');
 });
 it('keeps account delegation independent and raw viewdeny/editallow configuration explicit',()=>{
  const v=input();v.accounts={create:true,delete:false};v.resources['stories.rescue']={view:false,create:true,edit:true,delete:true};expect(clientPermissionChangeInput(v)).toEqual(v);
 });
 it.each(['version','targetId','policyVersion','resources','accounts','reauthPassword','mutationId'])('rejects missing %s',key=>{const v:Record<string,unknown>=input();delete v[key];expect(()=>clientPermissionChangeInput(v)).toThrow('Invalid client permission change');});
 it.each(['actor','role','developer','capabilities','publish','mode','disabled','expiry','email'])('rejects top-level injected %s',key=>expect(()=>clientPermissionChangeInput({...input(),[key]:true})).toThrow('Invalid client permission change'));
 it.each([0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'11',null])('rejects target ID %s',targetId=>expect(()=>clientPermissionChangeInput({...input(),targetId})).toThrow());
 it('accepts positive canonical maximum safe target ID but does not authorize its role',()=>expect(clientPermissionChangeInput({...input(),targetId:Number.MAX_SAFE_INTEGER}).targetId).toBe(Number.MAX_SAFE_INTEGER));
 it.each([0,2,'1',null])('rejects unsupported claimed policy schema %s',policyVersion=>expect(()=>clientPermissionChangeInput({...input(),policyVersion})).toThrow());
 it.each(['1','sha256:'+'A'.repeat(64),'sha256:'+'a'.repeat(63),' '+version,version+'\n'])('requires the current exact source receipt version',version=>expect(()=>clientPermissionChangeInput({...input(),version})).toThrow());
 it.each([mutationId.toUpperCase(),'b1421946-9047-5c01-b648-994433365967','b1421946-9047-4c01-1648-994433365967','not-a-uuid',null])('rejects noncanonical non-v4 mutation ID %s',mutationId=>expect(()=>clientPermissionChangeInput({...input(),mutationId})).toThrow());
 it.each(CLIENT_PERMISSION_RESOURCES)('requires complete twelve-resource patch (missing %s)',id=>{const v=input();delete v.resources[id];expect(()=>clientPermissionChangeInput(v)).toThrow();});
 it.each(['home','photos','donations','stories','stories.unknown'])('does not expand tracked patch to %s',id=>{const v=input();v.resources[id]={view:true,create:false,edit:false,delete:false};expect(()=>clientPermissionChangeInput(v)).toThrow();});
 it.each(['about','volunteer','donate','stories.intro'])('requires N/A create/delete payload false on %s',id=>{
  for(const field of ['create','delete'] as const){const v=input();v.resources[id]![field]=true;expect(()=>clientPermissionChangeInput(v)).toThrow();}
 });
 it.each(['view','create','edit','delete'])('rejects missing/nonboolean operation %s',op=>{
  for(const value of [null,'deny','false',0,1,undefined]){const v=input();(v.resources['stories.rescue'] as Record<string,unknown>)[op]=value;expect(()=>clientPermissionChangeInput(v)).toThrow();}
 });
 it('rejects extra operation fields and extra/unknown account scope',()=>{
  const v=input();(v.resources['stories.rescue'] as Record<string,unknown>).publish=true;expect(()=>clientPermissionChangeInput(v)).toThrow();
  for(const accounts of [{create:true},{create:true,delete:false,managePolicies:true},{create:'true',delete:false},null])expect(()=>clientPermissionChangeInput({...input(),accounts})).toThrow();
 });
 it('refuses nonplain runtime objects without executing toJSON/prototype grants',()=>{
  const v=input();expect(()=>clientPermissionChangeInput(Object.create(v))).toThrow();expect(()=>clientPermissionChangeInput({...v,resources:Object.create(v.resources)})).toThrow();
 });
 it('accepts4096 raw ASCII bytes and1024 emoji, rejects limits without trimming',()=>{
  for(const reauthPassword of ['a'.repeat(4096),'🐶'.repeat(1024),' ','\t\r\n\u0000'])expect(clientPermissionChangeInput({...input(),reauthPassword}).reauthPassword).toBe(reauthPassword);
  for(const reauthPassword of ['','a'.repeat(4097),'🐶'.repeat(1025),'\ud800'])expect(()=>clientPermissionChangeInput({...input(),reauthPassword})).toThrow('Invalid client permission change');
 });
 it('strict raw JSON preserves valid password/control escapes and full native integer proof',()=>{
  const v={...input(),reauthPassword:'\tA\r\n🧡\u0000 '};expect(clientPermissionChangeInput(clientPermissionChangeJson(bytes(JSON.stringify(v))))).toEqual(v);
 });
 it('does not scan JSON-looking password text as keys/numeric permission tokens',()=>{
  const v={...input(),reauthPassword:'SYNTHETIC {"targetId":1.0,"targetId":2} [1e0] \\ '} ;
  expect(clientPermissionChangeInput(clientPermissionChangeJson(bytes(JSON.stringify(v)))).reauthPassword).toBe(v.reauthPassword);
 });
 it.each(['targetId','policyVersion'])('rejects numeric aliases and duplicate decoded %s raw tokens',key=>{
  const raw=JSON.stringify(input());for(const numeric of ['1.0','1e0','1E0','1e+0'])expect(()=>clientPermissionChangeJson(bytes(raw.replace(new RegExp('"'+key+'":\\d+'),'"'+key+'":'+numeric)))).toThrow('Invalid client permission change');
  expect(()=>clientPermissionChangeJson(bytes('{"'+key+'":1,'+raw.slice(1)))).toThrow('Invalid client permission change');
 });
 it('rejects escaped decoded duplicates at every nesting, including credential key',()=>{
  for(const raw of ['{"reauthPassword":"SYNTHETIC","\\u0072eauthPassword":"x"}','{"resources":{"about":{"view":false,"\\u0076iew":true}}}','{"accounts":{"create":false,"create":true}}'])expect(()=>clientPermissionChangeJson(bytes(raw))).toThrow('Invalid client permission change');
 });
 it.each(['','\ufeff{}','{}{}','{"targetId":1,}','{"reauthPassword":"SYNTHETIC"} /*x*/'])('sanitizes JSON grammar/BOM errors',raw=>expect(()=>clientPermissionChangeJson(bytes(raw))).toThrow('Invalid client permission change'));
 it('accepts exactly32KiB JSON and rejects1byte excess/fatalUTF8',()=>{
  expect(CLIENT_PERMISSION_CHANGE_MAX_BYTES).toBe(32768);const raw='{}'+' '.repeat(32766);expect(clientPermissionChangeJson(bytes(raw))).toEqual({});expect(()=>clientPermissionChangeJson(bytes(raw+' '))).toThrow('Invalid client permission change');expect(()=>clientPermissionChangeJson(new Uint8Array([0xc3,0x28]))).toThrow('Invalid client permission change');
 });
 it('allows full4096ASCII-control password escaped by native JSON below32KiB',()=>{
  const v={...input(),reauthPassword:'\u0000'.repeat(4096)},raw=JSON.stringify(v);expect(bytes(raw).length).toBeLessThan(32768);expect(clientPermissionChangeInput(clientPermissionChangeJson(bytes(raw)))).toEqual(v);
 });
 it('never embeds credential/plain request data in errors',()=>{
  try{clientPermissionChangeInput({...input(),reauthPassword:'SYNTHETIC_SENTINEL',targetId:0});expect.fail('invalid request accepted');}catch(error){expect(String(error)).toBe('Error: Invalid client permission change');expect(String(error)).not.toContain('SYNTHETIC_SENTINEL');}
 });
});
