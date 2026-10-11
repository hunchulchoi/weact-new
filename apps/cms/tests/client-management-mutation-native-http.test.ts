// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {createClientManagementMutationNativeHandler} from '../src/server/client-management-mutation-native-http';
import {clientAccountChangeInput,clientAccountChangeJson} from '../src/server/client-account-change-input';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage,type ClientPermissionResourceId} from '../src/contracts/client-permissions';
import {clientPermissionChangeInput,clientPermissionChangeJson} from '../src/server/client-permission-change-input';

const origin='https://weact-new.devfor.link';
const proof={actorId:'10',sessionId:'00000000-0000-4000-8000-000000000001',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)};
const body={operation:'create',version:'sha256:'+'a'.repeat(64),mutationId:'12345678-1234-4123-8123-123456789abc',reauthPassword:'  기존 비밀번호\t\n ',login:'weact.editor-1',password:'  새 비밀번호\t\n ',displayName:' 담당자 😀 '};
function request(headers:Record<string,string>={},payload:unknown=body,path='/api/cms/client-accounts/change'){return new Request(origin+path,{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json',cookie:'__Host-weact-cms='+'c'.repeat(64),...headers},body:JSON.stringify(payload)});}

describe('native client management mutation HTTP',()=>{
 it('uses the Next session proof and invokes only the injected PostgreSQL mutation',async()=>{
  expect(clientAccountChangeInput(clientAccountChangeJson(new TextEncoder().encode(JSON.stringify(body))))).toMatchObject({login:'weact.editor-1'});
  const change=vi.fn(async(actor:unknown,input:unknown)=>({actorId:10,operation:'create' as const,targetId:21,version:'sha256:'+'d'.repeat(64),mutationId:body.mutationId,replayed:false}));
  const handler=createClientManagementMutationNativeHandler({publicOrigin:origin,writesEnabled:true,resolve:vi.fn(async()=>proof),change:change as never});
  const response=await handler(request(),'accounts'),json=await response.json();
  expect(response.status,JSON.stringify(json)).toBe(200);expect(json.targetId).toBe(21);expect(change).toHaveBeenCalledWith({actorId:'10',identityVersion:proof.identityVersion},'accounts',expect.objectContaining({login:'weact.editor-1'}));
  expect(response.headers.get('cache-control')).toBe('private, no-store');
 });
 it('rejects cross-origin, disabled-write, missing-session, and malformed bodies before mutation',async()=>{
  const change=vi.fn(),resolve=vi.fn(async()=>proof);
  const handler=createClientManagementMutationNativeHandler({publicOrigin:origin,writesEnabled:false,resolve,change:change as never});
  expect((await handler(request({origin:'https://attacker.invalid'}),'accounts')).status).toBe(403);
  expect((await handler(request(),'accounts')).status).toBe(503);
  expect((await handler(request({cookie:''}),'accounts')).status).toBe(401);
  expect(change).not.toHaveBeenCalled();
  const enabled=createClientManagementMutationNativeHandler({publicOrigin:origin,writesEnabled:true,resolve,change:change as never});
  expect((await enabled(request({},{}),'accounts')).status).toBe(400);expect(change).not.toHaveBeenCalled();
 });
 it('parses permission writes against the fixed catalog and returns the native repository receipt',async()=>{
  const resources=Object.fromEntries(CLIENT_PERMISSION_RESOURCES.map(id=>[id,{view:false,create:!clientPermissionIsPage(id),edit:false,delete:!clientPermissionIsPage(id)}])) as Record<ClientPermissionResourceId,{view:boolean;create:boolean;edit:boolean;delete:boolean}>;
  const payload={version:'sha256:'+'b'.repeat(64),targetId:20,policyVersion:1,resources,accounts:{create:false,delete:false},mutationId:'12345678-1234-4123-8123-123456789abc',reauthPassword:'확인 암호'};
  expect(clientPermissionChangeInput(payload)).toMatchObject({targetId:20});
  expect(clientPermissionChangeInput(clientPermissionChangeJson(new TextEncoder().encode(JSON.stringify(payload))))).toMatchObject({targetId:20});
  const change=vi.fn(async()=>({actorId:10,targetId:20,version:'sha256:'+'d'.repeat(64),mutationId:payload.mutationId,changes:[],replayed:false}));
  const handler=createClientManagementMutationNativeHandler({publicOrigin:origin,writesEnabled:true,resolve:async()=>proof,change:change as never});
  const response=await handler(request({},payload,'/api/cms/client-permissions/change'),'permissions');expect(response.status,JSON.stringify(await response.clone().json())).toBe(200);expect(change).toHaveBeenCalledWith({actorId:'10',identityVersion:proof.identityVersion},'permissions',expect.objectContaining({targetId:20,resources}));
 });
});
