// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {conflictLatestValue,readConflictDocument} from '../src/lib/editor-conflict-client';
import type {EditorDocument} from '../src/contracts/cms';
const base:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,category:'rescue',title:'원래 글',html:'<p>원래 글</p>',status:'draft',version:'sha256:'+'a'.repeat(64),author:'기존 작성자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]}};
const owner:EditorDocument={...base,editingScope:'save-only'};
const latest:EditorDocument={...owner,title:'현재 글',html:'<p>현재 글</p>',version:'sha256:'+'b'.repeat(64),lifecycle:{publish:false,unpublish:false},trash:{trash:false,untrash:false},visibility:{private:false,draft:false,schedule:false,cancelSchedule:false}};
afterEach(()=>vi.unstubAllGlobals());
describe('ordinary CMS conflict keeps its save-only scope',()=>{
 it.each(['draft','publish'] as const)('accepts the exact scoped %s document',status=>{const current={...latest,status};expect(conflictLatestValue(current,owner)).toEqual(current);});
 it('retains existing unscoped fixture decoding',()=>{expect(conflictLatestValue(base,base)).toEqual(base);});
 it('allows a newly narrowed current document',()=>{expect(conflictLatestValue(latest,base)).toEqual(latest);});
 it.each(['cms','fixture',null,undefined,{},true])('rejects a malformed present scope %j',editingScope=>expect(()=>conflictLatestValue({...latest,editingScope},owner)).toThrow());
 it('refuses scope removal for an ordinary owner',()=>{const {editingScope,...wider}=latest;expect(()=>conflictLatestValue(wider,owner)).toThrow();});
 it.each([{operations:{...latest.operations,create:true}},{operations:{...latest.operations,delete:true}},{lifecycle:{publish:true,unpublish:false}},{trash:{trash:true,untrash:false}},{visibility:{private:true,draft:false,schedule:false,cancelSchedule:false}},{status:'private'},{status:'future'}])('refuses additional actions or lifecycle states %j',patch=>expect(()=>conflictLatestValue({...latest,...patch},owner)).toThrow());
 it('reads only the fixed current owner GET and retains scope',async()=>{const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>Response.json(latest));vi.stubGlobal('fetch',fetcher);expect(await readConflictDocument(owner,new AbortController().signal)).toEqual(latest);expect(fetcher).toHaveBeenCalledOnce();expect(fetcher.mock.calls[0]?.[0]).toBe('/api/cms/detail?resource=stories.rescue&id=wp%3A10');});
});
