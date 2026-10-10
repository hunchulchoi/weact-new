import {describe,it,expect} from 'vitest';
import {publicPilotLink} from '@/lib/public-pilot-link';
const id='abcdef12-1234-4234-8234-123456789012';
describe('fixed public pilot link mapping',()=>{
 it('maps only an exact canonical source content UUID to its pilot',()=>expect(publicPilotLink('/?content='+id)).toBe('/public/content/'+id));
 it.each(['about','volunteer','donate','stories'])('maps native view %s to its fixed public page',slug=>expect(publicPilotLink('/?view='+slug)).toBe('/public/pages/'+slug));
 it.each(['https://weact-new.devfor.link/?content='+id,'https://evil/?content='+id,'//evil','/?content='+id+'&preview=1','/?content='+id+'#hash','/?content='+id.toUpperCase(),'/?content='+id.replace('abcdef','%61bcdef'),'/?view=adopt','/?view=search','/?view=about&view=about','/?view=%61bout','/?cms_page=1','/public/content/'+id,'/?VIEW=about',' /?view=about','/?view=about\n','/?view=about%00','javascript:alert(1)','',null,undefined,1,{},new String('/?view=about')])('rejects arbitrary or ambiguous href %#',raw=>expect(()=>publicPilotLink(raw)).toThrow('Invalid public pilot link'));
});
