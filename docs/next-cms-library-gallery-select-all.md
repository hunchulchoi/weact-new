# CP239 현재 페이지의 갤러리 사진 모두 선택

## 제품 흐름

기존 라이브러리에서 현재 페이지의 여러 사진을 고르려면 각 체크박스를 클릭해야 했습니다. **현재 페이지 사진 모두 선택** 버튼으로 현재 페이지의 삽입 가능한 사진을 한 번에 고를 수 있게 했습니다.

먼저 고른 순서는 그대로 유지합니다. 미선택 사진만 현재 라이브러리의 표시 순서대로 뒤에 추가하며 최대 20장·중복 없는 선택을 유지합니다. 이미 모두 선택했거나 삽입 가능한 사진이 없으면 비활성화됩니다. 연속 이벤트도 이미 선택한 항목을 다시 추가하거나 별도 저장 작업을 만들지 않습니다.

Enter/Space로 실행할 수 있으며, 처음 새로 선택한 체크박스로 포커스를 돌립니다. 같은 자리에서 선택을 해제하거나 이후 선택을 계속할 수 있습니다. 기존 한국어 선택 번호와 현재 페이지 선택 개수 안내를 유지하고, 화면에 먼저 고른 순서와 나머지 화면 순서를 합치는 동작을 설명합니다. 기존 CP238 44px 버튼·줄바꿈·모바일 flex 스타일을 재사용하므로 CSS 추가 변경은 필요하지 않았습니다.

## 현재 대상과 권한

현재 owner/resource/page의 결과에서 기존 `selectable` 검증에 통과한 사진만 포함합니다. foreign identity·지원하지 않는 SHA/형식을 추정하거나 고치지 않습니다. 1장만 가능하면 선택은 1장이 되며, 기존 갤러리 삽입의 2~20장 조건에 따라 삽입 버튼은 비활성화됩니다.

gallery callback과 enabled가 없거나 현재 결과가 조회 중/오류 상태면 선택을 제공하지 않습니다. page·owner·resource·재조회·닫기·권한 철회의 기존 selection 초기화 정책과 inert 경계를 유지합니다. 다른 페이지 사진을 합치지 않습니다. 기존 전체 해제·개별 해제 후 다시 모두 선택하면 남아 있는 선택 순서를 유지하고 미선택만 append합니다.

이 명령은 로컬 체크와 순서만 바꿉니다. 원래 asset identity·ALT·캡션·사진 내용·본문·서버 자료를 변경하지 않으며 추가 네트워크나 insertion callback을 실행하지 않습니다. 본문 삽입은 기존 명시적 **선택한 사진을 갤러리로 넣기** 버튼을 사용합니다.

## TDD와 한계

실제 기존 화면에서 신규 11개 모두 실패한 RED를 기록했고 제품 구현 후 11개가 통과했습니다. 기존 순서 보존·미선택 표시 순서 append·20장 exact metadata·연속 이벤트 중복 방지·Enter/Space focus·지원 불가 row·전체/개별 해제·page 로딩·권한 철회·owner 전환·inert를 검증했습니다. CP238 기존 테스트나 문서는 변경하지 않았습니다.

기존 전체 해제·라이브러리·페이지 복구·사진 교체·키보드와 함께 6개 suite, 66개 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다.

소유 중 변경 파일은 기존 `apps/cms/src/components/document-media.tsx`, 신규 `apps/cms/tests/document-media-select-all-gallery.test.tsx`, 이 문서 3개입니다. `document-media.css` 소유권은 함께 배정되었지만 기존 스타일을 재사용해 수정하지 않았습니다. AGENTS와 설치된 Next client guide를 적용했습니다. BlogEditor·native/BFF/upload/metadata/저장 계약/gates, 다른 frozen 파일은 수정하지 않았습니다. Git·Plane·stage·customer·DB·S3 쓰기는 없습니다.

로그: `artifacts/next-cms-cp239-gallery-select-all-{red,green,related,typescript}.log`. Node 24.21.0·Vitest·jsdom synthetic 검증으로 실제 고객 자료/브라우저/IME 검수 완료를 주장하지 않습니다.
