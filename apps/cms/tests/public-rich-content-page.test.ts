// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {loadPublicRichContentPage} from '@/server/public-rich-content-page';
import {PublicContentSourceError} from '@/server/public-content-source';
const h=vi.hoisted(()=>({detail:vi.fn(),config:vi.fn(),request:0}));
vi.mock('react',async original=>{const actual=await original<typeof import('react')>();return{...actual,cache:(fn:(...args:string[])=>unknown)=>{const items=new Map<string,unknown>();return (...args:string[])=>{const key=JSON.stringify([h.request,...args]);if(!items.has(key))items.set(key,fn(...args));return items.get(key);};}};});
vi.mock('@/server/config',()=>({loadConfig:h.config}));
vi.mock('@/server/public-rich-content-source',()=>({PublicRichContentSource:class{detail=h.detail;}}));
const content=()=>({publicId:'abcdef12-1234-4234-8234-123456789012',kind:'story',category:'rescue',version:'sha256:'+'a'.repeat(64),title:'소개',summary:'안내',document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'구조화 본문'}]}]},omittedMedia:1,omittedLinks:2,publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
beforeEach(()=>{++h.request;h.config.mockReturnValue({sourceOrigin:'http://127.0.0.1:18080'});h.detail.mockResolvedValue(content());});afterEach(()=>vi.clearAllMocks());
describe('request-only rich fixed page loader',()=>{
 it('loads only one native detail per primitive UUID in a renderer request',async()=>{const first=await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012'),second=await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012');expect(first).toBe(second);expect(h.detail).toHaveBeenCalledExactlyOnceWith('abcdef12-1234-4234-8234-123456789012');if(first.kind==='ready')expect(Object.isFrozen(first.content.document.content[0])).toBe(true);});
 it('does not retain a past published receipt in the next request',async()=>{await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012');++h.request;h.detail.mockRejectedValueOnce(new PublicContentSourceError('NOT_FOUND',404));expect(await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012')).toEqual({kind:'not-found'});expect(h.detail).toHaveBeenCalledTimes(2);});
 it.each(['stories.intro','stories-intro','About','adopt','../about','about?x=1'])('rejects unsupported UUID before config %s',async page=>{expect(await loadPublicRichContentPage(page)).toEqual({kind:'not-found'});expect(h.config).not.toHaveBeenCalled();});
 it.each([['INVALID_REQUEST',400,'not-found'],['NOT_FOUND',404,'not-found'],['CONFLICT',409,'changed'],['SOURCE_UNAVAILABLE',503,'unavailable']] as const)('maps safe%s source failure',async(code,status,kind)=>{h.detail.mockRejectedValue(new PublicContentSourceError(code,status));expect(await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012')).toEqual({kind});});
 it.each([{publicId:'abcdef12-1234-4234-8234-123456789011'},{publication:'draft'},{kind:'notice'},{document:'<p>HTML</p>'}])('does not publish an unexpected malformed scoped source response %#',async patch=>{h.detail.mockResolvedValue({...content(),...patch});expect(await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012')).toEqual({kind:'unavailable'});});
 it('never exposes configuration or source private error details',async()=>{h.config.mockImplementation(()=>{throw new Error('PRIVATE Cookie SQL');});expect(await loadPublicRichContentPage('abcdef12-1234-4234-8234-123456789012')).toEqual({kind:'unavailable'});expect(h.detail).not.toHaveBeenCalled();});
});
