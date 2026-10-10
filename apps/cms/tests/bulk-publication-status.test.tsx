import {expect,it,vi} from 'vitest';
import {fireEvent,render,screen} from '@testing-library/react';
import {BulkPublicationStatus} from '../src/components/BulkPublicationStatus';
const target={id:'wp:1',version:'sha256:'+'a'.repeat(64),title:'<script>개별 글</script>',status:'draft' as const};
it('shows explicit per-row outcomes and never renders a title as HTML',()=>{
 render(<BulkPublicationStatus intent="publish" busy={false} snapshot={{halted:false,rows:[{target,state:'succeeded'},{target:{...target,id:'wp:2'},state:'uncertain'}]}} onRetry={vi.fn()} onDismiss={vi.fn()}/>);
 expect(screen.getByText('완료 1 / 전체 2')).toBeTruthy();expect(screen.getByText('결과 확인 필요')).toBeTruthy();expect(document.querySelector('script')).toBeNull();expect(screen.getAllByText(target.title)).toHaveLength(2);
});
it('offers an explicit replay only for uncertain results',()=>{
 const retry=vi.fn();render(<BulkPublicationStatus intent="private" busy={false} snapshot={{halted:false,rows:[{target,state:'failed',errorCode:'CONFLICT'},{target:{...target,id:'wp:2'},state:'uncertain'}]}} onRetry={retry} onDismiss={vi.fn()}/>);
 expect(screen.getAllByRole('button',{name:'같은 요청 다시 확인'})).toHaveLength(1);fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 확인'}));expect(retry).toHaveBeenCalledWith('wp:2');expect(screen.getByText(/새 목록에서 다시 선택/)).toBeTruthy();
});
it('blocks retry and dismiss while a request is running',()=>{
 const retry=vi.fn(),dismiss=vi.fn();render(<BulkPublicationStatus intent="publish" busy snapshot={{halted:false,rows:[{target,state:'uncertain'}]}} onRetry={retry} onDismiss={dismiss}/>);
 fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 확인'}));fireEvent.click(screen.getByRole('button',{name:'결과 닫기'}));expect(retry).not.toHaveBeenCalled();expect(dismiss).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'같은 요청 다시 확인'})).toHaveProperty('disabled',true);
});
it('does not offer a retry after authority stopped the batch',()=>{
 render(<BulkPublicationStatus intent="publish" busy={false} snapshot={{halted:true,rows:[{target,state:'uncertain'}]}} onRetry={vi.fn()} onDismiss={vi.fn()}/>);expect(screen.queryByRole('button',{name:'같은 요청 다시 확인'})).toBeNull();expect(screen.getByText(/남은 글은 처리하지 않았습니다/)).toBeTruthy();
});
