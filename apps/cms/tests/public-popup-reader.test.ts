import {describe,it,expect,vi} from 'vitest';
import {PostgresPublicPopupReader} from '../src/infrastructure/postgres-public-popup-reader';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const row={id,title:'안내',message:'행사 소식을 확인해 주세요.',starts_at:'2026-10-11T00:00:00Z',ends_at:'2026-10-20T00:00:00Z',button_label:'자세히 보기',button_url:'/news'};
function fixture(rows:Record<string,unknown>[]){const query=vi.fn(async()=>({rows,rowCount:rows.length}));return {reader:new PostgresPublicPopupReader({query}),query};}
describe('public popup reader',()=>{
 it('reads enabled popups within their active time window, newest first, with a small public limit',async()=>{const {reader,query}=fixture([row]);await expect(reader.active()).resolves.toEqual([{id,title:'안내',message:'행사 소식을 확인해 주세요.',startsAt:row.starts_at,endsAt:row.ends_at,buttonLabel:'자세히 보기',buttonUrl:'/news'}]);const sql=query.mock.calls[0]![0];expect(sql).toContain("publication = 'enabled'");expect(sql).toContain('starts_at <= statement_timestamp()');expect(sql).toContain('ends_at > statement_timestamp()');expect(sql).toContain('ORDER BY starts_at DESC, id');expect(sql).toContain('LIMIT 10');});
 it('returns an empty list when there are no active popups',async()=>{const {reader}=fixture([]);await expect(reader.active()).resolves.toEqual([]);});
 it('rejects malformed records rather than exposing them publicly',async()=>{const {reader}=fixture([{...row,button_url:'javascript:alert(1)'}]);await expect(reader.active()).rejects.toThrow();});
 it('converts database failures to an empty public result',async()=>{const reader=new PostgresPublicPopupReader({query:async()=>{throw new Error('db secret');}});await expect(reader.active()).rejects.toThrow('Public popup source unavailable');});
});
