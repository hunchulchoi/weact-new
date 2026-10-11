import {describe,expect,it,vi} from 'vitest';
import HomePage,{generateMetadata} from '@/app/page';

const h=vi.hoisted(()=>({page:vi.fn(),metadata:vi.fn()}));
vi.mock('@/app/public/stories/page',()=>({default:h.page,generateMetadata:h.metadata}));

describe('home route preserves the canonical root stories query',()=>{
 it('renders the Next stories route internally and keeps the legacy category and page',async()=>{
  const result=await HomePage({searchParams:Promise.resolve({view:'stories',tab:'press',page:'3'})});
  expect(result.type).toBe(h.page);
  await expect(result.props.searchParams).resolves.toEqual({category:'press',page:'3'});
 });
 it('reuses canonical metadata for the original root URL',async()=>{
  h.metadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-new.devfor.link/?view=stories&tab=press&page=3'}});
  await expect(generateMetadata({searchParams:Promise.resolve({view:'stories',tab:'press',page:'3'})})).resolves.toEqual({alternates:{canonical:'https://weact-new.devfor.link/?view=stories&tab=press&page=3'}});
  expect(h.metadata).toHaveBeenCalledWith({searchParams:expect.any(Promise)});
 });
});
