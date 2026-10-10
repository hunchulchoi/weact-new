# CP100 공개 입양 모집 현황

MVP #49 대시보드에 `입양 모집 중 (공개)` 수와 `/admin/animals?publicTab=available` 목록 링크를 추가했다. 기존 `Policy::publicTabWhere('available','a')`를 집계와 목록 양쪽에서 사용한다. 전체·보호 중·입양 완료·신청 심사 중과 같은 단일 aggregate query에 포함하며, 관리자의 열람 범위와 운영자의 사망 개체 제외를 유지한다.

Next는 새 5개 지표와 배포 전의 기존 4개 지표를 모두 읽는다. 기존 응답에 모집 수가 없으면 카드를 생략한다. 미상 값을 0으로 표시하지 않는다. 모든 지표는 정수·전체 수 이하인지 검사하고 알 수 없는 필드·중복 키·부정확한 원본 숫자를 거절한다.

TDD: 새 카드/접근성 이름 실패 후 화면 9건 GREEN, 관련 화면 95건 PASS. 새 소스 계약 4건 RED 후 신규 23건 GREEN 및 관련 198건 PASS. native 집계 156개 assertion PASS.

실제 stage DB의 전용 계정·개체 시험은 기존 4필드 qualification이 변경된 응답을 거절하는 RED를 확인하고 5필드 독립 `COUNT(CASE...)` 비교로 갱신한 뒤 PASS했다. 성공 run은 `40a8b113-ccdf-4c70-9b8c-c9362bd79e8d`, 소요 9.041초, queryCount=1, customerWrites/DDL/S3 writes=0, 고객 9개 테이블의 전후 전체 행 해시 동일, 시험 계정·개체·이벤트·참조·세션·옵션 모두 cleanup=0이다. 기존 CP86 harness를 재사용해 proof 파일명과 checkpoint 필드에는 cp86이 남아 있다. 이번 실행은 CP100 코드 검증이다.

이 검증은 native CLI 경로다(`httpValidated=false`). 기간별 입양 완료 통계와 후원금 정책, 실제 클라이언트 수용 검증은 별도 남아 있으며 #49 전체 완료로 처리하지 않는다.

Root는 명시적으로 stage한 CP100 파일만 Git index archive로 분리해 검증했다. 전체 Next 첫 병렬 실행은 기존 예약 취소 화면 테스트 1건이 시간 안에 문구를 찾지 못해 실패했다(4,063 PASS/1 FAIL/1 skip). 같은 archive에서 `--maxWorkers=2` 전체 재실행은 4,064 PASS/1 skip, 타입 검사와 standalone Docker 빌드 PASS였다. 별도 native/demo/bulk/배포 계약 34건도 PASS했다. 개발 중 CP101 사진 코드는 이 archive에 포함하지 않았다.
