import {describe,it,expect} from 'vitest';
import {ownedAnimalInput,ownedAnimalRecord} from '../src/server/owned-animal-input';
const id='e1421946-9047-4c01-b648-994433365967';
const base={id:null,version:null,mutationId:id,name:'나무',species:'dog',description:'구조 후 임시 보호 중'};
describe('owned animal values',()=>{
 it('accepts bounded private draft input and normalizes line endings',()=>expect(ownedAnimalInput({...base,description:'첫 줄\r\n둘째 줄'})).toEqual({...base,description:'첫 줄\n둘째 줄'}));
 it.each([{...base,species:'cat\n'},{...base,name:' '},{...base,extra:'ignored'},{...base,mutationId:'wp:1'},{...base,id:'e1421946-9047-4c01-b648-994433365967',version:0}])('rejects invalid or ambiguous input %#',value=>expect(()=>ownedAnimalInput(value)).toThrow());
 it('accepts only a valid private draft record',()=>expect(ownedAnimalRecord({...base,id,version:1,publication:'draft',updatedAt:'2026-10-11T00:00:00Z'})).toMatchObject({id,version:1,publication:'draft'}));
 it('rejects publishing native intake directly through this draft editor',()=>expect(()=>ownedAnimalRecord({...base,id,version:1,publication:'published',updatedAt:'2026-10-11T00:00:00Z'})).toThrow());
});
