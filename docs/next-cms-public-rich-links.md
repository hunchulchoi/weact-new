# CP189 공개 구조화 본문의 안전한 링크

MVP #43/#60. Native 파서와 Next 공개 구조화 본문은 텍스트 mark `{type:'link',attrs:{href:'원래 승인 주소'}}`를 작은 확장으로 공유한다. 기존 본문 receipt의 제목·version·공개 상태·현재 정본 fence와 budget은 유지하며, raw HTML·카드·이미지·미디어 권한을 추가하지 않는다.

## 주소 계약

기존 `CmsEditorLinkCard::ordinaryUrl`과 같은 canonical HTTP/HTTPS absolute 주소만 허용한다. Next `publicRichLinkHref`는 기존 `normalizeLinkCard`를 검사에 재사용하고, HTTP의 검사만 HTTPS로 치환한 뒤 검사 결과가 원래 검사 문자열과 정확히 같을 때 **원래 href**를 반환한다. 조회·DNS·외부 metadata 요청이나 주소 정규화 결과 대체는 하지 않는다.

주소는 ASCII 최대2048bytes이며 canonical 직렬화여야 한다. credential·명시적 port·IP literal/disguise·localhost/private suffix·fragment·dot segment·미완성 percent escape·인코딩된 ASCII control/backslash 등을 거부한다. YouTube는 기존 canonical watch URL 규칙을 따른다. 상대 주소와 fragment는 새 승인 grammar로 확장하지 않는다. Native의 미지원/unsafe 주소는 기존처럼 자식 텍스트를 보존하고 omittedLinks를 증가시키며, Next에 잘못된 emitted link mark가 도착하면 전체 receipt를 거부한다.

공통 검증 사례는 `apps/cms/tests/fixtures/public-rich-link-urls.json`이며 PHP와 Next에서 같은 approved/rejected 목록을 실행한다. HTTP 지원은 기존 편집기 규칙을 유지하는 것이며 HTTPS-only 정책으로 바꾸지 않는다.

## 렌더링 및 호환 범위

React가 검증된 `href`와 escaped text만 `<a rel="noopener noreferrer">`로 출력한다. 링크는 같은 탭에서 열며 원문 target/rel/class/title/이벤트 attributes를 재사용하지 않는다. 키보드 focus outline과 공식 녹색 #146d63의 밑줄 스타일을 제공한다.

Projected 링크 attrs는 **exact href 한 개**다. raw Tiptap의 target/rel/class 기본 attrs를 자동 수용하는 관리 에디터 어댑터는 이 범위에 포함하지 않는다. 기본 bold/italic/underline/strike와 link 조합은 허용하고 code+link·중복 link·표 셀의 link는 기존 제한대로 거부한다. 보존한 href도 새로운 immutable deep-frozen projection에 포함된다. 기존 JSON2MiB/text1MiB/node10000/depth32/표 grid 검증과 사진·카드 omission은 유지한다.

공개 rich fixed-page/story receipt를 소비하는 기존 View에서 승인한 링크가 표시된다. 별도 native/API 배포 연결과 실제 공개 페이지 브라우저 수용은 Root 체크포인트 검증 대상이며, 연결되지 않은 관리 에디터의 링크 계약이나 모든 legacy rich compatibility를 완료했다고 주장하지 않는다.

## TDD 증거

기존 구현에서 신규 actual value/React 링크 기능 테스트는 51 FAIL/3 PASS로 실패했다. 승인 href 원문 유지·unsafe rejection·strict attrs·no network·escape·deepfreeze·길이 경계와 기존 실제 rich page/story View 연결을 검사한다. 기존 링크 omission assertions 세 곳은 새로운 projected-link 계약과 raw editor default attrs strict rejection에 한정해 갱신했다. 다른 문단·서식·표·media budgets 테스트는 유지했다. 로그는 `artifacts/next-cms-cp189-public-rich-links-{red,green,typescript}.log`다.

최종 신규61건 및 기존 관련404건, 9 suites/465 PASS와 전체 TypeScript exit0을 기록했다. Native 담당의 동일 fixture 검증은271 assertions PASS이고 실제 PHP→Next24fixture exact document/omission equality와 관련 Python6검증도 통과했다. 이 증거는 로컬 bounded pure-data/harness 검증이며 원격 브라우저 또는 고객 정본 변경을 수행하지 않았다.
