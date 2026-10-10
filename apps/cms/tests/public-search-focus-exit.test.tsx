import {afterEach,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {PublicSiteSearch} from '@/components/PublicSiteSearch';

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
function setup(){vi.useFakeTimers();const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetcher);render(<><PublicSiteSearch/><button>다른 메뉴</button></>);return fetcher;}
async function start(){fireEvent.change(screen.getByRole('combobox'),{target:{value:'구조'}});await act(async()=>vi.advanceTimersByTimeAsync(250));}
it('cancels a queued search when focus leaves the entire form and preserves the query',async()=>{
 const fetcher=setup();const input=screen.getByRole('combobox');fireEvent.change(input,{target:{value:'구조'}});fireEvent.blur(input,{relatedTarget:screen.getByRole('button',{name:'다른 메뉴'})});
 await act(async()=>vi.advanceTimersByTimeAsync(250));expect(fetcher).not.toHaveBeenCalled();expect((input as HTMLInputElement).value).toBe('구조');
});
it('closes suggestions and cancels an actual pending request on external focus',async()=>{
 const fetcher=setup();await start();const input=screen.getByRole('combobox');expect(input.getAttribute('aria-busy')).toBe('true');
 fireEvent.blur(input,{relatedTarget:screen.getByRole('button',{name:'다른 메뉴'})});expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true);expect(input.getAttribute('aria-expanded')).toBe('false');expect(input.getAttribute('aria-busy')).toBe('false');expect(screen.queryByText('검색 중…')).toBeNull();
});
it('keeps a request alive when focus moves to the search submit button',async()=>{
 const fetcher=setup();await start();fireEvent.blur(screen.getByRole('combobox'),{relatedTarget:screen.getByRole('button',{name:/^검색$/})});expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(false);expect(screen.getByRole('combobox').getAttribute('aria-expanded')).toBe('true');
});
it('cancels a pending request when the browser has no next focus target',async()=>{
 const fetcher=setup();await start();fireEvent.blur(screen.getByRole('combobox'),{relatedTarget:null});expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true);expect(screen.getByRole('combobox').getAttribute('aria-expanded')).toBe('false');
});
