# ImageCache 단위 계약 테스트 명세서 (Plane #15 TDD)

## 1. 개요 및 배경

- **목적**: `Weact\ImageCache` 클래스의 HTTP 적격성 판정, WebP 바이너리 유효성 및 체크섬 무결성 검증, 60초 TTL 생명주기, 원자적 저장 및 HtmlCache 2MiB 경계 폴백에 관한 단위 계약을 검증하는 순수 TDD 계약 테스트 스위트 정의.
- **대상 클래스**: `wp-content/plugins/weact-core/src/ImageCache.php` (`namespace Weact; final class ImageCache`, 순수 클래스 구현 단계)
- **테스트 환경**:
  - 도커 고정 런타임: `wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a`
  - 격리 옵션: `--network none`, `-v $(pwd):/app:ro -w /app`
  - 단위 테스트 파일: `tests/php/image-cache.php`
  - 파이썬 단독 러너: `tests/test_image_cache.py`
- **TDD 진행 이력 및 협업 맥락**:
  - Root에서 미구현 시점의 missing class RED를 사전 기록(`artifacts/image-cache-policy-red.txt`).
  - Root의 `Weact\ImageCache` 순수 구현체(아직 bootstrap/Media 미연결) 완료 후 정책 검증 GREEN 통과(`artifacts/image-cache-policy-green.txt`, 8 assertions, 0.375s).
  - Agy는 제공된 순수 클래스를 바탕으로 누락/경계 계약 93개 단언을 직접 작성하여 GREEN으로 즉시 검증(인위적 RED 조작 배제).
- **테스트 격리 및 모듈 import 아키텍처**:
  - `tests/test_image_cache.py`는 `DomainTests` 클래스를 직접 상속하지 않고 `import test_domain` 후 정적 헬퍼 `test_domain.DomainTests.run_php()`만 위임 호출하여 `unittest discovery`의 기존 테스트 중복 수집 오염을 완벽히 방지.

---

## 2. 단위 계약 명세 및 검증 항목 (총 95개 단언)

### 2.1 클래스 구조 및 생성자 계약 (`Weact\ImageCache`)

1. **클래스 및 네임스페이스 제약**:
   - `namespace Weact;` 소속.
   - `final class ImageCache` 불변 클래스 선언.
2. **생성자 파라미터 및 TTL 범위 제약**:
   - `__construct(string $directory, int $ttl = 60, ?callable $clock = null)`
   - TTL 허용 범위: 1초 ~ 60초 (정수).
   - TTL 0 이하(`0`, `-1`) 또는 60 초과(`61`, `3600`) 시 `DomainException` 발생 검증.
3. **결정론적 Clock 주입**:
   - `callable $clock`을 주입하여 가상 타임스탬프 기반 시간 전진/역행 제어 가능.

---

### 2.2 적격성 판정 계약 (`ImageCache::eligible`)

공개 GET 요청의 Weact 미디어 게이트웨이 호출만 캐시하며, 모든 인증/쿠키/비인가 쿼리를 안전하게 우회합니다.

1. **HTTP 메서드 검증**:
   - `GET`만 허용 (`true`).
   - `POST`, `PUT`, `DELETE`, `HEAD`, `OPTIONS`, 미지정 메서드 모두 배제 (`false`).
2. **인증 및 자격 증명 우회 검증**:
   - `$authenticated === true` 시 캐시 즉시 우회 (`false`).
   - `HTTP_COOKIE` 헤더 존재 및 비어있지 않은 경우(세션, WordPress 인증, 일반 쿠키 포함) 전면 우회 (`false`).
   - `HTTP_COOKIE`가 빈 문자열인 경우 캐시 허용 (`true`).
   - `HTTP_AUTHORIZATION`, `REDIRECT_HTTP_AUTHORIZATION`, `PHP_AUTH_USER`, `PHP_AUTH_PW` 헤더 존재 시 전면 우회 (`false`).
   - `HTTP_X_WP_NONCE` REST 논스 헤더 존재 및 비어있지 않은 경우 전면 우회 (`false`), 빈 문자열인 경우 허용 (`true`).
3. **쿼리 화이트리스트 및 `rest_route` 제약**:
   - 빈 쿼리(`[]`)는 적격 (`true`).
   - 쿼리 키는 `rest_route` 단독만 허용.
   - `rest_route` 값은 `/weact/v1/media/`로 시작하는 공개 파생 미디어 경로만 허용.
   - 비공개 관리자 프리뷰 경로(`/weact/v1/manage/preview-media/...`), 일반 REST 경로(`/weact/v1/animals`, `/wp/v2/media`), 선행 슬래시 없는 경로, 빈 경로는 전면 배제 (`false`).
   - 미인가 쿼리 파라미터(`_wpnonce`, `preview`, `v`, `view` 등)가 단독 또는 `rest_route`와 함께 전달될 경우 전면 우회 (`false`).
   - `rest_route`가 배열 또는 정수 등 비문자열인 경우 배제 (`false`).
   - `rest_route` 문자열 길이는 최대 512바이트까지 허용. 513바이트 초과 시 배제 (`false`).

---

### 2.3 포맷 및 체크섬 검증 계약 (`ImageCache::valid`)

원본 원시 사진이 아닌 검증된 파생 WebP 파일만 엄격하게 검증합니다.

1. **바이트 길이 및 매직 헤더 검증**:
   - 최소 길이: 12바이트 이상. 11바이트 이하는 거부 (`false`).
   - 매직 헤더: 오프셋 0~3 `RIFF`, 오프셋 8~11 `WEBP` 시퀀스 일치 필수.
   - 비-WebP 포맷 거부: JPEG (`\xFF\xD8\xFF`), GIF (`GIF89a`), PNG (`\x89PNG`), RIFF AVI (`RIFF....AVI `) 모두 거부 (`false`).
