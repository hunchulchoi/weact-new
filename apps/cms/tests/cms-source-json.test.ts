// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {cmsSourceJson,CMS_SOURCE_JSON_MAX_BYTES,CMS_SOURCE_JSON_MAX_DEPTH,CMS_SOURCE_JSON_MAX_KEYS,CMS_SOURCE_JSON_MAX_CONTAINERS} from '../src/server/cms-source-json';
const bytes=(s:string)=>new TextEncoder().encode(s);
const parse=(s:string)=>cmsSourceJson(bytes(s));
describe('bounded native CMS JSON decoding',()=>{
 it('preserves valid Unicode, escaped JSON-looking body strings and sibling keys',()=>{
  const value={actor:{id:7},items:[{id:1},{id:2}],html:'<p>한글 🐶 \"id\":1,\"id\":2 {[]}</p>',version:'sha256:'+'a'.repeat(64),numbers:[1.0,-1,1e2]};
  expect(parse(JSON.stringify(value))).toEqual(value);
 });
 it.each(['{"id":1,"id":2}','{"actor":{"id":1,"\\u0069d":2}}','[{"operations":{"edit":false,"edit":true}}]','{"a":1,"a":1}','{"x":[{"title":"old","title":"new"}]}'])('rejects ambiguous decoded keys: %s',raw=>expect(()=>parse(raw)).toThrow('Invalid CMS source JSON'));
 it.each(['','{} {}','{"x":1,}','/*a*/{}','{"x":undefined}','[1,]','\ufeff{}','{}\ufeff'])('rejects BOM, trailing data and invalid grammar',raw=>expect(()=>parse(raw)).toThrow('Invalid CMS source JSON'));
 it('rejects invalid UTF8 without replacement text',()=>expect(()=>cmsSourceJson(new Uint8Array([123,34,120,34,58,34,0xc3,0x28,34,125]))).toThrow('Invalid CMS source JSON'));
 it.each(['__proto__','prototype','constructor'])('rejects unsafe object key %s at any nesting',key=>{
  expect(()=>parse('{"nested":{"'+key+'":{}}}')).toThrow('Invalid CMS source JSON');
  expect(()=>parse('{"\\u005f_proto__":{}}')).toThrow('Invalid CMS source JSON');
  expect(Object.prototype).not.toHaveProperty('polluted');
  expect(parse(JSON.stringify({html:key}))).toEqual({html:key});
 });
 it('accepts exact depth and refuses excess depth, including arrays',()=>{
  expect(()=>parse('['.repeat(CMS_SOURCE_JSON_MAX_DEPTH)+'0'+']'.repeat(CMS_SOURCE_JSON_MAX_DEPTH))).not.toThrow();
  expect(()=>parse('['.repeat(CMS_SOURCE_JSON_MAX_DEPTH+1)+'0'+']'.repeat(CMS_SOURCE_JSON_MAX_DEPTH+1))).toThrow('Invalid CMS source JSON');
 });
 it('accepts exact object key count and rejects one additional key',()=>{
  const keys=Array.from({length:CMS_SOURCE_JSON_MAX_KEYS},(_,i)=>JSON.stringify('k'+i)+':0');
  expect(()=>parse('{'+keys.join(',')+'}')).not.toThrow();
  expect(()=>parse('{'+keys.join(',')+',"extra":0}')).toThrow('Invalid CMS source JSON');
 });
 it('bounds empty containers independently from key count',()=>{
  const children=Array.from({length:CMS_SOURCE_JSON_MAX_CONTAINERS-1},()=> '[]');
  expect(()=>parse('['+children.join(',')+']')).not.toThrow();
  expect(()=>parse('['+children.join(',')+',[]]')).toThrow('Invalid CMS source JSON');
 });
 it('accepts exact existing13MiB envelope and refuses limit+1 without truncation',()=>{
  expect(CMS_SOURCE_JSON_MAX_BYTES).toBe(13*1024*1024);
  const raw='"'+'x'.repeat(CMS_SOURCE_JSON_MAX_BYTES-2)+'"';
  expect((parse(raw) as string).length).toBe(CMS_SOURCE_JSON_MAX_BYTES-2);
  expect(()=>parse(raw+' ')).toThrow('Invalid CMS source JSON');
 });
});
