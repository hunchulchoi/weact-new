import {describe,expect,it} from 'vitest';
import {EMPTY_ANIMAL_FILTERS,ANIMAL_STATES,ANIMAL_PUBLIC_TABS} from '../src/contracts/domain-animals';
import {parseAnimalGridQuery,parseAnimalGridSearch,animalGridUrl} from '../src/lib/animal-grid-navigation';
const id='aaaa1111-bbbb-cccc-dddd-eeeeeeeeeeee';
describe('animal grid URL state',()=>{
 it('defaults to the management list',()=>expect(parseAnimalGridQuery({})).toEqual({filters:EMPTY_ANIMAL_FILTERS,id:null}));
 it('preserves the exact Korean query, domain ID and offset',()=>{
  const state=parseAnimalGridQuery({q:' 푸치 🐕 ',offset:'24',id,protection:'in_care',publication:'hidden'});
  expect(state).toEqual({id,filters:{...EMPTY_ANIMAL_FILTERS,q:' 푸치 🐕 ',offset:24,protection:'in_care',publication:'hidden'}});
  expect(parseAnimalGridSearch(animalGridUrl(state).slice('/admin/animals'.length))).toEqual(state);
 });
 for(const [key,values] of Object.entries({...ANIMAL_STATES,publicTab:ANIMAL_PUBLIC_TABS}))it.each(values)(`accepts ${key}=%s`,value=>expect(parseAnimalGridQuery({[key]:value}).filters).toMatchObject({[key]:value}));
 it('accepts 120 scalar characters, including emoji',()=>expect(parseAnimalGridQuery({q:'🐕'.repeat(120)}).filters.q).toBe('🐕'.repeat(120)));
 it('omits default values and generates only a local management path',()=>expect(animalGridUrl({filters:{...EMPTY_ANIMAL_FILTERS},id:null})).toBe('/admin/animals'));
 it.each([{q:'x'.repeat(121)},{q:'\ud800'},{q:'a\nb'},{q:'a\u007fb'},{q:['a','b']},{offset:'024'},{offset:'-24'},{offset:'1'},{offset:'1000008'},{offset:'24.0'},{offset:['24']},{page:'2'},{resource:'stories.rescue'},{id:'wp:1'},{id:id.toUpperCase()},{id:['a']},{protection:'unknown'},{publication:'publish'},{publicTab:'all'},{unknown:undefined}])('rejects malformed or foreign state %j',query=>expect(()=>parseAnimalGridQuery(query)).toThrow());
 it.each(['?q=x&q=y','?offset=24&offset=48','?q=%FF','?q=%','?id=%ED%A0%80','?__proto__=x','/admin/animals?q=x','https://evil.example/','?q=x#part'])('rejects malformed search %s',query=>expect(()=>parseAnimalGridSearch(query)).toThrow());
 it('encodes a query fragment as content',()=>expect(parseAnimalGridSearch('?q=%23puppy').filters.q).toBe('#puppy'));
 it('accepts a null-prototype query with known undefined fields',()=>expect(parseAnimalGridQuery(Object.assign(Object.create(null),{q:undefined}))).toEqual({filters:EMPTY_ANIMAL_FILTERS,id:null}));
 it('rejects inherited and hidden query fields',()=>{
  expect(()=>parseAnimalGridQuery(Object.create({q:'x'}))).toThrow();
  expect(()=>parseAnimalGridQuery(Object.defineProperty({},'secret',{value:'x'}))).toThrow();
 });
 it('rejects extra structured state and unsafe generator values',()=>{
  expect(()=>animalGridUrl({filters:{...EMPTY_ANIMAL_FILTERS},id:null,nonce:'private'} as never)).toThrow();
  expect(()=>animalGridUrl({filters:{...EMPTY_ANIMAL_FILTERS,offset:1},id:null})).toThrow();
  expect(()=>animalGridUrl({filters:{...EMPTY_ANIMAL_FILTERS},id:'//evil.example'})).toThrow();
 });
});
