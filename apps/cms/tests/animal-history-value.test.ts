// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {animalHistoryValue} from '../src/server/animal-value';
const id='e1421946-9047-4c01-b648-994433365967';
const change={axis:'publication',from:'draft',to:'published',reason:'공개\r\n완료\t🐶',occurredAt:'2026-10-10T06:00:00.123456Z'};
const dto={id,version:7,items:[change]};
describe('animal state history DTO',()=>{
 it('preserves domain identity/version/reason and microsecond timestamp',()=>expect(animalHistoryValue(dto,id,7)).toEqual(dto));
 it('accepts empty timeline and equal timestamps without fabricated ordering',()=>{expect(animalHistoryValue({...dto,items:[]},id,7).items).toEqual([]);expect(animalHistoryValue({...dto,items:[change,change]},id,7).items).toHaveLength(2);});
 it.each(['',' ',' \t\r\n'])('rejects native ASCII-trimblank reason %#',reason=>expect(()=>animalHistoryValue({...dto,items:[{...change,reason}]},id,7)).toThrow());
 it('preserves NBSP-only reasons accepted by PHP trim',()=>expect(animalHistoryValue({...dto,items:[{...change,reason:'\u00a0'}]},id,7).items[0].reason).toBe('\u00a0'));
 it.each([{id:'wp:7'},{id:id.toUpperCase()},{id:'a1421946-9047-4c01-b648-994433365967'},{version:8},{version:'7'},{version:0},{version:9007199254740992},{actor_ref:'private'},{total:1},{items:Array(51).fill(change)}])('rejects invalid owner/version/envelope %j',patch=>expect(()=>animalHistoryValue({...dto,...patch},id,7)).toThrow());
 it.each([{axis:'species'},{from:'private'},{to:'publish'},{from:'draft',to:'draft'},{axis:'adoption'},{reason:'\ud800'},{reason:'\u0000'},{reason:'\u007f'},{reason:'🐶'.repeat(501)},{occurredAt:'2026-02-30T00:00:00.000000Z'},{occurredAt:'2026-10-10T24:00:00.000000Z'},{occurredAt:'2026-10-10T06:00:00Z'},{occurredAt:'2026-10-10T06:00:00.123Z'},{actor_ref:'private'},{id:1}])('rejects malformed/internal transition %j',patch=>expect(()=>animalHistoryValue({...dto,items:[{...change,...patch}]},id,7)).toThrow());
 it('accepts exactly500 astral characters/2000 bytes',()=>expect(animalHistoryValue({...dto,items:[{...change,reason:'🐶'.repeat(500)}]},id,7).items[0].reason).toBe('🐶'.repeat(500)));
 it('validates all four independent state axes',()=>{const items=[{...change,axis:'protection',from:'in_care',to:'deceased'},{...change,axis:'adoption',from:'available',to:'adopted'},{...change,axis:'application',from:'open',to:'under_review'},change];expect(animalHistoryValue({...dto,items},id,7).items).toEqual(items);});
 it('rejects increasing timestamps even within one millisecond',()=>expect(()=>animalHistoryValue({...dto,items:[change,{...change,occurredAt:'2026-10-10T06:00:00.123457Z'}]},id,7)).toThrow());
 it('retains newest-first microsecond precision',()=>{const items=[change,{...change,occurredAt:'2026-10-10T06:00:00.123455Z'},{...change,occurredAt:'0000-02-29T00:00:00.000000Z'}];expect(animalHistoryValue({...dto,items},id,7).items).toEqual(items);});
});
