import {describe,expect,it} from 'vitest';
import {popupLocalToUtc,popupUtcToLocal} from '../src/lib/popup-time';
describe('popup calendar in fixed UTC+09:00',()=>{
 it.each([['2026-10-10T15:30','2026-10-10T06:30:00Z'],['2026-10-10T00:00:07','2026-10-09T15:00:07Z'],['2024-02-29T12:30:59','2024-02-29T03:30:59Z'],['0001-01-02T00:00:00','0001-01-01T15:00:00Z']])('converts %s without the host local timezone', (local,utc)=>{expect(popupLocalToUtc(local)).toBe(utc);expect(popupUtcToLocal(utc)).toBe(local.length===16?local+':00':local);});
 it('uses empty datetime controls for a nullable draft period',()=>{expect(popupLocalToUtc('')).toBeNull();expect(popupUtcToLocal(null)).toBe('');});
 it.each(['2026-02-29T15:00','2026-04-31T15:00','2026-10-10T24:00','2026-10-10T12:60','2026-10-10T12:00:60','2026-10-10T12:00Z','0000-01-01T12:00','0001-01-01T01:00','2026-10-10T12:00:00.1'])('rejects invalid or unsupported local date %s',local=>{expect(()=>popupLocalToUtc(local)).toThrow();});
 it.each(['2026-02-30T12:00:00Z','0000-01-01T12:00:00Z','2026-10-10T12:00:00+09:00'])('rejects malformed server dates instead of producing a forged local time',utc=>{expect(()=>popupUtcToLocal(utc)).toThrow();});
});
