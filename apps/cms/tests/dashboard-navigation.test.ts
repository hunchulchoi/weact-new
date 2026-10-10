import {describe,expect,it} from 'vitest';
import {animalNavigation,contentNavigation} from '../src/server/admin-navigation';
import {EMPTY_ANIMAL_FILTERS} from '../src/contracts/domain-animals';
describe('dashboard drilldown navigation',()=>{
 it('defaults to all managed animals',()=>expect(animalNavigation({})).toEqual(EMPTY_ANIMAL_FILTERS));
 it.each(['protection','adoption','application','publication','publicTab'] as const)('keeps the %s filter',key=>{
  const values={protection:'in_care',adoption:'adopted',application:'under_review',publication:'hidden',publicTab:'preparing'};
  expect(animalNavigation({[key]:values[key]})).toEqual({...EMPTY_ANIMAL_FILTERS,[key]:values[key]});
 });
 it.each([{adoption:['adopted','available']},{adoption:'wrong'},{actor:'1'},{offset:'24'},{publicTab:'all'},{q:'x'}])('rejects unsupported animal query %j',query=>expect(()=>animalNavigation(query)).toThrow());
 it('accepts the stable resource and WP identity together',()=>expect(contentNavigation({resource:'stories.press',id:'wp:17'})).toEqual({resource:'stories.press',id:'wp:17'}));
 it('accepts a resource-only list',()=>expect(contentNavigation({resource:'stories.rescue'})).toEqual({resource:'stories.rescue',id:null}));
 it('uses the existing default selection with no query',()=>expect(contentNavigation({})).toEqual({resource:null,id:null}));
 it.each([{id:'wp:1'},{resource:'animals'},{resource:['stories.rescue']},{resource:'stories.rescue',id:['wp:1','wp:2']},{resource:'stories.rescue',id:'wp:01'},{resource:'stories.rescue',id:'wp:9007199254740992'},{resource:'stories.rescue',id:'https://evil.test'},{resource:'stories.rescue',actor:'1'}])('rejects unsupported content query %j',query=>expect(()=>contentNavigation(query)).toThrow());
});
