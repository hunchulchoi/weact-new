# CP364 메뉴 권한 브라우저 연결

실제 관리자 진입 화면에 권한 workflow를 연결했다. 기본 배포 설정은 읽기 전용이며 서버의 `writesEnabled`가 확인될 때만 검토 이후 비밀번호 확인을 제공한다. 읽기 DTO의 `canEdit: false`를 변경하지 않는다.

브라우저는 같은 출처의 고정 `/api/cms/client-permissions/change`에 원래 mutation UUID와 원문 비밀번호를 한 번 전송한다. 저장 receipt의 actor, 대상, version, UUID 및 전체 변경 내역을 현재 검토안과 대사한다. 계정 추가·삭제 위임의 미설정 상태는 읽기 DTO에서 false이므로 audit의 `deny`와 `unset`을 논리적으로 비교하되 실제 audit 값은 유지한다.

저장 성공 뒤 `/api/cms/client-permissions`를 다시 읽고 최신 actor, version, 대상 정책, 카탈로그 및 다른 계정의 불변성을 확인해야 화면에 반영한다. 저장 이후 재조회가 실패하면 이전 권한 화면을 비운다. 원천 변경, 취소 및 오래된 응답은 현재 화면에 반영하지 않는다. 브라우저 요청 공통 모듈은 5초 제한과 GET 4MiB, 저장 receipt 64KiB 제한을 유지한다.

TDD 증거: 새 브라우저 모듈·runtime 누락 RED, 계정 위임 audit의 unset 처리 RED, SSR 진입 readiness 누락 RED 후 수정. 관련 6개 suite 69개 통과. 실제 Matrix→Editor→검토→비밀번호→POST→GET 통합 테스트 3개도 포함된다. 이 통합 테스트는 HTTP mock을 사용하며 Stage 실제 계정 쓰기 수용 결과가 아니다.

Stage의 공개 쓰기 gate와 실제 계정 권한은 변경하지 않았다. 고객 데이터/fixture/DDL/객체 저장소 쓰기는 수행하지 않았다.
