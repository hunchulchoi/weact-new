# WP 독립 CMS 현재 세션 resolver (#57)

기준 HEAD `48bd4dd81f506d57ef6440ba4fe9441af38441e2`. 기존 Next 인증은 WordPress
signed cookie/nonce bootstrap에 의존한다. 본 단위는 그 코드를 확장하지 않고 새 독립
계정/session adapter가 구현할 **framework-free 내부 계약과 읽기 composition**을 제공한다.
WordPress 함수·cookie·role·session store를 가져오거나 자동 계정 승격하지 않는다.

## 작은 실제 구현

`OwnedCmsSessionResolver({sessions,identities,now?}).resolve(credential)`은 새 독립 issuer가
만든 32-byte entropy token의 canonical lowercase64hex 표현만 받는다. token 생성·비밀번호
검증·로그인/패스키·cookie·logout/revocation write·HTTP route는 구현하지 않았다.

1. invalid token은401이며 repository 조회0이다.
2. canonical hexadecimal 문자열 자체의 UTF8 bytes를 Web Crypto SHA256으로 hash한다.
   Token 원문/비밀번호는 session/identity repository 인자로 전달하지 않는다.
3. session digest로 현재 exact 단일 `source:'next'` record를 조회한다. 없는 session은401,
   중복·SQL 실패·잘못된 row는 adapter가 throw해야 하며503으로 닫힌다. WP session을
   legacy fallback으로 받아들이지 않는다.
4. `issuedAt <= now < expiresAt` 및 revokedAt=null을 확인하고, 해당 opaque actor의
   현재 독립 identity/security frame을 읽는다. 삭제·disabled·version 변경은401이다.
5. 같은 session과 identity를 다시 fresh 읽어 exact 비교하고 만료도 다시 확인한다.
6. server-only `{actorId,sessionId,expiresAt,identityVersion}`만 반환한다. token/digest/
   passwordHash/cookie/roles/caps는 결과에 없다. 이 proof는 브라우저 DTO나 영구 grant가 아니다.

시간 단위는 epoch milliseconds safe integers다. 구조만 엄격히 정의한 것으로 특정 사용자
세션 TTL/idle timeout을 승인한 것이 아니다. identityVersion은 현재 security frame의 SHA256
표현이다. 발급 때 어떤 계정/security 자료를 fingerprint하고 언제 철회/재발급할지는 실제
identity adapter/policy가 정해야 한다. 계정 ID 문자열은 불투명 key이며 native ID나 작성자
귀속을 새로 만들어내지 않는다. 이 resolver는 메뉴·계정 위임 권한을 추론하지 않는다.

## 책임과 일관성 제한

Ports는 캐시 없이 현재 원천을 읽어야 한다. 오류를 null로 바꾸어 성공/빈 계정을 만들면
안 된다. record와 identity는 exact known fields만 허용하며 잘못된 type/Unicode/frame은
503이다. 반환 객체는 새 값이며 이전 성공을 다음 요청의 인가로 재사용하지 않는다.

두 번의 fresh 비교는 callback 사이 drift를 발견하는 경계이고, DB global snapshot이나
철회 직후 어떤 미래 동작도 불가능하다는 보장은 아니다. 실제 write adapter는 같은 현재
session/identity/정책을 자신의 transaction 안에서 다시 검증해야 한다. Transport deadline,
connection liveness, duplicate-row 검증, transaction ownership 및 권한과 commit 사이 fence는
실제 adapter/route에서 구현·검수해야 한다. 이 단위는 저장/파일/캐시/event write가 없다.

## 실제 인증에 필요한 미구현 입력

- 기존 계정/작성자 ID mapping, 비밀번호 해시 검증/이전 또는 passkey RP ID/origin/user handle,
  승인기기·재등록·복구 정책. 기존 인증 데이터를 복사 가능하다고 가정하지 않는다.
- 승인된 독립 identity/session Postgres schema와 provisioning. 현재 Stage의 app tables와
  weact DB가 없다는 Root 읽기 조사 상태를 유지하며 DB/DDL/계정을 만들지 않았다.
- 신뢰 issuer의 CSPRNG32bytes, digest-only 저장, unique session keys, 보관·회전·만료/
  disabled/security-frame 변경·현재 토큰 로그아웃/전체 세션 철회 정책과 감사.
- Secure/HttpOnly/SameSite cookie, 단일 canonical cookie 선택, Origin/CSRF, Route Handler/
  Server Action 및 직접 요청/preview의 fresh 권한 검사. localhost/stage 로그인도 연결0이다.
- #48 동일 서버 권한 source와 read/write adapter 연결. administrator role 자동 허용0.

따라서 실제 로그인·WP 제거·기존 계정 호환·passkey 복구·운영 세션 철회 완료를 주장하지 않는다.

## 오프라인 증거

missing module genuine RED 후 actual resolver+fake fresh ports로 malformed input0read,
없는/만료/미래/철회/disabled session, 조회 중 session/identity 변경과 삭제, exact boundary
expiry, duplicate-like row/unknown field/legacy source 거절, credential-free ports/output,
고정 error 및 clock/Unicode shape를 검증한다. Node24/Vitest maxWorkers=1/TypeScript를 사용한다.
네 신규 파일만 소유하며 Postgres draft adapter·기존 auth/source/route는 수정하지 않았다.
실제 Stage/API/DB/Plane/push 수행0이다.
