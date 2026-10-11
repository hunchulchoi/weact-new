# WordPress 독립 CMS 초안 application service (#53/#54)

`OwnedCmsDraftService`는 framework-free TypeScript 서비스다. WordPress bootstrap,
HTTP, DB driver, 파일 저장, Next route 및 실제 backend activation을 사용하지 않는다.
새 UUID 소유 초안의 생성·CAS 수정·원자 리비전·동일 요청 재시도를 실제로 조합한다.

## API와 데이터 경계

- `create({mutationId,resource,title,body})`: lowercase UUID4 mutation ID와 실제 소식
  5개 resource만 받는다. 콘텐츠 ID는 service의 trusted `newId()` factory에서 만들며
  기본은 Web Crypto `randomUUID()`다. 클라이언트 콘텐츠 ID·actor·게시 intent는 거절한다.
- `update({id,version,mutationId,resource,title,body})`: service-owned UUID와 양수 safe
  integer version을 받는다. 같은 resource의 현재 draft만 version+1로 수정한다.
- `read({resource,id})`: UUID와 정확한 resource를 함께 받고, 동일한 current-principal
  authority를 요청 전·transaction 안에서 read 전후·transaction 완료 후 다시 확인한다.
  storage 조회 결과는 기존 private draft validator로 검증하며, resource가 다르거나 행이
  없으면 `null`을 반환한다. 수정·리비전·영수증을 쓰지 않는다. 이 service-only detail
  read는 아직 HTTP route나 public content reader에 연결하지 않았다.
- 결과 `{draft,replayed}`의 `source:'next'`와 숫자 version은 **이 새 서비스의 계약**이다.
  기존 `wp:N`, WP public UUID, SHA256 native CAS와 같은 것으로 변환하지 않는다.
  UUID처럼 생긴 row도 source가 WordPress이면 수정하지 않는다.
- 제목은 최대300 Unicode scalar/1200 UTF8 bytes, 빈 ASCII-space 제목·제어 문자·잘못된
  Unicode를 거절한다. 본문은 최대2MiB UTF8, LF/TAB/CR을 허용한다. 문자열은 trim이나
  HTML 변환 없이 정확히 보존한다. 이 body는 private original이며 정화된 HTML·공개
  표시·사진·링크 grant가 아니다. 아직 renderer/HTML sanitizer를 연결하지 않았다.
- decoded application input의 정확한 key/type만 검증한다. HTTP raw duplicate keys,
  integer lexeme, request byte cap/Origin/CSRF는 미래 실제 route decoder의 책임이다.

## 인가와 transaction

Trusted authority port는 현재 principal을 인증하고 정확한 operation/resource/object를
다시 인가해야 한다. create의 object ID는 null이며 read/update는 요청 UUID를 그대로
인가 대상으로 전달한다. actor ID는 불투명한 인증 주체 key이고
새 DB author_ref 형식이나 관리자 역할을 발명하지 않는다. authority SHA frame은 요청
전·transaction 시작·최종 write/readback·COMMIT 뒤에 비교하며 영구 grant가 아니다.
현재 인가가 null이면403, 고정 AUTH_REQUIRED 오류면401, 예상 밖 예외는 원문 없이503이다.

Repository port는 fresh locked draft/actor-scoped mutation receipt/revision을 읽는다.
detail read는 이 repository의 단일 locked row read만 사용하며 private draft를 반환하기
전에 transaction 내부와 완료 뒤 authority frame을 재확인한다. 누락·resource 불일치 결과는
본문/author/timestamp를 호출자에게 돌려주지 않는다.
초안 insert 또는 `id AND version` CAS, revision, receipt를 **같은 transaction**에서
쓴다. 저장한 세 record의 exact readback과 마지막 fresh authority를 통과해야 callback이
완료된다. callback 예외는 셋 모두 롤백해야 한다. 생성 UUID 충돌과 stale CAS는409다.
리비전은 private before/after 원문이며 UI로 반환하지 않는다.

