import {describe,expect,it} from 'vitest';
import {animalStateMutationInput,normalizeAnimalStateReason,canChangeAnimalState} from '../src/contracts/domain-animal-state';
import {ANIMAL_STATES} from '../src/contracts/domain-animals';
const mutationId='abcdef78-1234-4234-8234-123456789012';
const base={version:7,axis:'adoption',value:'adopted',reason:'입양 완료 확인',mutationId};
describe('independent animal state mutation input',()=>{
 for(const [axis,values] of Object.entries(ANIMAL_STATES))for(const value of values)it(`accepts ${axis}/${value} shape without granting authority`,()=>{expect(animalStateMutationInput({...base,axis,value})).toEqual({...base,axis,value});});
 it('returns a fresh plucked payload and does not alter its source',()=>{const value={...base};const result=animalStateMutationInput(value);expect(result).not.toBe(value);expect(value).toEqual(base);});
 it('uses the existing safe version+1 boundary',()=>{expect(animalStateMutationInput({...base,version:9007199254740990}).version).toBe(9007199254740990);});
 it.each([null,undefined,false,[],{},'body',7])('rejects non-exact objects %s',value=>expect(()=>animalStateMutationInput(value)).toThrow('Invalid animal state mutation'));
 it.each(['version','axis','value','reason','mutationId'])('rejects missing field %s',key=>{const value:Record<string,unknown>={...base};delete value[key];expect(()=>animalStateMutationInput(value)).toThrow();});
 it.each(['name','id','actor','role','grant','changes','protection_status','expected_version','run'])('rejects additional owner/grant/field %s',key=>expect(()=>animalStateMutationInput({...base,[key]:'injected'})).toThrow());
 it.each([0,-1,1.5,NaN,Infinity,'7',true,null,9007199254740991])('rejects invalid version %s',version=>expect(()=>animalStateMutationInput({...base,version})).toThrow());
 it.each(['Adoption','adoption_status','__proto__','constructor','toString','',null,[]])('rejects unknown axis %s',axis=>expect(()=>animalStateMutationInput({...base,axis})).toThrow());
 it.each(['open','published','deceased','Adopted','',null,[],true])('rejects value outside chosen axis %s',value=>expect(()=>animalStateMutationInput({...base,value})).toThrow());
 it.each([mutationId.toUpperCase(),'12345678-1234-5234-8234-123456789012','12345678-1234-4234-1234-123456789012','x',null,[]])('rejects malformed mutation UUID %s',id=>expect(()=>animalStateMutationInput({...base,mutationId:id})).toThrow());
 it('rejects inherited required properties',()=>expect(()=>animalStateMutationInput(Object.create(base))).toThrow());
 it('rejects symbols and hidden unknown properties rather than carrying hidden authority',()=>{expect(()=>animalStateMutationInput({...base,[Symbol('actor')]:7})).toThrow();expect(()=>animalStateMutationInput(Object.defineProperty({...base},'actor',{value:7}))).toThrow();});
});
describe('state reason native trim/history parity',()=>{
 it('trims only native accepted ASCII edges and keeps interior line breaks/tabs',()=>{expect(normalizeAnimalStateReason(' \t\r\n입양\t검토\r\n완료\n ')).toBe('입양\t검토\r\n완료');});
 it('preserves NBSP and does not normalize Unicode',()=>{expect(normalizeAnimalStateReason('\u00a0')).toBe('\u00a0');expect(normalizeAnimalStateReason(' e\u0301 ')).toBe('e\u0301');});
 it('canonicalizes the reason inside the exact request',()=>expect(animalStateMutationInput({...base,reason:' \t확인\r\n '})).toEqual({...base,reason:'확인'}));
 it.each(['',' ','\t\r\n','\ud800','\udc00','a\u0000b','a\u000bb','a\u000cb','a\u001fb','a\u007fb'])('rejects blank/malformed/control reason %j',value=>expect(()=>normalizeAnimalStateReason(value)).toThrow('Invalid animal state reason'));
 it.each([null,undefined,[],true,500])('rejects non-string reason %s',value=>expect(()=>normalizeAnimalStateReason(value)).toThrow());
 it('accepts 500 Unicode scalars/2000 UTF8 bytes including supplementary characters',()=>{const reason='😀'.repeat(500);expect(normalizeAnimalStateReason(reason)).toBe(reason);});
 it('rejects original overlong input even if trimming would make it fit',()=>expect(()=>normalizeAnimalStateReason(' '+ 'a'.repeat(500))).toThrow());
 it('rejects 501 Unicode scalars/2004 UTF8 bytes without truncation',()=>expect(()=>normalizeAnimalStateReason('😀'.repeat(501))).toThrow());
});
describe('separate authoritative state grant',()=>{
 it.each([null,undefined,{},true,{canEdit:true},{adoption:true},{adoption:true,application:true,role:'admin'},{adoption:1,application:true},{adoption:true,application:'true'}])('defaults absent/malformed descriptor to denied %j',authority=>{expect(canChangeAnimalState(authority,'adoption')).toBe(false);expect(canChangeAnimalState(authority,'application')).toBe(false);});
 it.each([false,true])('consumes independent adoption and application flags %s',granted=>{expect(canChangeAnimalState({adoption:granted,application:!granted},'adoption')).toBe(granted);expect(canChangeAnimalState({adoption:granted,application:!granted},'application')).toBe(!granted);});
 it.each(['protection','publication','constructor','__proto__'])('never grants first-slice authority for %s',axis=>expect(canChangeAnimalState({adoption:true,application:true},axis)).toBe(false));
});