2. **최대 크기 제한**:
   - 최대 허용 크기: 20MiB (20,971,520 바이트).
   - 20MiB + 1바이트 초과 페이로드 거부 (`false`).
3. **SHA-256 체크섬 무결성**:
   - `hash_equals($checksum, hash('sha256', $bytes))` 일치 검증. 불일치 시 거부 (`false`).

---

### 2.4 캐시 조회 및 생명주기 계약 (`ImageCache::load`)

1. **식별자 형식 검증**:
   - `$key` 및 `$checksum`은 64자리 소문자 16진수 문자열(`^[0-9a-f]{64}$`)이어야 함.
   - 대문자 hex, 규격 미달 길이, 경로 탐색(`../`) 시도시 `DomainException` 발생.
2. **Cold MISS 동작**:
   - 캐시 미스 시 제공된 `$loader` 클로저 1회 호출.
   - 유효한 WebP 및 체크섬 확인 후 base64로 인코딩하여 `HtmlCache`에 원자적 저장.
   - `['bytes' => $bytes, 'status' => 'MISS']` 반환.
3. **Warm HIT 동작**:
   - 동일 키 및 체크섬으로 재호출 시 디스크에서 조회 및 base64 디코딩 후 반환.
   - 로더 클로저를 실행하지 않음(호출 시 예외를 던지는 로더로 검증).
   - `['bytes' => $bytes, 'status' => 'HIT']` 반환.
4. **로더 예외 전파 (Stale 반환 금지)**:
   - 업스트림 로더에서 예외 발생 시 이전 stale 데이터를 반환하지 않고 예외를 즉시 상위로 전파.
5. **체크섬 및 포맷 불일치 거부**:
   - 로더가 반환한 바이트의 SHA-256이 예상 `$checksum`과 불일치하거나, WebP 매직 헤더가 유효하지 않은 경우 `RuntimeException('Derivative checksum or format mismatch')` 발생.
   - 유효하지 않은 데이터는 디스크 캐시에 절대 저장되지 않음을 검증.
   - 로더가 비문자열(배열 등)을 반환하는 경우에도 `RuntimeException` 발생.
6. **캐시 HIT 시 체크섬 재검증**:
   - 캐시에 기존 엔트리가 존재하더라도 호출자가 다른 체크섬(개정/버전 변경)을 전달하면 캐시 HIT를 인정하지 않고 신선한 로더를 재호출하여 새 엔트리로 교체 (`MISS`).
7. **손상된 캐시 데이터 자동 복원**:
   - 디스크의 캐시 내용이 손상된 base64 문자열인 경우 예외로 중단되지 않고 안전하게 로더를 호출하여 신선한 바이트로 복원 (`MISS`).
8. **저장소 장애 시 프레시 폴백 (`FALLBACK`)**:
   - 디렉터리 권한 없음 또는 쓰기 불능(`/proc/...`) 상황에서도 정상 로드된 신선한 바이트를 `status === 'FALLBACK'`으로 안전하게 반환.
9. **HtmlCache 2MiB 경계 제약 처리**:
   - `HtmlCache`의 단일 파일 2MiB(2,097,152 바이트) 상한에 따라, base64 인코딩 후 2MiB를 초과하는 대용량 바이너리(예: 2MB 바이너리 -> ~2.79MB base64)는 디스크 저장을 시도하지 않고 신선한 바이트를 `status === 'FALLBACK'`으로 반환.
   - 경계 내의 바이너리(예: 1MB 바이너리 -> ~1.33MB base64)는 정상적으로 `MISS` 후 `HIT` 저장/조회.
10. **결정론적 60초 Hard TTL 만료**:
    - 주입된 클록 기반 30초, 59초 시점에는 `HIT` 유지.
    - 정확히 60초 경과 시 캐시 만료로 간주되어 로더 재호출 후 `MISS` 반환.
11. **Clock Rollback 방어**:
    - 시스템 시계 역행(`$now - 10`) 발생 시 미래 타임스탬프 엔트리를 배제하고 신선한 로더 재호출.
12. **스토리지 보안 및 권한**:
    - `HtmlCache` 엔벨로프를 재사용하여 생성된 캐시 파일은 `0600` 권한(소유자 전용)으로 제한.
    - 임시 파일 생성 후 atomic rename 방식으로 안전하게 기록.

---

## 3. 실행 결과 및 검증 근거

### 3.1 단독 PHP 러너 실행 결과
```bash
docker run --rm --network none --entrypoint php -v $(pwd):/app:ro -w /app \
  wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a \
  tests/php/image-cache.php
```
**출력**:
```text
95 image cache contract assertions passed
```

### 3.2 파이썬 단위 테스트 스위트 실행 결과
```bash
python3 -m unittest -v tests/test_image_cache.py
```
**출력**:
```text
test_image_cache_contract (tests.test_image_cache.ImageCacheUnitContractTests.test_image_cache_contract) ... ok

----------------------------------------------------------------------
Ran 1 test in 0.398s

OK
```

---

## 4. 보안 및 출력 제약 준수

- 바이너리 이미지 바이트 데이터, 비밀 토큰, 예외 스택 트레이스는 콘솔에 노출되지 않으며 통과 단언 개수만 최소화하여 출력됩니다.
- 고정 도커 런타임 및 완전 격리(`--network none`) 환경에서 재현 가능하게 실행됩니다.
