# CP462 — 일반 CMS 콘텐츠 저장 연결의 설정 경계

## 실제 남은 제품 범위

Plane #53은 기존 저장 adapter와 단일 쓰기 계약을 요구하며 인증·인가 연결 전에 실제 변경을 열지 않도록 한다. #43은 일반 글 작성·저장·재접속 및 기존 본문/사진/표/분류/URL 보존을 요구한다. 현재 합성 fixture 및 rescue draft pilot의 저장 검증은 이 일반 콘텐츠 저장 요구를 대신하지 않는다.

현재 차단은 다음과 같다.

- Next `loadConfig`의 generic `writesEnabled`는 명시 fixture와 loopback 공개 Origin 조합에서만 열린다.
- Native `CmsMutation::enabled`는 staging / `weactnew_` / `weact-new`의 fixture scope만 인정한다.
- `CmsMutation::editable`는 작성자 동일 및 단일 `_weact_next_cms_fixture_run` 메타를 요구한다. 이미 공개된 글은 별도 fixture lifecycle grant도 요구한다.
- `scripts/migration/import-cms.php`는 가져온 글의 작성자를 import admin ID로 설정한다. 임의로 client 작성자로 바꾸거나 fixture 메타를 부여하는 것은 일반 글 저장 연결이 아니다.
- `CmsCreate`, 공개 전환, 사진 업로드·승격 및 이력 복원도 별도 fixture 권한에 연결되어 있다.

따라서 **이번 설정 slice는 일반 글 저장이나 편집 UI를 활성화하지 않는다.** Native 일반 콘텐츠 writer 및 그 현재 권한의 Next 연결은 후속 Root 소유다. WP adapter를 계속 사용하며 WP 런타임 제거 완료를 뜻하지 않는다.

## 전용 서버 설정

| 환경 키 | 활성 tuple 값 |
| --- | --- |
| `WEACT_CMS_CONTENT_WRITE_ENABLED` | `1` |
| `WEACT_CMS_CONTENT_WRITE_SCOPE` | `cms` |
| `WEACT_CMS_WRITE_ENABLED` | `0` |
| `WEACT_CMS_WRITE_SCOPE` | `disabled` |
| `WEACT_CMS_PUBLIC_ORIGIN` | `https://weact-new.devfor.link` (기존 기본값도 같음) |

원천은 기존 고정 Stage HTTPS `https://weact-new.devfor.link` 또는 기존 명시 `WEACT_CMS_ALLOW_STAGE_HTTP=1`의 `http://weact-new-nginx-1`만 허용한다. loopback·다른 호스트·임의 path/query/credential은 일반 콘텐츠 tuple에 사용할 수 없다. 실제 환경을 바꾸거나 이 tuple을 배포하지 않았다.

전용 flag 기본값은 OFF다. 미설정 또는 `0`이고 scope가 없으면 기존 반환 shape 그대로다. scope 단독, OFF+scope, 비정규 flag, 잘못된 scope 또는 generic OFF tuple 누락은 고정 `ConfigError`다. 매 호출 환경을 다시 해석하므로 OFF로 되돌렸을 때 과거 intent가 남지 않는다. draft pilot 및 private runtime과 혼합하지 않는다.

허용 tuple은 서버 전용 `CmsConfig`에 `contentWriteScope:'cms'`만 추가한다. 환경 원문이나 credential·nonce·run·추가 URL을 넣지 않는다. 이 값은 **저장 transport intent**이고 현재 actor/resource/post에 대한 권한 증명이 아니다. `WordPressSource`, `cms-http` 및 브라우저는 이번 변경에서 이 값을 소비하지 않는다.

generic `writesEnabled`를 대신 true로 하면 개체·계정·게시판 설정·OG 및 다른 저장 handlers가 함께 영향을 받으므로 그대로 false를 유지한다. 기존 fixture와 dedicated rescue pilot 계약은 변경하지 않는다.

## 후속 일반 저장 연결의 정본 제약

