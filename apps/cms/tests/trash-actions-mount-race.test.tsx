import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {StrictMode,useLayoutEffect,useRef,useState} from 'react';
import {TrashActions} from '@/components/TrashActions';
import type {EditorDocument} from '@/contracts/cms';
import type {EditorTrashInput} from '@/contracts/cms-trash';

const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'휴지통 제목',status:'trash',html:'',featuredPhoto:null,category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:false,delete:true},compatibility:{editable:false,warnings:[]},trash:{trash:false,untrash:true}};
function deferred(){let finish!:(value:unknown)=>void;return {body:new Promise<unknown>(resolve=>{finish=resolve;}),finish};}
function LayoutClick({onAction}:{onAction:(operation:'trash'|'untrash',input:EditorTrashInput,signal:AbortSignal)=>Promise<void>}){
  const host=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{host.current?.querySelector('button')?.click();},[]);
  return <div ref={host}><TrashActions document={doc} blocked={false} dirty={false} onAction={onAction}/></div>;
}
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe('trash action owner lifecycle before first interaction',()=>{
  it('does not cancel a new mount action after an early layout click while response JSON is pending',async()=>{
    vi.spyOn(window,'confirm').mockReturnValue(true);const pending=deferred();
    const response=new Response('{}');vi.spyOn(response,'json').mockImplementation(()=>pending.body);
    const action=vi.fn(async(_operation:'trash'|'untrash',_input:EditorTrashInput,signal:AbortSignal)=>{const value=await response.json();if(!signal.aborted)completed.push(value);});const completed:unknown[]=[];
    render(<LayoutClick onAction={action}/>);
    expect(action).toHaveBeenCalledTimes(1);expect(action.mock.calls[0]![2].aborted).toBe(false);
    expect(screen.getByRole('region',{name:'휴지통 글'}).getAttribute('aria-busy')).toBe('true');
    await act(async()=>pending.finish({status:'draft'}));expect(completed).toEqual([{status:'draft'}]);expect(screen.getByRole('button',{name:'되돌리기'})).toHaveProperty('disabled',false);
  });
  it('keeps the actual workspace-like trash-to-new-action transition through deferred body parsing',async()=>{
    vi.spyOn(window,'confirm').mockReturnValue(true);const pending=deferred(),signals:AbortSignal[]=[];
    const draft={...doc,status:'draft' as const,html:'<p>복원 본문</p>',version:'sha256:'+'b'.repeat(64),operations:{...doc.operations,edit:true},compatibility:{editable:true,warnings:[]},trash:{trash:true,untrash:false}};
    function Transition(){
      const [current,setCurrent]=useState<EditorDocument>(draft),host=useRef<HTMLDivElement>(null),[notice,setNotice]=useState('');
      useLayoutEffect(()=>{if(current.status==='trash')host.current?.querySelector('button')?.click();},[current.status]);
      return <div ref={host}><TrashActions key={current.version} document={current} blocked={false} dirty={false} onAction={async(operation,_input,signal)=>{
        signals.push(signal);
        const value=operation==='trash'?doc:await pending.body;
        if(signal.aborted)return;
        setCurrent(value as EditorDocument);setNotice(operation==='trash'?'휴지통으로 이동했습니다.':'초안으로 되돌렸습니다.');
      }}/><p role="status">{notice}</p></div>;
    }
    render(<Transition/>);fireEvent.click(screen.getByRole('button',{name:'휴지통으로 이동'}));await act(async()=>{});
    expect(signals).toHaveLength(2);expect(signals[1]!.aborted).toBe(false);
    await act(async()=>pending.finish(draft));expect(screen.getByText('초안으로 되돌렸습니다.')).toBeTruthy();expect(screen.getByRole('button',{name:'휴지통으로 이동'})).toHaveProperty('disabled',false);
  });
  it('still aborts an old owner read and ignores its late failure, allowing the new owner action',async()=>{
    vi.spyOn(window,'confirm').mockReturnValue(true);let fail!:(error:Error)=>void;
    const action=vi.fn((_operation:'trash'|'untrash',_input:EditorTrashInput,_signal:AbortSignal)=>new Promise<void>((_resolve,reject)=>{fail=reject;}));
    const view=render(<TrashActions document={doc} blocked={false} dirty={false} onAction={action}/>);fireEvent.click(screen.getByRole('button',{name:'되돌리기'}));const first=action.mock.calls[0]![2];
    view.rerender(<TrashActions document={{...doc,id:'wp:11',sourceId:11,title:'새 제목'}} blocked={false} dirty={false} onAction={action}/>);expect(first.aborted).toBe(true);
    await act(async()=>fail(new Error('old private error')));expect(screen.queryByRole('alert')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'되돌리기'}));expect(action).toHaveBeenCalledTimes(2);expect(action.mock.calls[1]![1].id).toBe('wp:11');
  });
  it('supports StrictMode cleanup/setup with one current user request and unmount abort',()=>{
    vi.spyOn(window,'confirm').mockReturnValue(true);const action=vi.fn((_operation:'trash'|'untrash',_input:EditorTrashInput,_signal:AbortSignal)=>new Promise<void>(()=>{}));
    const view=render(<StrictMode><TrashActions document={doc} blocked={false} dirty={false} onAction={action}/></StrictMode>);fireEvent.click(screen.getByRole('button',{name:'되돌리기'}));fireEvent.click(screen.getByRole('button',{name:'되돌리는 중…'}));expect(action).toHaveBeenCalledTimes(1);expect(action.mock.calls[0]![2].aborted).toBe(false);view.unmount();expect(action.mock.calls[0]![2].aborted).toBe(true);
  });
});
