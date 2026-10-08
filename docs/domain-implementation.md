# 개체 도메인 구현 · WK158999-3

순수 PHP `Animal`/`Policy`에 필드 검증·상태 전환·공개 투영을 구현했다.
WordPress/스토리지 없이 같은 PHP8.2 컨테이너에서 도메인 테스트가 가능하다.

- 생일 정확도/월·연도 대표일, 미래/잘못된 날짜, kg 양수·상한, 나이 관찰일 쌍.
- 종류를 확장 가능한 code로 유지, 품종/체급/중성화 예정 상태를 분리.
- 공개 조건 published+in_care+미삭제, 신청 조건 available+open+HTTPS 경로.
- 사망은 관리자만 조회/기록, 변경 시 hidden+closed로 함께 전환.
- 축별 변경 시 UTC 변경일·이력 이벤트를 반환, 동일 값은 변경일 유지.
- 공개 응답의 내부 버전·행위자·원본 URL 제외, 비공개 투영 거절.
- 생일 경계는 Asia/Seoul 날짜 기준. 윤년 생일은 비윤년3월1일부터1년 경과로 계산.
- `Schema`는16개테이블/FK/constraint 접두사를 일관되게 변환해 WordPress 테이블과 분리한다.

TDD Red: domain PHP 파일이 없는 상태에서 test_domain.py 실패(2026-10-08).
Green: domain assertions 및 schema-prefix 테스트 통과.
제약: DB 저장/감사 원자성·HTTP 권한/nonce·갤러리/사진 공개 검수는 다음 통합 체크포인트.
플러그인 activation에서 schema를 설치하고 역할 capability를 부여한다.
실사용은 role 문자열을 요청에서 받지 않고 WP capability로 산출해야 한다.

## 저장 및 REST 계약

Repository::save는 row lock/transaction과 expected_version을 사용한다. 변경된 상태 축은
actor/reason/UTC 시각과 함께 같은 트랜잭션으로 저장한다. 새 개체는 draft로 만든 뒤
상태 변경을 통해 공개한다. /weact/v1/manage/animals POST는 서버 capability와 actor를
사용하며 요청의 역할을 신뢰하지 않는다. WordPress cookie 인증의 REST nonce를 적용한다.
공개 /weact/v1/animals 및 UUID 상세는 published+in_care+미삭제 조건을 항상 확인한다.
공개 projection에 internal version/원본/actor를 포함하지 않는다.
예: POST manage/animals/{uuid}, {expected_version:1, animal:{name:"합성 수정"}, reason:"수정"}.
동시 수정409, 익명401, 공개 불가 상세404. 실제 통합 테스트는 `.env`/`.env.runtime`의
stage 환경에서 `WEACT_STAGE_TEST_ALLOW=1`과 `weactnew_` prefix를 확인한 뒤 실행한다.

문자셋은 utf8mb4, 식별자 컬럼은 utf8mb4_bin이다. 기존 ascii/utf8mb4 혼합 문자셋이
WordPress의 쿼리 검증에 걸리는 문제를 피하면서 대소문자 구분을 유지한다.
