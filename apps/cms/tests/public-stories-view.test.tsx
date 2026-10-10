import {render,screen,within} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import type {PublicStoriesPage,PublicStoriesItem} from '@/contracts/public-stories';
import {PublicStoriesView} from '@/components/PublicStoriesView';
const id='abcdef12-1234-4234-8234-123456789012';
const item=(publicId=id,title='현장 구조 소식'):PublicStoriesItem=>({publicId,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title,summary:'구조 후 이야기\n보호 중인 동물들',publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published',url:'/?content='+publicId,textOnly:true});
const page=():PublicStoriesPage=>({category:'rescue',layout:'gallery',page:1,perPage:24,hasMore:false,items:[item()]});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('five-category public stories view',()=>{
 it('renders five real Korean tabs with current state, no all tab, and resets page on category selection',()=>{
  render(<PublicStoriesView page={page()}/>);expect(screen.getByRole('heading',{level:1,name:'활동 소식'})).toBeTruthy();
  const nav=screen.getByRole('navigation',{name:'소식 분류'});const links=within(nav).getAllByRole('link');expect(links.map(link=>link.textContent)).toEqual(['구조 소식','구조 동물 소식','언론 보도','공지사항','활동 보고']);
  expect(links.map(link=>link.getAttribute('href'))).toEqual(['rescue','animal_updates','press','notice','report'].map(category=>'/public/stories?category='+category+'&page=1'));
  expect(links[0].getAttribute('aria-current')).toBe('page');expect(links.slice(1).every(link=>!link.hasAttribute('aria-current'))).toBe(true);expect(within(nav).queryByText('전체')).toBeNull();
 });
 it.each(['gallery','feed','board'] as const)('uses actual source %s layout and canonical links in unchanged source order',layout=>{
  const first=item(id,'오래된 미상 글'),second=item('abcdef12-1234-4234-8234-123456789011','날짜 있는 글');second.publishedAt='2026-09-01T00:00:00Z';
  render(<PublicStoriesView page={{...page(),layout,items:[first,second]}}/>);
  const links=screen.getAllByRole('link').filter(link=>link.getAttribute('href')?.startsWith('/?content='));expect(links.map(link=>link.textContent?.trim())).toEqual([first.title,second.title]);expect(links.map(link=>link.getAttribute('href'))).toEqual(['/?content='+first.publicId,'/?content='+second.publicId]);
  expect(document.querySelector('.weact-public-stories__'+layout)).toBeTruthy();expect(screen.getByText('날짜 미상')).toBeTruthy();
  if(layout==='board'){expect(screen.getByRole('table',{name:'활동 소식 게시판'})).toBeTruthy();expect(screen.getAllByRole('columnheader').map(th=>th.textContent)).toEqual(['번호','제목','분류','게시일']);}else{expect(screen.getAllByRole('article')).toHaveLength(2);expect([...document.querySelectorAll('.weact-public-stories__summary')].map(node=>node.textContent)).toEqual([first.summary,second.summary]);}
 });
 it('shows unknown dates without substituting import/modified/created dates',()=>{
  render(<PublicStoriesView page={{...page(),items:[{...item(),createdAt:'2020-01-01T00:00:00Z'} as PublicStoriesItem]}}/>);expect(screen.getByText('날짜 미상')).toBeTruthy();expect(document.querySelector('time')).toBeNull();expect(document.body.textContent).not.toMatch(/2020|2026/);
 });
 it.each(['0001-01-01T00:00:00Z','0999-12-31T12:00:00Z','2026-10-09T20:30:00Z'])('preserves source datetime and uses explicit Korean timezone %s',publishedAt=>{
  render(<PublicStoriesView page={{...page(),items:[{...item(),publishedAt}]}}/>);expect(document.querySelector('time')?.getAttribute('datetime')).toBe(publishedAt);expect(screen.getByText(/한국시간/)).toBeTruthy();if(publishedAt.startsWith('2026'))expect(document.querySelector('time')?.textContent).toMatch(/2026.*10.*10/);
 });
 it('paginates using native hasMore and the 24-row page number without totals',()=>{
  const items=Array.from({length:24},(_,index)=>item('abcdef12-1234-4234-8234-'+String(index+1).padStart(12,'0')));
  render(<PublicStoriesView page={{...page(),page:2,layout:'board',hasMore:true,items}}/>);const nav=screen.getByRole('navigation',{name:'소식 페이지'});
  expect(within(nav).getByRole('link',{name:'이전 페이지'}).getAttribute('href')).toBe('/public/stories?category=rescue&page=1');expect(within(nav).getByRole('link',{name:'다음 페이지'}).getAttribute('href')).toBe('/public/stories?category=rescue&page=3');expect(within(nav).getByText('2 페이지')).toBeTruthy();expect(screen.getAllByRole('row')[1].querySelector('td')?.textContent).toBe('25');
 });
 it('does not link before page1 or beyond native end',()=>{render(<PublicStoriesView page={page()}/>);const nav=screen.getByRole('navigation',{name:'소식 페이지'});expect(within(nav).queryByRole('link')).toBeNull();expect(within(nav).getByText('이전 페이지').getAttribute('aria-disabled')).toBe('true');expect(within(nav).getByText('다음 페이지').getAttribute('aria-disabled')).toBe('true');});
 it('never constructs page10001 even when hasMore at the last allowed page',()=>{const items=Array.from({length:24},(_,index)=>item('abcdef12-1234-4234-8234-'+String(index+1).padStart(12,'0')));render(<PublicStoriesView page={{...page(),page:10000,hasMore:true,items}}/>);expect(screen.queryByRole('link',{name:'다음 페이지'})).toBeNull();expect(screen.getByRole('link',{name:'이전 페이지'}).getAttribute('href')).toContain('page=9999');});
 it.each(['gallery','feed','board'] as const)('shows actual empty %s page with category and pagination preserved',layout=>{render(<PublicStoriesView page={{...page(),layout,items:[]}}/>);expect(screen.getByText('새로운 활동 소식을 준비하고 있어요.')).toBeTruthy();expect(screen.queryByRole('article')).toBeNull();expect(screen.queryByRole('table')).toBeNull();expect(screen.getByRole('navigation',{name:'소식 분류'})).toBeTruthy();});
 it.each(['rescue','animal_updates','press','notice','report'] as const)('marks current %s tab without inferring a default layout',category=>{render(<PublicStoriesView page={{...page(),category,layout:'board',items:[]}}/>);const links=within(screen.getByRole('navigation',{name:'소식 분류'})).getAllByRole('link');expect(links.find(link=>link.getAttribute('aria-current')==='page')?.getAttribute('href')).toContain('category='+category);});
 it('escapes literal title/summary markup and ignores arbitrary source URL/HTML/credential fields',()=>{
  const row={...item(),title:'<img src="https://evil.test/"> 소식',summary:'<script>plain()</script>\n<iframe src="evil"></iframe>',url:'https://evil.test/PRIVATE',nonce:'PRIVATE_NONCE',html:'<img src="evil">'};
  render(<PublicStoriesView page={{...page(),items:[row]}}/>);expect(screen.getByRole('link',{name:row.title}).getAttribute('href')).toBe('/?content='+id);expect(document.querySelector('.weact-public-stories__summary')?.textContent).toBe(row.summary);expect(document.querySelector('iframe,script,video,a[href^="https:"]')).toBeNull();expect(document.querySelector('img')?.getAttribute('src')).toMatch(/^\/public\/photos\//);expect(document.body.textContent).not.toContain('PRIVATE_NONCE');
 });
 it.each([{category:'all'},{layout:'grid'},{page:0},{page:1.5},{perPage:25},{hasMore:1},{hasMore:true},{items:[item(),item()]},{items:[{...item(),publicId:'../PRIVATE'}]},{items:[{...item(),publication:'private'}]},{items:[{...item(),category:'press'}]},{items:[{...item(),textOnly:false}]},{items:[{...item(),publishedAt:'2026-02-30T00:00:00Z'}]}])('fails closed on malformed public DTO without showing item text %j',patch=>{render(<PublicStoriesView page={{...page(),...patch} as PublicStoriesPage}/>);expect(screen.getByRole('alert').textContent).toBe('활동 소식을 확인할 수 없습니다.');expect(document.body.textContent).not.toContain('현장 구조 소식');expect(screen.queryByRole('link')).toBeNull();});
 it('renders static SSR escaped content without network or local storage',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const html=renderToStaticMarkup(<PublicStoriesView page={{...page(),items:[{...item(),summary:'<b>plain</b>'}]}}/>);expect(html).toContain('&lt;b&gt;plain&lt;/b&gt;');expect(html).not.toContain('<b>plain</b>');expect(html).not.toContain('PRIVATE_NONCE');expect(fetcher).not.toHaveBeenCalled();});
 it('uses verified green and responsive text-only gallery/feed/board without hiding titles or horizontal overflow',()=>{
  const css=readFileSync('src/components/public-stories-view.css','utf8');expect(css).toContain('#146d63');expect(css).toMatch(/max-width:\s*500px/);expect(css).toMatch(/overflow-wrap:\s*anywhere/);expect(css).toMatch(/white-space:\s*pre-wrap/);expect(css).toMatch(/table-layout:\s*fixed/);expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);expect(css).not.toMatch(/min-width:\s*(?:600|960|1200)px/);
  render(<PublicStoriesView page={{...page(),items:[{...item(),title:'😀'.repeat(300),summary:'한'.repeat(300)}]}}/>);expect(screen.getByRole('link',{name:'😀'.repeat(300)})).toBeTruthy();expect(document.querySelector('img')?.getAttribute('src')).toMatch(/^\/public\/photos\//);
 });
 it('keeps an absent teaser absent and preserves actual text line boundaries when present',()=>{
  const {rerender}=render(<PublicStoriesView page={{...page(),items:[{...item(),summary:''}]}}/>);expect(document.querySelector('.weact-public-stories__summary')).toBeNull();
  const summary=' 첫  줄\t\r\n두 번째 줄 ';rerender(<PublicStoriesView page={{...page(),items:[{...item(),summary}]}}/>);expect(document.querySelector('.weact-public-stories__summary')?.textContent).toBe(summary);
 });
 it('keeps unsupported prototype categories, wrong kinds and invalid strings out of the public view',()=>{
  for(const patch of [{category:'constructor'},{kind:'report'},{title:'\ud800'},{summary:'x'.repeat(301)},{publishedAt:'9999-12-31T23:59:59Z'},{modifiedAt:'0000-01-01T00:00:00Z'}]){
   const {unmount}=render(<PublicStoriesView page={{...page(),items:[{...item(),...patch}] as PublicStoriesItem[]}}/>);expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByRole('link')).toBeNull();unmount();
  }
 });

});

it.each(['gallery','feed','board'] as const)('opts verified %s items into Next pilot detail links without trusting DTO URLs',layout=>{const first={...item(),url:'https://evil/PRIVATE'},second=item('bbcdef12-1234-4234-8234-123456789012','다음 실제 소식'),fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<PublicStoriesView page={{...page(),layout,items:[first,second]}} pilotLinks/>);expect(screen.getByRole('link',{name:first.title}).getAttribute('href')).toBe('/public/content/'+first.publicId);expect(screen.getByRole('link',{name:second.title}).getAttribute('href')).toBe('/public/content/'+second.publicId);expect(document.querySelector('a[href^="/?content="],a[href^="https:"]')).toBeNull();expect(fetcher).not.toHaveBeenCalled();});
it('preserves default legacy links and refuses truthy nonboolean pilot flags',()=>{for(const flag of [undefined,false,'true',1]){const view=render(<PublicStoriesView page={page()} pilotLinks={flag as never}/>);expect(screen.getByRole('link',{name:item().title}).getAttribute('href')).toBe('/?content='+id);view.unmount();}});
it('keeps malicious public identity rejected before constructing pilot routes',()=>{render(<PublicStoriesView page={{...page(),items:[{...item(),publicId:'../PRIVATE'}]}} pilotLinks/>);expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByRole('link')).toBeNull();});
it('rejects a trailing-newline UUID before the exact pilot link helper runs',()=>{render(<PublicStoriesView page={{...page(),items:[{...item(),publicId:id+'\n'}]}} pilotLinks/>);expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByRole('link')).toBeNull();});
it('emits only verified Next detail paths in static pilot SSR without fetching',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const html=renderToStaticMarkup(<PublicStoriesView page={page()} pilotLinks/>);expect(html).toContain('href="/public/content/'+id+'"');expect(html).not.toContain('href="/?content=');expect(fetcher).not.toHaveBeenCalled();});
