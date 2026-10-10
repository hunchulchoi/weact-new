// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {AnimalSource} from '../src/server/animal-source';
const origin='https://weact-new.devfor.link',id='e1421946-9047-4c01-b648-994433365967',cookie='wordpress_logged_in_'+'a'.repeat(32)+'=session';
const session={actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+300000};
const dto={id,version:7,items:[{axis:'publication',from:'draft',to:'published',reason:'원문\r\n',occurredAt:'2026-10-10T06:00:00.123456Z'}]};
describe('animal history native adapter',()=>{
 it('uses fixed domain UUID path/version query and native cookie+nonce only',async()=>{const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(dto));expect(await new AnimalSource(origin,fetcher).history(session,id,7)).toEqual(dto);expect(fetcher.mock.calls[0]).toMatchObject([origin+'/wp-json/weact/v1/next-cms/animals/'+id+'/history?version=7',{method:'GET',cache:'no-store',redirect:'error',headers:{Accept:'application/json',Cookie:cookie,'X-WP-Nonce':'abc1234567'}}]);});
 it.each([0,-1,1.1,9007199254740992,'7',null])('rejects invalid version %j before network',async version=>{const fetcher=vi.fn();await expect(new AnimalSource(origin,fetcher).history(session,id,version as number)).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});expect(fetcher).not.toHaveBeenCalled();});
 it('rejects invalid UUID before network',async()=>{const fetcher=vi.fn();await expect(new AnimalSource(origin,fetcher).history(session,'wp:7',7)).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(fetcher).not.toHaveBeenCalled();});
 it('rejects missing/expired current native session before request',async()=>{const fetcher=vi.fn();const source=new AnimalSource(origin,fetcher);await expect(source.history(null,id,7)).rejects.toMatchObject({code:'AUTH_REQUIRED'});await expect(source.history({...session,expiresAt:0},id,7)).rejects.toMatchObject({code:'AUTH_REQUIRED'});expect(fetcher).not.toHaveBeenCalled();});
 it.each([[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND'],[409,'CONFLICT']])('maps native %i safely',async(status,code)=>{try{await new AnimalSource(origin,async()=>new Response('SQL actor private token',{status:status as number})).history(session,id,7);throw new Error('Unexpected success');}catch(error){expect(error).toMatchObject({status,code});expect(String(error)).not.toContain('SQL actor');}});
 it.each([{...dto,version:8},{...dto,id:'a1421946-9047-4c01-b648-994433365967'},{...dto,actor_ref:'secret'},{...dto,items:[{...dto.items[0],actor_ref:'secret'}]}])('refuses mismatched or internal DTO %j',async body=>await expect(new AnimalSource(origin,async()=>Response.json(body)).history(session,id,7)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503}));
});
