import {describe,expect,it,vi} from 'vitest';
import HomePage,{generateMetadata} from '@/app/page';
import {PublicHomePage} from '@/components/PublicHomePage';

const h=vi.hoisted(()=>({page:vi.fn(),metadata:vi.fn(),article:vi.fn(),articleMetadata:vi.fn(),fixed:vi.fn(),fixedMetadata:vi.fn()}));
vi.mock('@/app/public/stories/page',()=>({default:h.page,generateMetadata:h.metadata}));
vi.mock('@/app/public/content/[id]/page',()=>({default:h.article,generateMetadata:h.articleMetadata}));
vi.mock('@/app/public/pages/[page]/page',()=>({default:h.fixed,generateMetadata:h.fixedMetadata}));
type HomeElement={type:unknown;props:Record<string,unknown>};
function pageElement(result:Awaited<ReturnType<typeof HomePage>>):HomeElement{const children=(result.props as {children:unknown[]}).children;return (Array.isArray(children)?children.at(-1):children) as HomeElement;}

describe('home route preserves the canonical root stories query',()=>{
 it('renders the public WEACT home for a bare root request',async()=>{
  const result=await HomePage({searchParams:Promise.resolve({})});
  expect(pageElement(result).type).toBe(PublicHomePage);
 });
 it('uses WEACT public metadata for the bare root',async()=>{
  await expect(generateMetadata({searchParams:Promise.resolve({})})).resolves.toMatchObject({title:{absolute:'함께, 생명을 지키는 일 · 위액트'},alternates:{canonical:'https://weact-new.devfor.link/'}});
 });
 it('renders the Next stories route internally and keeps the legacy category and page',async()=>{
  const result=await HomePage({searchParams:Promise.resolve({view:'stories',tab:'press',page:'3'})});
  const page=pageElement(result);expect(page.type).toBe(h.page);
  await expect(page.props.searchParams).resolves.toEqual({category:'press',page:'3'});
 });
 it('reuses canonical metadata for the original root URL',async()=>{
  h.metadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-new.devfor.link/?view=stories&tab=press&page=3'}});
  await expect(generateMetadata({searchParams:Promise.resolve({view:'stories',tab:'press',page:'3'})})).resolves.toEqual({alternates:{canonical:'https://weact-new.devfor.link/?view=stories&tab=press&page=3'}});
  expect(h.metadata).toHaveBeenCalledWith({searchParams:expect.any(Promise)});
 });
 it('renders the existing public UUID article URL internally with the unchanged UUID',async()=>{
  const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
  const result=await HomePage({searchParams:Promise.resolve({content:id})});
  const page=pageElement(result);expect(page.type).toBe(h.article);
  await expect(page.props.params).resolves.toEqual({id});
  await expect(page.props.searchParams).resolves.toEqual({});
 });
 it('keeps canonical article metadata for the original UUID URL',async()=>{
  const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
  h.articleMetadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-new.devfor.link/?content='+id}});
  await expect(generateMetadata({searchParams:Promise.resolve({content:id})})).resolves.toEqual({alternates:{canonical:'https://weact-new.devfor.link/?content='+id}});
  expect(h.articleMetadata).toHaveBeenCalledWith({params:expect.any(Promise),searchParams:expect.any(Promise)});
 });
 it('renders a fixed public page for the original root view URL',async()=>{
  const result=await HomePage({searchParams:Promise.resolve({view:'about'})});
  const page=pageElement(result);expect(page.type).toBe(h.fixed);
  await expect(page.props.params).resolves.toEqual({page:'about'});
  await expect(page.props.searchParams).resolves.toEqual({});
 });
 it('uses public page metadata for the original root view URL',async()=>{
  h.fixedMetadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-new.devfor.link/?view=about'}});
  await expect(generateMetadata({searchParams:Promise.resolve({view:'about'})})).resolves.toEqual({alternates:{canonical:'https://weact-new.devfor.link/?view=about'}});
  expect(h.fixedMetadata).toHaveBeenCalledWith({params:expect.any(Promise),searchParams:expect.any(Promise)});
 });
});
