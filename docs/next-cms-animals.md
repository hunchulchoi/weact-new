# Next CMS 개체관리 읽기 연결 — CP81

`feat/next-cms`의 `/admin/animals`에서 기존 도메인 개체의 관리 목록과 상세를 확인한다.
WordPress 글의 `wp:N`이나 attachment UUID로 개체를 변환하지 않는다. 도메인 개체 UUID와
정수 version, 네 가지 상태 축 및 정확한 DATETIME(6) 갱신 시각을 보존한다.

## 관리 목록과 공개 입양 분류

기본 관리 목록은 `Repository::manageList()`를 재사용한다. 삭제된 행을 제외하고 초안·
비공개·보관·입양 완료 등을 운영 권한 범위에서 포함한다. 기존 정책대로 운영자는 사망
개체를 볼 수 없고 관리자는 볼 수 있다. 기본 조회에 공개 입양 분류 조건을 추가하지 않는다.

보호 상태, 입양 상태, 입양 신청 상태, 공개 상태를 서로 다른 필터와 한국어 항목으로 표시한다.
이름 검색과24개 페이지 이동을 제공한다. 공개 목록 필터를 명시적으로 선택하면 기존
`Policy::publicTab()`/`publicTabWhere()`의 가족을 기다려요·입양 준비 중·입양 완료·명예의
전당 기준과 같은 범위가 된다. 이 필터는 관리 상태를 바꾸지 않는다.

## 인증과 읽기 API

기존 CMS 소식/안내9개 resource의 view가 없는 개체관리 사용자를 지원하기 위해 별도
`weact_animal_session` native bootstrap을 사용한다. 기존 native logged-in 쿠키의 서명·
온라인 토큰·원래 만료를 확인하고 계정 비활성화는401로 거절한다. 기존 `weact_manage`와
서버의 operator/admin 권한을 요구한다. 기존 `weact_client`도 native `weact_manage`가
있다면 운영자 범위로 허용한다. 역할 이름만으로 권한을 새로 주지 않는다.

native `/weact/v1/next-cms/animals[/UUID]`는 기존 Repository/Policy를 이용한다. 조회 전과
조회 후 native 세션·disabled·역할·capability를 다시 확인한다. 조회 중 토큰/disabled
변경은401, 역할·capability 변경은403으로 거절한다. 승인된 상세가 없거나 삭제/사망
정책에 걸리는 객체는404다. nonce와 actor는 서버에서 결정한다.

Next의 `GET /api/cms/animals` 및 `/api/cms/animals/UUID`는 고정 원천으로만 요청하며
쿠키 하나와 서버 nonce를 전달한다. nonce/세션/원천 환경값을 React props에 넣지 않는다.
query 중복·추가 key·배열·비정상 UUID/상태/offset은400, 익명은401이다. GET 외 method는405다.
원천 응답은5초/4MiB·UTF-8·중복 JSON key·정확한 DTO allowlist로 제한한다. 모든 API
응답과 native permission 오류에도 private/no-store, Vary:Cookie, nosniff를 적용한다.

## 화면과 자료 보존

`/admin`은 CMS 인증과 독립적으로 native 개체관리 접근을 확인해 해당 링크를 표시한다.
CMS view403인 사용자가 개체관리 링크를 찾을 수 있다. 개체 화면에는 actor label과
검증된 초기 목록만 전달한다. 상세는 이름·종·성별·UUID/version·네 가지 상태 및 기존
돌봄/건강/성격/구조 기록을 읽기 전용으로 표시한다. HTML처럼 생긴 기록은 React 텍스트로
escape하고 줄바꿈을 보존한다. 공개 페이지 링크는 서버가 검증한 공개 자격에만 표시한다.

