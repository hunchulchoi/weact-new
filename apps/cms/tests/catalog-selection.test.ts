import {expect,it} from 'vitest';
import {catalogSelection,catalogUrl} from '../src/lib/catalog-selection';
const resources=['stories.rescue','stories.notice'];
it('defaults to the first permitted board and preserves imported UUID deep links',()=>{
 const id='legacy:e2e6539d-6fe6-4350-b221-f4551f0af681',s=catalogSelection({id},resources);expect(s.resource).toBe(resources[0]);expect(s.filters.sort).toBe('published_desc');expect(s.id).toBe(id);expect(catalogUrl(s)).toBe('/admin/content?resource=stories.rescue&id='+encodeURIComponent(id)+'&sort=published_desc');
});
it.each([{resource:'stories.press'},{id:'https://evil.test'},{id:'wp:1'},{id:['legacy:a']},{page:'0'},{q:'x'.repeat(401)},{actor:'admin'}])('rejects invalid or unauthorized list state %j',q=>{expect(()=>catalogSelection(q,resources)).toThrow();});
it('retains search and ordering through pagination without retaining the editor identity',()=>{const s=catalogSelection({resource:resources[1],q:'구조',sort:'published_desc'},resources);const u=new URL(catalogUrl(s,{page:2,id:null}),'https://weact.invalid');expect(u.pathname).toBe('/admin/content');expect(u.searchParams.get('q')).toBe('구조');expect(u.searchParams.get('sort')).toBe('published_desc');expect(u.searchParams.get('page')).toBe('2');});
