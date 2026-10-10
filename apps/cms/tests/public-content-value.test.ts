// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {publicContentValue,publicContentJson} from '@/server/public-content-value';
const id='abcdef12-1234-4234-8234-123456789012';
const value=()=>({publicId:id,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'구조 소식',summary:'요약',bodyText:'현장 소식\n안전한 텍스트',publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
describe('public content plain display contract',()=>{
 it('preserves unknown source date and emits a fixed relative URL and plain text only',()=>{
  expect(publicContentValue(value(),id)).toEqual({...value(),url:'/?content='+id,textOnly:true});
 });
 it('preserves Korean Unicode, multiline text and escaped literal markup as text',()=>{
  const row={...value(),title:'<img src="https://evil/">',bodyText:'문자 <script> 문자\t🐕\r\n'};
  expect(publicContentValue(row,id).bodyText).toBe(row.bodyText);
 });
 it('accepts canonical dates from year one without inventing an import timestamp',()=>{
  expect(publicContentValue({...value(),publishedAt:'0001-01-01T00:00:00Z',modifiedAt:'0001-01-01T00:00:00Z'},id).publishedAt).toBe('0001-01-01T00:00:00Z');
 });
 it.each(['rescue','animal_updates','press','notice','report'])('accepts category and matching kind %s',category=>{
  expect(publicContentValue({...value(),category,kind:['notice','report'].includes(category)?category:'story'},id).category).toBe(category);
 });
 it.each([{publicId:'22345678-1234-4234-8234-123456789012'},{publicId:id.toUpperCase()},{version:'v1'},{version:'a'.repeat(64)},{publication:'draft'},{publication:'private'},{publication:'trash'},{kind:'animal'},{category:'all'},{kind:'notice'},{bodyText:'bad\u0000'},{summary:'\ud800'},{title:'x\n'},{publishedAt:'2026-02-30T00:00:00Z'},{modifiedAt:'0000-01-01T00:00:00Z'},{modifiedAt:'2026-10-11T00:00:00.000Z'},{publishedAt:'9999-01-01T00:00:00Z'},{html:'<script>evil</script>'},{sourceUrl:'https://evil/'},{nonce:'secret'},{images:[]}])('rejects malformed, unavailable or authority-bearing claims %j',patch=>expect(()=>publicContentValue({...value(),...patch},id)).toThrow());
 it('requires every exact native key and rejects unexpected prototype/shape',()=>{
  for(const key of Object.keys(value())){const row:Record<string,unknown>={...value()};delete row[key];expect(()=>publicContentValue(row,id)).toThrow();}
  for(const row of [null,[],Object.assign(Object.create({}),value())])expect(()=>publicContentValue(row,id)).toThrow();
 });
 it('enforces text byte limits and scalar validity without silently truncating',()=>{
  expect(publicContentValue({...value(),bodyText:'x'.repeat(1024*1024)},id).bodyText).toHaveLength(1024*1024);
  expect(()=>publicContentValue({...value(),bodyText:'x'.repeat(1024*1024+1)},id)).toThrow();
  expect(()=>publicContentValue({...value(),title:'x'.repeat(1201)},id)).toThrow();
  expect(()=>publicContentValue({...value(),summary:'x'.repeat(64*1024+1)},id)).toThrow();
 });
 it('rejects duplicate decoded keys at every depth and malformed UTF8',()=>{
  for(const raw of ['{"publicId":"a","public\\u0049d":"b"}','{"x":{"a":1,"a":2}}','{"x":[{"a":1,"a":2}]}'])expect(()=>publicContentJson(new TextEncoder().encode(raw))).toThrow();
  expect(()=>publicContentJson(new Uint8Array([123,34,120,34,58,34,0xff,34,125]))).toThrow();
  expect(()=>publicContentJson(new TextEncoder().encode('\ufeff{}'))).toThrow();
  expect(publicContentJson(new TextEncoder().encode('{"message":"{\\\"a\\\":1}","a":1}'))).toEqual({message:'{"a":1}',a:1});
 });
});
