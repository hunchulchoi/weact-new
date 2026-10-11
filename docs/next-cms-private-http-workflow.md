# CP369 — 격리 fixture HTTP workflow 연결

## 구현한 범위

기존 `tests/next_cms_http_helpers.py`의 `target`, `encode_cookie`,
`private_headers`, `safe_json`을 재사용한다. CP77 HTTP runner에 흩어져 있던
초안 저장·재조회에 CP104 private preview를 이어 주는 별도 workflow다.
CP362 계획 생성기와 CP368 읽기 전용 관측을 실행 허가로 바꾸지 않는다.

`run_workflow(base, run, owned_session, *, client_factory, cleanup,
mutation_id=None, now=None)`가 공개 호출이다. 실행 CLI·기본 network transport·
setup 함수가 없다. trusted `client_factory(base, encoded_cookie)`는 기존
`HttpClient`와 같은 `request(path, body=...)` 인터페이스를 제공한다.
이번 테스트는 모의 client만 공급했다. 모듈 import는 HTTP를 실행하지 않는다.

`owned_session`은 기존 CP61/CP77 photo fixture create의 아래 7필드 subset이다.

- `run`, `user`, `post`, `publicId`, `version`, `cookieName`, `cookieValue`
- cookie 원문은 RAM에만 유지한다. 실제 값은 문서·proof·로그에 기록하지 않는다.
- run은 lowercase UUID4, user/post는 positive safe integer, publicId는 lowercase
  domain UUID, version은 sha256 receipt다.
- cookie 이름과 fixture login `nextcms_photo_<runcompact>` 및 유효기간 형식을 확인한다.
  **이는 native HMAC 검증이나 계정 소유 증명이 아니다.** Root가 기존 fixture의
  정확한 생성·journal/session 출처를 검증한 후 공급해야 한다.

현재 origin은 기존 helper 그대로 **`http://127.0.0.1:18082`**만 허용한다.
다른 loopback alias, Stage 공개 hostname, 임의 origin으로 넓히지 않았다.
Root의 후속 private namespace executor가 기존 client를 제공할 수 있지만,
격리 실행·signed native session qualification이 이번 개발에서 완료되지는 않았다.

## 고정 요청 순서

1. `/api/cms/detail?resource=stories.rescue&id=wp%3A<post>` GET
2. `/api/cms/save` POST **한 번**, `intent: draft`
3. 같은 detail GET으로 저장 후 현재 문서 재조회
4. `/api/cms/content/wp%3A<post>/preview` POST

초기 제목은 기존 fixture의 `nextcms_photo_<runcompact> draft`와 일치해야 한다.
해당 fixture에서 이미 허용한 ` 검수 완료` suffix만 붙이고 원래 본문은 유지한다.
외부 입력의 임의 제목·HTML·사진 후보를 받지 않는다. 요청 mutation UUID는
한 번만 결정한다. 오류 후 자동 retry·새 UUID·publish 요청은 없다.

각 문서는 WordPress source/native post/id/publicUUID/resource/category를 동일하게
묶고 draft·공개 URL 없음·현재 view/edit·editable compatibility를 검사한다.
저장 결과는 새 version과 정확한 요청 title/html이어야 한다. author/createdAt/
publishedAt/featuredPhoto/scheduledAt도 유지해야 한다. 재조회 결과는 전체 저장 DTO와
키 순서에 관계없이 동일해야 한다. 미리보기는 현재 id/resource/version/title과
같아야 한다. preview 응답에 `noindex, nofollow, noarchive`를 요구한다.
모든 응답에 private/no-store/Vary Cookie/nosniff/JSON MIME을 요구한다.

이번 workflow는 기본 text/list/table/caption HTML subset만 지원한다. HTMLParser는
허용 구조 이외의 img/iframe/link/network 속성, unknown attrs, 주석 등을 거절한다.
현재 source의 정화 계약을 대신하거나 media authority를 생성하지 않는다.
`photos` DTO나 gallery/photo fixture 수용 검증은 별도 후속이다.

기존 13MiB strict UTF-8/decoded duplicate-key/JSON object 한도에 더해 JSON 문자열
바깥 number lexeme는 canonical nonnegative safe integer만 받는다. 응답 원문·
쿠키·native nonce·실패 body를 safe receipt로 전달하지 않는다. 실제 transport의
stream/deadline/압축 처리는 기존 `HttpClient` 계약이며 이 모듈이 새로 보장하지 않는다.

## 정리 및 증거의 의미

유효 입력의 첫 요청 진입 이후 성공·HTTP 거절·callback 예외·interrupt 모두
`cleanup(run)`을 한 번 호출한다. 초기 입력 자체가 잘못되면 callbacks를 호출하지
않는다. callback은 기존 CP61 cleanup의 exact `{run,residual}` subset을 반환한다.
`users/posts/media/projections/options/s3Objects`는 모두 정수 0이어야 한다.
실패는 고정 오류만 노출하고 workflow PASS를 반환하지 않는다.

이는 **모의 정리 protocol 확인**이다. 숫자 0 반환 자체는 실제 DB/S3 재조회나
고객 보존의 증거가 아니다. Root의 후속 실제 adapter는 owned journal 검사,
전체 고객 before/after census, durable 실패 기록, run-owned cleanup 및 재조회가
필요하다. 이 모듈은 fixture·계정·grant·DB·storage·network를 만들거나 삭제하지 않는다.

반환 safe receipt는 `mockWorkflowVerified`, `mockCleanupVerified`만 true로 인정하며
`actualHttpAcceptance=false`, `customerConservationVerified=false`를 고정한다.
run/owner/publicUUID/versions와 요청 횟수만 포함하고 제목·본문·credentials는 없다.
가짜 signed authority·실제 저장 acceptance·public cutover 완료라는 주장은 하지 않는다.

## TDD

신규 모듈이 없는 baseline에서 실제 import 실패 RED를 기록했다. 모의 HTTP로
고정 경로와 한 번의 draft 저장, owner/version/publicUUID 대사, 전체 재조회 equality,
private preview와 noindex, malformed JSON/정수/UTF-8/한도, no-retry,
cleanup/factory 오류와 interrupt 경계를 검사한다. 기존 CP77 protocol·CP362 planner·
CP365 HTTP stack mock 회귀도 실행한다. Stage/실제 네트워크/DB/S3 실행은 0이다.

최종 신규 10/10, 관련 28/28 PASS, 두 Python 파일 py_compile PASS다.
TypeScript 제품 변경은 없으며 타입 검사를 실행하지 않았다.

로그: `artifacts/next-cms-cp369-private-workflow-{red,green,related}.log`.
