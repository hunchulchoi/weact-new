import {afterEach,expect,it,vi} from 'vitest';
import {render,waitFor} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PublicAnimalPhoto} from '@/components/PublicAnimalPhoto';
const id='abcdef12-1234-4234-8234-123456789012';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
it('gives every card a source in server HTML while native lazy loading limits offscreen requests',()=>{
 const html=renderToStaticMarkup(<>{Array.from({length:24},(_,i)=><PublicAnimalPhoto key={i} publicId={id} variant="card_320" priority/>)}</>);
 expect(html.match(/src="\/public\/animal-photos\//g)).toHaveLength(24);expect(html.match(/loading="lazy"/g)).toHaveLength(24);
});
it('does not wait for an intersection callback to assign card sources',()=>{
 vi.stubGlobal('IntersectionObserver',class{observe(){}disconnect(){}});
 const view=render(<PublicAnimalPhoto publicId={id} variant="card_320" priority/>);
 expect(view.container.querySelector('img')?.getAttribute('src')).toBe('/public/animal-photos/'+id+'?variant=card_320');
});
it('decodes an already loaded card after hydration instead of leaving it hidden',async()=>{
 vi.spyOn(HTMLImageElement.prototype,'complete','get').mockReturnValue(true);vi.spyOn(HTMLImageElement.prototype,'naturalWidth','get').mockReturnValue(320);vi.spyOn(HTMLImageElement.prototype,'naturalHeight','get').mockReturnValue(320);Object.defineProperty(HTMLImageElement.prototype,'decode',{configurable:true,value:vi.fn(async()=>{})});
 const view=render(<PublicAnimalPhoto publicId={id} variant="card_320" priority/>);
 await waitFor(()=>expect(view.container.querySelector('.weact-animal-photo--ready')).toBeTruthy());
});
