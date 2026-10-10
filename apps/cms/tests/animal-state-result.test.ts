import {describe,expect,it} from 'vitest';
import {animalStateResult,animalStateEffects} from '../src/lib/animal-state-result';
import {animalDetailValue} from '../src/server/animal-value';
import {nameDetail,nameMutationId} from './animal-name-fixtures';
const owner=nameDetail({version:3,canEdit:false,application:'open',canChangeState:{adoption:true,application:true}});
const input={version:3,axis:'adoption' as const,value:'adopted' as const,reason:'확인',mutationId:nameMutationId};
const saved={...owner,version:4,adoption:'adopted' as const,application:'closed' as const};
describe('native state result browser/server agreement',()=>{
 it('validates the exact native cascade without inventing an optimistic response',()=>{expect(animalStateEffects(owner,input)).toEqual({adoption:'adopted',application:'closed'});expect(animalStateResult(saved,owner,input)).toEqual(saved);expect(animalDetailValue(saved,owner.id)).toEqual(saved);});
 it('preserves optional false permissions independent of name canEdit',()=>{expect(animalDetailValue({...saved,canChangeState:{adoption:false,application:false}},owner.id).canChangeState).toEqual({adoption:false,application:false});expect(animalDetailValue(nameDetail(),owner.id).canChangeState).toBeUndefined();});
 it.each([{},true,{adoption:true},{adoption:true,application:1},{adoption:true,application:true,role:'admin'}])('rejects malformed native descriptor %j',canChangeState=>{expect(()=>animalDetailValue({...saved,canChangeState},owner.id)).toThrow();expect(()=>animalStateResult({...saved,canChangeState},owner,input)).toThrow();});
 it.each([{id:nameMutationId},{version:5},{name:'다른 이름'},{species:'cat'},{sex:'female'},{protection:'deceased'},{publication:'hidden'},{application:'open'},{adoption:'available'},{isPublic:true},{publicTab:'adopted'},{notes:{...owner.notes,care:'다른 기록'}},{updatedAt:'2026-02-30T00:00:00.000000Z'}])('rejects changed identity/preserved fields/cascade %j',patch=>expect(()=>animalStateResult({...saved,...patch},owner,input)).toThrow());
 it('treats application open on adopted owner as native effective no-op',()=>expect(animalStateEffects(saved,{...input,axis:'application',value:'open'})).toEqual({adoption:'adopted',application:'closed'}));
 it.each([{nonce:'PRIVATE'},{notes:{...saved.notes,objectKey:'PRIVATE'}}])('rejects unknown native response fields %j',patch=>expect(()=>animalStateResult({...saved,...patch},owner,input)).toThrow());
});
