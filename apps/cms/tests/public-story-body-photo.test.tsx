import {expect,it} from 'vitest';
import {render,fireEvent} from '@testing-library/react';
import {PublicRichContentArticle} from '@/components/PublicRichContentArticle';
import {legacyStoryPhotoPlacements,restoreLegacyStoryParagraphs} from '@/server/legacy-story-paragraphs';
import {OwnedDraftHtmlPreviewRenderer} from '@/infrastructure/owned-draft-html-preview-renderer';
import layouts from '@/server/data/legacy-story-paragraphs.json';
import fixture from './fixtures/legacy-story-flat-body.json';
const id='7f2c1dd0-ee14-4f91-86b9-e403868d0579',version='sha256:'+'a'.repeat(64);
it('renders all six source photos in paragraph order without duplicating the selected cover',async()=>{
 const images=(layouts as Record<string,{images:{sourceUrl:string}[]}>)[fixture.sourceUrl]!.images;
 const references=images.map(i=>({source_url:i.sourceUrl,alt_text:'구조 현장 사진',rights_status:'pending'}));
 const photos=legacyStoryPhotoPlacements(fixture.html,fixture.sourceUrl,references),body=await new OwnedDraftHtmlPreviewRenderer().render(restoreLegacyStoryParagraphs(fixture.html,fixture.sourceUrl));
 const view=render(<PublicRichContentArticle content={{publicId:id,version,kind:'story',category:'rescue',title:'경북 산청, 의성 구조 소식',summary:'',publication:'published',publishedAt:null,modifiedAt:'2026-10-12T00:00:00Z',...body}} showPhoto inlinePhotos={photos}/>);
 const region=view.container.querySelector('.weact-public-rich-body')!;expect([...region.children].map(n=>n.tagName)).toEqual(['FIGURE','FIGURE','FIGURE','P','FIGURE','FIGURE','FIGURE','P','P','P','P']);
 expect(view.container.querySelectorAll('img')).toHaveLength(6);expect(view.container.querySelectorAll('.weact-article-photo')).toHaveLength(0);
 for(const [ordinal,image] of [...view.container.querySelectorAll('img')].entries()){const url=new URL(image.getAttribute('src')!,'https://example.test');expect(url.pathname).toBe('/public/story-photos/'+id);expect(url.searchParams.get('ordinal')).toBe(String(ordinal));expect(url.searchParams.get('documentVersion')).toBe(version);expect(image.alt).toBe('구조 현장 사진');}
 fireEvent.error(region.querySelector('img')!);expect(region.textContent).toContain('본문 사진을 불러올 수 없습니다.');expect(region.querySelectorAll('img')).toHaveLength(5);
});
