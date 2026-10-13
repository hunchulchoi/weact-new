import {expect,it} from 'vitest';
import {navigationQuery} from '@/lib/navigation-query';
import {publicRootQuery} from '@/server/public-root-query';
import {parsePublicAnimalsPageQuery} from '@/server/public-animals-page';
import {parsePublicStoriesPageQuery} from '@/server/public-stories-page';
import {parsePublicSearchPageQuery} from '@/server/public-search-page';
it('ignores incidental navigation parameters without changing supported values',()=>{
 const extra={qa:'1',utm_source:'advert',utm:'x',fbclid:['a','b'],unknown:undefined};
 expect(publicRootQuery(extra)).toEqual({kind:'home'});
 expect(publicRootQuery({...extra,view:'stories',tab:'press',page:'2'})).toEqual({kind:'stories',category:'press',page:2});
 expect(parsePublicAnimalsPageQuery(extra)).toMatchObject({tab:'available',page:1});
 expect(parsePublicStoriesPageQuery({...extra,category:'press'})).toEqual({category:'press',page:1});
 expect(parsePublicSearchPageQuery({...extra,q:'구조'})).toMatchObject({q:'구조',mode:'results'});
 expect(navigationQuery({...extra,id:'stored-id'},['id'])).toEqual({id:'stored-id'});
});
it('continues to reject ambiguous supported navigation parameters',()=>{
 expect(()=>publicRootQuery({view:['stories','adopt'],utm:'x'})).toThrow();
 expect(()=>parsePublicAnimalsPageQuery({page:['1','2'],fbclid:'x'})).toThrow();
 expect(()=>parsePublicSearchPageQuery({q:['a','b'],qa:'x'})).toThrow();
});
