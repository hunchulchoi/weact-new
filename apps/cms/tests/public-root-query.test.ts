import {describe,expect,it} from 'vitest';
import {publicRootQuery} from '@/server/public-root-query';

describe('legacy public root query dispatch',()=>{
 it('maps the original stories URL into the Next stories page query without changing category or page',()=>{
  expect(publicRootQuery({view:'stories',tab:'press',page:'3'})).toEqual({kind:'stories',category:'press',page:3});
  expect(publicRootQuery({view:'stories'})).toEqual({kind:'stories',category:'rescue',page:1});
 });
 it.each([
  {view:['stories','animals']},{view:'stories',tab:['press','rescue']},{view:'stories',page:['1','2']},
  {view:'stories',tab:'all'},{view:'stories',page:'01'},{view:'stories',page:'0'},
  {view:'stories',preview:'1'},{view:'other'},{view:'stories',content:'private'},
 ])('rejects ambiguous or unsupported root query %j',query=>expect(()=>publicRootQuery(query)).toThrow());
 it('leaves a clean root request for the existing home page',()=>expect(publicRootQuery({})).toEqual({kind:'home'}));
});
