import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
import type {CmsResource,EditorDocument} from '../src/contracts/cms';
const operations={view:true,create:false,edit:true,delete:false};
const resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'활동 소식',publicUrl:null,operations};
const doc:EditorDocument={id:'wp:10',resource:resource.id,source:'wordpress',sourceId:10,publicId:null,title:'초안',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
function asset(id:number){const base={resource:resource.id,id:doc.id,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'사진 '+id,caption:'설명 '+id,width:640,height:480,thumbnail:{...base,variant:'card_320'},image:{...base,variant:'detail_960'}};}
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it('saves a pending gallery and featured identity, acknowledges both upload rows, and sends explicit featured clear',async()=>{
 let next=3;const saves:Array<Record<string,unknown>>=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.includes('/media-upload?')) {const q=new URL(path,'https://cms.example.test').searchParams;return Response.json({resource:resource.id,id:doc.id,mutationId:q.get('mutationId'),expiresAt:Date.now()+900000,pending:true,asset:asset(next++)});}
  if(path.endsWith('/save')) {const body=JSON.parse(init!.body as string);saves.push(body);return Response.json({...doc,html:body.html,featuredPhoto:body.featuredMedia?asset(3):null,version:'sha256:'+'c'.repeat(64)});}
  if(path.includes('/media-library?'))return Response.json({resource:resource.id,id:doc.id,items:[],page:1,perPage:20,total:0,hasMore:false});
  return Response.json(doc);
 }));
 render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={{items:[doc],total:1,page:1,perPage:20,hasMore:false}}/>);
 fireEvent.click(screen.getByRole('button',{name:'수정'}));await screen.findByLabelText('사진 파일 선택');
 await userEvent.upload(screen.getByLabelText('사진 파일 선택'),[new File([new Uint8Array(12)],'첫.png',{type:'image/png'}),new File([new Uint8Array(12)],'둘.png',{type:'image/png'})]);
 const pending=within(screen.getByRole('region',{name:'임시 사진 업로드'}));await waitFor(()=>expect(pending.getAllByRole('button',{name:'대표 사진으로 선택'})).toHaveLength(2));await userEvent.click(pending.getAllByRole('button',{name:'대표 사진으로 선택'})[0]!);
 for(const checkbox of pending.getAllByRole('checkbox'))await userEvent.click(checkbox);await userEvent.click(pending.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));await waitFor(()=>expect(pending.getAllByRole('button',{name:'본문에 넣음'})).toHaveLength(2));
 await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await screen.findByText('임시 저장했습니다.');expect(saves[0]!.featuredMedia).toEqual(asset(3).image);expect(saves[0]!.html).toContain('<div data-weact-gallery="1">');expect(pending.getByText('첫.png')).toBeTruthy();expect(pending.getByText('둘.png')).toBeTruthy();expect(pending.queryByText(/사진을 다시 선택/)).toBeNull();
 await userEvent.click(screen.getByRole('button',{name:'대표 사진 해제'}));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(saves).toHaveLength(2));expect(saves[1]!.featuredMedia).toBeNull();expect(document.querySelectorAll('.ProseMirror [data-weact-gallery] figure')).toHaveLength(2);
});
