# HTML Cache 단위 계약 테스트 명세서 (Plane #19 TDD)

## 1. 개요 및 배경

- **목적**: `Weact\HtmlCache` 클래스의 HTTP 캐시 적격성 판정, 정규화 캐시 키 생성, TTL 기반 저장·무효화, 원자적 쓰기, `remember()` 렌더링 폴백에 관한 단위 계약을 검증하는 TDD 계약 테스트 스위트 정의.
- **대상 클래스**: `wp-content/plugins/weact-core/src/HtmlCache.php` (`namespace Weact; final class HtmlCache`)
- **테스트 환경**:
  - 도커 고정 런타임: `wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a`
  - 격리 옵션: `--network none`, `-v $(pwd):/app:ro -w /app`
  - 단위 테스트 파일: `tests/php/html-cache.php`
  - 파이썬 단독 러너: `tests/test_html_cache.py`

---

## 2. 단위 계약 명세 및 검증 항목 (총 94개 단언)

### 2.1 적격성 판정 계약 (`HtmlCache::eligible`)

공개 GET 요청의 정상 200 응답만 캐시하며, 모든 인증/비표준 쿼리/배열값을 안전하게 우회합니다.

1. **HTTP 메서드 검증**:
   - `GET`만 허용 (`true`).
   - `POST`, `PUT`, `DELETE`, `HEAD`, `OPTIONS`, 미지정 메서드 모두 배제 (`false`).
2. **HTTP 상태 코드 검증**:
   - `200 OK`만 허용 (`true`).
   - `201`, `301`, `302`, `400`, `403`, `404`, `500`, `503` 등 모든 비-200 상태 배제 (`false`).
3. **인증 및 자격 증명 우회 검증**:
   - `$authenticated === true` 시 캐시 즉시 우회 (`false`).
   - `HTTP_COOKIE` 헤더가 존재하고 비어있지 않은 경우(세션, 로그인 쿠키, 비관련 쿠키 포함) 전면 우회 (`false`).
   - `HTTP_COOKIE`가 빈 문자열인 경우 캐시 허용 (`true`).
   - `HTTP_AUTHORIZATION`, `REDIRECT_HTTP_AUTHORIZATION`, `PHP_AUTH_USER`, `PHP_AUTH_PW` 헤더 존재 시 전면 우회 (`false`).
4. **허용 쿼리 화이트리스트 및 스칼라 제약**:
   - 허용 쿼리 키 14종: `view`, `animal`, `content`, `tab`, `q`, `species`, `sex`, `min_age`, `max_age`, `min_weight`, `max_weight`, `page`, `per_page`, `lang`
   - 허용 키 목록 외의 미인가 키(`preview`, `nonce`, `wp_nonce`, `debug`, 임의 키 등) 포함 시 전면 우회 (`false`).
   - 쿼리 값은 최대 480바이트 스칼라 문자열만 허용. 481바이트 이상 시 거부 (`false`).
   - 배열/중첩 배열 형태의 쿼리 값 전달 시 우회 (`false`).
   - 널 바이트(`\x00`), 개행(`\n`), 제어 문자(`\x1f` 이하) 포함 시 거부 (`false`).
5. **열거형 쿼리 제약**:
   - `view`: `home`, `adopt`, `about`, `stories`, `volunteer`, `donate`, `donation`만 허용. 그 외 값(`admin`, `dashboard` 등) 거부.
   - `lang`: `ko`, `en`만 허용. 그 외 값(`ja`, `fr` 등) 거부.

---

### 2.2 캐시 키 생성 및 정규화 계약 (`HtmlCache::key`)

1. **키 규격**:
   - SHA-256 64자리 16진수 소문자 문자열 (`/^[a-f0-9]{64}$/D`).
2. **재귀 키 순서 정규화 (순서 무관성)**:
   - `query` 파라미터 전달 순서가 달라도 동일 키 생성:
     `key(['page' => '2', 'tab' => 'available'], ...)` === `key(['tab' => 'available', 'page' => '2'], ...)`
   - `config`/`projection` 객체의 키 순서 및 중첩 배열 키 순서 정규화:
     `key(..., ['outer' => ['b' => '2', 'a' => '1']], ...)` === `key(..., ['outer' => ['a' => '1', 'b' => '2']], ...)`
3. **차원 분리 (Key Isolation)**:
   - 값 변경(예: `page=1` vs `page=2`), 언어(`lang=ko` vs `lang=en`), 필터(`species=dog` vs `species=cat`), 공개 프로젝션 변경(`can_apply=true` vs `false`), 템플릿 버전 변경(`v1` vs `v2`) 시 반드시 상이한 키 생성 보장.

