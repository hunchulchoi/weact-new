# Next CMS 개체 상태 변경 이력 — CP82

`/admin/animals`의 개체 상세에서 보호·입양·입양 신청·공개 상태의 변경 이력을 읽는다.
기존 개체 정본 UUID와 정수 version을 유지하며, WordPress 글의 수정 이력과 분리한다.

## 조회 계약

`GET /api/cms/animals/UUID/history?version=N`은 고정 원천의 동일한 native 읽기 경로를
호출한다. query는 양의 safe integer version 하나만 받는다. 결과는 `{id, version, items}`이며
최근 50건의 `{axis, from, to, reason, occurredAt}`만 제공한다. 내부 event ID와 actor_ref는
브라우저에 전달하지 않는다. 네 상태 축과 서로 다른 원래/변경 값을 검증한다.

사유는 500 Unicode 문자/2,000 UTF-8 bytes 이내이며 빈 사유와 ASCII 공백만 있는 사유를
거부한다. LF/TAB/CR과 NBSP는 원천 정책대로 보존한다. 시간은 정확한 UTC DATETIME(6)을
유지하고 최신순을 검사한다. 화면에는 한국 표준시를 표시하고 datetime 속성에는 UTC
마이크로초 값을 보존한다. 사유는 HTML로 해석하지 않고 줄바꿈을 유지한 텍스트로 렌더링한다.

## 권한과 버전

CP81의 전용 native 개체 인증을 사용한다. CMS 소식 view 권한이 없어도 native 개체 관리
권한이 있으면 조회할 수 있다. 조회 전, 이력 조회 후, 현재 개체 재조회 후에 온라인 세션,
비활성화, 역할과 capability를 확인한다. 개체가 삭제되거나 운영자의 열람 범위에서 벗어나면
404, 상세를 열 때의 version과 다르면409다. 철회된 세션은401, 바뀐 권한은403이다.

Repository의 prepared 읽기 쿼리는 occurred_at DESC, id DESC, LIMIT50을 사용한다.
기존 native 관리자 history API는 이 메서드를 공유하면서 기존 배열/actor_ref 계약을 유지한다.
새 Next 계약에는 actor_ref가 없다. 쿼리 실패와 잘못된 이력은 고정 오류로 처리한다.

모든 응답에 private/no-store, Vary:Cookie, nosniff를 적용한다. Next는 기존5초/4MiB,
UTF-8와 중복 JSON key 검사 및 정확한 DTO allowlist를 유지한다. 화면은 요청 중 표시,
재시도와 늦은 응답 취소를 제공한다.401/403이면 이전 목록·상세를 비우고409이면 목록에서
상세를 다시 열도록 안내한다. 상태 수정·이력 생성·사진·업로드는 이번 읽기 단계에 없다.

## 검증 범위

새 메서드·route·UI 부재와 사유 검증 차이를 RED로 확인한 뒤 구현했다. native bridge의
현재 base64 + history41 assertions, shared Repository227 assertions가 통과했다. 전체 Next
2,485 PASS + network opt-in1 SKIP /111 files, TypeScript와 production image 빌드가 통과했다.
최종 offline83 tests /3.238초 PASS다.

실제 stage **14 tests /29.314초 PASS**(protocol13+live scenario1)다. 새 native 계정1개와
세션3개를 이용했다. 현재 개체의 실제 이력1건을 직접 API2회와375/1440 브라우저2회로 읽었다.
사유·상태·마이크로초 계약과 화면 표시를 확인하고 거절11개(익명·비정상 query/UUID·없는
개체·다른 version·CMS view403·비활성 계정)를 검사했다. CMS view403이어도 개체 이력은200이다.
조회 중 토큰/권한/개체 버전 변경 주입은 native 단위 테스트 증거이며 실제 중간 SQL 시점에
변경한 것으로 보고하지 않는다. 최대50건·동일 시각 정렬도 단위 계약과 prepared SQL로 검증했다.

브라우저는 실제 GET을 route.fetch로 원천에 전달하고 정확한 DTO/비공개 헤더를 확인한 뒤
동일 응답을 그대로 fulfill했다. 합성 응답으로 대체하지 않았다. 최초 두 실행은 helper의
응답 정리(dispose) 중 결과를 읽는 검증 경합 때문에 실패했다. 실제 upstream/event는200이었다.
검증 receipt를 fulfill 전에 기록하고 재진입 회귀를 추가한 뒤 최종 실행이 통과했다.
미중계 브라우저 CDP body 검증으로 취급하지 않는다. 유효한 최대 Unicode 이력 응답은
512KiB proof 상한 안에서 검사하며, 원천 transport의4MiB 제한은 유지한다.

개체/상태 이력 테이블의 전체 행 SELECT/hash는 검증 전후 동일하고 domain/customer 쓰기는0이다.
별도16개 custom table의 부분 census도 변경 없이 일치한다. census는 전체 WP 본문/메타/
사진 bytes 백업이 아니다. fixture 계정·글·미디어·projection·options·S3 잔여는 모두0이며
임시 컨테이너3개/네트워크1개를 제거했다. CP82 닫힌 preview를 복구하고 ready200,
writesEnabled=false, WP/Next 신규 CMS write scope disabled 및 익명/잘못된 method6개를 확인했다.

증거: `artifacts/next-cms-cp82-{node-all.log,typescript.log,production-build.log,offline-final.log}`,
`next-cms-cp82-native-history-{red.log,red-detail.log,green.log}`,
`next-cms-cp82-repository-history-{red,green}.log`, UI/BFF의 `animal-history` 및 `animal-reason-parity` 로그,
`next-cms-cp82-history-http-protocol-{red,green}.log`,
`next-cms-cp82-animal-history-http-{stage.log,proof.json,first-fail.log,second-fail.log}`,
`next-cms-cp82-{census-comparison.json,http-stack-cleanup.json,runtime-closed.json}`.
Plane 기록·정리는 Devin에게 위임한다. broad issue는 이번 부분 완료만으로 Done 처리하지 않는다.

## 다음 범위

[개체 사진 읽기 계획](next-cms-animal-photos-plan.md)에 따라 인증된 파생 사진 프록시와
조회 후 권한·개체/자산 버전·연결 관계 재검사를 연결한다. 개체 편집·홈/후원 어댑터,
로그인/복구/패스키 및 단일 writer 전환은 후속 작업이다.
