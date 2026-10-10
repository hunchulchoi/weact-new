import {describe,it,expect} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {RevisionComparison} from '@/components/RevisionComparison';
import type {RevisionDetail} from '@/contracts/cms-revisions';
const version='sha256:'+'a'.repeat(64);
const current={id:'wp:12',resource:'stories.rescue',version,title:'현재 제목',html:'<p>현재 내용</p>'};
const revision:RevisionDetail={contentId:current.id,resource:current.resource,version,revisionId:25,revisionVersion:'sha256:'+'b'.repeat(64),title:'이전 제목',modifiedAt:null,status:'draft',html:'<p>이전 내용</p>',featuredMediaId:0,photoCount:0,restorable:true};
describe('authorized revision comparison UI',()=>{
 it('opens an explicit text-only comparison of the current saved and historical document',()=>{
  render(<RevisionComparison currentDocument={current} revision={revision}/>);expect(screen.queryByRole('region',{name:'현재 글과 수정 이력 비교'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));expect(screen.getByRole('region',{name:'현재 글과 수정 이력 비교'})).toBeTruthy();expect(screen.getByText('현재 저장된 글')).toBeTruthy();expect(screen.getByText('선택한 수정 이력')).toBeTruthy();expect(screen.getByText('제목이 다릅니다.')).toBeTruthy();expect(screen.getByText('본문 텍스트가 다릅니다.')).toBeTruthy();expect(screen.getByText(/사진·표 구조·서식은 비교하지 않습니다/)).toBeTruthy();expect(document.querySelectorAll('mark').length).toBeGreaterThan(0);
 });
 it('closes the panel without requests or mutation controls',()=>{
  render(<RevisionComparison currentDocument={current} revision={revision}/>);fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));fireEvent.click(screen.getByRole('button',{name:'비교 닫기'}));expect(screen.queryByRole('region',{name:'현재 글과 수정 이력 비교'})).toBeNull();expect(screen.queryByRole('button',{name:/복원|저장/})).toBeNull();
 });
 it.each([{contentId:'wp:13'},{resource:'stories.press'},{version:'sha256:'+'c'.repeat(64)}])('rejects a different owner/version without displaying current or historical private text %j',patch=>{
  render(<RevisionComparison currentDocument={current} revision={{...revision,...patch}}/>);expect(screen.queryByRole('button',{name:'현재 글과 비교'})).toBeNull();expect(document.body.textContent).not.toMatch(/현재 내용|이전 내용/);
 });
 it('discards an opened comparison synchronously when owner or same-version content changes',()=>{
  const {rerender}=render(<RevisionComparison currentDocument={current} revision={revision}/>);fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));rerender(<RevisionComparison currentDocument={{...current,html:'<p>새로운 private 내용</p>'}} revision={revision}/>);expect(screen.queryByRole('region',{name:'현재 글과 수정 이력 비교'})).toBeNull();expect(document.body.textContent).not.toMatch(/현재 내용|이전 내용|새로운 private 내용/);
 });
 it.each(['current','revision'])('fences exact %s text even if a caller mutates the same receipt object in place',target=>{
  const saved={...current},historical={...revision};const {rerender}=render(<RevisionComparison currentDocument={saved} revision={historical}/>);fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));(target==='current'?saved:historical).html='<p>different in place</p>';rerender(<RevisionComparison currentDocument={saved} revision={historical}/>);expect(screen.queryByRole('region',{name:'현재 글과 수정 이력 비교'})).toBeNull();
 });
 it('escapes all extracted text, does not render private image attributes or executable HTML',()=>{
  const html='<p>&lt;script&gt;literal&lt;/script&gt;</p><img src="https://evil/"/><iframe>secret</iframe>';render(<RevisionComparison currentDocument={{...current,html}} revision={revision}/>);fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));expect(document.querySelectorAll('img,script,iframe,a')).toHaveLength(0);expect(document.body.textContent).toContain('<script>literal</script>');
 });
 it('shows an explicit truncation notice for bounded display without hiding the comparison limit',()=>{
  render(<RevisionComparison currentDocument={{...current,html:'<p>줄</p>'.repeat(501)}} revision={revision}/>);fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));expect(screen.getByRole('status').textContent).toMatch(/500줄|128KiB/);
 });
 it('fails safely on unsupported bounds without rendering or truncating the original HTML silently',()=>{
  render(<RevisionComparison currentDocument={{...current,html:'x'.repeat(2*1024*1024+1)}} revision={revision}/>);fireEvent.click(screen.getByRole('button',{name:'현재 글과 비교'}));expect(screen.getByRole('alert').textContent).toBe('이 문서는 비교 화면으로 표시할 수 없습니다. 원문과 수정 이력은 그대로 유지됩니다.');expect(screen.queryByRole('region',{name:'현재 글과 수정 이력 비교'})).toBeNull();
 });
});
