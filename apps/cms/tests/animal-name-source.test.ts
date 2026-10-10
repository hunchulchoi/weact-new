// @vitest-environment node
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {AnimalNameSource} from '../src/server/animal-name-source';
import {AnimalSource} from '../src/server/animal-source';
import {nameId,nameInput,nameCookie,nameOrigin,nameEnvironment,nameSession,nameDetail} from './animal-name-fixtures';
beforeEach(()=>{for(const [key,value] of Object.entries(nameEnvironment))vi.stubEnv(key,value);});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
describe('native animal name mutation source',()=>{
 it('posts fixed canonical envelope then reads fresh native detail',async()=>{
  const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(nameDetail()));const session=nameSession();
  expect(await new AnimalNameSource(nameOrigin,fetcher).saveName(session,nameId,nameInput)).toEqual(nameDetail());
  expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[0][0]).toBe(nameOrigin+'/wp-json/weact/v1/next-cms/animals/'+nameId+'/name');
  expect(fetcher.mock.calls[0][1]).toMatchObject({method:'POST',redirect:'error',cache:'no-store',headers:{Accept:'application/json',Cookie:nameCookie,'X-WP-Nonce':session.restNonce,'Content-Type':'application/json'},body:JSON.stringify({...nameInput,name:'새 이름 🐶'})});
  expect(fetcher.mock.calls[1][0]).toBe(nameOrigin+'/wp-json/weact/v1/next-cms/animals/'+nameId);expect(fetcher.mock.calls[1][1].method).toBe('GET');
 });
 it('authenticates the dedicated native animal scope',async()=>{const session=nameSession();const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json({actor:{id:7,label:'운영자'},restNonce:session.restNonce,expiresAt:session.expiresAt}));expect((await new AnimalNameSource(nameOrigin,fetcher).authenticate('other=private; '+nameCookie)).session).toEqual(session);expect(fetcher.mock.calls[0][0]).toContain('weact_animal_session');});
 it.each([null,{...nameSession(),expiresAt:0},{...nameSession(),cookie:'other=secret'},{...nameSession(),restNonce:'bad'}])('does not write with invalid session',async session=>{const fetcher=vi.fn();await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(session as never,nameId,nameInput)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});expect(fetcher).not.toHaveBeenCalled();});
 it('rejects ID/input and disabled writes before network',async()=>{const fetcher=vi.fn();const source=new AnimalNameSource(nameOrigin,fetcher);await expect(source.saveName(nameSession(),'wp:1',nameInput)).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});await expect(source.saveName(nameSession(),nameId,{...nameInput,actor:7} as never)).rejects.toMatchObject({code:'INVALID_REQUEST'});vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');await expect(source.saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({code:'WRITE_DISABLED',status:503});expect(fetcher).not.toHaveBeenCalled();});
 it.each([400,401,403,404,409])('maps native POST %s safely without retry/fresh reads',async status=>{const fetcher=vi.fn(async()=>new Response('private-cookie SQL object-key',{status}));await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({status});expect(fetcher).toHaveBeenCalledTimes(1);});
 it.each([{id:'a1421946-9047-4c01-b648-994433365967'},{version:3},{version:5},{name:'別の名前'},{canEdit:false},{actor:7},{restNonce:'secret'}])('rejects unproved native mutation response %j',async patch=>{const fetcher=vi.fn(async()=>Response.json(nameDetail(patch)));await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(fetcher).toHaveBeenCalledTimes(1);});
 it.each(['4.0','4e0','4E0','4e+0'])('rejects native POST version token %s without a fresh read',async version=>{const body=JSON.stringify(nameDetail()).replace('"version":4','"version":'+version);const fetcher=vi.fn(async()=>new Response(body,{headers:{'Content-Type':'application/json'}}));await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(fetcher).toHaveBeenCalledTimes(1);});
 it.each([401,403,404,409])('preserves late fresh native %s after committed response',async status=>{const fetcher=vi.fn().mockResolvedValueOnce(Response.json(nameDetail())).mockResolvedValueOnce(new Response('private',{status}));await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({status});expect(fetcher).toHaveBeenCalledTimes(2);});
 it.each([{version:5},{name:'동시 변경'},{updatedAt:'2026-10-10T06:00:01.123456Z'},{sex:'female'},{species:'cat'},{notes:{...nameDetail().notes,care:'변경된 돌봄'}}])('rejects changed current owner after native commit %j',async patch=>{const fetcher=vi.fn().mockResolvedValueOnce(Response.json(nameDetail())).mockResolvedValueOnce(Response.json(nameDetail(patch)));await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({code:'CONFLICT',status:409});});
 it('rejects fresh edit revocation and local disabled gates',async()=>{const fetcher=vi.fn().mockResolvedValueOnce(Response.json(nameDetail())).mockResolvedValueOnce(Response.json(nameDetail({canEdit:false})));await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({code:'FORBIDDEN',status:403});});
 it('local detail gate masks native edit=true without changing list contract',async()=>{vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const fetcher=vi.fn(async()=>Response.json(nameDetail()));expect((await new AnimalSource(nameOrigin,fetcher).detail(nameSession(),nameId)).canEdit).toBe(false);vi.stubEnv('WEACT_CMS_WRITE_ENABLED','1');expect((await new AnimalSource(nameOrigin,fetcher).detail(nameSession(),nameId)).canEdit).toBe(true);});
 it.each(['duplicate','utf8','size','stream-size','html','redirect','network'])('bounds and hides unsafe native transport %s',async kind=>{
  const fetcher=vi.fn(async()=>{
   if(kind==='network')throw new Error('PRIVATE_COOKIE DNS SQL');
   const json=JSON.stringify(nameDetail());
   if(kind==='duplicate')return new Response(json.replace('"version":4','"version":3,"\\u0076ersion":4'),{headers:{'Content-Type':'application/json'}});
   if(kind==='utf8')return new Response(new Uint8Array([0xff]),{headers:{'Content-Type':'application/json'}});
   if(kind==='size')return new Response(json,{headers:{'Content-Type':'application/json','Content-Length':'999999999'}});
   if(kind==='stream-size')return new Response(new Uint8Array(4*1024*1024+1),{headers:{'Content-Type':'application/json'}});
   if(kind==='html')return new Response('<html>PRIVATE_COOKIE</html>');
   const response=Response.json(nameDetail());Object.defineProperty(response,'redirected',{value:true});return response;
  });
  await expect(new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('times out fetch and response reads without awaiting hostile cancellation',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{}));const fetcher=vi.fn(async()=>new Response(new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),{headers:{'Content-Type':'application/json'}}));
  const pending=new AnimalNameSource(nameOrigin,fetcher).saveName(nameSession(),nameId,nameInput);const assertion=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(cancel).toHaveBeenCalled();
 });
});
