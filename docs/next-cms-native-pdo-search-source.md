# CP186 native 검색 소스 PDO 연결 wrapper

## 실제 API

새 `Weact\NativePdoContentsSearchSource`는 WP 런타임 없이 기존 native 소스가 생성하는 SELECT를 PDO로 실행합니다.

```php
$source = new Weact\NativePdoContentsSearchSource($existingPdo, 'weactnew_');
$batch = $source->batch($afterDomainId, $limit, $asOfUtc);
```

final class의 공개 메서드는 생성자와 `batch(int $after = 0, int $limit = 100, ?DateTimeImmutable $asOf = null)`, `current(array $publicIds, ?DateTimeImmutable $asOf = null)`입니다. `current`는 소문자 공개 UUID 1~100개만 받아 기존 공개 조회와 원문 재조회 검증을 수행하고 요청 순서로 반환합니다. 내부의 private `NativeContentsSearchSource`와 private reader closure가 SQL을 생성하고 실행합니다. 임의 SQL이나 reader callback을 공개 인자로 받지 않습니다. prefix는 기존 소스의 안전한 식별자 검증을 먼저 통과해야 합니다.

기존 `PdoContentsSearchReader`의 독립 SQL grammar를 넓히거나 우회용 공개 실행 메서드를 추가하지 않았습니다. native 소스의 MariaDB window/JSON 집계 SQL을 별도 private transport로 실행합니다. SQL·문서·cursor·메타데이터·현재 공개 조건의 계약은 기존 CP182 그대로입니다.

## PDO와 전송 경계

기존 연결은 `mysql` driver여야 합니다. exception 모드, native prepare, unbuffered query를 설정하고 readback을 확인합니다. pdo_mysql의 비활성 bool이 정수0으로 보고되는 경우만 함께 허용하며 문자열0, float0, null 또는 활성값은 거절합니다.

모든 named parameter를 `bindValue`로 바인딩합니다. 실제 정수는 `PDO::PARAM_INT`, 문자열은 `PDO::PARAM_STR`이며 `execute()`에 별도 문자열 배열을 넘겨 타입을 약화하지 않습니다. 생성된 placeholder와 정확한 parameter 이름이 일치하고 중복 placeholder가 없는지 검사합니다. 기존 source 내부에서만 만드는 SELECT, SQL 최대64KiB, parameter 최대211개(현재 UUID 100개 조회의 일반/BINARY 각 바인딩 200개 + 고정 11개), 문자열 최대4096bytes·유효 UTF8·controls 거절과 안전 정수 범위를 확인합니다.

`FETCH_ASSOC`로 한 행씩 읽고 요청 limit 및 절대 최대100행을 확인합니다. 행의 key는 문자열, 값은 문자열·정수·null만 허용합니다. 각 행의 JSON 직렬화 크기를 누적하여 조회 phase당 최대8MiB로 제한합니다. Unicode 이스케이프 확장도 계산하며 잘못된 UTF8나 JSON 실패, 초과 자료는 거절합니다. 기존 소스의 SQL CASE/window 전송 한도와 정확한33필드·메타데이터 검증도 계속 적용됩니다. unbuffered reader 자체가 한 행을 가져오기 전에 그 행을 선점해서 제한할 수 있는 것은 아니므로, 최초 전송 제한은 source가 생성하는 bounded SQL에 의존합니다.

끝까지 읽은 후 statement SQLSTATE가 정확히 `00000`인지 확인합니다. false 결과만 보고 정상 EOF로 간주하지 않습니다. 성공·실패 모두 `closeCursor()`를 호출하며 false/exception이면 조회를 실패시킵니다. 새 cursor를 시작하기 전에 첫 cursor가 닫히므로 두 번째 현재 receipt 조회에도 unbuffered 연결을 사용할 수 있습니다.

driver 설정, prepare, bind, execute, fetch, JSON, SQLSTATE, cursor 정리의 오류는 `Search source unavailable`로 바꾸고 원래 exception을 previous로 연결하지 않습니다. 소스의 안전한 입력 거절과 현재 receipt 변경 오류 의미는 유지합니다. SQL, native 원문, DSN, 계정·비밀번호를 출력하지 않습니다.

## 소유하지 않는 설정

이 wrapper는 전달받은 PDO의 prepare/buffering/error 옵션만 설정합니다. READ ONLY/READ COMMITTED transaction, 세션 SQL deadline, 연결·socket timeout, charset/JSON 집계 설정, 자격증명·환경 허용 목록과 dry-run 실행은 연결 소유자의 별도 책임입니다. begin/commit/rollback 또는 session SQL을 호출하지 않고 기존 transaction을 닫거나 복구하지 않습니다. 설정 실패 후 연결 옵션을 되돌리지 않으므로 실패한 연결의 폐기도 연결 소유자가 맡습니다.

이 API를 사용했다고 실제 연결의 SELECT-only 권한이 생기거나 읽기 전용 transaction이 검증된 것은 아닙니다. 이미 PDO를 보유한 다른 trusted 코드의 직접 사용이나 reflection을 격리하는 sandbox도 아닙니다. 이 wrapper 자체에는 DML, 인덱스 쓰기, alias 변경, WordPress bootstrap·등록·서비스 연결이 없습니다.

## TDD 검증과 남은 작업

모듈 없는 상태에서 pinned PHP의 실제 RED를 기록한 뒤 구현했습니다. PDO/PDOStatement의 실제 native signature를 사용하는 typed mock으로 다음을 검증합니다.

- private 공개 API 경계, 안전한 prefix, 정확한 생성 SQL·named typed binding
- 100행·cursor 순서·원래 소스 문서와 board/idx·게시일 미상 보존
- driver/attribute readback, prepare/bind/execute/fetch/SQLSTATE/closeCursor 실패
- serialized8MiB·Unicode 확장·row limit·잘못된 row 값·UTF8 거절
- 두 번째 조회의 본문·메타데이터·공개 상태 변경, 원문 오류 미노출
- session/transaction/DML 호출 없이 종료, WP 런타임 미로드

테스트는 기존 고정 WordPress PHP 이미지에 저장소를 읽기 전용 mount하고 `--network none`으로 실행합니다. 실제 PDO MySQL 연결이나 MariaDB SQL 실행·schema 호환·영구 데이터 현재성 검증은 이 mock 증거에 포함되지 않습니다. Root가 별도 연결/dry-run에서 이를 검증합니다. DB/S3·고객 자료·공개 검색·인덱스·운영 설정은 변경하지 않았습니다.

증거: `artifacts/next-cms-cp186-native-pdo-{red,module-red,green,assertions,related,lint}.log`.
