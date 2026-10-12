import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {CmsDashboard,DashboardContentMode} from '../src/contracts/dashboard';
import type {CmsStatus,ContentSummary} from '../src/contracts/cms';
import {parseCmsGridSearch} from '../src/lib/cms-grid-navigation';
import {DashboardWorkspace} from '../src/components/DashboardWorkspace';
const resource='stories.rescue',labels:Record<CmsStatus,string>={draft:'초안',publish:'공개',private:'비공개',pending:'검토 대기',future:'예약',trash:'휴지통',archived:'보관됨',hidden:'숨김'};
const item:ContentSummary={id:'wp:41',source:'wordpress',sourceId:41,publicId:null,resource,title:'현재 업무 글',status:'draft',category:'rescue',author:'현재 작성자',createdAt:null,modifiedAt:'2026-10-10T06:00:00Z',publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:false,delete:false}};
function dashboard(status:CmsStatus='draft',mode:DashboardContentMode='modified'):CmsDashboard{return {actorLabel:'현재 담당자',asOf:'2026-10-10T06:30:00Z',timeZone:'Asia/Seoul',contentMode:mode,animals:null,content:[{resource,label:'구조 소식',status:'ready',total:1,items:[{...item,status}]}],donations:{status:'not_connected'}};}
function stateLink(status:CmsStatus){return screen.getByRole('link',{name:'구조 소식 '+labels[status]+' 글 보기'});}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('CP235 dashboard same-status work lists',()=>{
 it.each(Object.keys(labels) as CmsStatus[])('opens the current authorized resource %s work list without a document selection',status=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<DashboardWorkspace initialDashboard={dashboard(status)}/>);const link=stateLink(status);expect(link.textContent).toBe(labels[status]);const href=link.getAttribute('href')!;expect(href.startsWith('/admin/content?')).toBe(true);expect(parseCmsGridSearch(href.slice('/admin/content'.length),[resource])).toEqual({resource,id:null,filters:{q:'',status,sort:'modified_desc'},page:1});expect(fetcher).not.toHaveBeenCalled();expect(screen.getByRole('link',{name:item.title}).getAttribute('href')).toBe('/admin/content?resource=stories.rescue&id=wp%3A41&sort=modified_desc');expect(screen.queryByRole('button',{name:/^(?:수정|저장|삭제)$/})).toBeNull();
 });
 it('preserves the recent-public sort and public scope rather than reverting the work list',()=>{
  render(<DashboardWorkspace initialDashboard={dashboard('publish','published')}/>);const href=stateLink('publish').getAttribute('href')!;expect(parseCmsGridSearch(href.slice('/admin/content'.length),[resource])).toEqual({resource,id:null,filters:{q:'',status:'publish',sort:'published_desc'},page:1});
 });
 it('derives filtered work URLs only from validated resource/status and never from private provided URLs',()=>{
  const value=dashboard('private');const card=value.content[0];if(card.status==='ready')card.items[0]={...item,status:'private',publicUrl:'https://private.invalid/secret',title:'<img src=x> 원문'};render(<DashboardWorkspace initialDashboard={value}/>);expect(stateLink('private').getAttribute('href')).toBe('/admin/content?resource=stories.rescue&status=private&sort=modified_desc');expect(document.querySelector('a[href*="private.invalid"]')).toBeNull();expect(screen.getByRole('link',{name:'<img src=x> 원문'}).querySelector('img')).toBeNull();
 });
 it('offers no fabricated state shortcut for unavailable or empty cards',()=>{
  const value=dashboard();value.content=[{resource,label:'구조 소식',status:'unavailable'},{resource:'stories.press',label:'언론 보도',status:'ready',total:0,items:[]}];render(<DashboardWorkspace initialDashboard={value}/>);expect(screen.queryByRole('link',{name:/글 보기$/})).toBeNull();expect(within(screen.getByRole('region',{name:'구조 소식'})).getByText('조회 불가')).toBeTruthy();expect(within(screen.getByRole('region',{name:'언론 보도'})).getByText('등록된 글이 없습니다.')).toBeTruthy();
 });
 it('removes work links on source replacement with no old-owner requests',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const view=render(<DashboardWorkspace initialDashboard={dashboard()}/>);expect(stateLink('draft')).toBeTruthy();view.rerender(<DashboardWorkspace initialDashboard={{...dashboard(),actorLabel:'새 담당자',content:[]}}/>);expect(screen.queryByRole('link',{name:/글 보기$/})).toBeNull();expect(screen.queryByText(item.title)).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([401,403])('hides old work shortcuts during refresh and after authority%s',async(status)=>{
  let resolve!:(r:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(done=>{resolve=done;})));render(<DashboardWorkspace initialDashboard={dashboard()}/>);expect(stateLink('draft')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'대시보드 새로고침'}));expect(screen.queryByRole('link',{name:/글 보기$/})).toBeNull();await act(async()=>resolve(Response.json({},{status})));expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByRole('link',{name:/글 보기$/})).toBeNull();
 });
 it('makes the status shortcut a normal keyboard-focusable link with a descriptive Korean name',async()=>{
  render(<DashboardWorkspace initialDashboard={dashboard('future')}/>);const title=screen.getByRole('link',{name:item.title});title.focus();await userEvent.tab();expect(document.activeElement).toBe(stateLink('future'));expect(stateLink('future').getAttribute('aria-label')).toBe('구조 소식 예약 글 보기');
 });
});
