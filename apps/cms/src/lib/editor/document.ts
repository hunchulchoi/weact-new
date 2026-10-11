import type { EditorDocument, StoryCategory } from '@/contracts/cms';

export const CATEGORIES: Record<StoryCategory, string> = {
  rescue: '구조 소식',
  animal_updates: '동물 소식',
  press: '언론 보도',
  notice: '공지사항',
  report: '활동 보고',
};

export function isStoryResource(document: EditorDocument): boolean {
  return document.resource.startsWith('stories.');
}

/** Text used for the current status chip; status comes from the server document. */
export function statusLabel(document: EditorDocument): string {
  return { publish: '공개', draft: '초안', private: '비공개', pending: '검토 대기', future: '예약', trash: '휴지통', archived: '보관됨', hidden: '숨김' }[document.status];
}
