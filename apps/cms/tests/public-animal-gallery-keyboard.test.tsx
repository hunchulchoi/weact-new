import {StrictMode} from 'react';
import {fireEvent,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach,expect,it,vi} from 'vitest';
import {PublicAnimalGallery} from '@/components/PublicAnimalGallery';
import {animalId} from './public-animal-gallery-fixture';

const metadata=()=>({publicId:animalId,galleryVersion:'a'.repeat(64),photos:[
 {position:0,alt:'첫 사진 <그대로>',width:640,height:640},
 {position:1,alt:'둘째 사진',width:640,height:1200},
 {position:2,alt:'마지막 사진',width:640,height:640},
]});
const choice=(position:number)=>screen.getByRole('button',{name:`${position+1}번째 사진 선택`});
function selected(position:number){expect(choice(position).getAttribute('aria-pressed')).toBe('true');expect(choice(position).tabIndex).toBe(0);expect(document.activeElement).toBe(choice(position));expect(screen.getByRole('img').getAttribute('alt')).toBe(metadata().photos[position].alt);expect(screen.getByRole('img').getAttribute('src')).toContain('position='+position+'&galleryVersion='+'a'.repeat(64));}
afterEach(()=>vi.restoreAllMocks());

it('uses one selection tabstop and arrows select/focus in receipt order with wrap',()=>{
 render(<PublicAnimalGallery metadata={metadata()}/>);expect(choice(0).tabIndex).toBe(0);expect(choice(1).tabIndex).toBe(-1);expect(choice(2).tabIndex).toBe(-1);
 choice(0).focus();expect(fireEvent.keyDown(choice(0),{key:'ArrowRight'})).toBe(false);selected(1);
 fireEvent.keyDown(choice(1),{key:'ArrowDown'});selected(2);
 fireEvent.keyDown(choice(2),{key:'ArrowRight'});selected(0);
 fireEvent.keyDown(choice(0),{key:'ArrowLeft'});selected(2);
 fireEvent.keyDown(choice(2),{key:'ArrowUp'});selected(1);
});
it('supports Home/End and leaves Tab/ordinary keys to the browser without trapping',async()=>{
 render(<><PublicAnimalGallery metadata={metadata()}/><button>다음 영역</button></>);
 choice(0).focus();fireEvent.keyDown(choice(0),{key:'End'});selected(2);fireEvent.keyDown(choice(2),{key:'Home'});selected(0);
 expect(fireEvent.keyDown(choice(0),{key:'a'})).toBe(true);expect(fireEvent.keyDown(choice(0),{key:'Tab'})).toBe(true);await userEvent.tab();expect(document.activeElement).toBe(screen.getByRole('button',{name:'다음 영역'}));
});
it.each(['ctrlKey','altKey','metaKey','shiftKey'] as const)('keeps selection for modified shortcuts %s',modifier=>{
 render(<PublicAnimalGallery metadata={metadata()}/>);choice(0).focus();expect(fireEvent.keyDown(choice(0),{key:'ArrowRight',[modifier]:true})).toBe(true);selected(0);
});
it('defers selection while IME is active including browser isComposing/229 fallback',()=>{
 render(<PublicAnimalGallery metadata={metadata()}/>);choice(0).focus();fireEvent.compositionStart(choice(0));fireEvent.keyDown(choice(0),{key:'End'});fireEvent.click(choice(2));selected(0);
 fireEvent.compositionEnd(choice(0));fireEvent.keyDown(choice(0),{key:'ArrowRight',isComposing:true});selected(0);fireEvent.keyDown(choice(0),{key:'ArrowRight',keyCode:229});selected(0);
 fireEvent.keyDown(choice(0),{key:'End'});selected(2);
});
it('keeps previous/next pointer selection blocked during composition on any gallery control',()=>{
 render(<PublicAnimalGallery metadata={metadata()}/>);const next=screen.getByRole('button',{name:'다음 사진'});fireEvent.compositionStart(next);fireEvent.click(next);expect(choice(0).getAttribute('aria-pressed')).toBe('true');fireEvent.compositionEnd(next);fireEvent.click(next);expect(choice(1).getAttribute('aria-pressed')).toBe('true');
});
it.each(['inert','fieldset','aria'] as const)('blocks keyboard and forced click inside unavailable ancestor %s',kind=>{
 const view=render(<div><PublicAnimalGallery metadata={metadata()}/></div>),group=screen.getByRole('group',{name:'사진 선택'});choice(0).focus();
 if(kind==='inert')view.container.setAttribute('inert','');if(kind==='aria')group.setAttribute('aria-disabled','true');
 let fieldset:HTMLFieldSetElement|undefined;if(kind==='fieldset'){fieldset=document.createElement('fieldset');fieldset.disabled=true;view.container.parentNode!.insertBefore(fieldset,view.container);fieldset.append(view.container);}
 try{fireEvent.keyDown(choice(0),{key:'End'});fireEvent.click(choice(2));expect(choice(0).getAttribute('aria-pressed')).toBe('true');expect(screen.getByRole('img').getAttribute('alt')).toBe(metadata().photos[0].alt);}
 finally{if(fieldset){fieldset.parentNode!.insertBefore(view.container,fieldset);fieldset.remove();}}
});
it('resets roving selection on owner/proof/order change and detached keys cannot restore old ALT',()=>{
 const initial=metadata(),view=render(<PublicAnimalGallery metadata={initial}/>);choice(0).focus();fireEvent.keyDown(choice(0),{key:'End'});selected(2);const old=choice(2);
 const reordered={...initial,galleryVersion:'b'.repeat(64),photos:[initial.photos[2],initial.photos[1],initial.photos[0]].map((photo,position)=>({...photo,position}))};view.rerender(<PublicAnimalGallery metadata={reordered}/>);
 expect(choice(0).tabIndex).toBe(0);expect(choice(2).tabIndex).toBe(-1);expect(screen.getByRole('img').getAttribute('alt')).toBe('마지막 사진');expect(screen.getByRole('img').getAttribute('src')).toContain('position=0&galleryVersion='+'b'.repeat(64));fireEvent.keyDown(old,{key:'Home'});expect(choice(0).getAttribute('aria-pressed')).toBe('true');
 view.rerender(<PublicAnimalGallery metadata={{...initial,publicId:'abcdef12-1234-4234-8234-000000000009'}}/>);expect(screen.getByRole('img').getAttribute('src')).toContain('/abcdef12-1234-4234-8234-000000000009?');expect(choice(0).tabIndex).toBe(0);
 view.rerender(<PublicAnimalGallery metadata={{...initial,photos:[]}}/>);expect(screen.queryByRole('img')).toBeNull();expect(screen.queryByRole('group')).toBeNull();fireEvent.keyDown(old,{key:'End'});expect(screen.queryByRole('img')).toBeNull();
});
it('keeps StrictMode lifecycle and pointer selection/previous-next boundaries compatible',()=>{
 render(<StrictMode><PublicAnimalGallery metadata={metadata()}/></StrictMode>);fireEvent.click(choice(1));expect(choice(1).tabIndex).toBe(0);expect(choice(0).tabIndex).toBe(-1);choice(1).focus();fireEvent.keyDown(choice(1),{key:'Home'});selected(0);expect(screen.getByRole('button',{name:'이전 사진'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'다음 사진'}));expect(choice(1).getAttribute('aria-pressed')).toBe('true');
});
it('does not classify image failures as authority denial or automatically retry the old proof',()=>{
 const fetcher=vi.spyOn(globalThis,'fetch');render(<PublicAnimalGallery metadata={metadata()}/>);choice(0).focus();fireEvent.error(screen.getByRole('img'));expect(screen.getByRole('link',{name:'사진 다시 확인하기'}).getAttribute('href')).toBe('/public/animals/'+animalId);expect(fetcher).not.toHaveBeenCalled();fireEvent.keyDown(choice(0),{key:'ArrowRight'});selected(1);expect(screen.queryByRole('link',{name:'사진 다시 확인하기'})).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
