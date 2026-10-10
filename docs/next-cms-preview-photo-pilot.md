# CP112 사진 미리보기 격리 검수 자료

MVP #60/#73. 소유한 시험 계정 2개·초안 4개·첨부 복제 8개로 단일 사진과 갤러리의 미리보기 흐름을 검수한다. 기존 CmsMedia manifest와 객체는 GET만 빌려 쓰며 S3 PUT/DELETE를 하지 않는다. 원본 글·첨부·metadata 및 고객 도메인/contents 전체 hash를 보존한다. 일반 쓰기 gate는 disabled다.

setup/verify/session/cleanup은 stage 전용 opt-in과 승인된 DB/S3 endpoint를 요구한다. 요청별 journal과 소유 표식을 확인해 정리하며, 소유를 증명할 수 없는 중간 삽입 자료를 추정해서 삭제하지 않는다. 세션은 run-bound AES-GCM 봉투로 반환하며 raw cookie는 신뢰된 실행 도구 RAM에서만 해독한다.

오프라인 TDD 10 tests PASS/1 live SKIP. Root 동일 결과와 PHP syntax를 재확인했다. 실제 WP body serialization/KSES/gallery fixedpoint, GET-only 객체 allowlist와 private 정보 없는 session DTO를 확인했다. 최초 missing fixture RED도 보존했다.

실제 HTTPS 사진 byte/SHA 검증 및 브라우저 decode 검수는 CP110 stage 배포 확인 후 Root 도구로 수행한다. 오프라인 결과만으로 HTTP 또는 브라우저 검수 완료를 주장하지 않는다.
