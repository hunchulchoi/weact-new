import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {DraftCreateForm} from '../src/components/DraftCreateForm';
import {EditorRequestError} from '../src/lib/editor/request-error';
const base={resource:'stories.rescue' as const,category:'rescue' as const,onCancel:vi.fn()};
afterEach(()=>vi.restoreAllMocks());
function title(value:string){fireEvent.change(screen.getByLabelText('새 글 제목'),{target:{value}});}
function submit(){fireEvent.click(screen.getByRole('button',{name:'초안 만들기'}));}
it('sends only canonical four fields and retains the same UUID through ambiguous retry',async()=>{
 const onCreate=vi.fn().mockRejectedValueOnce(new Error('private secret')).mockResolvedValue(undefined);
 render(<DraftCreateForm {...base} onCreate={onCreate}/>);title('  구조 이야기  ');submit();await screen.findByRole('alert');
 expect(screen.getByLabelText('새 글 제목')).toHaveProperty('value','  구조 이야기  ');expect(screen.queryByText(/private secret/)).toBeNull();submit();await waitFor(()=>expect(onCreate).toHaveBeenCalledTimes(2));
 const input=onCreate.mock.calls[0]![0];expect(Object.keys(input).sort()).toEqual(['category','mutationId','resource','title']);expect(input.title).toBe('구조 이야기');expect(input.mutationId).toMatch(/^[a-f0-9-]{36}$/);expect(onCreate.mock.calls[1]![0]).toEqual(input);expect(onCreate.mock.calls[0]![1]).toBeInstanceOf(AbortSignal);
});
it('uses a new UUID when canonical title changes',async()=>{const onCreate=vi.fn().mockRejectedValue(new EditorRequestError('SOURCE_UNAVAILABLE'));render(<DraftCreateForm {...base} onCreate={onCreate}/>);title('첫 제목');submit();await screen.findByRole('alert');title('둘째 제목');submit();await waitFor(()=>expect(onCreate).toHaveBeenCalledTimes(2));expect(onCreate.mock.calls[0]![0].mutationId).not.toBe(onCreate.mock.calls[1]![0].mutationId);});
it('blocks duplicate submission, exposes busy status, and aborts on unmount',async()=>{const onCreate=vi.fn((_input:unknown,_signal:AbortSignal)=>new Promise<void>(()=>{}));const view=render(<DraftCreateForm {...base} onCreate={onCreate}/>);title('구조');submit();fireEvent.submit(screen.getByRole('form',{name:'새 글 초안 만들기'}));expect(onCreate).toHaveBeenCalledTimes(1);expect(screen.getByRole('button',{name:'초안 만드는 중…'})).toHaveProperty('disabled',true);expect(screen.getByRole('status').textContent).toContain('생성 중');const signal=onCreate.mock.calls[0]![1];view.unmount();expect(signal.aborted).toBe(true);});
it.each(['   ','a'.repeat(301),'bad\ntext','bad\ttext','<b>제목</b>','[gallery]','\ud800'])('rejects invalid title %# before request',async(value)=>{const onCreate=vi.fn();render(<DraftCreateForm {...base} onCreate={onCreate}/>);title(value);submit();await screen.findByRole('alert');expect(onCreate).not.toHaveBeenCalled();});
it('allows 300 unicode codepoints and marks title input dirty',async()=>{const onCreate=vi.fn().mockResolvedValue(undefined),onDirtyChange=vi.fn();render(<DraftCreateForm {...base} onCreate={onCreate} onDirtyChange={onDirtyChange}/>);title('🐕'.repeat(300));submit();await waitFor(()=>expect(onCreate).toHaveBeenCalledOnce());expect(onDirtyChange).toHaveBeenLastCalledWith(true);});
it('retains forbidden error and title, and cancel is explicit',async()=>{const onCreate=vi.fn().mockRejectedValue(new EditorRequestError('FORBIDDEN')),onCancel=vi.fn();render(<DraftCreateForm {...base} onCreate={onCreate} onCancel={onCancel}/>);title('보존할 제목');submit();await screen.findByText('초안을 만들 권한이 없습니다.');fireEvent.click(screen.getByRole('button',{name:'목록으로'}));expect(onCancel).toHaveBeenCalledOnce();expect(screen.getByLabelText('새 글 제목')).toHaveProperty('value','보존할 제목');});
