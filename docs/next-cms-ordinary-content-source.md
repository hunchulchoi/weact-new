# CP466 — 일반 콘텐츠의 Next save-only 연결

## 범위와 서버 계약

CP462의 `contentWriteScope:'cms'`를 기존 WordPress 콘텐츠 source 및 `/api/cms/save`에 연결한다. config는 transport intent이며 권한 grant가 아니다. Native의 현재 서명 세션과 객체별 edit 권한이 정본이다. 신규 bootstrap proof/TTL/권한 메타/역할을 만들지 않는다.

Native와 합의한 dedicated tuple은 `WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED=1`, `WEACT_NEXT_CMS_CONTENT_WRITE_SCOPE=cms`이다. global `WEACT_NEXT_CMS_WRITE_SCOPE=disabled`, bridge enabled, worker disabled, `weact-new`/`weactnew_`/staging 및 draft pilot OFF를 유지한다. Native gate/writer는 Root 소유이고 이 slice에서 해당 코드나 실제 환경을 바꾸지 않는다.

Native workspace가 활성 transport에만 optional `contentWriteScope:'cms'`를 선언하며 generic `writesEnabled:false`를 유지한다. Next는 local configured scope와 이 정확한 선언을 함께 확인한다. malformed scope 또는 ordinary 선언과 generic writes true의 혼합은 거절한다. 선언만으로 객체 edit를 허용하지 않는다.

현재 콘텐츠 resource 9개, `wp:N` ID, version, category 및 기존 session Cookie/REST nonce 계약을 그대로 사용한다. source/base URL은 CP462의 고정 Stage origin만 사용하며 브라우저가 endpoint·actor·권한 proof를 선택할 수 없다. Cookie/nonce는 서버 요청에만 사용하고 DTO에 넣지 않는다.

## 읽기 및 UI attenuation

- workspace의 ordinary 선언은 configured mode에서만 브라우저에 전달한다. generic writes false, resource create/delete false, bulkPublication false를 유지한다.
- list/detail은 native workspace 선언을 읽고 현재 native `operations.edit`를 소비한다. draft/publish 외 상태의 edit는 false다. detail은 기존 원본 compatibility 검사를 함께 적용한다.
- ordinary detail/저장 응답에만 `editingScope:'save-only'`를 부여한다. 이것은 UI에서 신규 업로드·대표사진 승격 등 지원하지 않는 기능을 숨기는 attenuation이다. native raw field나 브라우저 입력에서 권한을 생성하는 값이 아니다. shared DTO의 optional field 및 실제 UI는 CP467 별도 소유다.
- create/delete, publish/unpublish, trash/untrash, visibility/schedule 및 revision restore는 기존 generic gate가 닫힌 상태를 유지한다. 계정·개체·게시판·미디어 handlers의 generic 설정도 변경하지 않는다.
- dedicated config OFF이면 기존 fixture/pilot/default 동작을 유지한다. Native 선언이 없으면 ordinary 읽기도 readonly다.

## 저장 흐름

`POST /api/cms/save`만 ordinary transport 후보로 인정한다. 기존 BFF Cookie/Origin, JSON body 한도 및 exact mutation decoder를 유지한다. body는 기존 정확한 8개 키를 사용한다. `featuredMedia`는 null을 포함하여 키 존재 자체를 거절한다. `publish`/`unpublish`는 거절하고 UI의 기존 `draft`/`save`만 native `save`로 정규화한다. 원래 status를 변경하는 명령을 만들지 않는다.