후속 구현은 native의 현재 서명 세션과 resource/object 권한을 정본으로 사용해야 한다. 설정 flag나 브라우저가 전달한 actor/run/proof만으로 허용하지 않는다.

1. 기존 9개 콘텐츠 resource와 정확한 native ID/분류를 확인하고 현재 세션·disabled·resource view/edit를 검증한다. `CmsBridge::postFor(...,'edit')`와 객체 capability가 기준이다. 기존 `weact_client`는 resource 정책으로 `edit_post`가 매핑되며 비client는 `current_user_can('edit_post',id)`를 사용한다. 일반 client가 다른 import 작성자의 글을 편집할 수 있는 기존 정책을 작성자 동일 조건으로 잘못 축소하지 않는다.
2. 첫 연결은 기존 글의 `intent:'save'` 및 status-preserving 저장으로 한정한다. 이미 공개된 글의 내용 수정과 새 공개/비공개 전환 권한을 구분한다. 기존 `publicationPermission(...,'editPublished')`도 edit와 공개 전환을 구분한다.
3. 작성자·UUID·slug·분류·원본 URL/import 메타·공개 상태 및 날짜는 보존한다. 새글 생성, 공개/비공개·예약·휴지통·복원, 사진 업로드/대표사진 승격, 개체·계정·설정 쓰기를 이 scope에 암묵적으로 포함하지 않는다.
4. 현재 권한과 지원 가능한 원본·입력 본문을 확인한 뒤 기존 version CAS/같은 mutation UUID replay/원문 snapshot/리비전/native 지원 API/정확한 프로젝션/검색 후처리를 재사용한다. 기존 사진 권한이나 지원하지 않는 본문을 새로운 grant로 해석하거나 정화해서 지우지 않는다. 일반 수입 사진의 저장 호환은 아직 별도 검증이 필요하다.
5. 잠금 뒤 및 커밋 전 최신 native 세션·정책·객체 identity를 재검증한다. Next는 native가 발급한 현재 actor·scope·만료와 일치하는 서버 세션 attestation 및 object edit flag를 검증한 뒤에만 편집/저장 경로를 연결한다. Config만으로 UI를 켜지 않는다.

현재 Native writer/attestation/인가 정책 및 public publish 허용을 이번 slice에서 변경하지 않았다.

## 검증 및 소유

- `apps/cms/AGENTS.md` 및 설치된 Next `data-security`/`use-server` 가이드의 서버 경계·온라인 인가 요구를 읽었다.
- Node 24.21.0 / Vitest `--maxWorkers=1`.
- 최초 genuine RED: 43 tests 중 34 FAIL / 9 PASS. 새 tuple 반환과 부정 tuple 거부가 실제 기존 config에서 실패했다.
- 최종 신규 44 tests GREEN. fixed Stage HTTPS/internal transport, OFF/reset, 부정 flag/scope, fixture/pilot/private 혼합, fixed 오류 및 현 source의 save/create/restore 네트워크 0 거절을 확인한다.
- 실제 `WordPressSource` bootstrap→workspace→detail 합성 native 응답에서 generic 쓰기/작업 권한/compatibility/lifecycle/trash/visibility가 읽기 전용으로 유지된다. config intent·cookie·nonce가 브라우저 DTO에 포함되지 않는다.
- 관련 19 suites / 676 tests GREEN: 기존 config/fixture/pilot/auth/save/create/whole-deadline 및 개체·계정·게시판·팝업·일정·미디어의 독립 쓰기 경계를 포함한다. 전체 TypeScript 검사 exit 0.
- 증거: `artifacts/next-cms-cp462-ordinary-content-config-{red,green,related,types}.log`.

소유는 `apps/cms/src/server/config.ts`, `apps/cms/tests/ordinary-content-config.test.ts`, 이 문서의 3개 파일이다. 원격 API·환경·DB/S3·Git/Plane 변경은 없다. 일반 글 저장 실기 합격이나 사용자 편집 가능 상태를 주장하지 않는다.
