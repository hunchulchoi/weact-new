# CP318 전체 관리 메뉴의 Next 권한 검증

## 범위

개발자가 읽는 개인 정책 카탈로그와 로컬 수정 제안 입력을 동일한 12개 메뉴로 검증한다. 순서는 `about`, `volunteer`, `donate`, `stories.intro`, `stories.rescue`, `stories.animal_updates`, `stories.press`, `stories.notice`, `stories.report`, `adopt`, `popups`, `schedules`다. 기존 9개를 재정렬하지 않고 개체관리·팝업·일정을 뒤에 추가했다.

공유 계약의 `clientPermissionResourceType` 및 `clientPermissionIsPage`로 분류한다. `adopt`는 animals, 팝업·일정은 management다. 조회 응답의 resource 순서·종류·길이는 정확히 일치해야 하며 client별 policy rows도 12개를 요구한다. 누락·중복·잘못된 종류·알 수 없는 메뉴를 부분 목록으로 보정하지 않는다.

## 조회와 제안

- 안내 페이지 4개의 create/delete만 `na`다. 그 제안 입력은 false로 고정한다.
- 나머지 소식 5개와 개체관리·팝업·일정의 저장된 CRUD 값은 allow/deny/unset이며, 새 제안은 각각 boolean이다.
- catalog의 적용 가능한 기본 상태는 unset이며, 저장된 허용값을 실행 권한이나 개발자 역할로 추정하지 않는다.
- 계정 create/delete 위임은 메뉴와 독립적으로 유지한다. `canEdit:false` 조회 계약도 그대로다.
- 수정 제안은 정확히 12개 resource와 4개 boolean만 받는다. publish/home 등 추가 scope는 제안에 넣을 수 없다. 기존 native 정책의 publish/unknown metadata 보존은 native merge의 기존 책임이며 이 decoder가 정책 원문을 재작성하지 않는다.

원래의 raw JSON 최대 32KiB, 전체 조회 4MiB, UTF-8/BOM/decoded duplicate key/canonical integer 검사, snapshot digest·UUID4·원문 재인증 비밀번호 검증을 유지한다. 비밀번호를 검증 증거나 문서에 기록하지 않는다. 조회 source의 전후 actor 및 raw snapshot 비교, 전체 5초 deadline, private 응답, 고정 URL은 변경하지 않는다.

## TDD와 한계

실제 RED는 12개 메뉴 native receipt 및 개체관리·팝업·일정의 create/delete=true 제안을 기존 decoder가 거절하는 두 재현이었다(기존 119개 통과). source fixture·SSR fixture도 공유 카탈로그를 따라 전체 메뉴를 생성한다. 저장값 삼상태 보존, 잘못된 종류/N/A/누락 거부, 각 CRUD boolean, 새 메뉴 권한의 늦은 변경 409, 기존 HTTP/auth/UTF-8/byte 경계를 검증한다.

서버 관련 5 suites 194개, 공유 계약·UI를 합친 11 suites 378개가 GREEN이며 전체 `tsc --noEmit --incremental false`와 변경 파일의 whitespace 검사도 통과했다. 검증 로그는 `artifacts/next-cms-cp318-server-{red,green,related,typescript}.log`에 보존했다. 추가 source 테스트의 첫 실패는 catalog/client가 fixture operations 객체를 공유하여 client flag를 바꿀 때 catalog까지 변한 테스트 모델 오류였다. 이를 독립 객체로 만들어 정상 late snapshot 변화의 409를 확인했고 실패 로그도 `next-cms-cp318-source-fixture-red.log`로 보존했다.

이 변경은 Next 검증과 fixture 계약 연결이다. native snapshot·권한 검증 및 UI 카탈로그는 별도 병렬 작업이다. 실제 계정 변경, API mutation 연결, 쓰기 gate 활성화, Stage·DB·S3·Git·Plane 변경을 하지 않았다.
