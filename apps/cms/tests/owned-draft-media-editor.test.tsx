import {beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {OwnedDraftEditor} from '@/components/OwnedDraftEditor';
import {generateHTML} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {OwnedCmsPhoto,ownedCmsPhotoAttrs} from '@/lib/owned-cms-photo';

const draftId='f2b0c801-5708-4e0d-a242-5ac30103f760';
const sha=(letter:string)=>letter.repeat(64);
const upload={assetId:'b3b3835a-02f2-4f23-8b97-03b43038e3dd',assetVersion:1,processingStatus:'ready',rightsStatus:'pending',replayed:false,variants:{
  card_320:{sha256:sha('a'),width:320,height:200,byteSize:1200},card_640:{sha256:sha('b'),width:640,height:400,byteSize:2400},
  detail_960:{sha256:sha('c'),width:960,height:600,byteSize:3600},detail_1600:{sha256:sha('d'),width:1600,height:1000,byteSize:6000},
}};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;window.Element.prototype.getClientRects=function(){return {item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]} as unknown as DOMRectList};document.elementFromPoint=()=>null;});
beforeEach(()=>{vi.restoreAllMocks();});

describe('Next owned draft image upload',()=>{
  it.each([false,true])('restores saved photos without dirtying the draft; actual edits still require saving (edit=%s)',async(edit)=>{
    const body=generateHTML({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'저장된 본문'}]},{type:'ownedCmsPhoto',attrs:ownedCmsPhotoAttrs(upload)}]},[StarterKit,OwnedCmsPhoto]);
    const requests:Array<{url:string;init?:RequestInit}>=[];
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);requests.push({url,init});
      if(url.includes('?resource='))return Response.json({draft:{id:draftId,resource:'stories.rescue',version:2,title:'저장된 초안',body,createdAt:'2026-10-11T01:00:00Z',updatedAt:'2026-10-11T02:00:00Z'}});
      if(url.endsWith('/metadata'))return Response.json({summary:'저장된 요약',publishAt:null,rights:[],status:'draft'});
      if(url.endsWith('/media'))return Response.json({draftId,hasMore:false,items:[{...upload,createdAt:'2026-10-11T02:00:00Z'}]});
      if(url.endsWith('/rights'))return Response.json({confirmed:true});
      return Response.json({draft:{id:draftId,version:3}});
    }));
    render(<OwnedDraftEditor draftId={draftId}/>);
    await screen.findByRole('button',{name:'공개 권리 확인'});
    await waitFor(()=>expect(screen.getByRole('button',{name:'저장된 초안 미리보기'}).hasAttribute('disabled')).toBe(false));
    await userEvent.type(screen.getByPlaceholderText('직접 촬영 또는 이용 허락 내용'),'직접 촬영');
    await userEvent.click(screen.getByRole('checkbox',{name:'공개 사용 권리를 보유하고 있음을 확인합니다.'}));
    const confirm=screen.getByRole('button',{name:'공개 권리 확인'});
    expect(confirm.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByText('먼저 초안을 저장한 뒤 사진별 권리를 확인해 주세요.')).toBeNull();
    expect(requests.some(r=>r.init?.method==='PUT')).toBe(false);
    if(edit){
      await userEvent.type(screen.getByPlaceholderText('제목을 입력하세요'),' 수정');
      expect(confirm.hasAttribute('disabled')).toBe(true);
      expect(screen.getByText('먼저 초안을 저장한 뒤 사진별 권리를 확인해 주세요.')).toBeTruthy();
      await userEvent.click(confirm);
      expect(requests.some(r=>r.url.endsWith('/rights'))).toBe(false);
    }else{
      await userEvent.click(confirm);
      await screen.findByText('권리 확인 완료');
      const request=requests.find(r=>r.url.endsWith('/rights'))!;
      expect(JSON.parse(String(request.init?.body))).toEqual({version:2,assetId:upload.assetId,confirmed:true,evidence:'직접 촬영'});
      expect(requests.some(r=>r.init?.method==='PUT')).toBe(false);
    }
  });

  it('uploads to the draft-owned route and inserts a responsive node using all four derivatives',async()=>{
    const requests:Array<{url:string;init?:RequestInit}> = [];let persistedBody='';
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);requests.push({url,init});
      if(url===`/api/cms/owned-drafts/${draftId}`&&init?.method==='PUT')persistedBody=JSON.parse(String(init.body)).body;
      if(url==='/api/cms/owned-drafts'||url===`/api/cms/owned-drafts/${draftId}`)return Response.json({draft:{id:draftId,version:requests.filter(item=>item.url===`/api/cms/owned-drafts/${draftId}`).length+1}});
      if(url.startsWith(`/api/cms/owned-drafts/${draftId}?resource=`))return Response.json({draft:{id:draftId,resource:'stories.rescue',version:2,title:'구조 기록',body:persistedBody,createdAt:'2026-10-11T01:00:00Z',updatedAt:'2026-10-11T02:00:00Z'}});
      if(url.endsWith('/media'))return Response.json(upload,{status:201});
      return Response.json({});
    }));
    const view=render(<OwnedDraftEditor/>);
    await userEvent.type(screen.getByPlaceholderText('제목을 입력하세요'),'구조 기록');
    await userEvent.click(screen.getByRole('button',{name:'초안 저장'}));
    await screen.findByText('초안을 저장했습니다.');
    const file=new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'현장 사진.png',{type:'image/png'});
    await userEvent.upload(screen.getByLabelText('본문 사진'),file);
    await waitFor(()=>expect(requests.some(({url})=>url===`/api/cms/owned-drafts/${draftId}/media`)).toBe(true));
    const request=requests.find(({url})=>url.endsWith('/media'))!;
    expect(request.init?.method).toBe('POST');
    expect(request.init?.body).toBe(file);
    expect((request.init?.headers as Record<string,string>)['Content-Type']).toBe('image/png');
    expect((request.init?.headers as Record<string,string>)['X-CMS-Mutation-Id']).toMatch(/^[a-f0-9-]{36}$/);
    const image=document.querySelector('[data-owned-cms-photo="1"]');
    expect(image).toBeTruthy();
    expect(image?.querySelector('img')?.getAttribute('src')).toBe(`/api/cms/owned-media/${upload.assetId}?variant=detail_960&sha=${sha('c')}`);
    expect(image?.querySelector('img')?.getAttribute('srcset')).toContain(`variant=card_320&sha=${sha('a')} 320w`);
    expect(image?.querySelector('img')?.getAttribute('srcset')).toContain(`variant=card_640&sha=${sha('b')} 640w`);
    expect(image?.querySelector('img')?.getAttribute('srcset')).toContain(`variant=detail_1600&sha=${sha('d')} 1600w`);
    expect(screen.getByRole('status').textContent).toBe('사진을 본문에 넣었습니다. 초안을 저장해 주세요.');
    await userEvent.click(screen.getByRole('button',{name:'초안 저장'}));
    await screen.findByText('초안을 저장했습니다.');
    const save=requests.find(({url,init})=>url===`/api/cms/owned-drafts/${draftId}`&&init?.method==='PUT')!;
    const body=JSON.parse(String(save.init?.body)).body as string;
    expect(body).toContain('data-owned-cms-photo="1"');
    expect(body).toContain(`variant=detail_960&amp;sha=${sha('c')}`);
    expect(body).toContain(`variant=card_320&amp;sha=${sha('a')} 320w`);
    view.unmount();
    render(<OwnedDraftEditor draftId={draftId} initialResource="stories.rescue"/>);
    await waitFor(()=>expect(document.querySelector('[data-owned-cms-photo="1"] img')?.getAttribute('src')).toBe(`/api/cms/owned-media/${upload.assetId}?variant=detail_960&sha=${sha('c')}`));
  });

  it('requires a saved draft and does not send image bytes before an owner-scoped draft exists',async()=>{
    const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<OwnedDraftEditor/>);
    const file=new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'x.png',{type:'image/png'});
    await userEvent.upload(screen.getByLabelText('본문 사진'),file);
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('먼저 초안을 저장한 뒤 사진을 올려 주세요.');
  });
});