---

### 2.3 생성자 및 생명주기 계약 (`__construct`, TTL, Clock)

1. **TTL 범위 제약**:
   - 허용 범위: 1초 ~ 60초 (정수).
   - 0 이하(`0`, `-1`) 또는 60 초과(`61`) 시 `DomainException` 발생 검증.
2. **Clock 주입을 통한 결정론적(Deterministic) 검증**:
   - `callable $clock`을 주입하여 가상 타임스탬프 기반으로 시간 전진/역행을 제어함으로써 외부 시스템 시계 의존성 배제.

---

### 2.4 저장, 만료, 무효화 및 원자적 쓰기 계약 (`get`, `put`, `purge`)

1. **만료 (Hard TTL 60s)**:
   - 59초 경과 시점: 유효 캐시 반환.
   - 정확히 60초 경과 시점: `null` 반환 (하드 만료).
2. **미래 타임스탬프 거부 (Clock Rollback 방어)**:
   - 캐시 생성 시간보다 현재 시계가 과거로 역행한 경우(`created > now`) 유효하지 않은 캐시로 간주하여 `null` 반환.
3. **데이터 무결성 및 변조 방어**:
   - JSON 파싱 불가능한 깨진 파일: `null` 반환.
   - 본문과 SHA-256 체크섬 불일치(변조/불완전 쓰기): `null` 반환.
4. **대용량 크기 제한 (2MiB Boundary)**:
   - 정확히 2,097,152 바이트(2MiB) 본문: 캐싱 성공 (`true`), 조회 성공.
   - 2,097,153 바이트(2MiB + 1B) 본문: 캐싱 거부 (`put` returns `false`).
5. **보안 및 디렉터리 탐색 거부**:
   - `../escape`, 슬래시 포함 비정규 키는 `put` 거부 (`false`) 및 `get` 거부 (`null`).
6. **정리(`purge`) 계약**:
   - 캐시 디렉터리 내의 64hex `.json` 캐시 파일만 정확히 삭제.
   - 디렉터리 내 무관한 일반 파일(`unrelated.txt`)은 보존.
   - 디렉터리 접근 불능 시 `purge()`는 `false`를 보고.

---

### 2.5 렌더링 및 복원력 계약 (`remember`)

1. **HIT / MISS 동작**:
   - 첫 호출(캐시 없음): `status === 'MISS'`, 렌더러 1회 실행, 본문 저장.
   - 두 번째 호출(캐시 유효): `status === 'HIT'`, 렌더러 미실행, 캐시된 본문 반환.
2. **렌더러 예외 전파**:
   - 렌더러 내부에서 발생한 예외는 삼키지 않고 상위로 즉시 전파.
3. **저장 실패 시 프레시 폴백 (FALLBACK)**:
   - 디렉터리 권한 없음 등으로 `put`이 실패하는 경우에도 예외로 중단되지 않고, 렌더러가 생성한 신선한 본문을 `status === 'FALLBACK'`으로 정상 전달.
4. **Purge 실패 시 Stale 불사용 격리**:
   - `purge()`가 실패하여 이전 캐시 파일이 디스크에 남아 있더라도, 프로젝션이나 템플릿 변경으로 새로운 키가 계산되면 이전 stale 캐시를 반환하지 않고 신선한 본문을 렌더링하여 `FALLBACK`으로 반환.

---

## 3. 실행 결과 및 검증 근거

### 3.1 단독 PHP 러너 실행 결과
```bash
docker run --rm --network none --entrypoint php -v $(pwd):/app:ro -w /app \
  wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a \
  tests/php/html-cache.php
```
**출력**:
```text
94 html cache contract assertions passed
```

### 3.2 파이썬 단위 테스트 스위트 실행 결과
```bash
.venv/bin/python -m unittest tests/test_html_cache.py
```
**출력**:
```text
.
----------------------------------------------------------------------
Ran 1 test in 0.291s

OK
```

---

## 4. 보안 및 출력 제약 준수

- 테스트 출력에는 예외 스택 트레이스, 시크릿 토큰, 렌더링된 HTML 본문 전문이 일체 노출되지 않으며 통과 단언 요약 문자열만 기록됩니다.
- 네트워크가 차단된 고정 도커 컨테이너 환경(`network: none`)에서 완전 격리 실행됩니다.
