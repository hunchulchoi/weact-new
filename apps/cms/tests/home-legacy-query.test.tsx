import {describe,expect,it,vi} from 'vitest';
import type {ReactElement,ReactNode} from 'react';
import HomePage,{generateMetadata} from '@/app/page';
import {PublicHomePage} from '@/components/PublicHomePage';
import {PublicPopupLayer} from '@/components/PublicPopupLayer';

const h=vi.hoisted(()=>({page:vi.fn(),metadata:vi.fn(),article:vi.fn(),articleMetadata:vi.fn(),fixed:vi.fn(),fixedMetadata:vi.fn(),animals:vi.fn(),animalsMetadata:vi.fn()}));
vi.mock('@/app/public/stories/page',()=>({default:h.page,generateMetadata:h.metadata}));
vi.mock('@/app/public/content/[id]/page',()=>({default:h.article,generateMetadata:h.articleMetadata}));
vi.mock('@/app/public/pages/[page]/page',()=>({default:h.fixed,generateMetadata:h.fixedMetadata}));
vi.mock('@/app/public/animals/page',()=>({default:h.animals,generateMetadata:h.animalsMetadata}));
vi.mock('@/components/PublicPopupLayer',()=>({PublicPopupLayer:function MockPopupLayer(){return null;}}));


function primary(node:ReactElement){
 const props=node.props as {children?:ReactNode};
 const children=Array.isArray(props.children)?props.children:[props.children];
 const first=children.find(child=>!!child&&typeof child==='object'&&'type'in(child as object)) as ReactElement|undefined;
 if(!first)throw new Error('missing primary child');
 return first as ReactElement & {type:unknown;props:Record<string,unknown>};
}

describe('home route preserves the canonical root stories query',()=>{
 it('renders the public WEACT home for a bare root request',async()=>{
  const result=primary(await HomePage({searchParams:Promise.resolve({})}) as ReactElement);
  expect(result.type).toBe(PublicHomePage);
 });
 it('uses WEACT public metadata for the bare root',async()=>{
  await expect(generateMetadata({searchParams:Promise.resolve({})})).resolves.toMatchObject({title:{absolute:'함께, 생명을 지키는 일 · 위액트'},alternates:{canonical:'https://weact-next.devfor.link/'}});
 });
 it('renders the Next stories route internally and keeps the legacy category and page',async()=>{
  const result=primary(await HomePage({searchParams:Promise.resolve({view:'stories',tab:'press',page:'3'})}) as ReactElement);
  expect(result.type).toBe(h.page);
  await expect(result.props.searchParams as Promise<unknown>).resolves.toEqual({category:'press',page:'3'});
 });
 it('reuses canonical metadata for the original root URL',async()=>{
  h.metadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-next.devfor.link/?view=stories&tab=press&page=3'}});
  await expect(generateMetadata({searchParams:Promise.resolve({view:'stories',tab:'press',page:'3'})})).resolves.toEqual({alternates:{canonical:'https://weact-next.devfor.link/?view=stories&tab=press&page=3'}});
  expect(h.metadata).toHaveBeenCalledWith({searchParams:expect.any(Promise)});
 });
 it('renders the existing public UUID article URL internally with the unchanged UUID',async()=>{
  const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
  const result=primary(await HomePage({searchParams:Promise.resolve({content:id})}) as ReactElement);
  expect(result.type).toBe(h.article);
  await expect(result.props.params as Promise<unknown>).resolves.toEqual({id});
  await expect(result.props.searchParams as Promise<unknown>).resolves.toEqual({});
 });
 it('keeps canonical article metadata for the original UUID URL',async()=>{
  const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
  h.articleMetadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-next.devfor.link/?content='+id}});
  await expect(generateMetadata({searchParams:Promise.resolve({content:id})})).resolves.toEqual({alternates:{canonical:'https://weact-next.devfor.link/?content='+id}});
  expect(h.articleMetadata).toHaveBeenCalledWith({params:expect.any(Promise),searchParams:expect.any(Promise)});
 });
 it('renders a fixed public page for the original root view URL',async()=>{
  const result=primary(await HomePage({searchParams:Promise.resolve({view:'about'})}) as ReactElement);
  expect(result.type).toBe(h.fixed);
  await expect(result.props.params as Promise<unknown>).resolves.toEqual({page:'about'});
  await expect(result.props.searchParams as Promise<unknown>).resolves.toEqual({});
 });
 it('uses public page metadata for the original root view URL',async()=>{
  h.fixedMetadata.mockResolvedValueOnce({alternates:{canonical:'https://weact-next.devfor.link/?view=about'}});
  await expect(generateMetadata({searchParams:Promise.resolve({view:'about'})})).resolves.toEqual({alternates:{canonical:'https://weact-next.devfor.link/?view=about'}});
  expect(h.fixedMetadata).toHaveBeenCalledWith({params:expect.any(Promise),searchParams:expect.any(Promise)});
 });
 it('renders the adopt list for the original ?view=adopt URL',async()=>{
  const result=primary(await HomePage({searchParams:Promise.resolve({view:'adopt'})}) as ReactElement);
  expect(result.type).toBe(h.animals);
  await expect(result.props.searchParams as Promise<unknown>).resolves.toEqual({tab:'available',page:'1'});
 });
 it('renders PublicPopupLayer only on the bare root home page',async()=>{
  const homeResult=await HomePage({searchParams:Promise.resolve({})}) as ReactElement;
  const homeChildren=Array.isArray(homeResult.props.children)?homeResult.props.children:[homeResult.props.children];
  expect(homeChildren.some((child: unknown)=>Boolean(child&&typeof child==='object'&&'type'in child&&(child as {type:unknown}).type===PublicPopupLayer))).toBe(true);

  const storiesResult=await HomePage({searchParams:Promise.resolve({view:'stories'})}) as ReactElement;
  const storiesChildren=Array.isArray(storiesResult.props.children)?storiesResult.props.children:[storiesResult.props.children];
  expect(storiesChildren.some((child: unknown)=>Boolean(child&&typeof child==='object'&&'type'in child&&(child as {type:unknown}).type===PublicPopupLayer))).toBe(false);

  const articleResult=await HomePage({searchParams:Promise.resolve({content:'c1f25310-f478-4e61-9bc7-e3b120f153fd'})}) as ReactElement;
  const articleChildren=Array.isArray(articleResult.props.children)?articleResult.props.children:[articleResult.props.children];
  expect(articleChildren.some((child: unknown)=>Boolean(child&&typeof child==='object'&&'type'in child&&(child as {type:unknown}).type===PublicPopupLayer))).toBe(false);
 });
});
