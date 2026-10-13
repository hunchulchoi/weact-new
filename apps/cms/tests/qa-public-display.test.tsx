import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {publicDisplayText,publicDisplaySummary,redundantSummary} from '@/lib/public-display-text';
import {sanitizeOwnedDraftHtml} from '@/lib/owned-draft-sanitize';
import {ownedPublicationPhotos} from '@/server/owned-publication-photos';
import {OwnedDraftHtmlPreviewRenderer} from '@/infrastructure/owned-draft-html-preview-renderer';
import {PublicRichBody} from '@/components/PublicRichBody';
import {PublicRichContentArticle} from '@/components/PublicRichContentArticle';
const id='abcdef12-1234-4234-8234-123456789012';
describe('QA public display regressions',()=>{
 it('decodes numeric/named/double encoded entities without interpreting markup',()=>{
  expect(publicDisplayText('가영이를 소개합니다&#128420; &amp;lt;둘리&amp;gt;')).toBe('가영이를 소개합니다🖤 <둘리>');
  expect(publicDisplayText('<script>literal</script>')).toBe('<script>literal</script>');
 });
 it('does not expose crawler fallback summaries',()=>{expect(publicDisplaySummary('[목록 수집 요약] 내부 문구')).toBe('');expect(publicDisplaySummary('실제 요약')).toBe('실제 요약');});
 it('suppresses summaries that repeat the opening body',()=>{expect(redundantSummary('공개 노출 테스트 본문입니다.','공개 노출 테스트 본문입니다.')).toBe(true);expect(redundantSummary('본문 첫 문장','본문 첫 문장 다음 문장')).toBe(true);expect(redundantSummary('별도 요약','본문')).toBe(false);});
 it('removes executable stored HTML and retains supported editor formatting',()=>{
  const value=sanitizeOwnedDraftHtml('<script>alert(1)</script><p onclick="x()" style="text-align:center;color:red">안전 <u>본문</u></p><img src=x onerror=alert(2)><a href="javascript:alert(3)">링크</a><iframe src="https://evil.test"></iframe><svg onload="x()"></svg>');
  expect(value).not.toMatch(/script|alert|onclick|onerror|javascript|iframe|svg|color/);expect(value).toContain('<u>본문</u>');expect(value).toContain('text-align:center');
 });
 it('preserves owned photo metadata and responsive source attributes on save',()=>{
  const body=`<figure data-owned-cms-photo="1" data-asset-id="${id}" data-asset-version="1" data-variants="{}"><img src="/api/cms/owned-media/${id}?variant=detail_960&amp;sha=x" srcset="/api/cms/owned-media/${id}?variant=card_320&amp;sha=y 320w" sizes="(max-width: 760px) 100vw, 760px" alt="사진"><figcaption>사진 설명</figcaption></figure>`;
  expect(sanitizeOwnedDraftHtml(body).replace(' />','>')).toBe(body);
 });
 it('binds inline photos to the body position and leaves their caption out of text projection',async()=>{
  const body=`<p>첫 문장</p><figure data-owned-cms-photo="1" data-asset-id="${id}"><img alt="첫 사진"><figcaption>설명</figcaption></figure><p>다음 문장</p>`;
  expect(await ownedPublicationPhotos(body)).toEqual([{ordinal:0,before:1,assetId:id,alt:'첫 사진',caption:'설명'}]);
  const rendered=await new OwnedDraftHtmlPreviewRenderer().render(body);expect(rendered.document.content).toHaveLength(2);expect(JSON.stringify(rendered.document)).not.toContain('설명');
 });
 it('keeps alignment and all owned gallery photo positions',async()=>{
  const body=`<p style="text-align:right">문장</p><div data-owned-cms-gallery="1"><figure data-owned-cms-photo="1" data-asset-id="${id}"><img alt="1"></figure><figure data-owned-cms-photo="1" data-asset-id="abcdef12-1234-4234-8234-123456789013"><img alt="2"></figure></div>`;
  const result=await new OwnedDraftHtmlPreviewRenderer().render(body);expect(result.document.content[0]).toMatchObject({attrs:{textAlign:'right'}});expect(result.document.content).toHaveLength(1);expect(await ownedPublicationPhotos(body)).toMatchObject([{before:1,alt:'1'},{before:1,alt:'2'}]);
 });
 it('renders a body once and routes confirmed photos through the version-bound public endpoint',()=>{
  const body='공개 노출 테스트 본문입니다.',version='sha256:'+'a'.repeat(64);
  const html=renderToStaticMarkup(<PublicRichContentArticle content={{publicId:id,kind:'story',category:'rescue',version,title:'테스트',summary:body,document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:body}]}]},omittedMedia:1,omittedLinks:0,publishedAt:null,modifiedAt:'2026-10-13T00:00:00Z',publication:'published'}} ownedPhotos={[{ordinal:0,before:1,alt:'확인한 사진',caption:'사진 설명'}]}/>);
  expect(html.split(body)).toHaveLength(2);expect(html).toContain('/public/owned-photos/'+id);expect(html).toContain('version=sha256%3A');expect(html).toContain('alt="확인한 사진"');
 });
});

it('omits internal collection fallback text in the public body',()=>{const html=renderToStaticMarkup(<PublicRichBody document={{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'[목록 수집 요약] 내부 대체 문구'}]}]}}/>);expect(html).not.toContain('목록 수집 요약');});