Receipt는 고정 metadata `mutationId,actorId,operation,resource,draftId,beforeVersion,
afterVersion,requestHash,draftDigest`만 보관한다. 제목/본문/자격정보를 다시 저장하지 않는다.
Web Crypto SHA256은 canonical field-order command+actor+service UUID+expected version과
현재 draft snapshot을 각각 fingerprint한다. full command 문자열은 digest 계산 중 RAM에만
있다. 같은 actor·정확한 payload·현재 saved draft digest·revision일 때만 replay된다.
retry는 생성 ID factory를 다시 호출하지 않고 receipt의 기존 UUID를 사용한다. 변경된
payload/actor 범위/현재 version·본문은 old receipt로 덮어쓰지 못한다.

Service는 callback이나 commit을 자동 재실행하지 않는다. 모호한 COMMIT은503이며 현재
동일 mutation ID의 명시적 retry가 원본 receipt를 검증한다. COMMIT 뒤 권한 철회는 private
성공 결과를 숨기고 보상 쓰기를 하지 않는다. 인가 callback과 DB commit 사이의 전역 CAS를
보장하지 않는다. 실제 adapter가 session/policy row locking이나 동등한 atomic fence를
설계해야 한다. 동기 작업/port를 hard preempt하는 deadline도 이 모듈이 제공하지 않는다.

## 실제 배포에 필요한 입력 — 미구현

1. 승인된 Postgres 대상과 additive migration 적용·롤백 계획. 현재 `weact_cms` migration은
   추가됐지만 적용하지 않았다. Root의 기존 읽기 전용 Stage 조사에서는 default postgres DB에
   app table과 weact DB가 없었다. 이번 변경은 DB provisioning/migration/실제 저장을 수행하지 않았다.
2. UUID 단일 정본 registry와 actor/resource/object별 WP 독립 인증·인가/session 철회 구현.
   기존 WP-owned corpus는 읽기 전용 legacy이며 이 service로 자동 이관하지 않는다.
3. Added `PostgresDraftRepository`는 real `pg` driver 없이 minimal injected query client를
   사용한다. Unique actor+mutation, UUID uniqueness, locked read/CAS affected-row1,
   revision/receipt atomicity, absent-key serialization, transaction isolation과 ambiguous
   commit을 실제 승인된 Postgres에서 검증해야 한다. Fake client 통과는 SQL syntax 또는
   PostgreSQL 원자성 실증이 아니다. private 원문/리비전 보존·암호화·보관 기간도 확정해야 한다.
4. 기존 CMS UI DTO와 신규 UUID/숫자 version 간 명시적인 adapter, strict HTTP decoder,
   bounded private response/Origin/CSRF 및 raw body 표시/sanitize/사진 grant 경계.
5. 단일 writer 전환, 공개 lifecycle/date 정책, 검색·캐시 이벤트 처리와 actual acceptance.

현재 live route/provider wiring과 기존 contents projection에 대한 직접 쓰기는 없다.
이 구현으로 WordPress 런타임 제거나 전체 CMS cutover가 완료됐다고 주장하지 않는다.

## 오프라인 검증

지정된 pushed HEAD `a9370a9f379242bf2653fb7c163feb039f446e1c`의 별도 detached worktree에서
missing service module RED와 client-supplied creation ID→service factory 계약 RED를 먼저
기록했다. 실제 service+atomic fake repository를 사용해 권한 거절, stale CAS, 정확 retry,
원자 롤백, late revoke, 모호 commit, 누락 revision/receipt, UUID collision, legacy 불변,
UTF8 bounds와 private content 없는 fixed receipt를 검사한다. Node24/Vitest maxWorkers=1.
Stage/DB/Plane/HTTP/배포/push는 수행하지 않는다.

`9dc91fd` 기반 read-only detail slice의 TDD RED에서는 서비스의 `read` method 부재로 신규
9개 케이스가 실패했다. 이후 read 입력 검증, 정확한 resource/UUID authority, private row
validation, missing/resource mismatch null 동작, transaction 전·안·후 frame 재검사를 추가했다.
서비스·Postgres repository fake-client 2개 suite/81개 테스트와 TypeScript 검사가 통과했다.
통합 fake read는 advisory lock + parameterized UUID SELECT만 수행하고 어떠한 write도 하지
않는다. 실제 Postgres·authority backend·HTTP route·Stage는 이 테스트 범위가 아니다.
