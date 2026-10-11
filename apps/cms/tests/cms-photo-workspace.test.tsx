import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthenticatedWorkspace } from '../src/components/authenticated-workspace';
import type { EditorDocument, CmsResource } from '../src/contracts/cms';
const operations={view:true,create:false,edit:true,delete:false};
const resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'활동 소식',publicUrl:null,operations};
const doc:EditorDocument={id:'wp:10',resource:resource.id,source:'wordpress',sourceId:10,publicId:null,title:'초안',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations,compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
const identity={resource:resource.id,id:doc.id,attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};
const asset={id:3,alt:'구조 동물',caption:'치료 소식',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it('uploads, acknowledges exact photo insertion, saves without resetting the queue, and uses the new version for later files',async()=>{
  const uploads:Array<Record<string,string>>=[];let savedHTML='';const consoleError=vi.spyOn(console,'error');
  vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
    if(path.includes('/media-upload?')) {const q=Object.fromEntries(new URL(path,'https://cms.example.test').searchParams);uploads.push(q);return Response.json({resource:resource.id,id:doc.id,mutationId:q.mutationId,expiresAt:Date.now()+900000,pending:true,asset});}
    if(path.endsWith('/save')) {const body=JSON.parse(init!.body as string);savedHTML=body.html;return Response.json({...doc,html:body.html,version:'sha256:'+'c'.repeat(64)});}
    if(path.includes('/media-library?')) return Response.json({resource:resource.id,id:doc.id,items:[],page:1,perPage:12,total:0,hasMore:false});
    return Response.json(doc);
  }));
  render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={{items:[doc],total:1,page:1,perPage:20,hasMore:false}}/>);
  fireEvent.click(screen.getByRole('button',{name:'수정'}));await screen.findByLabelText('사진 파일 선택');
  await userEvent.upload(screen.getByLabelText('사진 파일 선택'),new File([new Uint8Array(12)],'첫사진.png',{type:'image/png'}));
  await userEvent.click(await screen.findByRole('button',{name:'본문에 넣기'}));await screen.findByRole('button',{name:'본문에 넣음'});
  fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'새 사진 설명'}});
  await userEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));
  await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await screen.findByText('임시 저장했습니다.');
  expect(savedHTML).toContain('data-attachment="3"');expect(savedHTML).toContain('<figcaption>새 사진 설명</figcaption>');
  expect(screen.getByText('첫사진.png')).toBeTruthy();expect(screen.getByRole('button',{name:'본문에 넣음'})).toHaveProperty('disabled',true);expect(document.querySelectorAll('.ProseMirror figure')).toHaveLength(1);expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','새 사진 설명');
  await userEvent.upload(screen.getByLabelText('사진 파일 선택'),new File([new Uint8Array(12)],'둘째사진.png',{type:'image/png'}));await waitFor(()=>expect(uploads).toHaveLength(2));
  expect(uploads[0]!.version).toBe(doc.version);expect(uploads[1]!.version).toBe('sha256:'+'c'.repeat(64));expect(consoleError.mock.calls.some(args=>String(args[0]).includes('same key'))).toBe(false);
});
