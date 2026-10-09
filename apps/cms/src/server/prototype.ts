import 'server-only';
import type { CmsResource, EditorDocument, StoryCategory } from '@/contracts/cms';
import { prepareForEditor } from './content-compatibility';

export function prototypeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WEACT_CMS_PROTOTYPE_ENABLED === '1';
}
const categories: [StoryCategory, string][] = [['rescue', '구조 소식'], ['animal_updates', '구조 동물 소식'], ['press', '언론 보도'], ['notice', '공지사항'], ['report', '활동 보고']];
export function prototypeResources(): CmsResource[] {
  return [
    { id: 'about', label: '위액트 소개', group: '홈페이지 안내', type: 'page', placement: '위액트 소개', publicUrl: 'https://weact-new.devfor.link/?view=about', operations: { view: true, create: false, edit: true, delete: false } },
    ...categories.map(([category, label]): CmsResource => ({ id: `stories.${category}`, label, group: '활동 소식', type: 'stories', placement: `우리의 활동 · ${label}`, publicUrl: `https://weact-new.devfor.link/?view=stories&tab=${category}`, operations: { view: true, create: true, edit: true, delete: false } })),
  ];
}
export function prototypeDocuments(): EditorDocument[] {
  const make = (id: string, title: string, resource: string, category: StoryCategory | null, html: string, status: EditorDocument['status'] = 'draft'): EditorDocument => {
    const safe = prepareForEditor(html);
    return { id: `prototype:${id}`, title, resource, category, html: safe.html, compatibility: safe.compatibility,
      source: 'wordpress', sourceId: null, publicId: null, author: '화면 검토용 예시',
      createdAt: '2026-10-09T00:00:00Z', modifiedAt: '2026-10-09T00:00:00Z', publishedAt: status === 'publish' ? '2026-10-09T00:00:00Z' : null,
      publicUrl: null, version: 'fixture:1', status, operations: { view: true, create: true, edit: true, delete: false } };
  };
  return [
    make('draft', '구조 현장 기록 — 편집 예시', 'stories.rescue', 'rescue', '<h2>현장 구조 이야기</h2><p>이 글은 화면 검토용 예시입니다. 실제 수집 자료와 연결되지 않습니다.</p><p>제목과 본문을 수정하고 표를 넣어 편집 도구를 확인해 보세요.</p>'),
    make('legacy', '캡션과 병합 표 보존 — 읽기 예시', 'stories.rescue', 'rescue', '<table><caption>활동표</caption><tbody><tr><td colspan="2">원문에서 병합된 셀</td></tr></tbody></table>'),
    make('about', '위액트 소개 — 편집 예시', 'about', null, '<h2>함께 행동하는 위액트</h2><p>위액트 소개 화면을 위한 검토용 예시입니다.</p>', 'publish'),
    ...categories.slice(1).map(([category, label]) => make(category, `${label} — 편집 예시`, `stories.${category}`, category, '<p>화면 검토용 예시 본문입니다.</p>')),
  ];
}
