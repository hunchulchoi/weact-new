import {expect,it} from 'vitest';
import {parseFragment} from 'parse5';
import {restoreLegacyStoryParagraphs} from '@/server/legacy-story-paragraphs';
import fixture from './fixtures/legacy-story-flat-body.json';
function text(html:string){const walk=(n:ReturnType<typeof parseFragment>['childNodes'][number]):string=>'value' in n?n.value:'childNodes' in n?n.childNodes.map(walk).join(' '):'';return parseFragment(html).childNodes.map(walk).join(' ').replace(/\s+/g,' ').trim();}
it('recovers five original paragraphs without changing any article text or emoji',()=>{const body=restoreLegacyStoryParagraphs(fixture.html,fixture.sourceUrl);expect(body.match(/<p>/g)).toHaveLength(5);expect(text(body)).toBe(text(fixture.html));expect(body).toContain('관심 부탁드립니다!❤️</p>');expect(body).not.toContain('<img');});
it('does not reformat user edits, existing rich text or a foreign source',()=>{for(const html of [fixture.html.replace('산불','수정한 산불'),'<p>사용자가 직접 쓴 내용</p>',fixture.html.replace('<p>','<p class="custom">'),fixture.html.replace('산불','<strong>산불</strong>'),'<h2>제목</h2>'+fixture.html])expect(restoreLegacyStoryParagraphs(html,fixture.sourceUrl)).toBe(html);expect(restoreLegacyStoryParagraphs(fixture.html,'https://other.test')).toBe(fixture.html);});

import {legacyStoryPhotoPlacements,restoreLegacyStoryEditorBody} from '@/server/legacy-story-paragraphs';
it('retains every allowed catalogue photo when the paragraph layout is absent, mismatched or partial',()=>{
 const references=Array.from({length:3},(_,index)=>({source_url:`https://weactkorea.org/base/component/board/board_18/u_image/1/photo-${index}.jpg`,alt_text:'현장 사진',rights_status:index===2?'rejected':'pending'}));
 for(const body of ['<p>가져온 본문</p>','<h2>원문 제목</h2><p><strong>중요한 내용</strong></p>']){
  const placements=legacyStoryPhotoPlacements(body,'https://weactkorea.org/base/board/thehome_read.php?com_board_idx=1&com_board_id=18',references);expect(placements).toEqual([{ordinal:0,before:0,alt:'현장 사진'},{ordinal:1,before:0,alt:'현장 사진'}]);
  const restored=restoreLegacyStoryEditorBody(body,'https://weactkorea.org/base/board/thehome_read.php?com_board_idx=1&com_board_id=18',{resource:'stories.animal_updates',id:'legacy:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'},references);expect(restored.match(/<img /g)).toHaveLength(2);expect(restored).toContain(body);
 }
});
it('appends an unplaced reference after the verified original paragraphs without dropping known positions',()=>{
 const layout=(awaitLayout())[fixture.sourceUrl];const references=layout.images.map(i=>({source_url:i.sourceUrl,alt_text:'사진',rights_status:'pending'}));references.push({source_url:'https://weactkorea.org/base/component/board/board_16/u_image/192/missing.jpg',alt_text:'추가 사진',rights_status:'pending'});
 const placements=legacyStoryPhotoPlacements(fixture.html,fixture.sourceUrl,references);expect(placements).toHaveLength(7);expect(placements.slice(0,6).map(p=>p.before)).toEqual([0,0,0,1,1,1]);expect(placements[6]).toMatchObject({ordinal:6,before:5});
});
import layouts from '@/server/data/legacy-story-paragraphs.json';
function awaitLayout(){return layouts as Record<string,{images:{sourceUrl:string}[]}>;}
