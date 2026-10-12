import {act,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {PublicAnimalGallery} from '@/components/PublicAnimalGallery';
const metadata={publicId:'abcdef12-1234-4234-8234-123456789012',galleryVersion:'a'.repeat(64),photos:Array.from({length:3},(_,position)=>({position,alt:'사진 '+position,width:640,height:800}))};
const stage=()=>document.querySelector('.weact-animal-gallery__stage')!;
const current=()=>stage().querySelector('img')!;
async function loaded(){const img=current();Object.defineProperties(img,{naturalWidth:{value:640,configurable:true},naturalHeight:{value:800,configurable:true},decode:{value:()=>Promise.resolve(),configurable:true}});await act(async()=>{fireEvent.load(img);});}
const advance=()=>act(async()=>{await vi.advanceTimersByTimeAsync(5000);});
beforeEach(()=>vi.useFakeTimers());afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('waits for the main image then autoplays every five seconds and wraps to the first photo',async()=>{
 const view=render(<PublicAnimalGallery metadata={metadata}/>);await advance();expect(current().src).toContain('position=0');
 for(const next of [1,2,0]){await loaded();await advance();expect(current().src).toContain('position='+next);expect(screen.getByRole('button',{name:`${next+1}번째 사진 선택`}).getAttribute('aria-pressed')).toBe('true');}
 const thumbs=view.container.querySelectorAll('.weact-animal-gallery__choices img');expect(thumbs).toHaveLength(3);for(const [position,img] of [...thumbs].entries())expect(img.getAttribute('src')).toContain(`variant=card_320&position=${position}&galleryVersion=${metadata.galleryVersion}`);
});
it('pauses during hover and tab hiding and resumes safely; manual selection stays paused until play',async()=>{
 render(<PublicAnimalGallery metadata={metadata}/>);await loaded();const gallery=screen.getByRole('region',{name:'친구 사진 갤러리'});
 fireEvent.mouseEnter(gallery);await advance();expect(current().src).toContain('position=0');fireEvent.mouseLeave(gallery);await advance();expect(current().src).toContain('position=1');await loaded();
 const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');fireEvent(document,new Event('visibilitychange'));await advance();expect(current().src).toContain('position=1');visibility.mockReturnValue('visible');fireEvent(document,new Event('visibilitychange'));
 fireEvent.click(screen.getByRole('button',{name:'3번째 사진 선택'}));await loaded();await advance();expect(current().src).toContain('position=2');expect(screen.getByRole('button',{name:'자동 재생 시작'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'자동 재생 시작'}));await advance();expect(current().src).toContain('position=0');
});
it('supports touch navigation without turning vertical scrolling into a slide change',()=>{
 render(<PublicAnimalGallery metadata={metadata}/>);fireEvent.touchStart(stage(),{touches:[{clientX:220,clientY:100}]});fireEvent.touchEnd(stage(),{changedTouches:[{clientX:100,clientY:110}]});expect(current().src).toContain('position=1');expect(screen.getByRole('button',{name:'자동 재생 시작'})).toBeTruthy();fireEvent.touchStart(stage(),{touches:[{clientX:100,clientY:100}]});fireEvent.touchEnd(stage(),{changedTouches:[{clientX:120,clientY:220}]});expect(current().src).toContain('position=1');
});
it('starts paused for reduced motion and clears the autoplay timer on unmount',async()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}));const view=render(<PublicAnimalGallery metadata={metadata}/>);await loaded();await advance();expect(current().src).toContain('position=0');expect(screen.getByRole('button',{name:'자동 재생 시작'})).toBeTruthy();view.unmount();expect(vi.getTimerCount()).toBe(0);
});
it('keeps the selected thumbnail visible when the strip gets narrower',()=>{
 let resized=()=>{};vi.stubGlobal('ResizeObserver',class{constructor(callback:()=>void){resized=callback;}observe(){}disconnect(){}});
 render(<PublicAnimalGallery metadata={metadata}/>);const strip=document.querySelector('.weact-animal-gallery__choices') as HTMLElement,button=screen.getByRole('button',{name:'3번째 사진 선택'});
 Object.defineProperties(strip,{clientWidth:{value:200,configurable:true},offsetLeft:{value:0},scrollLeft:{value:0,writable:true}});Object.defineProperties(button,{offsetLeft:{value:176},offsetWidth:{value:78}});strip.scrollTo=vi.fn();
 fireEvent.click(button);expect(strip.scrollTo).toHaveBeenLastCalledWith({left:54,behavior:'smooth'});Object.defineProperty(strip,'clientWidth',{value:100});act(()=>resized());expect(strip.scrollTo).toHaveBeenLastCalledWith({left:154,behavior:'smooth'});
});