목록·상세 요청을 중단하고 늦은 응답을 무시한다.401/403 이후 이전 목록과 상세를 비워
이전 권한의 자료를 다시 보여주지 않는다. 오류와 재시도·조회 중 상태를 한국어로 표시한다.
모바일에는 상태를 카드로 배열한다. 이번 체크포인트에 개체 생성·수정·사진·업로드·상태
이력 UI는 연결하지 않았다. 계정/권한의 기존 untracked Client* 코드를 활성화하지 않는다.

## 검증

클래스/모듈 부재와 동작 실패를 RED로 확인한 뒤 구현했다. native 권한/필터/DTO/철회,
native63 assertions에는 숫자 문자열과 정수 version의 동일 안전 범위, 날짜 정확성, native 오류의 비공개 헤더,
24/25행 페이지 경계와 client native 권한을 검사한다. Next DTO/source/BFF82개, UI/SSR21개,
독립 메뉴 표시4개 검증을 추가했다. 전체 Next2,382 PASS+network opt-in1 SKIP, 타입 검사와
production image 빌드가 통과했다. 최종 offline67 tests /3.475초 PASS다.

실제 stage **2 tests /26.451초 PASS**(protocol1+live scenario1)다.
관리155마리, 가족을 기다려요43, 입양 준비29, 입양 완료77, 명예의 전당6의
분류와 상세 UUID/version을 확인했다. CMS view403 이후에도 native 개체관리 조회가200이고,
375/1440에서 `/admin`의 개체관리 링크를 통해 목록·상세를 확인했다. 두 화면의 가로 넘침은
없고 수정 버튼은 없다. 비활성 계정은 목록/상세401이다. 익명·불법 query/UUID·없는 객체를
포함한 거절8개를 확인했다. 읽기 중 fixture 세션 snapshot은 변하지 않았다.

검증은 UUID로 소유한 새 native 계정·세션을 이용하고 고객 계정으로 로그인하거나 고객 자료를 수정하지 않는다.
원격 stage DB/MinIO 설정을 유지하며 로컬 DB/MinIO를 만들지 않는다. scoped census는16개
custom table의 부분 대조이며 전체 본문/메타/사진 bytes 백업을 대신하지 않는다.

최종 fixture 계정/글/미디어/projection/options/S3 잔여는 모두0이다. 고객 쓰기는0이고
scoped census는 baseline과 일치한다. 소유 임시 컨테이너3/네트워크1을 제거하고 CP81
닫힌 preview를 복구했다. ready200/writesEnabled=false 및 WP/Next disabled gate를 확인했다.

증거: `artifacts/next-cms-cp81-{native-red.log,native-boundaries-red.log,native-final.log}`,
`next-cms-cp81-animal-source-{red,green}.log`, `next-cms-cp81-animal-ui-{red,green}.log`,
`next-cms-cp81-discovery-{red,green}.log`, `next-cms-cp81-{node-all.log,typescript.log,production-build.log,offline-final.log}`,
`next-cms-cp81-animals-http-{stage.log,proof.json}`, `next-cms-cp81-census-comparison.json`,
`next-cms-cp81-http-stack-cleanup.json`, `next-cms-cp81-runtime-closed.json`.

## 다음 범위

상태 이력은 [CP82 읽기 확장](next-cms-animal-history.md)에 연결했다.
개체 사진은 [CP83 인증된 연결 사진 읽기](next-cms-animal-photos.md)에 연결했다.
[CP84 저장 전 SQL 실패 보완](next-cms-repository-query-failures.md)을 완료했고
[CP85 개체 이름 수정](next-cms-animal-name.md)의 API·편집 UI·native 소유 fixture CAS/replay를 연결했다.
실제 이름 저장 HTTP/브라우저와 연결 손실 주입, 상태 편집, 홈/후원 관리 어댑터,
native 비밀번호 로그인·복구·패스키·위임, 고객 corpus 전수 및 단일 writer 전환이 남아 있다.
Plane 체크포인트 기록과 issue 정리는 Devin에게 위임한다. broad issue를 자동 Done 처리하지 않는다.
