// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {createInput} from '../src/server/create-input';
const input={resource:'stories.rescue',title:'구조 소식',category:'rescue',mutationId:'b1421946-9047-4c01-b648-994433365967'};
describe('activity draft creation input',()=>{
  it.each(['rescue','animal_updates','press','notice','report'])('accepts only the matched %s activity category',category=>{
    expect(createInput({...input,resource:`stories.${category}`,category,title:'  새 글 😀  '})).toEqual({...input,resource:`stories.${category}`,category,title:'새 글 😀'});
  });
  it.each(['about','volunteer','donate','stories.intro','animals','stories.unknown','stories.rescue\n'])('rejects unsupported resource %s',resource=>expect(()=>createInput({...input,resource})).toThrow());
  it.each(['actor','status','fixtureRun','run','id','version','html','media','featuredMedia','changeCount','unknown'])('rejects supplied %s',key=>expect(()=>createInput({...input,[key]:'forged'})).toThrow());
  it.each(['resource','title','category','mutationId'])('rejects missing %s',key=>{const value={...input} as Record<string,unknown>;delete value[key];expect(()=>createInput(value)).toThrow();});
  it.each([null,[],true,3,'bad'])('rejects non-record input %j',value=>expect(()=>createInput(value)).toThrow());
  it.each(['',' ','\t제목','제목\n','제목\r','a\0b','a\x7fb','\ud800','<strong>제목</strong>','제목 >','< 제목','[gallery]','[/gallery]','[custom arg="x"]'])('rejects blank, malformed or non-plain title %j',title=>expect(()=>createInput({...input,title})).toThrow());
  it('allows exactly 300 Unicode codepoints and 1200 UTF8 bytes',()=>{
    const title='😀'.repeat(300);expect(createInput({...input,title}).title).toBe(title);
    expect(()=>createInput({...input,title:title+'😀'})).toThrow();
    expect(()=>createInput({...input,title:'가'.repeat(301)})).toThrow();
  });
  it.each(['\u00a0','\u2000','\u2028','\ufeff'])('uses ECMAScript Unicode edge trimming for %j',space=>{
    expect(createInput({...input,title:space+'제목'+space}).title).toBe('제목');
  });
  it('rejects mismatched category and non-string fields',()=>{
    for(const value of [{category:'press'},{category:null},{resource:['stories.rescue']},{title:12},{mutationId:12}])expect(()=>createInput({...input,...value})).toThrow();
  });
  it.each(['B1421946-9047-4c01-b648-994433365967','not-uuid','b1421946-9047-4c01-b648-994433365967\n'])('rejects malformed mutation identity %s',mutationId=>expect(()=>createInput({...input,mutationId})).toThrow());
});
