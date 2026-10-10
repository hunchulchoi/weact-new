# CP190 기존 메타 인덱스로 Native 검색 공급기 조회 개선

MVP #61의 독립 Native 검색 공급기 읽기 경로를 개선한다. 기존 메타 키 인덱스를 사용하도록 세 `_weact_public_id` 조건에 일반 equality를 먼저 두고, 기존 `BINARY` equality도 유지한다. DB 인덱스 생성이나 스키마 변경 없이 후보를 줄이며 원본 키의 바이트 단위 일치와 소유자 중복 검증을 보존한다.

## 실제 실패와 수정

CP187의 실제 stage 읽기 전용 실행은 SELECT 단계에서 SQLSTATE70100 / driverCode1969로 5초 statement 제한에 걸렸다. 실패 결과는 부분 성공으로 처리하지 않았으며 트랜잭션을 rollback했다. statement 제한과 권한을 늘리지 않았다.

수정 후 같은 stage 자료의 첫 20개를 두 번 읽고 원본 메타데이터 및 공개 상태 fence를 확인했다. 두 조회는 각각 20행 / 90,330 JSON bytes였고 모든 검색 문서 검증이 통과했다. 이어 전체 읽기 전용 실행이 33 batches / 655 documents로 완료됐다. 원본 게시일 미상 487개와 원본 식별자 655개를 보존했으며 index/customer/DDL writes는 모두 0, rollback 및 빈 stderr도 확인했다.

당시 stage 배포는 CP184 `86fd71984b529d1e6086ca5945a7fc1e3c6a664d`이고 후보 source SHA256은 `94c8b9b30e5ee73b9741c39fde76c909f4c5779e25a3a724c11e1fb5c76d4ac1`이다. 이는 새 검색 인덱스 활성화나 운영 alias 전환의 완료 증거가 아니다.

## TDD 및 증거

신규 SQL 계약 assertions가 이전 구현에서 실패한 뒤 세 equality 조건을 구현해 관련 Python 검증 3개가 통과했다. 두 SELECT 모두 일반 equality와 정확한 BINARY 비교를 포함하는지 검사한다. 조회 결과·현재 정본 fence·원본 출처·날짜 및 문서 크기 계약은 유지한다.

- `artifacts/next-cms-cp190-native-search-index-narrowing-{red,green}.log`
- `artifacts/next-cms-cp190-stage-diagnostics.json`
- `artifacts/next-cms-cp190-stage-index-narrowing-proof.json`
- `artifacts/next-cms-cp190-stage-full-source-proof.json`

최초 전체 실행은 작업 트리의 source SHA를 명시했다. 체크포인트 검증은 고정된 Git tree archive에서 다시 실행해 다른 에이전트의 진행 중 파일과 분리한다.

## 미리보기 timeout 회귀 검사 동기화

전체 회귀 및 단독 실행에서 기존 `bounds stalled browser decoding and revokes its Blob` 검사가 실패했다. 실제 Node WebCrypto digest가 끝나기 전에 fake clock을 15초 진행해 **디코더 진입 전 전체 작업 timeout**을 검사한 것이 원인이었다. Blob이 아직 만들어지지 않았으므로 revoke 호출을 기대하는 조건이 성립하지 않았다.

이 검사에 한해 같은 실제 WebP bytes의 실제 SHA256을 fake timer 시작 전에 계산하고 digest promise의 반환 시점만 결정적으로 만들었다. clock 진행 전에 Blob 생성과 decode 진입을 명시적으로 확인하며, 이후 15초 timeout·이미지 미노출·Blob revoke를 그대로 검사한다. 실제 해시·바이트·decode 결과 검증을 수행하는 다른 55개 검사는 변경하지 않았고 제품 timeout/검증 코드는 수정하지 않았다. 기존 단독 실패 로그와 수정 후 56개 통과 로그를 함께 보존했다.
