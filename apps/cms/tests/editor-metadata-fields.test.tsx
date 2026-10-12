import {expect,it,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {BlogEditor,sanitizeLegacy} from '@/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
import {legacyEditorImageUrl} from '@/lib/legacy-editor-image';
const doc:EditorDocument={id:'legacy:7f2c1dd0-ee14-4f91-86b9-e403868d0579',publicId:'7f2c1dd0-ee14-4f91-86b9-e403868d0579',source:'domain',sourceId:192,resource:'stories.rescue',title:'원문 제목',summary:'원문 요약',status:'publish',category:'rescue',author:null,createdAt:null,modifiedAt:'2026-10-09T00:00:00Z',publishedAt:'2026-10-08T00:00:00Z',publicUrl:null,legacySourceUrl:'https://weactkorea.org/base/board/act_read.php?com_board_idx=192&com_board_id=16',legacyMediaReferences:[{}],version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},editingScope:'save-only',html:'<p>본문</p>'};
it('shows metadata separately and sends edited title and summary through the same versioned save',async()=>{
 const save=vi.fn(async(input:EditorSaveInput)=>({...doc,title:input.title,summary:input.summary,html:input.html,version:'sha256:'+'b'.repeat(64)}));const view=render(<BlogEditor initialDocument={doc} onSave={save}/>);
 expect(screen.getByRole('region',{name:'기본 정보'}).closest('.be-sticky')).toBeNull();expect(screen.getByLabelText('요약')).toHaveProperty('value','원문 요약');expect(screen.getByLabelText('원문 주소')).toHaveProperty('readOnly',true);expect(screen.getByLabelText('게시일')).toHaveProperty('readOnly',true);expect(screen.getByLabelText('사진 수')).toHaveProperty('value','1장');
 fireEvent.change(screen.getByLabelText('제목'),{target:{value:'수정 제목'}});fireEvent.change(screen.getByLabelText('요약'),{target:{value:'수정한 요약'}});await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'저장'}));await waitFor(()=>expect(save).toHaveBeenCalledOnce());expect(save.mock.calls[0][0]).toMatchObject({title:'수정 제목',summary:'수정한 요약',html:'<p>본문</p>',version:doc.version,intent:'save'});
 await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('저장했습니다'));view.unmount();render(<BlogEditor initialDocument={await save.mock.results[0].value}/>);expect(screen.getByLabelText('요약')).toHaveProperty('value','수정한 요약');
});
it('shows existing metadata in read-only documents and displays only owner-bound imported images',()=>{
 const src=legacyEditorImageUrl({id:doc.id,resource:doc.resource},0),html=`<img src="${src.replaceAll('&','&amp;')}" alt="사진"><p>본문</p>`;
 const view=render(<BlogEditor initialDocument={{...doc,html,compatibility:{editable:false,warnings:['원문 보존']}}}/>);expect(screen.getByLabelText('제목')).toHaveProperty('readOnly',true);expect(screen.getByLabelText('요약')).toHaveProperty('readOnly',true);expect(view.container.querySelector('.be-legacy img')?.getAttribute('src')).toBe(src);
 expect(sanitizeLegacy(html,{resource:'stories.press',id:doc.id})).not.toContain('src=');
});
