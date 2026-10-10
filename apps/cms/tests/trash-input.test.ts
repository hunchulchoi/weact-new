// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {trashInput} from '../src/server/trash-input';
const input={id:'wp:10',resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),mutationId:'b1421946-9047-4c01-b648-994433365967'};
describe('strict trash transition input',()=>{
 it('returns only four fields in fixed order',()=>{expect(trashInput(input)).toEqual(input);expect(Object.keys(trashInput(input))).toEqual(['id','resource','version','mutationId']);});
 it.each(['rescue','animal_updates','press','notice','report'])('allows story %s only',category=>{expect(trashInput({...input,resource:'stories.'+category}).resource).toBe('stories.'+category);});
 it('accepts maximum positive canonical safe owner identity',()=>{expect(trashInput({...input,id:'wp:9007199254740991'}).id).toBe('wp:9007199254740991');});
 it.each([null,[],{},...Object.keys(input).map(key=>Object.fromEntries(Object.entries(input).filter(([k])=>key!==k))),...['title','html','status','featuredMedia','actor','operation','__proto__','constructor','prototype'].map(key=>Object.fromEntries([...Object.entries(input),[key,'private']])),{...input,id:10},{...input,id:'wp:01'},{...input,id:'wp:0'},{...input,id:'wp:1e2'},{...input,id:'wp:9007199254740992'},{...input,id:'wp:10\n'},...['about','volunteer','donate','stories.intro','stories.unknown'].map(resource=>({...input,resource})),{...input,version:'sha256:'+'A'.repeat(64)},{...input,mutationId:'b1421946-9047-7c01-b648-994433365967'},{...input,mutationId:'b1421946-9047-4c01-7648-994433365967'},Object.assign(Object.create({private:true}),input),Object.assign(Object.create(null),input)])('rejects unknown, malformed or prototype input %j',value=>{expect(()=>trashInput(value)).toThrow();});
});
