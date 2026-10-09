# REST 경로 identity 보강 · Plane #20 / CP22

## 계약

UUID·owner·asset·variant·asset version·revision·digest는 route regex의 URL capture에서
읽는다. query/JSON/body는 경로가 정한 대상을 교체할 수 없다. 목록/생성처럼 capture가
없는 경로는 list/create로 유지한다. update 경로에 빈 uuid를 전송해 create로 바꾸거나,
create 경로에 uuid를 주입해 update로 바꿀 수 없다.

일반 필터·폼 입력·expected_version·권리 status/evidence는 기존 입력 계약을 유지한다.
서버 role/capability/actor, optimistic version, 대상별 Policy와 media 소유 검사는
동일하게 실행한다. 발견된 문제는 경로와 실제 대상의 불일치다. 현재 증거로 권한
우회가 확인된 것은 아니다.

## 적용 대상

| 경로 | 경로 전용 값 |
|---|---|
| contents 상세, animals 공개 상세 | uuid |
| manage animals 목록/상세/preview, 생성/수정 | uuid (미캡처면 list/create) |
| uploads, gallery, history | owner |
| media process/rights | asset |
| private preview media | owner/asset/variant/version/revision |
| public media (CP21 완료) | owner/asset/variant/version/revision/digest |

WordPress GET/JSON이 URL capture보다 우선하는 merged accessor를 identity에 쓰지 않는다.
근거: [parameter order](https://developer.wordpress.org/reference/classes/wp_rest_request/get_parameter_order/),
[URL capture accessor](https://developer.wordpress.org/reference/classes/wp_rest_request/get_url_params/).

## TDD와 범위

agy는 network-none PHP callback 계약을 준비한다. root는 run UUID별 합성 animal/media
stage REST 검수를 준비한다. CP21 full regression 중에는 새 파일만 작성하며 기존 core와
테스트 snapshot을 동결한다. full 종료 뒤 RED를 확인하고 core를 수정한다.

직접 rest_do_request 검수는 실제 DB·capability·도메인 대상/쓰기 결과를 확인한다.
HTTP Cookie CSRF/nonce 인증 검수와 별개다. 기존 관리자 HTTP/권한 회귀도 재실행한다.
테스트는 기존 관리자 ID를 메모리 current user로만 설정하고 DB 계정/역할은 변경하지
않는다. 별도 생성 user는 없다. 모든 쓰기·정리는 해당 run UUID의 합성 데이터에 한정한다.

이 체크포인트만으로 #20 전체를 완료 처리하지 않는다. HTTPS 쿠키/SameSite·로그인
제한·계정 복구/비밀번호 변경/권한 회수 이후의 세션 폐기 검수는 후속 작업이다.

## CP22 구현과 집중 검수

전체 대상 callback을 URL capture 전용으로 연결했다. agy36 단언 GREEN,
root stage 실제 GET/manage/processing/rights/gallery/preview/update/create GREEN.
직접 REST 검수는 서버 capability를 사용하며 HTTP nonce 전용 검수가 아니다.

private preview도 공개 경로와 같은 exact derivative path/mime/SHA gate를 사용한다.
미리보기는 cache 없이 fresh 바이트 magic/체크섬을 확인하며 마지막 manifest SQL은
현재 animal revision/미삭제/operator 비사망을 다시 검사한다. 원본 경로 허용 RED→GREEN,
체크섬 불일치와 두 DB 조회 사이 revision 변경을 본인 합성 manifest/animal로 검증했다.

생성 개체 cleanup이 거절/실패해도 별도 gallery cleanup은 nested finally에서 시도한다.
합성 gallery의 소유 확인 뒤 exact5개 object DELETE에만 최대3회 재시도를 적용했다.
첫 DELETE timeout 주입 RED→GREEN: 본인5키+retry1회, 최종 DB asset잔여0 확인.
지속 실패는 숨기지 않고 manifest를 남겨 후속 정확한 cleanup이 가능하게 한다.
이는 테스트 fixture 정리이며 운영 GC의 권한/유예/보존 정책은 변경하지 않았다.

공유 stage의 전체 건수 검수와 별도 fixture 실행은 병렬로 진행하지 않는다.
worker의 stage 동결 보고와 최종155/139/556/3·test잔여0 감사 뒤에만 full suite를 시작한다.
이번 통합 full은 CP21+CP22 전체166건이며 완료 결과를 checkpoints에 기록한다.
