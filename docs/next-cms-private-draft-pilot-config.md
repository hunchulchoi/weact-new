# CP394 사설 초안 파일럿 Next 설정

서버 전용 `loadConfig()`에 소유 복사본을 대상으로 하는 사설 초안 파일럿 tuple을 추가합니다. 공개 Stage와 일반 loopback 설정은 두 사설 환경 항목이 없을 때 기존 계약을 유지합니다. `WEACT_CMS_WRITE_ENABLED`는 계속 `false`이며 일반 mutation, 공개/숨김, 삭제, 복원, 공용 게시판 설정 권한을 추가하지 않습니다.

## 정확한 설정

| 환경 변수 | 값 |
|---|---|
| `WEACT_CMS_PRIVATE_FIXTURE` | `1` |
| `WEACT_CMS_PRIVATE_FIXTURE_RUN` | 소문자 UUIDv4 |
| `WEACT_API_BASE_URL` | `http://weact-cms-fixture-<같은 UUID>-native:18082` |
| `WEACT_CMS_DRAFT_PILOT_ALLOW` | `1` |
| `WEACT_CMS_DRAFT_PILOT_RUN` | 같은 UUID |
| `WEACT_CMS_WRITE_ENABLED` | 명시적 `0` |
| `WEACT_CMS_WRITE_SCOPE` | `disabled` |
| `WEACT_CMS_PUBLIC_ORIGIN` | 명시적 `https://weact-new.devfor.link` |

사설 flag/run 중 하나라도 제공되면 전체 tuple이 정확해야 합니다. `0`, 빈 문자열, 빠진 항목, 서로 다른 UUID, non-v4/대문자 UUID는 거절합니다. 두 변수가 모두 없는 경우에만 비사설 설정을 적용합니다. URI를 파싱하기 전에 고정 source 문자열과 정확히 비교하므로 trailing slash, query/fragment, auth, scheme/port 변경, percent-encoded hostname, 대문자/다른 host 및 URL normalization alias도 허용하지 않습니다. 사설 tuple에는 `WEACT_CMS_ALLOW_STAGE_HTTP=1`이 필요하지 않습니다. 이것은 기존 Stage source allowlist를 대체하거나 확장하지 않습니다.

`loadConfig()`는 Docker 네트워크·컨테이너·복사본 소유권을 증명하지 않습니다. Root의 소유권 검증 helper가 같은 UUID의 native 이름을 생성하고, 소유 네트워크에 연결하며, 사설 WordPress 읽기 전용 bootstrap을 검증해야 합니다. 이 체크포인트는 실제 환경/컨테이너/고객 자료를 변경하지 않습니다.

## 권한 경계

반환값은 기존 `CmsConfig`와 같은 최소 형식입니다. `sourceOrigin`, 공개 Origin, `writesEnabled:false`, 그리고 기존 `draftPilotRun`만 사용하며 새로운 browser grant나 credential을 반환하지 않습니다. `config.ts`는 `server-only`이고 cookie/nonce는 기존 `WordPressSource`에서 서버에만 유지됩니다.

`WordPressSource`는 native signed-cookie bootstrap이 발행한 현재 actor/run/TTL/rescue proof를 별도로 검증하고 해당 adapter의 실제 session 객체에만 연결합니다. 단순히 tuple이 유효하거나 session 객체를 복사한 것으로 작성 권한을 얻지 않습니다. 다른 run proof는 503, proof 없는 signed session은 읽기 전용이며, rescue 초안 생성/저장의 기존 native 소유권·정책·범위·거래 검사를 그대로 따릅니다. 원래 공개 Stage 초안 파일럿의 정확한 조건도 유지합니다.

## TDD와 실제 증거의 범위

신규 테스트는 유효 tuple, 누락/넓어진 옵션, source URL alias, error 반사 방지, 기존 공개/Stage 행동 및 config 결과를 사용하는 실제 `WordPressSource`를 검사합니다. 합성 native bootstrap과 draft create 응답으로 같은 run proof의 adapter 연결 및 lifecycle/trash/visibility 차단을 검증합니다. 실제 Stage/고객 쓰기, signed-cookie 인증, native DB commit 또는 HTTPS End-to-End 성공을 주장하지 않습니다. 그러한 qualification과 활성화는 Root의 별도 소유 실행입니다.

```sh
cd apps/cms
npx vitest run tests/private-draft-pilot-config.test.ts tests/config.test.ts tests/draft-pilot-source.test.ts tests/draft-pilot-editor.test.tsx --maxWorkers=1
npx tsc --noEmit
```
