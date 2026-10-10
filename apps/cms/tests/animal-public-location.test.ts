import {describe,it,expect} from 'vitest';
import {animalPublicLocation} from '../src/lib/animal-public-location';
import type {DomainAnimalSummary} from '../src/contracts/domain-animals';

const id='12345678-1234-4234-8234-123456789012';
const animal:DomainAnimalSummary={id,version:1,name:'하늘',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'published',isPublic:true,publicTab:'available',updatedAt:'2026-10-10T06:00:00Z',canEdit:false};
describe('verified animal public placement presentation',()=>{
 it.each([
  ['available','가족을 기다려요',{}],
  ['preparing','입양 준비 중',{application:'under_review'}],
  ['preparing','입양 준비 중',{application:'closed'}],
  ['adopted','입양 완료',{adoption:'adopted',application:'closed'}],
  ['honorary','명예의 전당',{}],
 ] as const)('uses the existing %s receipt without deriving a new policy', (publicTab,label,changes)=>{
  expect(animalPublicLocation({...animal,...changes,publicTab})).toEqual({label,href:'/?animal='+id,reasons:[],needsReview:false});
 });
 it.each([
  ['draft','초안 상태'],['hidden','비공개 상태'],['archived','보관 상태'],
 ] as const)('shows observed %s state without a public link', (publication,reason)=>{
  expect(animalPublicLocation({...animal,publication,isPublic:false,publicTab:null})).toEqual({label:'공개 목록에 없음',href:null,reasons:[reason],needsReview:false});
 });
 it('reports both observed nonpublic axes rather than inventing a cause',()=>{
  expect(animalPublicLocation({...animal,publication:'hidden',protection:'deceased',isPublic:false,publicTab:null}).reasons).toEqual(['비공개 상태','사망 상태']);
 });
 it('does not claim adoption completion or application closure hides a public animal',()=>{
  expect(animalPublicLocation({...animal,adoption:'adopted',application:'closed',publicTab:'adopted'}).href).toBe('/?animal='+id);
 });
 it.each([
  {id:'https://evil.example/animal'}, {id:'ABCDEFAB-1234-4234-8234-123456789012'}, {version:0}, {version:1.5}, {version:9007199254740992},
  {isPublic:false}, {publicTab:null}, {publicTab:'preparing'}, {adoption:'adopted'},
  {protection:'deceased'}, {publication:'hidden'}, {publicTab:'//evil.example'},
  {id:id+'?next=//evil.example'},
  {protection:'unknown'}, {publication:'future'}, {application:'pending'}, {adoption:'unknown'}, {isPublic:1},
 ])('does not generate a link from conflicting or malformed receipt %j',changes=>{
  const result=animalPublicLocation({...animal,...changes} as DomainAnimalSummary);
  expect(result).toEqual({label:'공개 위치 확인 필요',href:null,reasons:[],needsReview:true});
 });
 it('omits all private identity and note fields from the presentation result',()=>{
  const value=animalPublicLocation({...animal,sourceUrl:'https://evil.example',notes:'private'} as DomainAnimalSummary);
  expect(Object.keys(value).sort()).toEqual(['href','label','needsReview','reasons']);
 });
 it('preserves both adopted and honorary placements for every existing application state',()=>{
  for(const application of ['open','under_review','closed'] as const){
   expect(animalPublicLocation({...animal,adoption:'adopted',application,publicTab:'adopted'}).label).toBe('입양 완료');
   expect(animalPublicLocation({...animal,adoption:'adopted',application,publicTab:'honorary'}).label).toBe('명예의 전당');
  }
 });
});
