/** Safe, source-neutral error shared by PostgreSQL-backed public readers. */
export class PublicContentSourceError extends Error{
 constructor(public readonly code:'SOURCE_UNAVAILABLE'|'NOT_FOUND'|'INVALID_REQUEST'|'CONFLICT',public readonly status:400|404|409|503){super(code==='NOT_FOUND'?'자료를 찾을 수 없습니다.':code==='INVALID_REQUEST'?'요청 형식을 확인해 주세요.':code==='CONFLICT'?'자료가 변경되었습니다. 다시 불러와 주세요.':'자료를 불러올 수 없습니다. 다시 시도해 주세요.');this.name='PublicContentSourceError';}
}
