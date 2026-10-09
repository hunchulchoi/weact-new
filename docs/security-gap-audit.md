# Security gap audit · Plane #20

작성 2026-10-09. Pane 소유 **NEW 1파일만**: `docs/security-gap-audit.md`.

범위: tracked plugin / theme / nginx / compose / gitignore·env *이름*만.
**실제 `.env` / `.env.runtime` 값·비밀 미열람.** stage·network 테스트·서비스·commit·core 수정 없음.
CP21 full regression과 무관(기존 소스/테스트 동결 유지).

상태 표기: **implemented** / **untested** / **missing**.  
권한 우회를 identity 모호성만으로 단정하지 않음(`docs/rest-route-identity-design.md`와 동일).

---

## 1. CSRF (관리 REST)

| 상태 | 증거 |
|---|---|
| **implemented** (WP REST cookie nonce 경로) | `Admin.php:18` — `wp_create_nonce('wp_rest')`를 admin 설정에 주입. `admin.js:50,123,150` — `X-WP-Nonce` / `_wpnonce` 부착. 관리 라우트 `permission_callback` → `managePermission` / `current_user_can('weact_manage')` (`RestApi.php:71-73`, `:54`, `:78+`). |
| **untested** (HTTP Cookie CSRF 전용) | `docs/rest-route-identity-design.md:37-42` — Cookie CSRF/nonce 인증 검수는 identity 체크포인트와 별개·후속. 기존 permissions는 cap 행렬 중심. |
| **missing** (제품 문서화 쿠키 정책) | tracked compose/nginx에 SameSite/Secure 강제 없음(아래 §4). |

공개 GET(`permission_callback=__return_true`, `RestApi.php:11,45,124`)은 상태 변경 없음 → CSRF 대상 아님.

---

## 2. Escaping / SQL

| 상태 | 증거 |
|---|---|
| **implemented** (테마 출력 escape) | `template.php:11` — `weact_escape` = `htmlspecialchars(…, ENT_QUOTES\|ENT_SUBSTITUTE)`. 제목·OG·본문·URL 등 `$e(...)` 사용(예: `:27-34`, `:48-50`). `index.php:5,17` — `sanitize_key` / `sanitize_text_field` + `wp_unslash`. |
| **implemented** (SQL prepare 패턴) | 도메인 조회·이력 등 `$wpdb->prepare(...)` (`RestApi.php:110`, `Media.php` 다수). |
| **implemented** (내부 LIMIT 정수화 주의점) | `Maintenance.php` 등 내부 GC 쿼리의 `$limit`는 코드 경로 상수/캐스트 전제 — 사용자 HTTP 입력 직접 보간으로 보이지 않음. |
| **implemented / 제한** | `tests/test_public_contents.py:test_content_body_html_stripped_and_escaped`가 저장 콘텐츠의 script 제거/제목 escape를 브라우저로 검증한다. 모든 입력의 XSS/SQL fuzz coverage를 뜻하지 않는다. |

---

## 3. Upload executable / SSRF

| 상태 | 증거 |
|---|---|
| **implemented** (업로드 MIME·바이트) | `RestApi.php:80-85` — `is_uploaded_file`, size≤`ImageProcessor::LIMIT`. `ImageProcessor.php:11-17` — finfo MIME∈{jpeg,png,webp}, declared 일치, 픽셀/애니메이션 제한. 저장 확장자 고정 jpg/png/webp (`Media.php:47`). PHP/실행 파일 경로로 쓰지 않음. |
| **implemented** (php.ini 정렬) | `docker/php/uploads.ini:1-5` — 20M/22M (ImageProcessor LIMIT 정합). `nginx/default.conf:6` — `client_max_body_size 25m`. |
| **implemented** (S3 클라이언트 고정·키 가드) | `Storage.php:15-24` — endpoint parse, userinfo/query/fragment/path 거부, HTTPS(또는 stage 명시 HTTP). `Storage.php:112-116` — object key 정규식·`..` 거부, `redirection=>0`, 응답 크기 상한. 요청 대상은 구성 endpoint뿐(사용자 URL fetch 아님). |
| **implemented** (공개 URL HTTPS) | `Animal.php:91-95` `safeUrl` — https only, userinfo 거부. `ExternalVideo.php:14`. |
| **untested** | 악성 polyglot/업로드→웹루트 실행 경로 전용 HTTP 공격 스위트 없음(현재 업로드는 S3 staging/originals). |
| **missing** | tracked `.env.example` 파일 없음(`.gitignore:1-3`은 `!.env.example` 허용하나 레포에 파일 부재) — 운영자용 안전 기본값 템플릿 공백. |

사용자 제공 URL을 서버가 fetch하는 경로(클래식 SSRF)는 플러그인에 없음. 영상/신청 URL은 저장·표시용 HTTPS 검증만.

---

## 4. HTTPS / Secure / HttpOnly / SameSite

