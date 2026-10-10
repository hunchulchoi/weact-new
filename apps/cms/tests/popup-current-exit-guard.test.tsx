import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {PopupWorkspace} from '../src/components/PopupWorkspace';
import {popupPage,popupRecord} from './popup-fixtures';
const page=popupPage(),record=popupRecord();
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
function queuedGuard(){const add=vi.spyOn(window,'addEventListener');const view=render(<PopupWorkspace actorLabel="합성 담당자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:record.title+' 편집'}));fireEvent.change(screen.getByLabelText('안내 문구'),{target:{value:'원래 입력 유지'}});const callbacks=add.mock.calls.filter(row=>row[0]==='beforeunload').map(row=>row[1]);expect(callbacks).toHaveLength(1);const guard=callbacks[0] as (event:Event)=>void;return {...view,guard,leave:()=>{const event=new Event('beforeunload',{cancelable:true});guard(event);return event.defaultPrevented;}};}
describe('CP279 popup queued exit guard uses current draft authority',()=>{
 it.each([401,403])('does not guard a cleared private draft after authority %s',async status=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json({},{status})));const view=queuedGuard();expect(view.leave()).toBe(true);fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(screen.queryByRole('form',{name:'팝업 편집'})).toBeNull();expect(view.leave()).toBe(false);});
 it('does not guard a draft after exact reversal',()=>{const view=queuedGuard();expect(view.leave()).toBe(true);fireEvent.change(screen.getByLabelText('안내 문구'),{target:{value:record.message}});expect(view.leave()).toBe(false);});
 it('does not guard a discarded owner draft after page/actor replacement',()=>{const view=queuedGuard();view.rerender(<PopupWorkspace actorLabel="새 합성 담당자" initialPage={{...page,items:[],operations:{view:true,create:false,edit:false,stop:false}}}/>);expect(screen.queryByRole('form',{name:'팝업 편집'})).toBeNull();expect(view.leave()).toBe(false);});
 it('does not guard after its workspace unmounts',()=>{const view=queuedGuard();expect(view.leave()).toBe(true);view.unmount();expect(view.leave()).toBe(false);});
 it('still guards the current draft after an ambiguous save failure',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json({},{status:503})));const view=queuedGuard();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(view.leave()).toBe(true);expect(screen.getByLabelText('안내 문구')).toHaveProperty('value','원래 입력 유지');});
});
