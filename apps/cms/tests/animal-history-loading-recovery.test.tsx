import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {AnimalStateHistory} from '../src/components/AnimalStateHistory';
const id='12345678-1234-4234-8234-123456789012',other='22345678-1234-4234-8234-123456789012';
const item={axis:'application',from:'open',to:'under_review',reason:'현재 합성 사유',occurredAt:'2026-10-10T06:00:00.123456Z'};
const value={id,version:7,items:[item]};
function setup(callback?:(status:401|403)=>void){return render(<AnimalStateHistory id={id} version={7} onAuthorityDenied={callback}/>);}
function load(){fireEvent.click(screen.getByRole('button',{name:'이력 불러오기'}));}
async function advance(ms:number){await act(async()=>{await vi.advanceTimersByTimeAsync(ms);});}
async function flush(){await act(async()=>{});}
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('CP229 history loading deadline and safe retry recovery',()=>{
 it('ends an ignored-abort fetch at15 seconds and permits an independent retry',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetcher);setup();load();await advance(14999);expect(screen.getByRole('status',{name:'상태 변경 이력 상태'})).toBeTruthy();await advance(1);expect(fetcher.mock.calls[0][1].signal!.aborted).toBe(true);expect(screen.getByRole('alert').textContent).toContain('다시 시도');expect(screen.queryByRole('status',{name:'상태 변경 이력 상태'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[1][1].signal).not.toBe(fetcher.mock.calls[0][1].signal);
 });
 it('times out a stalled body without waiting for an untrusted cancellation promise',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{}));vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ReadableStream({start(stream){stream.enqueue(new TextEncoder().encode('{"id":"'+id+'","version":7,"items":['));},cancel}),{headers:{'Content-Type':'application/json'}})));setup();load();await advance(15000);expect(cancel).toHaveBeenCalled();expect(screen.getByRole('alert')).toBeTruthy();expect(screen.getByRole('button',{name:'다시 불러오기'})).toHaveProperty('disabled',false);expect(document.querySelector('time')).toBeNull();
 });
 it('uses one cumulative deadline across delayed headers and the complete body',async()=>{
  vi.useFakeTimers();let resolve!:(r:Response)=>void;const cancel=vi.fn();vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(done=>{resolve=done;})));setup();load();await advance(7000);await act(async()=>resolve(new Response(new ReadableStream({start(stream){stream.enqueue(new TextEncoder().encode('{'));},cancel}),{headers:{'Content-Type':'application/json'}})));await advance(7999);expect(screen.queryByRole('alert')).toBeNull();await advance(1);expect(screen.getByRole('alert')).toBeTruthy();expect(cancel).toHaveBeenCalled();
 });
 it.each([200,401,403])('ignores late old fetch status%s after timeout and successful retry',async(status)=>{
  vi.useFakeTimers();let resolve!:(r:Response)=>void;const denied=vi.fn(),cancel=vi.fn();const fetcher=vi.fn().mockImplementationOnce(()=>new Promise<Response>(done=>{resolve=done;})).mockResolvedValueOnce(Response.json({...value,items:[]}));vi.stubGlobal('fetch',fetcher);setup(denied);load();await advance(15000);expect(screen.getByRole('alert')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));await flush();expect(screen.getByText('상태 변경 이력이 없습니다.')).toBeTruthy();await act(async()=>resolve(new Response(new ReadableStream({start(stream){stream.enqueue(new TextEncoder().encode(JSON.stringify(value)));stream.close();},cancel}),{status,headers:{'Content-Type':'application/json'}})));expect(screen.getByText('상태 변경 이력이 없습니다.')).toBeTruthy();expect(screen.queryByText(item.reason)).toBeNull();expect(denied).not.toHaveBeenCalled();expect(screen.queryByRole('alert')).toBeNull();expect(cancel).toHaveBeenCalled();
 });
 it('removes the old deadline on owner/version change without invoking denial callbacks',async()=>{
  vi.useFakeTimers();let signal!:AbortSignal;const denied=vi.fn();vi.stubGlobal('fetch',vi.fn((_url:string,init:RequestInit)=>{signal=init.signal!;return new Promise<Response>(()=>{});}));const view=setup(denied);load();view.rerender(<AnimalStateHistory id={other} version={8} onAuthorityDenied={denied}/>);await flush();expect(signal.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);await advance(15000);expect(screen.queryByRole('alert')).toBeNull();expect(denied).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'이력 불러오기'})).toHaveProperty('disabled',false);
 });
 it('cancels stalled body and removes its deadline on unmount',async()=>{
  vi.useFakeTimers();const cancel=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ReadableStream({start(stream){stream.enqueue(new TextEncoder().encode('{'));},cancel}),{headers:{'Content-Type':'application/json'}})));const view=setup();load();await flush();view.unmount();await flush();expect(cancel).toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
 });
 it.each([
  ['oversized',()=>new Response(' '.repeat(512*1024+1),{headers:{'Content-Type':'application/json'}})],
  ['invalidUTF8',()=>new Response(new Uint8Array([0xff]),{headers:{'Content-Type':'application/json'}})],
  ['nonJSON',()=>new Response(JSON.stringify(value),{headers:{'Content-Type':'text/html'}})],
 ])('recovers safely after %s without presenting source payload',async(_label,response)=>{
  vi.stubGlobal('fetch',vi.fn(async()=>response()));setup();load();await screen.findByRole('alert');expect(screen.getByRole('button',{name:'다시 불러오기'})).toHaveProperty('disabled',false);expect(screen.queryByText(item.reason)).toBeNull();expect(document.querySelector('time')).toBeNull();
 });
 it('preserves maximum50 escaped Unicode reasons without truncation and clears timer',async()=>{
  vi.useFakeTimers();const maximum={...value,items:Array.from({length:50},()=>({...item,reason:'😀'.repeat(500)}))};const raw=JSON.stringify(maximum).replace(/[\u007f-\uffff]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));expect(new TextEncoder().encode(raw).length).toBeGreaterThan(300000);vi.stubGlobal('fetch',vi.fn(async()=>new Response(raw,{headers:{'Content-Type':'application/json'}})));setup();load();await flush();expect(document.querySelectorAll('[data-history-axis]')).toHaveLength(50);expect(document.querySelector('.animal-workspace__history-reason')?.textContent).toBe('😀'.repeat(500));expect(vi.getTimerCount()).toBe(0);
 });
 it.each([401,403,409])('retains current authority%s semantics without old-version retry',async(status)=>{
  vi.useFakeTimers();const denied=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({message:'PRIVATE_SQL'},{status})));setup(denied);load();await flush();expect(screen.getByRole('alert')).toBeTruthy();expect(document.body.textContent).not.toContain('PRIVATE_SQL');expect(screen.queryByRole('button',{name:/불러오기/})).toBeNull();if(status===409)expect(denied).not.toHaveBeenCalled();else expect(denied).toHaveBeenCalledExactlyOnceWith(status);expect(vi.getTimerCount()).toBe(0);
 });
});
