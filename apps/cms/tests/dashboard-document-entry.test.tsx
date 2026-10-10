import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
const operations={view:true,create:false,edit:false,delete:false};
const resource={id:'stories.press',label:'언론 보도',group:'소식과 활동',type:'stories' as const,placement:'활동 소식 · 언론 보도',publicUrl:null,operations};
const doc={id:'wp:10',source:'wordpress' as const,sourceId:10,publicId:null,resource:resource.id,title:'최근 수정한 글',status:'publish' as const,category:'press' as const,author:'운영자',createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'b'.repeat(64),operations,html:'<p>보존한 원문</p>',compatibility:{editable:false,warnings:[]}};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('dashboard to existing content workspace',()=>{
 it('renders the authorized server detail without a second client detail request',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={null} initialDocument={doc}/>);expect(screen.getByText('보존한 원문')).toBeTruthy();expect(screen.queryByRole('textbox',{name:'제목'})).toBeNull();expect(fetcher).not.toHaveBeenCalled();});
 it('returns to a fresh list from the server-selected document',async()=>{const fetcher=vi.fn(async(_url:string)=>Response.json({items:[doc],total:1,page:1,perPage:20,hasMore:false}));vi.stubGlobal('fetch',fetcher);render(<AuthenticatedWorkspace actorLabel="운영자" resources={[resource]} initialResourceId={resource.id} initialPage={null} initialDocument={doc}/>);fireEvent.click(screen.getByRole('button',{name:'목록으로'}));await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());expect(String(fetcher.mock.calls[0]?.[0])).toContain('resource=stories.press');await screen.findByText('최근 수정한 글');expect(screen.queryByText('보존한 원문')).toBeNull();});
});
