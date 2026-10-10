import {describe,it,expect} from 'vitest';
import {dashboardSelection,dashboardSearchSelection} from '@/server/dashboard-selection';
describe('dashboard content mode selection',()=>{
 it.each([{}, {content:undefined},{content:'modified'}])('defaults absent/explicit modified %j',q=>expect(dashboardSelection(q)).toBe('modified'));
 it('selects published',()=>expect(dashboardSelection({content:'published'})).toBe('published'));
 it.each([{content:''},{content:'PUBLISHED'},{content:' published'},{content:['published']},{content:['published','modified']},{actor:'7'},{content:'modified',q:undefined},{content:null}])('rejects unknown/array/nonliteral input %j',q=>expect(()=>dashboardSelection(q as never)).toThrow(expect.objectContaining({code:'INVALID_REQUEST',status:400})));
 it('rejects symbols/nonenumerable keys/prototype objects',()=>{for(const q of [{[Symbol('actor')]:7},Object.defineProperty({},'actor',{value:'7'}),Object.create({content:'published'}),[],null])expect(()=>dashboardSelection(q)).toThrow();});
 it.each(['','?','?content=modified','content=modified'])('parses modified search %s',q=>expect(dashboardSearchSelection(q)).toBe('modified'));
 it.each(['?content=published','?%63ontent=published'])('parses published search %s',q=>expect(dashboardSearchSelection(q)).toBe('published'));
 it.each(['?content=published&content=modified','?content=published&%63ontent=published','?actor=7','?content=','?content=%ZZ','?content=%ff','?content=published#x','https://evil.test/?content=published','?content[]=published','?content=published&q=','?content=published&&'])('rejects ambiguous/unsafe search %s',q=>expect(()=>dashboardSearchSelection(q)).toThrow(expect.objectContaining({status:400})));
});
