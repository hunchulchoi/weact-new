/** Server-side save/preview failures carry a public code; the raw message stays out of the UI. */
export class EditorRequestError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
    this.name = 'EditorRequestError';
  }
}

const MESSAGES: Record<string, string> = {
  CONFLICT: '다른 곳에서 수정된 글입니다. 입력은 그대로 유지됩니다. 최신 글을 확인한 뒤 다시 저장해 주세요.',
  FORBIDDEN: '이 글을 수정할 권한이 없습니다. 입력은 그대로 유지됩니다.',
  AUTH_REQUIRED: '로그인이 필요하거나 세션이 만료되었습니다. 입력은 그대로 유지됩니다. 다시 로그인해 주세요.',
};

export function editorErrorMessage(cause: unknown): string {
  if (cause instanceof EditorRequestError && MESSAGES[cause.code]) return MESSAGES[cause.code];
  return '처리하지 못했습니다. 잠시 후 다시 시도해 주세요. 입력은 그대로 유지됩니다.';
}
