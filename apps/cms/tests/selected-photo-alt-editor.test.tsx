import {beforeAll,expect,it,vi} from 'vitest';
import {fireEvent,render,screen} from '@testing-library/react';
import {BlogEditor} from '@/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
const identity={resource:'stories.rescue',id:'wp:10',attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};
const asset:CmsMediaLibraryItem={id:3,alt:'구조 동물',caption:'치료 소식',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'원래 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const r={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>r;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
it('keeps ALT typing local, supports cancel and saves only the applied value with exact photo identity',async()=>{
 const save=vi.fn(async(_input:EditorSaveInput)=>{throw new Error();});render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'alt',asset}}/>);
 const field=await screen.findByLabelText('사진 대체 텍스트');fireEvent.change(field,{target:{value:'초안'}});
 expect(document.querySelector('.ProseMirror img')?.getAttribute('alt')).toBe('구조 동물');
 fireEvent.click(screen.getByRole('button',{name:'대체 텍스트 편집 취소'}));expect(field).toHaveProperty('value','구조 동물');
 fireEvent.change(field,{target:{value:'치료 중인 구조 동물'}});fireEvent.click(screen.getByRole('button',{name:'대체 텍스트 적용'}));fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));
 await screen.findByText(/처리하지 못했습니다/);const dom=new DOMParser().parseFromString(save.mock.calls[0][0].html,'text/html'),figure=dom.querySelector('figure')!;
 expect(figure.querySelector('img')?.getAttribute('alt')).toBe('치료 중인 구조 동물');expect(figure.getAttribute('data-uuid')).toBe(identity.uuid);expect(figure.getAttribute('data-attachment')).toBe('3');expect(figure.querySelector('figcaption')?.textContent).toBe('치료 소식');
});
it('does not apply a pending ALT draft after editing permission is revoked',async()=>{
 const view=render(<BlogEditor initialDocument={doc} photoToInsert={{token:'alt',asset}}/>);const field=await screen.findByLabelText('사진 대체 텍스트');fireEvent.change(field,{target:{value:'권한 철회 전 초안'}});const button=screen.getByRole('button',{name:'대체 텍스트 적용'});
 view.rerender(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);fireEvent.click(button);expect(document.body.textContent).not.toContain('권한 철회 전 초안');expect(document.querySelector('.ProseMirror')).toBeNull();
});
