import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';

const h=vi.hoisted(()=>({query:vi.fn()}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:{query:h.query}})}));
import {loadPublicSchedules} from '../src/server/public-schedules-page';
import {PublicSchedulesView} from '../src/components/PublicSchedulesView';

const row={id:'748ce374-31dc-42ac-b3e9-37d1c3764389',version:2,title:'위액트 바자회',description:'구조 동물과 함께하는 봄 바자회입니다.',starts_at:'2027-04-10T01:00:00Z',ends_at:'2027-04-10T08:00:00Z',location:'서울숲',details_url:'https://weactkorea.org/event',publication:'enabled',updated_at:'2026-10-11T04:00:00Z'};

beforeEach(()=>{vi.clearAllMocks();h.query.mockResolvedValue({rows:[row],rowCount:1});});

describe('public schedules',()=>{
 it('reads only enabled upcoming or active schedules with a bounded public projection',async()=>{
  const result=await loadPublicSchedules();
  expect(result.kind).toBe('ready');
  expect(h.query).toHaveBeenCalledOnce();
  const sql=h.query.mock.calls[0]?.[0] as string;
  expect(sql).toContain("publication = 'enabled'");
  expect(sql).toContain('ends_at > statement_timestamp()');
  expect(sql).toContain('ORDER BY starts_at ASC, id');
  expect(sql).toContain('LIMIT 101');
  expect(sql).not.toContain('author_id');
 });

 it('fails closed if the source returns an invalid schedule receipt',async()=>{
  h.query.mockResolvedValueOnce({rows:[{...row,details_url:'javascript:alert(1)'}],rowCount:1});
  expect((await loadPublicSchedules()).kind).toBe('unavailable');
 });

 it('renders upcoming event dates, location, and the official detail link',()=>{
  const page={items:[{id:row.id,version:2,title:row.title,description:row.description,startsAt:row.starts_at,endsAt:row.ends_at,location:row.location,detailsUrl:row.details_url,publication:'enabled' as const,updatedAt:row.updated_at}]};
  render(<PublicSchedulesView page={page}/>);
  expect(screen.getByRole('heading',{name:'행사 일정'})).toBeTruthy();
  expect(screen.getByRole('heading',{name:'위액트 바자회'})).toBeTruthy();
  expect(screen.getByText('서울숲')).toBeTruthy();
  expect(screen.getByRole('link',{name:'행사 자세히 보기'}).getAttribute('href')).toBe(row.details_url);
 });
});