1. 기존 session을 확인하고 같은 Cookie로 native authenticate를 새로 실행한다. actor가 달라지면 거절한다.
2. fixed native workspace의 ordinary 선언 및 fixed current detail의 exact owner/resource, 객체 edit 및 원문 compatibility를 확인한다. 지원하지 않는 제안 본문을 자동 정화하여 저장하지 않는다.
3. 고정 `POST /wp-json/weact/v1/next-cms/save`를 정확히 한 번 보낸다. 자동 재시도는 없다. 사전 detail의 version 불일치만으로 거절하지 않으므로 같은 UUID의 이미 커밋된 재시도는 native current-receipt arbitration에 도달한다.
4. 반환값의 owner/source/native ID/public UUID/category/status/author/createdAt/publishedAt/publicUrl/scheduledAt/featuredPhoto는 사전 current detail과 같아야 한다. 제목 및 안전한 editor HTML은 제출값과 일치하고 result version은 input version과 달라야 한다. native 보존 가능한 slug·원본 URL/import 메타는 native writer의 identity fence가 담당하며 브라우저 DTO에 새로 노출하지 않는다.
5. 같은 Cookie로 native authenticate, workspace 및 detail을 다시 읽는다. 현재 객체 edit/compatibility를 재확인하고 final version은 saved version과 같아야 한다. 다른 버전이면 409, 권한 철회는 401/403, unsafe response는 generic 503이다. final detail만 반환하며 낡은 saved 본문을 권한 변화 이후 반환하지 않는다.

일반 client가 import admin 등 다른 작성자의 글을 수정하는 기존 resource 정책을 재사용하되 작성자나 공개일을 편집자로 치환하지 않는다. Native의 잠금 뒤·커밋 직전 세션/권한/identity 검증이 최종 권위다. Next의 before/after 읽기는 전역 CAS나 영구 권한 grant가 아니다.

source의 각 upstream 요청은 기존 전체 header/body 5초 deadline과 late-body cleanup을 사용한다. ordinary save는 authenticate/workspace/detail/POST/authenticate/workspace/detail 7회이며 이론상 최대 35초다. BFF의 최초 authenticate와 body deadline도 별도로 존재한다. 이 slice에 전체 저장 5초 deadline이 있다고 주장하지 않는다. 실패·deadline 뒤 POST 자동 재실행은 없으며 결과가 불확실한 저장은 기존 동일 UUID 재시도 계약을 따른다.

## 검증과 한계

`apps/cms/AGENTS.md` 및 설치된 Next `data-security` 가이드를 읽고 서버 전용 인증·인가/DTO 경계를 유지했다. Node 24.21.0, Vitest `--maxWorkers=1`을 사용한다.

- genuine RED: source 38 tests 중 31 FAIL / 7 PASS, BFF 18 tests 중 11 FAIL / 7 PASS. 기존 source/BFF의 일반 저장 차단과 빠진 attenuation이 실제 재현되었다.
- 신규 최종 71 tests GREEN: 9개 resource, 다른 작성자의 공개 글 상태·날짜 보존, draft→save, readonly/원문 미지원, wrong owner, 제출값/보존필드 drift, mutation replay, 401/403/409/503, mode 철회, final version 변경 및 ignored-abort preflight 후 POST 0을 확인한다.
- CP462 config integration 마지막 2개만 현재 native 선언/객체 권한 경계로 갱신했다. 당시의 historical RED/GREEN 로그는 수정하지 않았다.
- 관련 26 suites / 907 tests PASS, 전체 TypeScript 검사 exit 0. fixture/pilot/default 및 콘텐츠 외 mutation 경로 회귀를 함께 확인했다.
- 로그: `artifacts/next-cms-cp466-ordinary-content-source-red.log`, `artifacts/next-cms-cp466-ordinary-content-http-red.log`, `artifacts/next-cms-cp466-ordinary-content-{green,related,types}.log`.

검증은 오프라인 합성 native 응답과 실제 source/BFF를 조합했다. Native 실제 저장 acceptance, Stage 활성화, 일반 수입 본문·사진 전수 왕복, 고객 데이터 변경 또는 UI 실기 합격을 주장하지 않는다. Native는 fixture/demo/pending media 등 별도 grant를 ordinary 권한으로 해석하지 않도록 Root에서 구현한다.

## 소유 파일

1. `apps/cms/src/server/wordpress-source.ts`
2. `apps/cms/src/server/cms-http.ts`
3. `apps/cms/tests/ordinary-content-source.test.ts`
4. `apps/cms/tests/ordinary-content-http.test.ts`
5. `apps/cms/tests/ordinary-content-config.test.ts` — 마지막 2개 integration case만
6. `docs/next-cms-ordinary-content-source.md`

config/UI/shared contract/native/API/환경/Stage/Git/Plane는 이 lane에서 수정하지 않는다.
