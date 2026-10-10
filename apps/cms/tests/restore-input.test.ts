// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {restoreInput} from '../src/server/restore-input';
const input={id:'wp:10',resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),revisionId:99,revisionVersion:'sha256:'+'b'.repeat(64),mutationId:'b1421946-9047-4c01-b648-994433365967'};
describe('exact revision restore input',()=>{
 it('plucks canonical six-field order without body or actor',()=>{expect(restoreInput(input)).toEqual(input);expect(Object.keys(restoreInput(input))).toEqual(Object.keys(input));});
 it('allows positive JS-safe numeric identities without coercion',()=>{expect(restoreInput({...input,id:'wp:9007199254740991',revisionId:9007199254740991}).revisionId).toBe(9007199254740991);});
 it.each([null,[],{},...Object.keys(input).map(key=>Object.fromEntries(Object.entries(input).filter(([k])=>k!==key))),...['title','html','status','featuredMedia','actor','fixtureRun'].map(key=>({...input,[key]:'private'})),{...input,id:'wp:01'},{...input,id:'wp:0'},{...input,id:'wp:9007199254740992'},{...input,id:10},{...input,resource:'unknown'},{...input,version:'sha256:'+'A'.repeat(64)},{...input,revisionVersion:'sha256:'+'b'.repeat(63)},{...input,revisionId:'99'},{...input,revisionId:0},{...input,revisionId:1.5},{...input,revisionId:9007199254740992},{...input,mutationId:input.mutationId.toUpperCase()}])('rejects malformed or unsolicited request %j',value=>{expect(()=>restoreInput(value)).toThrow();});
});
