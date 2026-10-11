import {describe,it,expect,vi} from 'vitest';
import {createClientManagementNativeHandler} from '../src/server/client-management-native-http';

const origin='https://weact-new.devfor.link',token='a'.repeat(64);
function request(mode:'accounts'|'permissions',method='GET',cookie=`__Host-weact-cms=${token}`){return new Request(origin+'/api/cms/client-'+mode,{method,headers:{Cookie:cookie,Origin:origin,'Sec-Fetch-Site':'same-origin'}});}
const page={actor:{id:10,label:'maintainer'},version:'sha256:'+'a'.repeat(64),canEdit:false};

describe('native client management HTTP',()=>{
 it('uses only a Next session and native read port for each management mode',async()=>{
  const resolve=vi.fn(async(value:string)=>({actorId:'10',sessionId:'a'.repeat(36),expiresAt:Date.now()+10000,identityVersion:'sha256:'+'b'.repeat(64)}));
  const read=vi.fn(async(mode:'accounts'|'permissions',actor:string)=>({...page,mode,actor}));
  const handle=createClientManagementNativeHandler({publicOrigin:origin,resolve,read});
  const accounts=await handle(request('accounts'),'accounts');const permissions=await handle(request('permissions'),'permissions');
  expect(accounts.status).toBe(200);expect(permissions.status).toBe(200);
  expect(await accounts.json()).toMatchObject({mode:'accounts',actor:'10'});expect(await permissions.json()).toMatchObject({mode:'permissions',actor:'10'});
  expect(read.mock.calls.map(call=>call[0])).toEqual(['accounts','permissions']);expect(resolve).toHaveBeenCalledTimes(2);
  expect(accounts.headers.get('cache-control')).toContain('no-store');expect(accounts.headers.get('vary')).toContain('Cookie');
 });
 it('rejects a WordPress cookie and cross-site requests before reading native storage',async()=>{
  const read=vi.fn(),handle=createClientManagementNativeHandler({publicOrigin:origin,resolve:vi.fn(),read});
  expect((await handle(request('accounts','GET','wordpress_logged_in_'+'a'.repeat(32)+'=legacy'),'accounts')).status).toBe(401);
  const cross=request('permissions');cross.headers.set('Sec-Fetch-Site','cross-site');
  expect((await handle(cross,'permissions')).status).toBe(403);expect(read).not.toHaveBeenCalled();
 });
 it('does not allow methods or query variants',async()=>{
  const read=vi.fn(),handle=createClientManagementNativeHandler({publicOrigin:origin,resolve:vi.fn(),read});
  expect((await handle(request('accounts','POST'),'accounts')).status).toBe(405);
  const extra=new Request(origin+'/api/cms/client-permissions?mode=permissions',{headers:{Cookie:`__Host-weact-cms=${token}`,Origin:origin}});
  expect((await handle(extra,'permissions')).status).toBe(400);expect(read).not.toHaveBeenCalled();
 });
});
