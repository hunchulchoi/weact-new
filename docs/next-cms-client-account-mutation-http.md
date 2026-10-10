# CP329 — 계정 생성·삭제(계정 비활성화) 요청 서버 클라이언트

## 구현 범위

`ClientAccountMutationHttp(origin, fetcher).change(cookieHeader, input, signal?)`는
현재 계정 관리 세션과 계정별 생성·삭제 위임을 확인하고 고정된 native POST를
한 번 호출하는 서버 전용 모듈이다. 실제 UI 저장 버튼, Next route, native writer,
계정 생성, 쓰기 게이트 활성화는 이 체크포인트에 포함하지 않는다.
기존 계정 목록 `canEdit: false`와 fixture 쓰기 설정은 그대로 유지한다.

입력은 기존 `ClientAccountChangeInput` 계약을 그대로 사용한다. 생성은 정확히
7개 필드, 삭제는 5개 필드이며 JSON UTF-8 입력 최대 32 KiB다. 생성 대상은
WordPress의 양의 안전 정수 ID이며 도메인 UUID가 아니다. 요청 원본을 검증한
뒤 복사하므로 대기 중 호출자가 입력 객체를 바꾸어도 전송 내용은 변하지 않는다.

## 정본 조회와 요청 순서

전체 5초 안에서 다음 순서를 실행한다. 각 URL은 신뢰된 설정 origin에 고정하며
외부 요청으로 URL, index, actor, 쿠키 이름을 선택할 수 없다.

1. GET `/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode=accounts`
2. GET `/wp-json/weact/v1/next-cms/client-management?mode=accounts`
3. POST `/wp-json/weact/v1/next-cms/client-management/accounts`
4. 같은 accounts snapshot GET
5. 같은 accounts bootstrap GET

선택된 native CMS 쿠키만 전송한다. Snapshot과 POST에는 현재 nonce를 추가한다.
Fetch는 `credentials: omit`, `cache: no-store`, `redirect: error`다.
해당 작업의 독립 `delegation.create` 또는 `delegation.delete`가 before/after에서
명시적으로 true여야 한다. 생성과 삭제 권한을 서로 추론하지 않는다.
삭제는 물리 `wp_delete_user`가 아니라 계정 비활성화다. 회원과 글·사진의 귀속을
보존하며 native writer가 disabled flag와 세션 철회를 처리한다. 삭제 전
`self`/`last_account_manager` 보호 대상이면 403으로 거절한다. 비활성 대상 또는
대상 부재는 native가 동일 UUID 재전송을 판단하도록 POST까지 전달한다.

응답은 정확한 6개 필드 `{actorId, operation, targetId, version, mutationId, replayed}`다.
현재 actor, 요청 operation/UUID, 삭제 target, 생성 target≠actor를 검증한다.
Version은 lowercase SHA-256 형식이고 입력 before version과 달라야 한다.
현재 after snapshot version과 같아야 하며 생성 대상은 활성·정확한 입력 displayName,
삭제 대상은 반드시 존재하고 disabled가 true여야 한다. 물리 제거 응답은 실패다.
Before에 존재한 삭제 대상의 label/delegation도 보존되어야 한다. 이미 비활성인
대상에 새 변경 영수증을 발급한 것처럼 응답하면 성공으로 처리하지 않는다.
다른 계정의 ID/label/disabled/delegation은 보존되어야 한다.
계정 관리자 수의 변화로 생기는 파생 보호 문구 변경은 기존 snapshot validator가
정확히 재검증한다. 마지막 bootstrap의 actor/label 및 양쪽 세션 만료도 확인한다.

## 모호한 요청과 재전송

재시도는 자동으로 수행하지 않는다. Native가 동일 UUID 영수증을 판단한다.
Before version 불일치, 비활성 상태 또는 삭제 대상 부재만으로 미리 거절하면 반영된 요청의
정확한 재전송이 막히므로 native POST에 전달한다. Before가 요청 version과 다르면
`replayed: true`이며 before version이 응답 after version과 같은 경우만 인정한다.
Before가 원래 version이면 동시 동일 UUID 요청의 replay 응답도 인정한다.
관계없는 현재 version, after drift, 잘못된 새 영수증은 성공으로 처리하지 않는다.
POST 이후 오류는 변경이 없었다는 증명이 아니며 보상 요청을 보내지 않는다.

## 바이트·오류·비밀 경계

Native 결과/부트스트랩은 각각 최대 64 KiB, snapshot은 기존 권한 snapshot 상한을
사용한다. 엄격한 UTF-8 JSON, decoded duplicate key와 비정규 숫자 표현을 거절한다.
청크를 복사하고, identity Content-Length는 실제 decoded 바이트와 일치해야 한다.
gzip/br/deflate는 canonical wire length 상한과 별도의 decoded 상한을 확인한다.
잘못된 MIME/길이/encoding/status/늦은 응답도 body를 비동기로 정리한다.
Cancel/release의 예외나 끝나지 않는 cancel은 결과와 timeout을 막지 않는다.

400/401/403/404/409/422 및 503 실패는 고정된 `CmsSourceError`만 반환한다.
Native 오류 본문·원래 예외 원인·SQL·비밀번호는 오류 메시지에 넣지 않는다.
재인증 비밀번호와 신규 비밀번호는 POST JSON 본문에만 있으며 URL/영수증/로그에는 없다.
비밀번호는 native의 현재 재인증을 대체하는 권한 증거로 재사용하지 않는다.

## 증거

- `next-cms-cp329-account-mutation-red.log`: 두 모듈 부재의 실제 RED.
- `next-cms-cp329-account-mutation-exact-red.log`: 숨김·symbol 추가 필드 실제 2 RED.
- `next-cms-cp329-account-deactivation-red.log`: 새 비활성화 의미의 실제 3 RED.
- `next-cms-cp329-account-mutation-green.log`: 전용 2 suites / 77 PASS.
- 관련 회귀 및 타입 결과는 `next-cms-cp329-account-mutation-related.log`와
  `next-cms-cp329-account-mutation-typescript.log`에 기록한다.
  최종 관련 8 suites / 359 PASS, 전체 TypeScript exit 0이다.

테스트는 합성 세션과 Fetch 응답만 사용한다. 고객 계정/DB/runtime에 쓰지 않았으며
실제 운영 계정 생성·삭제 또는 전체 관리 권한 구현 완료의 증거가 아니다.
