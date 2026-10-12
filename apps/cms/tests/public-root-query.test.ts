import {describe,expect,it} from 'vitest';
import {publicRootQuery} from '@/server/public-root-query';

describe('legacy public root query dispatch',()=>{
 it('maps the original stories URL into the Next stories page query without changing category or page',()=>{
  expect(publicRootQuery({view:'stories',tab:'press',page:'3'})).toEqual({kind:'stories',category:'press',page:3});
  expect(publicRootQuery({view:'stories'})).toEqual({kind:'stories',category:'rescue',page:1});
 });
 it('maps the original UUID article URL without rewriting its identity',()=>{
  expect(publicRootQuery({content:'c1f25310-f478-4e61-9bc7-e3b120f153fd'})).toEqual({kind:'article',id:'c1f25310-f478-4e61-9bc7-e3b120f153fd'});
 });
 it.each(['about','volunteer','donate'])('maps the original fixed-page URL ?view=%s to the Next public page',page=>{
  expect(publicRootQuery({view:page})).toEqual({kind:'page',page});
 });
 it('maps the original adopt URL into the Next animals list without changing filters',()=>{
  expect(publicRootQuery({view:'adopt'})).toMatchObject({kind:'adopt',query:{tab:'available',page:1}});
  expect(publicRootQuery({view:'adopt',tab:'preparing',page:'2'})).toMatchObject({kind:'adopt',query:{tab:'preparing',page:2}});
 });
 it.each([
  {view:['stories','animals']},{view:'stories',tab:['press','rescue']},{view:'stories',page:['1','2']},
  {view:'stories',tab:'all'},{view:'stories',page:'01'},{view:'stories',page:'0'},
  {view:'stories',preview:'1'},{view:'other'},{view:'stories',content:'private'},
  {content:'c1f25310-f478-4e61-9bc7-e3b120f153fd',page:'1'},{content:'PRIVATE'},
 ])('rejects ambiguous or unsupported root query %j',query=>expect(()=>publicRootQuery(query)).toThrow());
 it('leaves a clean root request for the existing home page',()=>expect(publicRootQuery({})).toEqual({kind:'home'}));
});
