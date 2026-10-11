import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
import type {CmsResource,ContentPage,EditorDocument} from '../src/contracts/cms';
vi.mock('../src/components/document-media',()=>({DocumentMedia:()=>null}));
vi.mock('../src/components/PendingMediaUploads',()=>({PendingMediaUploads:()=>null}));
vi.mock('../src/components/blog-editor',()=>({BlogEditor:({initialDocument}:{initialDocument:EditorDocument})=><div aria-label="편집 중인 글">{initialDocument.title}</div>}));

const id='legacy:01234567-89ab-4cde-8abc-0123456789ab',resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'활동',publicUrl:null,operations:{view:true,create:false,edit:true,delete:false}};
const version='sha256:'+'a'.repeat(64),snapshotVersion='sha256:'+'b'.repeat(64);
const detail:EditorDocument={id,source:'domain',sourceId:81,publicId:id.slice(7),resource:resource.id,title:'구조 기록',status:'publish',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:'https://weact-new.devfor.link/?content='+id.slice(7),version,operations:resource.operations,compatibility:{editable:true,warnings:[]},html:'<p>본문</p>',editingScope:'save-only',legacyDraftSaved:true,lifecycle:{publish:true,unpublish:false}};
const listItem={...detail,html:undefined,compatibility:undefined,editingScope:undefined,legacyDraftSaved:undefined,lifecycle:undefined};
const page:ContentPage={items:[listItem],total:1,page:1,perPage:20,hasMore:false};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it('offers publish only for an authorized saved legacy draft and refreshes it after publication',async()=>{
 vi.spyOn(window,'confirm').mockReturnValue(true);let published=false;
 const fetcher=vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.startsWith('/api/cms/items?'))return Response.json(page);
  if(path.startsWith('/api/cms/detail?'))return Response.json(published?{...detail,lifecycle:{publish:false,unpublish:false}}:detail);
  if(path===`/api/cms/legacy-drafts/${id.slice(7)}/publish`){published=true;return Response.json({contentId:id.slice(7),version:snapshotVersion,status:'published'});}
  return Response.json({error:{code:'NOT_FOUND'}},{status:404});
 });
 vi.stubGlobal('fetch',fetcher);
 render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={null} initialDocument={detail}/>);
 await screen.findByText('구조 기록');
 await screen.findByRole('button',{name:'게시'});fireEvent.click(screen.getByRole('button',{name:'게시'}));
 await screen.findByText('글을 공개했습니다.');
 expect(fetcher).toHaveBeenCalledWith(`/api/cms/legacy-drafts/${id.slice(7)}/publish`,expect.objectContaining({method:'POST',body:JSON.stringify({resource:resource.id,version})}));
 await waitFor(()=>expect(screen.queryByRole('button',{name:'게시'})).toBeNull());
});

it('does not offer publish for an unsaved source or without a publish grant',async()=>{
 const fetcher=vi.fn(async(path:string)=>path.startsWith('/api/cms/items?')?Response.json(page):Response.json({...detail,legacyDraftSaved:false,lifecycle:{publish:false,unpublish:false}}));vi.stubGlobal('fetch',fetcher);
 render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={null} initialDocument={{...detail,legacyDraftSaved:false,lifecycle:{publish:false,unpublish:false}}}/>);
 await screen.findByLabelText('편집 중인 글');
 expect(screen.queryByRole('button',{name:'게시'})).toBeNull();
});
