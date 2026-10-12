import {describe,it,expect,vi} from 'vitest';
import {PostgresPublicScheduleReader,type PublicScheduleSqlClient} from '../src/infrastructure/postgres-public-schedule-reader';

function fixture(rows:Record<string,unknown>[]){
 const calls:string[]=[],release=vi.fn(),client:PublicScheduleSqlClient={async query(sql){calls.push(sql);return {rows,rowCount:rows.length};},release};
 return {reader:new PostgresPublicScheduleReader({connect:async()=>client}),calls,release};
}
const row={id:'3ed60ac2-2739-43db-bad6-06327983aa01',title:'위액트 바자회',description:'함께해요',starts_at:'2026-10-20T01:00:00Z',ends_at:'2026-10-20T06:00:00Z',location:'서울',details_url:'https://weact.org/event',publication:'enabled'};

describe('PostgresPublicScheduleReader',()=>{
 it('returns only public fields from enabled upcoming or ongoing schedules in a bounded read-only query',async()=>{
  const {reader,calls,release}=fixture([row]);
  await expect(reader.list()).resolves.toEqual([{id:row.id,title:row.title,description:row.description,startsAt:row.starts_at,endsAt:row.ends_at,location:row.location,detailsUrl:row.details_url}]);
  expect(calls[0]).toBe('BEGIN READ ONLY');expect(calls[2]).toContain("publication = 'enabled'");expect(calls[2]).toContain('ends_at IS NULL OR ends_at >= statement_timestamp()');expect(calls[2]).toContain('LIMIT 101');expect(calls[3]).toBe('COMMIT');expect(release).toHaveBeenCalledOnce();
 });
 it('fails closed if the bounded list overflows',async()=>{
  const {reader,calls}=fixture(Array.from({length:101},(_,i)=>({...row,id:`event-${i}`})));
  await expect(reader.list()).rejects.toThrow('Public schedule source unavailable');expect(calls.at(-1)).toBe('ROLLBACK');
 });
 it('fails closed on malformed rows and rolls back',async()=>{
  const {reader,calls}=fixture([{...row,publication:'draft'}]);
  await expect(reader.list()).rejects.toThrow('Public schedule source unavailable');expect(calls.at(-1)).toBe('ROLLBACK');
 });
});
