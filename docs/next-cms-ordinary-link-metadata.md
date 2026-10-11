# CP475 일반 CMS URL카드 메타데이터 조회

## 제품 범위

MVP #47의 일반 콘텐츠 편집에서 URL카드 제목·설명 조회를 기존 read-only 메타데이터 endpoint에 연결한다. `POST /api/cms/link-metadata` 입력은 기존 정확한 `{resource,id,version,url}`이며 반환값 7개 필드는 변경하지 않는다. 사용자가 메타데이터를 적용하는 편집 UI는 CP477 별도 작업이다.

Local `contentWriteScope:'cms'`는 조회 경로의 transport 의도다. 이를 새로운 권한으로 해석하지 않는다. generic `writesEnabled:false` 상태에서 다음 조건을 **조회 전·후 모두** 만족해야 메타데이터를 반환한다.

- 기존 signed native Cookie로 인증하고 동일 현재 actor를 확인한다. 브라우저 actor/run/권한 필드 입력은 받지 않는다.
- 고정 resource 9개 및 `wp:N`, SHA256 version 입력 계약을 사용한다.
- 현재 detail의 id/resource는 요청 owner와 정확히 같아야 한다.
- 현재 `operations.view/edit`, 원문 `compatibility.editable`은 모두 true여야 한다.
- ordinary detail의 `editingScope`는 정확히 `save-only`, status는 `draft` 또는 `publish`여야 한다.
- 요청 version은 현재 version과 같아야 한다. 변경 시 409, scope/권한 철회 시 403, signed session 무효 시 401을 반환한다.

현재 native 권한은 WordPressSource가 확인하고 발급한 detail projection에서만 소비한다. generic fixture path의 기존 권한 동작은 그대로이며 dedicated config OFF이면 ordinary path도 닫혀 있다. 반환 전 fresh authenticate/detail을 다시 읽으므로 RAM cache에 결과가 있더라도 접근 권한을 부여하지 않는다.

## 제한과 생명주기

기존 요청 body 8KiB/5초, JSON exact keys·중복 키·UTF8 검증, Cookie/Origin/cross-site 및 URL 입력 정책을 유지한다. body 완료 후 authenticate/detail/provider/fresh authenticate/fresh detail 전체가 하나의 15초 deadline을 공유한다. dependency가 AbortSignal을 소비하지 않거나 Promise가 끝나지 않아도 caller는 종료한다. 이후 늦은 결과로 fresh 조회를 진행하거나 metadata를 반환하지 않는다. 새 자동 재시도는 없다.

LinkMetadataService의 SSRF/DNS/redirect/egress/response-size/quota/10초 shared-operation 및 RAM cache 정책은 수정하지 않았다. 한 caller의 취소는 기존 coalesced provider 작업 자체를 취소하지 않으며 결과가 늦게 RAM cache에 들어갈 수 있다. 후속 caller도 현재 권한을 새로 확인한다. cache는 인증·인가 증명이 아니다.

thumbnail handler, image cache, S3 upload, 대표사진, 저장·생성·게시 상태·이력 복원 등 다른 handlers를 활성화하지 않는다. 이 slice는 metadata 조회만 수행하며 실제 글 저장 요청이 없다. source/shared contract/UI/native/환경/Stage 변경도 없다.

## 검증

`apps/cms/AGENTS.md`, 설치된 Next `data-security`와 `use-server` 가이드를 읽었다. Node 24.21.0 / Vitest `--maxWorkers=1`을 사용했다.

- genuine baseline RED: 신규 37 tests 중 35 FAIL / 2 PASS. ordinary generic-write OFF 경로에서 정상 조회가 503으로 막히는 동작을 재현했다.
- 최종 신규 40 tests + 기존 handler 20 tests = 60 PASS. 고정 9 resources, draft/publish, 초기·최종 권한/owner/version/scope 철회, same actor, 임의 입력 필드·SSRF URL·Origin 거절, 실제 WordPressSource/native 선언 소비, 쿠키/nonce 고정 GET, metadata late result 폐기, 전체 공유 deadline 및 thumbnail OFF를 확인했다.
- 관련 16 suites: 15 PASS / 1 기존 network suite SKIP, 560 tests PASS / 1 SKIP. 기존 provider/parser/client/thumbnail 및 ordinary save/config/pilot 회귀 포함.
- 전체 TypeScript 검사 exit 0.
- 로그: `artifacts/next-cms-cp475-ordinary-link-metadata-{red,green,related,types}.log`.

합성 응답과 실제 handler/source 조합의 오프라인 증거다. 실제 외부 OG 조회·Native ordinary gate 활성화·Stage acceptance·고객 데이터 변경을 수행하거나 합격했다고 주장하지 않는다.

## 소유 파일

1. `apps/cms/src/server/link-metadata-http.ts`
2. `apps/cms/tests/ordinary-link-metadata-http.test.ts`
3. `docs/next-cms-ordinary-link-metadata.md`
