import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {SelectedPhotoReplacement} from '../src/components/SelectedPhotoReplacement';
const owner={resource:'stories.rescue',id:'wp:10'};
const identity={...owner,attachment:3,uuid:'01234567-89ab-cdef-0123-456789abcdef',version:1,sha:'a'.repeat(64)};
const item={id:3,alt:'원래 ALT',caption:'원래 설명',width:4,height:4,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
const library={...owner,page:1,perPage:20,total:1,hasMore:false,items:[item]};
const trigger=()=>screen.getByRole('button',{name:'선택한 사진 교체'});
const region=()=>screen.getByRole('region',{name:'선택한 사진 교체'});
const close=()=>screen.getByRole('button',{name:'사진 교체 닫기'});
async function open(){await userEvent.click(trigger());}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('CP217 selected-photo replacement keyboard exit',()=>{
 it('closes with Escape and restores focus without replacing any photo',async()=>{
  const replace=vi.fn(()=>true),fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<SelectedPhotoReplacement {...owner} enabled onReplace={replace}/>);await open();close().focus();await userEvent.keyboard('[Escape]');expect(screen.queryByRole('region',{name:'선택한 사진 교체'})).toBeNull();expect(trigger().getAttribute('aria-expanded')).toBe('false');expect(document.activeElement).toBe(trigger());expect(replace).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
 it('restores focus after activating the explicit close button with Enter',async()=>{
  render(<SelectedPhotoReplacement {...owner} enabled onReplace={()=>true}/>);await open();close().focus();await userEvent.keyboard('[Enter]');expect(screen.queryByRole('region',{name:'선택한 사진 교체'})).toBeNull();expect(document.activeElement).toBe(trigger());
 });
 it('aborts pending library on Escape and ignores a late response before a fresh reopening',async()=>{
  let resolve!:(response:Response)=>void;const fetcher=vi.fn().mockImplementationOnce(()=>new Promise<Response>(done=>{resolve=done;})).mockResolvedValueOnce(Response.json(library)),replace=vi.fn(()=>true);vi.stubGlobal('fetch',fetcher);render(<SelectedPhotoReplacement {...owner} enabled onReplace={replace}/>);await open();await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));const signal=fetcher.mock.calls[0][1].signal as AbortSignal;await userEvent.keyboard('[Escape]');expect(signal.aborted).toBe(true);expect(document.activeElement).toBe(trigger());await act(async()=>resolve(Response.json(library)));expect(screen.queryByRole('button',{name:'이 사진으로 교체'})).toBeNull();expect(replace).not.toHaveBeenCalled();await open();await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));expect(await screen.findByText('원래 설명')).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(2);expect(replace).not.toHaveBeenCalled();
 });
 it('does not consume an IME Escape or 229 compatibility key event',async()=>{
  render(<SelectedPhotoReplacement {...owner} enabled onReplace={()=>true}/>);await open();for(const options of [{key:'Escape',isComposing:true},{key:'Escape',keyCode:229}]){const event=new KeyboardEvent('keydown',{...options,bubbles:true,cancelable:true});fireEvent(region(),event);expect(region()).toBeTruthy();expect(event.defaultPrevented).toBe(false);}close().focus();await userEvent.keyboard('[Escape]');expect(screen.queryByRole('region',{name:'선택한 사진 교체'})).toBeNull();
 });
 it('does not act inside inert UI or take over a previously handled Escape',async()=>{
  render(<SelectedPhotoReplacement {...owner} enabled onReplace={()=>true}/>);await open();region().setAttribute('inert','');const inert=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});fireEvent(region(),inert);expect(region()).toBeTruthy();expect(inert.defaultPrevented).toBe(false);region().removeAttribute('inert');const handled=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});handled.preventDefault();fireEvent(region(),handled);expect(region()).toBeTruthy();
 });
 it('handles an ordinary Escape locally instead of also closing an ancestor interface',async()=>{
  const ancestor=vi.fn();render(<div onKeyDown={ancestor}><SelectedPhotoReplacement {...owner} enabled onReplace={()=>true}/></div>);await open();const event=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});fireEvent(close(),event);expect(event.defaultPrevented).toBe(true);expect(ancestor).not.toHaveBeenCalled();expect(document.activeElement).toBe(trigger());
 });
 it('clears a prior safe replacement error on keyboard close without changing original asset values',async()=>{
  const replace=vi.fn(()=>false);vi.stubGlobal('fetch',vi.fn(async()=>Response.json(library)));render(<SelectedPhotoReplacement {...owner} enabled onReplace={replace}/>);await open();await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));await userEvent.click(await screen.findByRole('button',{name:'이 사진으로 교체'}));expect(replace).toHaveBeenCalledWith(item);expect(screen.getByRole('alert')).toBeTruthy();await userEvent.keyboard('[Escape]');await open();expect(screen.queryByRole('alert')).toBeNull();expect(screen.queryByRole('img')).toBeNull();expect(replace).toHaveBeenCalledTimes(1);
 });
 it('does not steal focus when permission revocation closes the panel',async()=>{
  const replace=vi.fn(()=>true),props={...owner,onReplace:replace},view=render(<><input aria-label="다른 입력"/><SelectedPhotoReplacement {...props} enabled/></>);await open();const input=screen.getByRole('textbox',{name:'다른 입력'});input.focus();view.rerender(<><input aria-label="다른 입력"/><SelectedPhotoReplacement {...props} enabled={false}/></>);expect(screen.queryByRole('region',{name:'선택한 사진 교체'})).toBeNull();expect(trigger()).toHaveProperty('disabled',true);expect(document.activeElement).toBe(input);expect(replace).not.toHaveBeenCalled();
 });
});
