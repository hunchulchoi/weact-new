import {beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {OwnedDraftEditor} from '@/components/OwnedDraftEditor';

const draftId='f2b0c801-5708-4e0d-a242-5ac30103f760';
const sha=(letter:string)=>letter.repeat(64);
const upload={assetId:'b3b3835a-02f2-4f23-8b97-03b43038e3dd',assetVersion:1,processingStatus:'ready',rightsStatus:'pending',replayed:false,variants:{
  card_320:{sha256:sha('a'),width:320,height:200,byteSize:1200},card_640:{sha256:sha('b'),width:640,height:400,byteSize:2400},
  detail_960:{sha256:sha('c'),width:960,height:600,byteSize:3600},detail_1600:{sha256:sha('d'),width:1600,height:1000,byteSize:6000},
}};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;window.Element.prototype.getClientRects=function(){return {item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]} as unknown as DOMRectList};document.elementFromPoint=()=>null;});
beforeEach(()=>{vi.restoreAllMocks();});

describe('Next owned draft photo description controls',()=>{
  it('edits ALT and caption explicitly while preserving the selected asset and every derivative reference',async()=>{
    const requests:Array<{url:string;init?:RequestInit}> = [];
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input);requests.push({url,init});
      if(url==='/api/cms/owned-drafts')return Response.json({draft:{id:draftId,version:1}});
      if(url.endsWith('/media'))return Response.json(upload,{status:201});
      if(url===`/api/cms/owned-drafts/${draftId}`)return Response.json({draft:{id:draftId,version:2}});
      return Response.json({});
    }));
    render(<OwnedDraftEditor/>);
    await userEvent.type(screen.getByPlaceholderText('제목을 입력하세요'),'구조 기록');
    await userEvent.click(screen.getByRole('button',{name:'초안 저장'}));
    await screen.findByText('초안을 저장했습니다.');
    const file=new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'현장.png',{type:'image/png'});
    await userEvent.upload(screen.getByLabelText('본문 사진'),file);
    await waitFor(()=>expect(document.querySelector('.ProseMirror figure[data-owned-cms-photo] img')).toBeTruthy());const image=document.querySelector('.ProseMirror figure[data-owned-cms-photo] img')!;
    fireEvent.click(image);
    const alt=await screen.findByLabelText('사진 대체 텍스트');
    const caption=screen.getByLabelText('사진 설명');
    fireEvent.change(alt,{target:{value:'치료 중인 구조 동물'}});
    fireEvent.change(caption,{target:{value:'임시 보호처에서 회복 중입니다.'}});
    expect(image.getAttribute('alt')).toBe('');
    expect(image.closest('figure')?.querySelector('figcaption')?.textContent).toBe('');
    await userEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));
    const updated=document.querySelector('.ProseMirror figure[data-owned-cms-photo] img')!;
    expect(updated.getAttribute('alt')).toBe('치료 중인 구조 동물');
    expect(updated.closest('figure')?.querySelector('figcaption')?.textContent).toBe('임시 보호처에서 회복 중입니다.');
    expect(updated.closest('figure')?.getAttribute('data-asset-id')).toBe(upload.assetId);
    expect(updated.getAttribute('srcset')).toContain(`variant=card_320&sha=${sha('a')} 320w`);
    expect(updated.getAttribute('srcset')).toContain(`variant=detail_1600&sha=${sha('d')} 1600w`);
    await userEvent.click(screen.getByRole('button',{name:'초안 저장'}));
    await waitFor(()=>expect(requests.some(row=>row.url===`/api/cms/owned-drafts/${draftId}`&&row.init?.method==='PUT')).toBe(true));
    const save=requests.find(row=>row.url===`/api/cms/owned-drafts/${draftId}`&&row.init?.method==='PUT')!;
    const body=JSON.parse(String(save.init?.body)).body as string;
    expect(body).toContain('alt="치료 중인 구조 동물"');
    expect(body).toContain('임시 보호처에서 회복 중입니다.');
    expect(body).toContain(`data-asset-id="${upload.assetId}"`);
    expect(body).toContain(`variant=detail_960&amp;sha=${sha('c')}`);
  });

  it('keeps description edits local until Apply and restores the current photo text on cancel',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>String(input)==='/api/cms/owned-drafts'?Response.json({draft:{id:draftId,version:1}}):String(input).endsWith('/media')?Response.json(upload,{status:201}):Response.json({draft:{id:draftId,version:2}})));
    render(<OwnedDraftEditor/>);await userEvent.type(screen.getByPlaceholderText('제목을 입력하세요'),'구조 기록');await userEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByText('초안을 저장했습니다.');
    await userEvent.upload(screen.getByLabelText('본문 사진'),new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'현장.png',{type:'image/png'}));
    await waitFor(()=>expect(document.querySelector('.ProseMirror figure[data-owned-cms-photo] img')).toBeTruthy());const image=document.querySelector('.ProseMirror figure[data-owned-cms-photo] img')!;fireEvent.click(image);const alt=await screen.findByLabelText('사진 대체 텍스트');fireEvent.change(alt,{target:{value:'편집 중'}});
    expect(image.getAttribute('alt')).toBe('');
    await userEvent.click(screen.getByRole('button',{name:'사진 설명 편집 취소'}));expect(alt).toHaveProperty('value','');expect(image.getAttribute('alt')).toBe('');
  });
});
