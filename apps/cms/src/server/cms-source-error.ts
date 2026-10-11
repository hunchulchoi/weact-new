export class CmsSourceError extends Error {
  constructor(public code: 'SOURCE_UNAVAILABLE' | 'AUTH_REQUIRED' | 'WRITE_DISABLED' | 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_REQUEST' | 'CONFLICT' | 'UNSUPPORTED_CONTENT', public status: number) {
    super(code === 'CONFLICT' ? '다른 곳에서 수정된 글입니다. 입력은 그대로 유지됩니다.' : code === 'UNSUPPORTED_CONTENT' ? '원문 구조를 보존하기 위해 저장을 중단했습니다.' : code === 'AUTH_REQUIRED' ? '로그인이 필요합니다.' : code === 'FORBIDDEN' ? '접근 권한이 없습니다.' : code === 'NOT_FOUND' ? '자료를 찾을 수 없습니다.' : code === 'INVALID_REQUEST' ? '요청 형식을 확인해 주세요.' : code === 'WRITE_DISABLED' ? '저장 연결을 준비 중입니다.' : '자료를 불러올 수 없습니다. 다시 시도해 주세요.');
    this.name = 'CmsSourceError';
  }
}
