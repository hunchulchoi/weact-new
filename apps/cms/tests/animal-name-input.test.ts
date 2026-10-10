// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {normalizeAnimalName,animalNameMutationInput} from '../src/contracts/domain-animal-mutation';
import {animalNameJson} from '../src/server/animal-name-json';
import {animalDetailValue,animalSummaryValue} from '../src/server/animal-value';
import {nameId,nameInput,nameMutationId,nameDetail} from './animal-name-fixtures';
const bytes=(text:string)=>new TextEncoder().encode(text);
describe('animal name mutation exact input',()=>{
 it.each(['이름','🐶'.repeat(120),'가'.repeat(120),'x'.repeat(120),'\u00a0','\u00a0이름\u00a0'])('accepts scalar bounded canonical name %s',name=>expect(normalizeAnimalName(' '+name+' ')).toBe(name));
 it('trims U+0020 only after control rejection',()=>{expect(normalizeAnimalName(' '.repeat(1000)+'이름'+' '.repeat(1000))).toBe('이름');expect(normalizeAnimalName('\u2003이름\u2003')).toBe('\u2003이름\u2003');});
 it.each(['',' ','\t이름','이름\r','이름\n','\u0000이름','이름\u007f','\ud800','\udc00','🐶'.repeat(121),'가'.repeat(121)])('rejects invalid name %j',name=>expect(()=>normalizeAnimalName(name)).toThrow());
 it.each([null,1,true,[],{}])('refuses nontext name %j',name=>expect(()=>normalizeAnimalName(name)).toThrow());
 it('returns only exact canonical fields with maximum safe successor',()=>{expect(animalNameMutationInput(nameInput)).toEqual({...nameInput,name:'새 이름 🐶'});expect(animalNameMutationInput({...nameInput,version:9007199254740990}).version).toBe(9007199254740990);});
 it.each([{version:0},{version:-1},{version:1.5},{version:'3'},{version:true},{version:9007199254740991},{version:Infinity},{mutationId:nameMutationId.toUpperCase()},{mutationId:nameMutationId.replace('-4c01-','-1c01-')},{mutationId:nameMutationId.replace('-b648-','-7648-')},{actor:7},{id:nameId},{nonce:'private'}])('rejects unsafe claimed envelope %j',patch=>expect(()=>animalNameMutationInput({...nameInput,...patch})).toThrow());
 it.each([null,[],{}, {version:3,name:'이름'}])('rejects incomplete object %j',value=>expect(()=>animalNameMutationInput(value)).toThrow());
});
describe('strict JSON animal mutation payload',()=>{
 it('accepts reordered and escaped fields without treating string contents as keys',()=>{const text=JSON.stringify({name:'이름 "version":1 { }',mutationId:nameMutationId,version:3});expect(animalNameMutationInput(animalNameJson(bytes(text))).name).toBe('이름 "version":1 { }');});
 it.each(['1.0','1e0','1E0','1e+0','1e-0'])('rejects decoded escaped version key with float lexeme %s',version=>{expect(()=>animalNameJson(bytes('{"\\u0076ersion":'+version+',"name":"이름","mutationId":"'+nameMutationId+'"}'))).toThrow();});
 it.each(['0','1','9007199254740990'])('keeps digit-only integer token %s for schema bounds validation',version=>{expect((animalNameJson(bytes('{"version": \t'+version+' \r\n}')) as {version:number}).version).toBe(Number(version));});
 it('does not mistake quoted version-shaped name contents for raw numeric keys',()=>{const name='"version":1.0, "version":1e0 { "version":1E0 }';expect(animalNameMutationInput(animalNameJson(bytes(JSON.stringify({...nameInput,name})))).name).toBe(name);});
 it.each(['{"version":1,"version":3,"name":"이름","mutationId":"'+nameMutationId+'"}', '{"version":3,"name":"처음","\\u006eame":"마지막","mutationId":"'+nameMutationId+'"}','{"version":3,"name":"이름","mutationId":"'+nameMutationId+'","actor":{"id":1,"id":2}}','\ufeff{}','{bad}','{} trailing'])('rejects malformed/duplicate JSON %s',text=>expect(()=>animalNameJson(bytes(text))).toThrow());
 it('refuses malformed UTF8',()=>expect(()=>animalNameJson(new Uint8Array([0xff]))).toThrow());
});
describe('detail edit capability without list write discovery',()=>{
 it.each([true,false])('allows native boolean detail canEdit=%s',canEdit=>expect(animalDetailValue(nameDetail({canEdit}),nameId).canEdit).toBe(canEdit));
 it.each([null,0,'true',undefined])('rejects malformed native detail canEdit=%s',canEdit=>expect(()=>animalDetailValue(nameDetail({canEdit}),nameId)).toThrow());
 it('continues refusing writable list rows',()=>{const {sex,notes,...summary}=nameDetail();expect(()=>animalSummaryValue(summary)).toThrow();expect(animalSummaryValue({...summary,canEdit:false}).canEdit).toBe(false);});
});
