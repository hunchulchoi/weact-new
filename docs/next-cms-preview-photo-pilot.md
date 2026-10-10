# CP112 사진 미리보기 격리 검수 자료

MVP #60/#73. 소유한 시험 계정 2개·초안 4개·첨부 복제 8개로 단일 사진과 갤러리의 미리보기 흐름을 검수한다. 기존 CmsMedia manifest와 객체는 GET만 빌려 쓰며 S3 PUT/DELETE를 하지 않는다. 원본 글·첨부·metadata 및 고객 도메인/contents 전체 hash를 보존한다. 일반 쓰기 gate는 disabled다.

setup/verify/session/cleanup은 stage 전용 opt-in과 승인된 DB/S3 endpoint를 요구한다. 요청별 journal과 소유 표식을 확인해 정리하며, 소유를 증명할 수 없는 중간 삽입 자료를 추정해서 삭제하지 않는다. 세션은 run-bound AES-GCM 봉투로 반환하며 raw cookie는 신뢰된 실행 도구 RAM에서만 해독한다.

오프라인 TDD 10 tests PASS/1 live SKIP. Root 동일 결과와 PHP syntax를 재확인했다. 실제 WP body serialization/KSES/gallery fixedpoint, GET-only 객체 allowlist와 private 정보 없는 session DTO를 확인했다. 최초 missing fixture RED도 보존했다.

실제 HTTPS 사진 byte/SHA 검증 및 브라우저 decode 검수는 CP110 stage 배포 확인 후 Root 도구로 수행한다. 오프라인 결과만으로 HTTP 또는 브라우저 검수 완료를 주장하지 않는다.

## 실제 stage 검수

초기 source-unavailable FAIL의 원인은 fixture가 실제 card_640 대신 detail_640 이름을 요구한 것이다. 기존 객체 자체는 GET/SHA/MIME 검사가 정상이었다. 실제 CmsMedia 파생 이름과 valid WebP를 사용하는 회귀 테스트 RED 후 수정했고, 오프라인 11 PASS/1 live SKIP다. 첫 실패는 setup baseline이 없어 hash 확인을 cleanupFailed로 기록했으나 잔여 자료 7종은 모두 0이었다. baseline을 먼저 확보한 재실행은 실패 후에도 7종 0과 고객 hash 보존을 확인했다. 실패 증거를 삭제하지 않았다.

run 8a9952b1-d94f-4e0f-a705-6ab671c9cd53: 92.021초 PASS. stage CP110 d30e8cc4b5618168b117bdd03cf67e99c4dde028에서 native 검수 및 실제 HTTPS 33 requests를 수행했다. 현재 저장된 정본만 표시, 원래 제목과 사진 identity 3개 유지, 사진 바이트/SHA/크기 확인, stale409·외부 소유404·익명401·저장503을 확인했다.

Headless Chromium 실제 브라우저에서 1200px/500px 각각 사진 3개가 decode되어 Blob URL로 표시됐고 창 닫기 후 이미지가 제거됐다. 캡처도 확인했다. 이 검수는 원래 Windows/Mac IME 전체 수용이나 전체 고객 계정 이전의 완료 증거는 아니다. 사용한 소유 시험 계정 2개·초안 4개·첨부 8개와 sessions/revisions/projections/journal은 정리 후 모두 0, 고객 도메인·contents·native posts/meta hash 보존, S3 PUT/DELETE/DDL 0이다.

proof: artifacts/next-cms-cp112-preview-8a9952b1-d94f-4e0f-a705-6ab671c9cd53-proof.json. 캡처: artifacts/next-cms-cp112-8a9952b1-d94f-4e0f-a705-6ab671c9cd53-{1200,500}.png.
