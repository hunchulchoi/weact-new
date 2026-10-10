// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {parsePublicStoriesQuery,publicStoriesValue,publicStoriesJson} from '@/server/public-stories-value';
const id='abcdef12-1234-4234-8234-123456789012';
const query={category:'rescue',page:1} as const;
const item=(publicId=id)=>({publicId,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'구조 소식',summary:'요약\n둘째 줄',publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
const page=()=>({category:'rescue',layout:'gallery',page:1,perPage:24,hasMore:false,items:[item()]});
const encode=(value:string)=>new TextEncoder().encode(value);
describe('public stories query and ordered receipt contract',()=>{
 it.each(['rescue','animal_updates','press','notice','report'])('accepts exact category %s without an all tab',category=>expect(parsePublicStoriesQuery(new URLSearchParams({category,page:'10000'}))).toEqual({category,page:10000}));
 it.each(['','category=rescue','page=1','category=all&page=1','category=story&page=1','category=rescue&page=0','category=rescue&page=01','category=rescue&page=1.0','category=rescue&page=1e0','category=rescue&page=-1','category=rescue&page=10001','category=rescue&page=9007199254740992','category=rescue&page=1&page=2','category=rescue&category=rescue&page=1','category=rescue&page=1&preview=1'])('rejects invalid or ambiguous query %s',search=>expect(()=>parsePublicStoriesQuery(new URLSearchParams(search))).toThrow('Invalid public stories'));
 it('preserves native order, nullable publication dates and generated local URLs only',()=>{
  const earlier='abcdef12-1234-4234-8234-123456789011',value={...page(),items:[item(),{...item(earlier),publishedAt:'2021-01-01T00:00:00Z'}]};
  const result=publicStoriesValue(value,query);expect(result.items.map(row=>row.publicId)).toEqual([id,earlier]);expect(result.items[0].publishedAt).toBeNull();expect(result.items[0]).toEqual({...item(),url:'/?content='+id,textOnly:true});expect(result.items[0]).not.toHaveProperty('bodyText');
 });
 it.each(['gallery','feed','board'])('uses validated operator layout %s',layout=>expect(publicStoriesValue({...page(),layout},query).layout).toBe(layout));
 it('accepts empty pages and a full next-page sentinel without fabricated total',()=>{
  expect(publicStoriesValue({...page(),items:[]},query).items).toEqual([]);
  const items=Array.from({length:24},(_,index)=>item('abcdef12-1234-4234-8234-'+String(index+1).padStart(12,'0')));expect(publicStoriesValue({...page(),items,hasMore:true},query).hasMore).toBe(true);
 });
 it.each([{layout:'grid'},{category:'press'},{page:2},{page:1.5},{perPage:25},{hasMore:1},{hasMore:true},{total:1},{items:null},{items:[item(),item()]},{items:Array.from({length:25},(_,index)=>item('abcdef12-1234-4234-8234-'+String(index+1).padStart(12,'0')))}])('rejects malformed, mismatched or repeated page %j',patch=>expect(()=>publicStoriesValue({...page(),...patch},query)).toThrow());
 it.each([{category:'press'},{kind:'report'},{publication:'draft'},{publicId:id.toUpperCase()},{version:'native:1'},{bodyText:'private'},{sourceUrl:'https://evil/'},{title:'bad\n'},{title:'x'.repeat(1201)},{summary:'x'.repeat(301)},{summary:'\u0000'},{title:'\ud800'},{publishedAt:'2030-01-01T00:00:00Z'},{publishedAt:'2026-02-30T00:00:00Z'},{modifiedAt:'0000-01-01T00:00:00Z'}])('rejects invalid or private item fields %j',patch=>expect(()=>publicStoriesValue({...page(),items:[{...item(),...patch}]},query)).toThrow());
 it.each(['notice','report'])('kind matches category %s',category=>{const result=publicStoriesValue({...page(),category,items:[{...item(),category,kind:category}]},{category:category as 'notice'|'report',page:1});expect(result.items[0].kind).toBe(category);});
 it('uses the existing plain-string limits with preserved Unicode and early UTC dates',()=>{const row={...item(),title:'😀'.repeat(300),summary:'<img src="evil">\r\n\t한글',publishedAt:'0001-01-01T00:00:00Z'};expect(publicStoriesValue({...page(),items:[row]},query).items[0].summary).toBe(row.summary);});
 it.each(['{"x":1,"x":2}','{"x":1,"\\u0078":2}','{"nested":{"x":1,"x":2}}','{"page":1e0}','{"page":1.0}','{"page":-0}','{"page":-1}','{"page":2E+0}','{"page":9007199254740992}'])('rejects duplicate decoded keys or noncanonical number lexemes %s',raw=>expect(()=>publicStoriesJson(encode(raw))).toThrow());
 it('ignores numeric-looking quoted strings and parses only canonical numeric tokens',()=>expect(publicStoriesJson(encode('{"page":1,"title":"1e0 -0 2.0 \\"1\\""}'))).toEqual({page:1,title:'1e0 -0 2.0 "1"'}));
 it('rejects invalid UTF8 and BOM',()=>{expect(()=>publicStoriesJson(new Uint8Array([0xff]))).toThrow();expect(()=>publicStoriesJson(encode('\ufeff{}'))).toThrow();});
 it('accepts exactly 300 teaser scalars / 1200 UTF8 bytes without client truncation',()=>{
  const summary='😀'.repeat(300);expect(publicStoriesValue({...page(),items:[{...item(),summary}]},query).items[0].summary).toBe(summary);
  expect(()=>publicStoriesValue({...page(),items:[{...item(),summary:summary+'a'}]},query)).toThrow();
 });
 it.each([Object.assign(Object.create(null),page()),{...page(),items:[Object.assign(Object.create(null),item())]}, {...page(),items:[{...item(),cookie:'secret'}]}, {...page(),items:[{...item(),url:'https://evil/'}]}])('rejects alternate object prototypes and credentials/URLs',value=>expect(()=>publicStoriesValue(value,query)).toThrow());

});
