import {describe,expect,it,vi} from 'vitest';
import {createOwnedCmsReadyHandler} from '../src/server/owned-cms-ready-http';
describe('Next-only CMS readiness boundary',()=>{
 it('reports ready only when the dedicated owned-CMS PostgreSQL schema is ready',async()=>{const probe=vi.fn(async()=>true),handler=createOwnedCmsReadyHandler({probe}),response=await handler();expect(response.status).toBe(200);expect(await response.json()).toEqual({status:'ready',application:'weact-cms',storage:'postgres'});expect(response.headers.get('cache-control')).toBe('no-store');});
 it('fails closed without WordPress fallback and does not expose dependency errors',async()=>{const probe=vi.fn(async()=>{throw new Error('database password');}),handler=createOwnedCmsReadyHandler({probe}),response=await handler();expect(response.status).toBe(503);expect(await response.clone().json()).toEqual({status:'unavailable',application:'weact-cms'});expect(await response.text()).not.toContain('database password');expect(probe).toHaveBeenCalledOnce();});
 it('returns unavailable when any required owned-CMS schema object is missing',async()=>{const handler=createOwnedCmsReadyHandler({probe:async()=>false});expect((await handler()).status).toBe(503);});
});
