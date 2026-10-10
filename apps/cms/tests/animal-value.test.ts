// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {animalSummaryValue,animalPageValue,animalDetailValue,animalFilters} from '../src/server/animal-value';
import {EMPTY_ANIMAL_FILTERS,ANIMAL_NOTE_KEYS} from '../src/contracts/domain-animals';
const id='e1421946-9047-4c01-b648-994433365967';
const item={id,version:1,name:'동행 🐶',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'published',isPublic:true,publicTab:'available',updatedAt:'2026-10-10T06:00:00.123456Z',canEdit:false};
const page={items:[item],total:1,offset:0,limit:24,hasMore:false};
const detail={...item,sex:'unknown',notes:Object.fromEntries(ANIMAL_NOTE_KEYS.map(k=>[k,null]))};
describe('domain animal read DTO',()=>{
 it('preserves UUID integer version four states and timestamp precision',()=>{expect(animalSummaryValue(item)).toEqual(item);expect(animalPageValue(page,0)).toEqual(page);expect(animalDetailValue(detail,id)).toEqual(detail);});
 it.each(['id','species_id','actor','url','gallery','pending_uploads'])('rejects internal upstream field %s',key=>{expect(()=>animalPageValue({...page,[key]:'secret'},0)).toThrow();expect(()=>animalDetailValue({...detail,[key]:'secret'},id)).toThrow();});
 it.each([{id:'wp:10'},{id:id.toUpperCase()},{version:0},{version:'1'},{version:9007199254740992},{species:'DOG'},{canEdit:true},{isPublic:false},{publicTab:null},{publicTab:'preparing'},{application:'invalid'},{updatedAt:'2026-02-30T06:00:00.000000Z'},{name:'\ud800'}])('rejects malformed identity/state %j',patch=>{expect(()=>animalSummaryValue({...item,...patch})).toThrow();});
 it('accepts honorary independently but requires nonpublic null membership',()=>{expect(animalSummaryValue({...item,publicTab:'honorary'}).publicTab).toBe('honorary');expect(animalSummaryValue({...item,publication:'hidden',isPublic:false,publicTab:null}).isPublic).toBe(false);expect(()=>animalSummaryValue({...item,publication:'hidden',isPublic:false})).toThrow();});
 it('enforces exact pagination and unique IDs',()=>{for(const bad of [{...page,limit:20},{...page,offset:24},{...page,hasMore:true},{...page,total:2},{...page,items:[item,item],total:2}])expect(()=>animalPageValue(bad,0)).toThrow();});
 it('validates detail owner notes limits without interpreting HTML',()=>{expect(animalDetailValue({...detail,notes:{...detail.notes,care:'<text> &amp;\n보존'}},id).notes.care).toBe('<text> &amp;\n보존');expect(()=>animalDetailValue(detail,'a1421946-9047-4c01-b648-994433365967')).toThrow();expect(()=>animalDetailValue({...detail,notes:{...detail.notes,care:'x'.repeat(65536)}},id)).toThrow();expect(()=>animalDetailValue({...detail,notes:{...detail.notes,secret:'x'}},id)).toThrow();});
 it('accepts only exact bounded management filters',()=>{expect(animalFilters(EMPTY_ANIMAL_FILTERS)).toEqual(EMPTY_ANIMAL_FILTERS);for(const patch of [{offset:-1},{offset:1e6+1},{offset:'0'},{q:'가'.repeat(121)},{publicTab:'all'},{publication:'publish'},{actor:'7'}])expect(()=>animalFilters({...EMPTY_ANIMAL_FILTERS,...patch})).toThrow();});
});

describe('animal plaintext and UTC precision parity',()=>{
 it('preserves note CR LF TAB literally and accepts 120 astral name codepoints',()=>{
  expect(animalDetailValue({...detail,name:'🐶'.repeat(120),notes:{...detail.notes,care:'a\r\nb\tc'}},id).notes.care).toBe('a\r\nb\tc');
 });
 it.each(['2026-10-10T06:00:00Z','0000-02-29T00:00:00.999999Z'])('preserves strict UTC timestamp %s',updatedAt=>expect(animalSummaryValue({...item,updatedAt}).updatedAt).toBe(updatedAt));
 it.each(['2026-10-10T24:00:00.000000Z','2026-10-10T06:00:00.000Z','2026-10-10T06:00:00+00:00'])('rejects noncontract or rolled-over UTC %s',updatedAt=>expect(()=>animalSummaryValue({...item,updatedAt})).toThrow());
});

describe('existing native animal text preservation',()=>{
 it('preserves native bounded names with whitespace but rejects whitespace-only names',()=>{
  expect(animalSummaryValue({...item,name:'동행\t별\r\n'}).name).toBe('동행\t별\r\n');
  expect(()=>animalSummaryValue({...item,name:' \r\n\t'})).toThrow();
 });
});
