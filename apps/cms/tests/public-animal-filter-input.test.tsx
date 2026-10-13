import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,act,cleanup} from '@testing-library/react';
const h=vi.hoisted(()=>({replace:vi.fn()}));
vi.mock('next/navigation',()=>({useRouter:()=>({replace:h.replace})}));
import {CmsLiveFilters} from '@/components/CmsLiveFilters';
function setup(){vi.useFakeTimers();h.replace.mockReset();render(<CmsLiveFilters action="/public/animals" hidden={{tab:'available',page:'4'}} fields={[{name:'min_age',label:'최소 나이',value:'',type:'number',min:0,max:65535,step:1},{name:'max_age',label:'최대 나이',value:'',type:'number',min:0,max:65535,step:1},{name:'min_weight',label:'최소 체중',value:'',type:'number',min:0,max:999.999,step:0.001}]}/>);}
afterEach(()=>{cleanup();vi.useRealTimers()});
describe('public animal numeric filter input',()=>{
 it.each([['001','1'],['1e2','100']])('canonicalizes %s before server navigation and resets the page',async(value,expected)=>{setup();fireEvent.change(screen.getByRole('spinbutton',{name:'최소 나이'}),{target:{value}});await act(()=>vi.advanceTimersByTimeAsync(350));expect(h.replace).toHaveBeenCalledExactlyOnceWith('/public/animals?tab=available&min_age='+expected,{scroll:false});});
 it('keeps invalid age and weight bounds out of the URL',async()=>{setup();fireEvent.change(screen.getByRole('spinbutton',{name:'최소 체중'}),{target:{value:'1000'}});await act(()=>vi.advanceTimersByTimeAsync(350));expect(h.replace).not.toHaveBeenCalled();});
 it('blocks reversed ranges and resumes querying after correction',async()=>{setup();fireEvent.change(screen.getByRole('spinbutton',{name:'최소 나이'}),{target:{value:'10'}});fireEvent.change(screen.getByRole('spinbutton',{name:'최대 나이'}),{target:{value:'1'}});await act(()=>vi.advanceTimersByTimeAsync(350));expect(h.replace).not.toHaveBeenCalled();fireEvent.change(screen.getByRole('spinbutton',{name:'최대 나이'}),{target:{value:'12'}});await act(()=>vi.advanceTimersByTimeAsync(350));expect(h.replace).toHaveBeenCalledExactlyOnceWith('/public/animals?tab=available&min_age=10&max_age=12',{scroll:false});});
});
