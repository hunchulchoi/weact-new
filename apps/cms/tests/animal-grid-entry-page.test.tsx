import {beforeEach,expect,it,vi} from 'vitest';
import AnimalPage from '../src/app/admin/animals/page';
import {EMPTY_ANIMAL_FILTERS} from '../src/contracts/domain-animals';
const h=vi.hoisted(()=>({headers:vi.fn(),authenticate:vi.fn(),list:vi.fn(),detail:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/animal-source',()=>({AnimalSource:class{authenticate=h.authenticate;list=h.list;detail=h.detail;}}));
const id='aaaa1111-bbbb-cccc-dddd-eeeeeeeeeeee';
const session={actorId:9,cookie:'private-cookie',restNonce:'private-nonce',expiresAt:Date.now()+60000};
const page={items:[],total:0,offset:24,limit:24,hasMore:false};
const detail={id,name:'푸치'};
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'wordpress_logged_in_'+'a'.repeat(32)+'=private-cookie'}));h.authenticate.mockResolvedValue({session,actorLabel:'개체 담당자'});h.list.mockResolvedValue(page);h.detail.mockResolvedValue(detail);});
it('passes exact search and page filters from the URL to source and client',async()=>{
 const tree=await AnimalPage({searchParams:Promise.resolve({q:' 푸치 🐕 ',offset:'24',protection:'in_care'})});
 const filters={...EMPTY_ANIMAL_FILTERS,q:' 푸치 🐕 ',offset:24,protection:'in_care'};
 expect(h.list).toHaveBeenCalledWith(session,filters);expect(tree.props.initialFilters).toEqual(filters);expect(h.detail).not.toHaveBeenCalled();
 expect(JSON.stringify(tree)).not.toContain('private-cookie');expect(JSON.stringify(tree)).not.toContain('private-nonce');
});
it('loads a permitted domain detail while keeping the filtered list for navigation',async()=>{
 const tree=await AnimalPage({searchParams:Promise.resolve({id,offset:'24',publication:'hidden'})});
 expect(h.detail).toHaveBeenCalledWith(session,id);expect(tree.props.initialDetail).toEqual(detail);expect(tree.props.initialPage).toEqual(page);
 expect(tree.props.initialFilters).toEqual({...EMPTY_ANIMAL_FILTERS,offset:24,publication:'hidden'});
});
it.each([{q:['x','y']},{offset:'01'},{offset:'25'},{resource:'stories.rescue'},{id:'wp:1'},{q:'x'.repeat(121)}])('rejects invalid query before a data read %j',async query=>{
 const tree=await AnimalPage({searchParams:Promise.resolve(query)});expect(h.list).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();expect(JSON.stringify(tree)).not.toContain('개체 담당자');
});
it('discards list and actor data if selected detail is denied',async()=>{
 h.detail.mockRejectedValueOnce(new Error('private source detail'));const tree=await AnimalPage({searchParams:Promise.resolve({id})});
 expect(JSON.stringify(tree)).not.toContain('개체 담당자');expect(JSON.stringify(tree)).not.toContain('private source detail');expect(tree.props.initialPage).toBeUndefined();
});
