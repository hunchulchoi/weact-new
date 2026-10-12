import {expect,it} from 'vitest';
import {parseFragment} from 'parse5';
import {restoreLegacyStoryParagraphs} from '@/server/legacy-story-paragraphs';
import fixture from './fixtures/legacy-story-flat-body.json';
function text(html:string){const walk=(n:ReturnType<typeof parseFragment>['childNodes'][number]):string=>'value' in n?n.value:'childNodes' in n?n.childNodes.map(walk).join(' '):'';return parseFragment(html).childNodes.map(walk).join(' ').replace(/\s+/g,' ').trim();}
it('recovers five original paragraphs without changing any article text or emoji',()=>{const body=restoreLegacyStoryParagraphs(fixture.html,fixture.sourceUrl);expect(body.match(/<p>/g)).toHaveLength(5);expect(text(body)).toBe(text(fixture.html));expect(body).toContain('관심 부탁드립니다!❤️</p>');expect(body).not.toContain('<img');});
it('does not reformat user edits, existing rich text or a foreign source',()=>{for(const html of [fixture.html.replace('산불','수정한 산불'),'<p>사용자가 직접 쓴 내용</p>',fixture.html.replace('<p>','<p class="custom">'),fixture.html.replace('산불','<strong>산불</strong>'),'<h2>제목</h2>'+fixture.html])expect(restoreLegacyStoryParagraphs(html,fixture.sourceUrl)).toBe(html);expect(restoreLegacyStoryParagraphs(fixture.html,'https://other.test')).toBe(fixture.html);});
