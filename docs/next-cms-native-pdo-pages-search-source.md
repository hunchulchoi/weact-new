# CP192 고정 CMS 페이지 검색 PDO wrapper

## 구현 API

`Weact\NativePdoPagesSearchSource`는 기존 콘텐츠 wrapper와 분리된 final class입니다.

```php
$source = new Weact\NativePdoPagesSearchSource($existingPdo, 'weactnew_');
$documents = $source->documents($asOfUtc);
```

공개 메서드는 생성자와 `documents(?DateTimeImmutable $asOf = null)`뿐입니다. 내부 private `NativePagesSearchSource`에 private reader closure를 전달하여 그 소스가 생성한 SELECT만 실행합니다. 호출자 SQL이나 reader callback을 받는 공개 실행 API는 없습니다. 기존 `NativePdoContentsSearchSource` 및 `PdoContentsSearchReader` grammar는 수정하지 않았습니다.

검색 문서의 대상·텍스트·현재 공개 조건·생략 또는 실패 판단은 CP191 소스 계약을 그대로 사용합니다. 대상은 native `weact_page`의 기존 known4slugs `about`, `volunteer`, `donate`, `stories`이며 UUID나 WordPress CAS를 새로 만들지 않습니다. 이 wrapper가 새로운 페이지나 공개 권한을 추가하지 않습니다.

## PDO 경계

입력 prefix는 소스의 안전한 식별자 검증을 먼저 통과합니다. 전달받은 PDO의 driver는 `mysql`이어야 하며 exception 모드, native prepared statement, unbuffered query를 설정·재확인합니다. 비활성 boolean은 false 또는 native driver가 보고하는 정수0만 허용합니다. 문자열0·float0·null은 허용하지 않습니다.

정수 named binding은 `PDO::PARAM_INT`, 문자열은 `PDO::PARAM_STR`로 전달합니다. `execute()`에 문자열 parameter 배열을 다시 넣지 않습니다. 생성 SQL의 named placeholder와 parameter 이름은 정확히 일치하고 중복 placeholder가 없어야 합니다. SQL 최대64KiB, parameter 최대128개, 안전한 parameter 이름, 안전 정수 및 최대4096bytes의 유효 UTF8 문자열을 검증합니다. 문자열 ASCII controls는 거절합니다.

`FETCH_ASSOC`로 읽으며 조회당 최대4행을 강제합니다. 소스가 named `limit`을 사용하는 경우 그 값도 정수1..4이고 더 작은 limit을 초과할 수 없습니다. row key는 문자열, 값은 문자열·정수·null만 허용합니다. JSON 직렬화 크기는 phase당8MiB로 제한하며 Unicode 이스케이프 확장과 잘못된 UTF8도 검사합니다. 첫 행을 가져오기 전의 전송 크기는 기존 소스의 same-statement bounded SQL에 의존합니다.

EOF와 silent SQL 오류를 구분하기 위해 statement SQLSTATE를 정확히 `00000`으로 확인합니다. 성공·실패 모두 cursor를 닫고 `closeCursor()`가 false이거나 예외가 나면 전체 호출을 실패시킵니다. 두 번째 현재성 조회를 시작하기 전에 첫 unbuffered cursor가 닫힙니다. prepare·binding·execute·fetch·JSON·SQLSTATE·cursor 오류에는 원래 exception이나 SQL을 붙이지 않고 일반 `Search source unavailable`를 던집니다. 소스의 안전한 입력 거절 및 receipt 변경 의미는 유지합니다.

## 소유하지 않는 작업

이 wrapper는 연결·자격증명을 만들거나 확인하지 않습니다. session·transaction SQL, begin/commit/rollback, DB/socket deadline, index/alias/DDL/DML, WordPress bootstrap·등록을 하지 않습니다. 읽기 전용 DB 권한과 transaction/session/deadline 설정·확인 및 실제 연결의 폐기는 Root의 별도 연결/dry-run 책임입니다. 실패한 생성자는 일부 PDO 옵션을 변경했을 수 있으며 이를 자동 복구하지 않습니다.

PDO 객체를 이미 가진 다른 trusted 코드나 reflection을 격리하는 sandbox가 아닙니다. 읽기 전용 transaction이나 실제 MySQL 권한을 검증했다고 주장하지 않습니다. 이후 검색 색인/결과 공개 전에 필요한 현재 공개 재검사를 대체하지 않습니다.

## TDD와 한계

wrapper가 없는 pinned PHP RED를 먼저 기록했습니다. 실제 PDO/PDOStatement signature의 typed mock으로 기존 source가 생성하는 SQL·binding·문서·두 번째 현재 receipt 검증을 실행했습니다. 고정 PHP 이미지의 읽기 전용 repository mount와 `--network none`을 사용하며 DB를 만들거나 연결하지 않았습니다.

최종 typed PDO 검증은 738개 assertion, 관련 Python 회귀는 8개 테스트가 통과했습니다. 생성자 설정 readback, 네 페이지 및 부분집합 순서, UTC 변환, 날짜 미상 보존, 두 조회의 named binding, 첫 cursor 종료 후 다음 prepare, prepare/bind/execute/fetch/SQLSTATE/close 실패, 초과 행·행별 및 누적 JSON 크기·UTF8 거절, 공개 상태·본문·메타데이터·순서 변경 거절을 포함합니다. 제품 코드와 PHP 테스트의 문법 검사도 통과했습니다.

증거: `artifacts/next-cms-cp192-native-pdo-pages-{red,green,assertions,related,lint}.log`.

실제 MariaDB window/JSON 집계·charset·group_concat 설정·READ ONLY·쿼리 deadline·고객 corpus 연결은 이 mock 증거에 포함하지 않습니다. 원문 출력·네트워크·DB/S3/고객 자료·WordPress 설정·Git·Plane·stage 변경을 수행하지 않습니다.
