import {describe,expect,it} from 'vitest';
import {dashboardAnimalLink} from '@/lib/dashboard-animal-links';
import {parseAnimalGridSearch} from '@/lib/animal-grid-navigation';
import {EMPTY_ANIMAL_FILTERS} from '@/contracts/domain-animals';

describe('current animal dashboard drilldown links',()=>{
 it.each([
  {metric:'total',url:'/admin/animals',filter:{}},
  {metric:'inCare',url:'/admin/animals?protection=in_care',filter:{protection:'in_care'}},
  {metric:'adopted',url:'/admin/animals?adoption=adopted',filter:{adoption:'adopted'}},
  {metric:'underReview',url:'/admin/animals?application=under_review',filter:{application:'under_review'}},
 ] as const)('uses only the current management axis for $metric',({metric,url,filter})=>{
  const result=dashboardAnimalLink(metric);expect(result).toBe(url);
  const state=parseAnimalGridSearch(result.slice('/admin/animals'.length));
  expect(state).toEqual({id:null,filters:{...EMPTY_ANIMAL_FILTERS,...filter}});
  expect(state.filters.publicTab).toBe('');expect(state.filters.publication).toBe('');expect(state.filters.offset).toBe(0);
  expect(new URL(result,'https://weact-new.devfor.link').pathname).toBe('/admin/animals');
 });
 it.each(['constructor','toString','__proto__','hasOwnProperty','in_care','available','recruitment','adoptedThisMonth','TOTAL','',' total','total ',null,undefined,1,true,[],{},new String('total'),Object.create({metric:'total'}),Symbol('total')])('rejects unknown/non-string/inherited-looking metrics without coercion',metric=>{
  expect(()=>dashboardAnimalLink(metric as never)).toThrow('Invalid animal dashboard metric');
 });
 it('does not read prototype properties or mutate the shared default filters',()=>{
  const before={...EMPTY_ANIMAL_FILTERS};
  const unsafe=Object.create({toString(){throw new Error('coerced');},total:true});
  expect(()=>dashboardAnimalLink(unsafe)).toThrow('Invalid animal dashboard metric');
  expect(dashboardAnimalLink('inCare')).toBe('/admin/animals?protection=in_care');
  expect(dashboardAnimalLink('total')).toBe('/admin/animals');
  expect(EMPTY_ANIMAL_FILTERS).toEqual(before);
 });
});
