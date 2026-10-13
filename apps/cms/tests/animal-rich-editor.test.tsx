import {describe,it,expect,vi} from 'vitest';
import {render,screen,waitFor,fireEvent,act} from '@testing-library/react';
import type {Editor} from '@tiptap/core';
import {OwnedAnimalEditor} from '@/components/OwnedAnimalWorkspace';
import {ownedAnimalInput,ownedAnimalRecord} from '@/server/owned-animal-input';
const id='e1421946-9047-4c01-b648-994433365967';
const row={id,version:2,name:'나무',species:'dog' as const,description:'구조 기록\n보호 중',bodyHtml:'<p><strong>구조 기록</strong></p><p>보호 중</p>',publication:'draft' as const,updatedAt:'2026-10-11T00:00:00Z'};
describe('animal formatted records',()=>{
 it('restores formatting and paragraphs, saves edits, and keeps photos outside the body editor',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{code:'CONFLICT'}},{status:409})));
  render(<OwnedAnimalEditor record={row} canEdit/>);
  await waitFor(()=>expect(document.querySelector('.ProseMirror strong')?.textContent).toBe('구조 기록'));
  expect(document.querySelectorAll('.ProseMirror p')).toHaveLength(2);
  expect(screen.queryByRole('button',{name:'사진'})).toBeNull();expect(document.querySelector('.popup-rich-editor input[type=file]')).toBeNull();expect(screen.getByLabelText('개체 사진 추가')).toBeTruthy();expect(screen.queryByText('텍스트 직접 입력')).toBeNull();
  const editor=(document.querySelector('.ProseMirror') as HTMLElement&{editor:Editor}).editor;
  await act(async()=>{editor.commands.setContent('<p><em>수정한 기록</em></p><p>둘째 줄</p>');});
  fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));
  await screen.findByRole('alert');
  expect(JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body)).toMatchObject({id,version:2,description:'수정한 기록\n둘째 줄',bodyHtml:'<p><em>수정한 기록</em></p><p>둘째 줄</p>'});
 });
 it('sanitizes rich records at the server boundary, removing image and executable markup',()=>{
  const input=ownedAnimalInput({id,version:2,name:row.name,species:row.species,mutationId:id,bodyHtml:'<p onclick="bad()"><strong>기록</strong><br>둘째 줄<img src="/photo"><script>bad()</script></p>',description:'기록\n둘째 줄'});
  expect(input.bodyHtml).toBe('<p><strong>기록</strong><br />둘째 줄</p>');
  expect(ownedAnimalRecord({...row,bodyHtml:input.bodyHtml}).bodyHtml).toBe(input.bodyHtml);
 });
});
