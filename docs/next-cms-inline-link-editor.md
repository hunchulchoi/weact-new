# CP195 에디터 내부 링크 편집

## 기능

고정 서식 메뉴의 `링크` 버튼으로 에디터 내부 `링크 편집` 폼을 연다. 폼은 고정 메뉴 밖에 있어 본문을 덮는 메뉴 높이를 늘리지 않는다. `링크 주소`, `링크 적용`, 기존 링크의 `링크 해제`, `취소`를 제공한다. Escape는 입력 조합 중이 아닐 때 취소하고 원래 본문 선택과 포커스를 복원한다. 브라우저 prompt와 URL 조회·네트워크 요청은 사용하지 않는다.

새 링크는 선택한 글자에 적용한다. 현재 선택이 기존 링크 안에 있으면 그 링크 전체를 수정·해제한다. 글자를 선택하지 않은 일반 커서에는 승인한 URL을 표시 글자로 삽입한다. 기존 글자 서식과 주변 본문은 유지한다. 폼을 연 뒤 다른 위치를 선택해도 원래 범위를 사용한다. 본문 자체가 바뀌면 오래된 범위로 수정하지 않도록 폼을 폐기한다.

주소 검증 실패는 한국어 오류와 입력을 보존한다. 비어 있는 주소로 링크를 지우지 않으며 명시적인 `링크 해제`를 사용한다. 저장 HTML은 기존 href-only 링크 형식을 유지한다.

## 계약과 권한

- 기존 native `CmsEditorLinkCard::ordinaryUrl`과 같은 canonical HTTP/HTTPS absolute URL 문법을 공유한다. 기존 frozen `publicRichLinkHref`를 재사용하며 새 URL 정책이나 schema를 만들지 않는다. 주소의 바깥 공백은 기존 도구처럼 trim한다.
- private/IP/자격 증명/명시 포트/상대 주소/fragment/잘못된 인코딩/encoded control 등의 허용 범위를 확대하지 않는다. URL을 자동 canonicalize하여 거부된 주소를 다른 승인 주소로 바꾸지 않는다.
- 권한과 지원 본문 계약, 저장·미리보기 등 busy, IME, editor 자체 composing, 외부 inert 경계를 실제 handler에서도 확인한다. 표와 code의 기존 링크 제한을 유지한다.
- owner/source/문서 version 전환은 열린 폼을 폐기한다. 폼 자체는 글 저장이나 서버 상태 전환을 수행하지 않는다.
- 링크 카드·metadata·사진·표 schema와 기존 저장 endpoint는 변경하지 않는다.

## 검증

실제 기존 prompt 제품에서 내부 폼·적용·IME disable 등의 신규 테스트 20개가 실패하고 3개가 통과한 baseline RED를 기록했다. 링크 문구 일부를 선택해 수정하는 회귀도 실제 분할 링크 RED를 확보한 뒤 전체 기존 링크 범위를 보존하도록 수정했다.

검증에는 선택/커서/범위, HTTP와 HTTPS, 링크 수정/해제, URL 오류와 빈 입력 보존, duplicate 적용, 취소/Escape·포커스, source/version/권한/body 변화와 폐기된 폼의 IME 잠금 해제, busy/IME/inert, code/표 차단, 저장 후 다시 열기의 href-only HTML을 포함한다. 최종 신규 27개와 기존 링크 카드·metadata·사진·갤러리·표·미리보기·저장 회귀를 포함한 14개 suite, 156개 테스트가 통과했고 전체 TypeScript 검증은 exit 0이다. 실제 운영 서버나 고객 데이터는 변경하지 않았다. OS의 실제 IME·원격 브라우저 검증은 이 unit 체크포인트 범위 밖이다.

증거: `artifacts/next-cms-cp195-inline-link-{red,range-red,composition-red,green,typescript}.log`.
