# CP483 가져온 기본 문단의 일반 CMS 저장

## 실제 결함과 수정 범위

`CmsImport::blocks()`는 기본 문단을 `<!-- wp:paragraph --><p>…</p><!-- /wp:paragraph -->`로 저장한다. Next `prepareForEditor()`는 이 문단을 편집 가능한 기본 prose로 전달하지만, Native `CmsMutation::supported()`는 주석 때문에 basic 검사를 거절하고 `CmsEditorBody::supportedNative()`도 core/paragraph를 사진으로 처리하여 거절했다. 따라서 편집 가능한 기존 글이 저장 단계에서 422로 막혔다.

공유 HEAD `34e22e2`는 변경하지 않았다. 분리 worktree에서 Native supportedNative의 core/paragraph 분기만 추가했다. 이 변경은 초기 원본 검증이 현재 편집기가 지원하는 문단을 정확히 인정하도록 한다. 제출 본문은 기존 기본 prose 검증과 동일 writer/권한/CAS/revision 절차를 거친다.

허용되는 문단은 다음 조건을 모두 만족한다.

- attrs와 innerBlocks는 정확히 빈 배열이다.
- innerHTML은 문자열이며 innerContent는 해당 문자열 한 개뿐이다.
- 주변 공백을 제외하면 단일 `<p>…</p>` 구조다. 내부 추가 문단·제목·목록·인용·수평선 등 block 요소는 허용하지 않는다.
- 현재 `CmsMutation::basicSupported()`의 실제 KSES/inline-link/shortcode 검증에 통과한다.
- native serialization으로 재구성한 전체 원문 바이트가 원래 입력과 같다. 중복·알 수 없는 attrs, 비정상 block wrapper를 정규화해서 수용하지 않는다.

사진/미디어 권한, HTML allowlist, fixture/pilot/ordinary gates, 객체 권한, 저장 상태·분류·작성자·날짜·원본 URL 정책은 수정하지 않았다. 가져온 legacy gallery/image는 canonical managed photo 계약으로 변환되지 않았으므로 계속 읽기 전용이다. 이 slice에서 사진 변환이나 모든 imported rich body 편집을 완료했다고 주장하지 않는다.

## TDD와 실제 구성

공유 폴더의 read-only reproduction은 실제 pinned WordPress parser/KSES 및 Native CmsMutation/CmsEditorBody에서 imported paragraph=false/plain equivalent=true, 실제 Next prepareForEditor에서 editable=true/plain projection matches=true를 확인했다. 원격/고객 데이터/환경 변경은 없다.

새 PHP 테스트는 기존 ordinary mutation harness의 메모리 DB/session/WordPress write stubs를 재사용한 구조이며 실제 CmsImport, WP block parser, WP KSES, CmsMutation, CmsEditorBody, CmsLifecycle, CmsMutationInput 및 CmsDemoScope를 사용한다. parser/본문 검증/저장 알고리즘을 mock으로 재구현하지 않는다. wp_update_post·revision·SQL commit 자체는 합성 메모리 기록이므로 실제 DB 원자성 acceptance와 구분한다.

- genuine baseline RED: 최초 28 assertions 중 7 실패. importer가 만든 문단 5종과 draft/publish 실제 writer 저장 2종에서 실패했다.
- 최종 신규 77 assertions GREEN. 단일·여러 문단·공백·엔티티/Unicode/강조/줄바꿈, 실제 imported other-author draft/publish 저장, 기본 HTML 바이트, author/slug/status/dates/분류·기존 메타 보존, 원본 snapshot 및 before/after revision, 동일 mutation replay를 확인한다.
- 알 수 없는 attrs, 중복 attrs, 잘못된 wrapper, nested blocks, unsafe HTML/이미지, shortcodes 및 legacy gallery는 거절되고 DML/receipt 없이 롤백한다.
- 기존 permission/fixture/demo/default-off와 late permission revoke는 기존 403/404/503 경계를 유지한다.
- 관련 Python 4 tests PASS. 독립 pinned PHP 8 scripts PASS(imported paragraph 및 기존 사진·갤러리·표·링크카드·메타데이터·썸네일·복원); 중첩 require로 반복되는 기존 assertions를 새 테스트 수로 합산하지 않는다. 변경 source PHP lint PASS.

로그는 분리 worktree `artifacts/next-cms-cp483-imported-paragraph-{red,green,related}.log`, `next-cms-cp483-body-regression.log`에 있다. 추가 테스트에서 DemoScope denial을 403으로 가정한 fixture expectation은 기존 postFor의 실제 404에 맞춰 수정했으며 해당 실패 로그도 보존했다. 공유 Stage/private/public qualification 대상 코드와 환경은 변경하지 않았다.

## 소유 파일

1. `wp-content/plugins/weact-core/src/CmsEditorBody.php`
2. `tests/php/next-cms-imported-paragraph.php`
3. `tests/test_next_cms_imported_paragraph.py`
4. `docs/next-cms-imported-paragraph.md`
