import {render,screen} from '@testing-library/react';
import {describe,it,expect} from 'vitest';
import {DashboardWorkspace} from '@/components/DashboardWorkspace';
import {dashboardAnimalLink} from '@/lib/dashboard-animal-links';
import type {CmsDashboard} from '@/contracts/dashboard';
const base:CmsDashboard={actorLabel:'합성 운영자',asOf:'2026-10-10T09:00:00Z',timeZone:'Asia/Seoul',animals:{status:'ready',latestModifiedAt:'2026-10-10T09:00:00Z',counts:{total:10,inCare:9,adopted:3,underReview:1}},content:[],donations:{status:'not_connected'}};
function show(counts:Record<string,unknown>){return render(<DashboardWorkspace initialDashboard={{...base,animals:{...base.animals,counts} as never}}/>);}
describe('existing public available tab recruitment dashboard',()=>{
 it('links the real public available tab without substituting current adopted totals',()=>{expect(dashboardAnimalLink('recruiting' as never)).toBe('/admin/animals?publicTab=available');});
 it('shows only source-supplied recruiting counts with the shared public tab drilldown',()=>{show({total:10,inCare:9,adopted:3,underReview:1,recruiting:6});const link=screen.getByRole('link',{name:'입양 모집 중 (공개) 6 마리'});expect(link.getAttribute('href')).toBe('/admin/animals?publicTab=available');expect(screen.queryByRole('alert')).toBeNull();});
 it('does not invent zero or derive recruiting from a legacy four-count source',()=>{render(<DashboardWorkspace initialDashboard={base}/>);expect(screen.queryByRole('link',{name:/입양 모집 중/})).toBeNull();expect(screen.getByRole('link',{name:'입양 완료 3 마리'})).toBeTruthy();});
 it.each([-1,11,1.5,'6',null,undefined])('rejects malformed or impossible supplied recruiting=%s',value=>{show({total:10,inCare:9,adopted:3,underReview:1,recruiting:value});expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByRole('link',{name:/입양 모집 중/})).toBeNull();expect(screen.queryByText(base.actorLabel)).toBeNull();});
});
