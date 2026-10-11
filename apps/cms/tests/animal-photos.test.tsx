import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {AnimalPhotos} from '../src/components/AnimalPhotos';
vi.mock('../src/components/PublicAnimalGallery',()=>({PublicAnimalGallery:({metadata}:{metadata:{photos:unknown[]}})=><div role="group" aria-label="승인된 공개 사진 갤러리">사진 {metadata.photos.length}장</div>}));
const id='12345678-1234-4234-8234-123456789012',other='22345678-1234-4234-8234-123456789012';
const gallery={publicId:id,galleryVersion:'a'.repeat(64),photos:[{position:0,alt:'공식 사진',width:640,height:640},{position:1,alt:'두 번째',width:640,height:640}]};
const payload={id,version:7,gallery};
function setup(callback=vi.fn()){return {view:render(<AnimalPhotos id={id} version={7} onAuthorityDenied={callback}/>),callback};}
async function load(){fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));await screen.findByRole('group',{name:'승인된 공개 사진 갤러리'});}

beforeEach(()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(payload)));});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('native animal photo gallery client',()=>{
 it('loads only after staff action and renders the rights-approved gallery returned by Next',async()=>{
  const {callback}=setup();expect(fetch).not.toHaveBeenCalled();await load();expect(fetch).toHaveBeenCalledWith('/api/cms/animals/'+id+'/photos?version=7',expect.objectContaining({method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error'}));expect(screen.getByText('사진 2장')).toBeTruthy();expect(callback).not.toHaveBeenCalled();
 });
 it('shows an empty state when no public, rights-approved gallery exists',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({id,version:7,gallery:null})));setup();fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));expect(await screen.findByText('공개 권리가 확인된 사진이 없습니다.')).toBeTruthy();
 });
 it('reports authorization errors without exposing server details',async()=>{
  const callback=vi.fn();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{message:'secret'}},{status:403})));setup(callback);fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));expect((await screen.findByRole('alert')).textContent).toContain('개체 자료를 열람할 권한이 없습니다.');expect(document.body.textContent).not.toContain('secret');expect(callback).toHaveBeenCalledOnce();
 });
 it('aborts the old owner request and ignores its late response',async()=>{
  let finish!:(value:Response)=>void;let signal!:AbortSignal;vi.stubGlobal('fetch',vi.fn((_url:string,init?:RequestInit)=>{signal=init!.signal!;return new Promise<Response>(resolve=>finish=resolve);}));const {view}=setup();fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));view.rerender(<AnimalPhotos id={other} version={8}/>);expect(signal.aborted).toBe(true);await act(async()=>finish(Response.json(payload)));expect(screen.getByRole('button',{name:'사진 불러오기'})).toBeTruthy();expect(screen.queryByRole('alert')).toBeNull();expect(screen.queryByText('사진 2장')).toBeNull();
 });
});
