// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {visibilityInput} from '../src/server/visibility-input';
const input={id:'wp:10',resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),intent:'private',mutationId:'b1421946-9047-4c01-b648-994433365967'};
describe('visibility state-only input',()=>{
 it.each(['private','draft','cancelSchedule'])('accepts exact five %s fields',intent=>{expect(visibilityInput({...input,intent})).toEqual({...input,intent});});
 it.each(['2026-10-11T01:02:03Z','2028-02-29T23:59:59Z','2000-01-01T00:00:00Z'])('accepts canonical real UTC seconds %s without guessing server future time',scheduledAt=>{expect(visibilityInput({...input,intent:'schedule',scheduledAt})).toEqual({...input,intent:'schedule',scheduledAt});});
 it.each([null,[],{},...Object.keys(input).map(key=>Object.fromEntries(Object.entries(input).filter(([k])=>key!==k))),...['title','html','status','featuredMedia','actor','scheduledAt','operation','__proto__','constructor','prototype'].map(key=>Object.fromEntries([...Object.entries(input),[key,'private']])),{...input,id:10},{...input,id:'wp:01'},{...input,id:'wp:9007199254740992'},{...input,resource:'about'},{...input,resource:'stories.intro'},{...input,intent:'publish'},{...input,intent:'save'},{...input,intent:'schedule'},{...input,mutationId:'b1421946-9047-7c01-b648-994433365967'},Object.assign(Object.create({actor:99}),input)])('rejects malformed or unsolicited input %j',value=>{expect(()=>visibilityInput(value)).toThrow();});
 it.each(['2026-02-29T00:00:00Z','2026-02-30T00:00:00Z','2026-10-11T24:00:00Z','2026-10-11T01:02:60Z','2026-10-11T01:02:03.000Z','2026-10-11T01:02:03+00:00','2026-10-11T01:02Z','2026-10-11 01:02:03Z','2026-10-11T01:02:03z',null,123])('rejects noncanonical calendar/time %j',scheduledAt=>{expect(()=>visibilityInput({...input,intent:'schedule',scheduledAt})).toThrow();});
});
