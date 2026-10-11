import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen} from '@testing-library/react';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
import type {BlogEditorProps,CmsResource,ContentPage,EditorDocument} from '../src/contracts/cms';

vi.mock('../src/components/blog-editor',()=>({BlogEditor:(props:BlogEditorProps)=><section aria-label="본문 편집"><p>{props.initialDocument.title}</p><button disabled={!props.onSave}>편집 저장 연결</button></section>}));
vi.mock('../src/components/document-media',()=>({DocumentMedia:()=>null}));
vi.mock('../src/components/PendingMediaUploads',()=>({PendingMediaUploads:()=>null}));
const operations={view:true,create:true,edit:true,delete:false};
const base:CmsResource={id:'stories.rescue',label:'구조 소식',group:'소식',type:'stories',placement:'활동',publicUrl:null,operations};
const document:EditorDocument={id:'wp:123',source:'wordpress',sourceId:123,publicId:'c1421946-9047-4c01-b648-994433365967',resource:base.id,title:'소유 초안',status:'draft',category:'rescue',author:'시험 계정',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,html:'<p>본문</p>',compatibility:{editable:true,warnings:[]},lifecycle:{publish:false,unpublish:false}};
const page:ContentPage={items:[document],total:1,page:1,perPage:20,hasMore:false};
function setup(bulkPublication?:boolean){
 const resource={...base,...(bulkPublication===undefined?{}:{bulkPublication})};
 return render(<AuthenticatedWorkspace actorLabel="시험 계정" resources={[resource]} initialResourceId={resource.id} initialPage={page}/>);
}
beforeEach(()=>{window.history.replaceState({},'','/admin');vi.stubGlobal('fetch',vi.fn(async(input:string)=>Response.json(input.includes('detail?')?document:input.includes('revisions?')?{id:document.id,version:document.version,items:[],canRestore:false}:page)));});
afterEach(()=>vi.unstubAllGlobals());

it('hides all bulk controls for the draft pilot without hiding edit or create',()=>{
 setup(false);
 expect(screen.queryByRole('region',{name:'현재 페이지 일괄 공개 설정'})).toBeNull();
 expect(screen.queryByRole('button',{name:'선택한 글 공개'})).toBeNull();
 expect(screen.queryByRole('button',{name:'선택한 글 숨김'})).toBeNull();
 expect(screen.queryByRole('checkbox',{name:'현재 페이지 모두 선택'})).toBeNull();
 expect(screen.getByRole('button',{name:'수정'}).hasAttribute('disabled')).toBe(false);
 expect(screen.getByRole('button',{name:'새 글 작성'}).hasAttribute('disabled')).toBe(false);
 expect(fetch).not.toHaveBeenCalled();
});
it.each([undefined,true])('preserves existing bulk controls when the capability is %s',value=>{
 setup(value);
 expect(screen.getByRole('region',{name:'현재 페이지 일괄 공개 설정'})).toBeTruthy();
 expect(screen.getByRole('checkbox',{name:'현재 페이지 모두 선택'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'선택한 글 공개'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'선택한 글 숨김'})).toBeTruthy();
});
it('still opens the current editable draft when bulk publication is unavailable',async()=>{
 setup(false);fireEvent.click(screen.getByRole('button',{name:'수정'}));
 expect(await screen.findByRole('region',{name:'본문 편집'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'편집 저장 연결'}).hasAttribute('disabled')).toBe(false);
 expect(vi.mocked(fetch).mock.calls.every(([,init])=>!init?.method||init.method==='GET')).toBe(true);
});
it('still opens draft creation without sending a write request',()=>{
 setup(false);fireEvent.click(screen.getByRole('button',{name:'새 글 작성'}));
 expect(screen.getByRole('textbox',{name:'새 글 제목'})).toBeTruthy();
 expect(fetch).not.toHaveBeenCalled();
});