| 상태 | 증거 |
|---|---|
| **implemented** (stage loopback HTTP 전제) | `compose.yaml:23-26,62` — `WP_HOME`/`WP_SITEURL` = `http://localhost:${WEBPORT}`; nginx `127.0.0.1:${WEBPORT}:80`. `docker/nginx/default.conf:2` — `listen 80` only. |
| **implemented** (REST no-store / nosniff) | `weact-core.php:14-18` — `/weact/v1/`에 `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`. |
| **missing** (프로덕션 TLS·쿠키 정책 설정) | tracked nginx/php/compose에 운영 TLS·쿠키 정책을 명시한 설정이 없다. WordPress 기본 동작에 위임한다. 자체 설정 부재만으로 실제 HttpOnly 누락을 단정하지 않는다. `docs/rest-route-identity-design.md`가 후속 검수를 명시한다. |
| **untested** | 실제 Set-Cookie 플래그·HTTPS 종료 구성에 대한 수용 테스트 없음. |

---

## 5. Login throttling

| 상태 | 증거 |
|---|---|
| **missing** (앱 전용) | weact-core / compose / nginx에 login rate-limit·fail2ban·limit_login 류 설정 **없음**. |
| **untested** | WP 코어 기본 로그인 보호에만 의존 가능 — 이 레포에서 검증·강화 증거 없음. |

---

## 6. Password change / recovery → session invalidation

| 상태 | 증거 |
|---|---|
| **missing** (제품 훅) | 비밀번호 변경·분실 복구 후 `WP_Session_Tokens` 전량 폐기 등 weact 전용 훅/설정 **없음**. |
| **untested** | WP 코어 기본 동작 의존 가능 — 이 레포 수용 테스트·운영 런북 없음. `docs/rest-route-identity-design.md:41-42` 후속 항목. |

---

## 7. Role revocation

| 상태 | 증거 |
|---|---|
| **implemented** (요청 시 cap 재평가) | `weact_role()` / `current_user_can('weact_manage'|'weact_admin')` (`weact-core.php:30-33`, `RestApi.php:71-73`). 역할/cap 제거 후 **다음 요청**은 401/403 기대. permissions stage 행렬: anon 401 / subscriber 403 (`tests/php/permissions-integration.php:219-275` 근처). |
| **implemented** (activation caps) | `weact-core.php:25-27` — administrator에 `weact_manage`+`weact_admin`, `weact_operator` 역할 추가. |
| **missing** (회수 즉시 세션 폐기) | cap/role 변경 시 기존 세션 토큰 무효화 훅 **없음**. (권한 검사는 매요청이라 API 우회와는 별개 — **세션 잔존≠권한 우회로 단정하지 않음**.) |
| **untested** | “cap 제거 직후 동일 쿠키로 manage 호출” 전용 시나리오 문서화 테스트 없음. |

---

## 8. 관련: REST identity (참고, #20 일부)

| 상태 | 증거 |
|---|---|
| **implemented** (media public path) | `RestApi.php:123-129` — owner/asset/variant/version/revision/digest를 **URL capture**에서만 사용; query로 대상 교체 불가 주석. |
| **untested / in-progress** | identity 전용 network-none·stage REST는 `docs/rest-route-identity-design.md` 계획. **현재 증거로 권한 우회 확인되지 않음**(동 문서 `:12-13`). |

---

## Prioritized next implementation (root)

1. **P0 — 프로덕션 쿠키·TLS 계약**  
   HTTPS 종료 + `Secure`/`HttpOnly`/`SameSite` 정책 문서화·설정(또는 WP 상수/서버 설정). stage는 loopback HTTP 유지 가능하나 prod 경로 분리.
2. **P0 — CSRF 수용 테스트**  
   로그인 세션 + 잘못된/누락 nonce POST → 403; 유효 nonce만 변경 허용(관리 REST).
3. **P1 — 로그인 throttling**  
   WP 플러그인 또는 리버스프록시 rate-limit; 실패 로그·락아웃 정책.
4. **P1 — 비밀번호 변경/복구 후 세션 폐기 검증**  
   변경 직후 타 세션 쿠키 무효; 자동화 1건.
5. **P1 — 역할/cap 회수 후 세션 정책**  
   선택: 회수 시 `WP_Session_Tokens::destroy_all_for_user`; 최소 untested→tested로 “다음 요청 403” 고정.
6. **P2 — `.env.example` tracked 템플릿**  
   키 이름만(값 플레이스홀더), `WEACT_ALLOW_STAGE_HTTP` prod 금지 주석.
7. **P2 — REST identity stage 검수 완료**  
   `rest-route-identity-design.md` RED→GREEN (권한 우회 단정 없이 경로/대상 일치).

---

## Out of scope / 명시적 비주장

- 실제 비밀·런타임 env 값 감사 안 함.
- CDN/WAF/호스팅 IAM은 레포 밖.
- identity 모호성 ≠ 권한 우회 증명.
- 이 문서만으로 Plane #20 전체 완료 처리하지 않음(`rest-route-identity-design.md:41`과 정합).
