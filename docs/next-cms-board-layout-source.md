# CP346 게시판 표시 설정 native source

## API와 실제 범위

`server-only` 모듈 `BoardLayoutSource(origin, fetcher = fetch)`는 `read(cookieHeader, external?)`와 `save(cookieHeader, input, external?)`에서 `Promise<BoardLayoutsPage>`를 반환한다. origin은 기존 `loadConfig` allowlist를 사용하며 사용자 URL, 임의 query/operation, 역할 추정을 받지 않는다. 기존 logged-in cookie 한 개만 선택하고 다른 쿠키는 전달하지 않는다. Cookie/nonce는 page나 오류에 반환하지 않는다.

고정 주소는 bootstrap `GET /wp-admin/admin-post.php?action=weact_board_layout_session`, 설정 `GET /wp-json/weact/v1/next-cms/board-layouts`, 저장 `POST /wp-json/weact/v1/next-cms/board-layouts/save`다. fetch는 no-store/redirect error/credentials omit이며 REST에만 현재 bootstrap의 X-WP-Nonce를 전달한다. bootstrap exact actor/nonce/expiresAt, 현재 유효 expiry와 canonical safe integer를 검증한다.

## 읽기

bootstrap → GET → GET → final bootstrap 전체를 한 번의 5초 deadline로 실행한다. 공유 `boardLayoutsValue`로 원문 page를 검증한 뒤 전체 값이 일치해야 한다. 객체 key 순서는 무시하지만 고정 5개 tabs의 배열 순서·layout·label·권한·actor·version은 정확히 비교한다. final actor/label 및 처음/마지막 세션 expiry를 재확인한다. 변경은 409, actor 불일치는 403이다.

native explicit flags를 **먼저** 검증하고, 로컬 write config가 false이면 writesEnabled와 모든 canEdit을 false로 좁힌다. write gate off 상태에서도 읽기는 허용하며 native 권한을 새로 만들지 않는다.

## 저장·재시도

공유 `boardLayoutSaveInput`으로 exact 4필드를 검증·복사하고 로컬 gate, current bootstrap/GET에서 요청한 tab의 canEdit 및 native writesEnabled를 확인한다. POST는 한 번만 전송한다. 결과는 요청한 layout, input과 다른 version, 동일 actor/label, 다른 4개 tab의 layout·label 보존을 만족해야 한다. 권한 변화는 성공으로 숨기지 않는다. fresh GET 전체가 POST page와 같아야 하며 final bootstrap과 로컬 gate를 다시 확인한다.

pre-read version만으로 stale 요청을 거절하지 않는다. 미확정 저장의 동일 UUID replay일 수 있어 native receipt writer가 판단한다. 새 mutationId 생성이나 자동 재시도는 없다. native 422는 원문 body를 믿지 않고 INVALID_REQUEST/422로만 전달하며 BFF 고정 무변경 메시지는 별도 범위다. POST 후 timeout/오류는 이미 커밋됐을 수 있고 source는 보상 쓰기나 성공 추정을 하지 않는다.

## 시간·응답·정리

- 모든 header fetch/body/인증/전후 조회를 공통 5초 및 외부 abort로 제한한다. abort를 무시하는 늦은 fetch/reader 성공을 반환하지 않는다.
- native JSON 응답마다 wire Content-Length와 실제 decoded body를 각각 64KiB로 제한한다. identity는 선언/실제 길이가 같아야 한다. gzip/br/deflate는 fetch가 해제하므로 compressed wire 길이와 decoded 길이를 같다고 검사하지 않는다. malformed/초과 length 및 unknown/복합 encoding을 거절하며 직접 inflate를 하지 않는다.
- JSON MIME만 허용하고 기존 `clientPermissionsJson`의 strict UTF-8/BOM/decoded duplicate key/prototype key/canonical integer 검사를 재사용한다. 자체 64KiB 상한을 일반 decoder의 큰 상한보다 먼저 적용한다. 각 chunk를 복사해 read buffer 재사용을 방어한다.
- header/status 실패의 미소비 body, pending reader, ignored-abort late Response를 취소한다. 취소 promise를 기다리지 않고 lock 해제 실패가 결과를 대체하지 않는다. timer/abort listener를 정리한다.
- 400/401/403/404/409/422는 고정 안전 code/status로, 다른 transport/schema 오류는 generic 503으로 반환한다. raw upstream 오류 body를 노출하지 않는다.

## 검증·한계

missing class genuine RED 후 고정 경로, 전후 snapshot, late authority, local gate, 동일 UUID retry, 전체 deadline, 무응답 body, late fetch/취소, 압축, UTF-8/duplicate/integer/64KiB 경계를 synthetic Response와 fake timer로 검사했다. 실제 고객 native HTTP 저장·cookie·DB·S3·Stage 자격 증명은 아니다. native writer의 권한/CAS/receipt/트랜잭션은 별도 범위이며 이 source는 계정/fixture, DB, gate, public 활성화나 범용 WP 인증 provider를 만들지 않는다.
