import {describe,expect,it} from 'vitest';
import {scheduleLocalToUtc,scheduleUtcToLocal} from '../src/lib/schedule-time';
describe('schedule calendar in fixed UTC+09:00',()=>{
 it.each([['2026-10-10T15:30','2026-10-10T06:30:00Z'],['2026-10-10T00:00:07','2026-10-09T15:00:07Z'],['2024-02-29T12:30:59','2024-02-29T03:30:59Z'],['0001-01-02T00:00:00','0001-01-01T15:00:00Z']])('converts %s without the host local timezone', (local,utc)=>{expect(scheduleLocalToUtc(local)).toBe(utc);expect(scheduleUtcToLocal(utc)).toBe(local.length===16?local+':00':local);});
 it('uses empty datetime controls for a nullable draft period',()=>{expect(scheduleLocalToUtc('')).toBeNull();expect(scheduleUtcToLocal(null)).toBe('');});
 it.each(['2026-02-29T15:00','2026-04-31T15:00','2026-10-10T24:00','2026-10-10T12:60','2026-10-10T12:00:60','2026-10-10T12:00Z','0000-01-01T12:00','0001-01-01T01:00','2026-10-10T12:00:00.1'])('rejects invalid or unsupported local date %s',local=>{expect(()=>scheduleLocalToUtc(local)).toThrow();});
 it.each(['2026-02-30T12:00:00Z','0000-01-01T12:00:00Z','2026-10-10T12:00:00+09:00'])('rejects malformed server dates instead of producing a forged local time',utc=>{expect(()=>scheduleUtcToLocal(utc)).toThrow();});
});
describe('schedule UTC upper boundary with KST rollover',()=>{
 it('does not reject a valid four-digit UTC timestamp when KST rolls into year10000',()=>{expect(scheduleUtcToLocal('9999-12-31T23:59:59Z')).toBe('10000-01-01T08:59:59');expect(scheduleLocalToUtc('10000-01-01T08:59:59')).toBe('9999-12-31T23:59:59Z');});
 it.each(['10000-01-01T09:00:00','10001-01-01T00:00:00'])('rejects local%s when UTC leaves the locked four-digit year contract',local=>{expect(()=>scheduleLocalToUtc(local)).toThrow();});
});
