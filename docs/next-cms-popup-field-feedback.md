# CP357 — 팝업 편집 입력 오류 안내

## 실제 사용자 기능

팝업관리 #67의 기존 등록·편집 폼은 입력 오류를 하나의 요약 문장으로만 알렸다.
노출 기간이 366일을 초과하거나 선택 버튼 이름·링크 중 하나만 입력한 경우에도
어느 입력란을 고쳐야 하는지 설명과 포커스가 연결되지 않았다.

저장·미리보기·중단 확인에서 기존 canonical 검증을 사용하며 첫 잘못된 입력란에
한국어 설명을 표시한다. `aria-invalid`와 `useId` 기반 `aria-describedby`를 연결하고
화면 갱신 후 해당 입력란에 포커스를 둔다. 설명은 label 밖에 두어 기존 접근성 이름을
유지한다. 입력을 자르거나 날짜·주소를 자동 보정하지 않는다.

- 제목·안내 문구의 기존 Unicode scalar/UTF-8/control 한도와 필수 검증
- 한쪽 날짜 누락은 빈 입력란, 종료<=시작과 366일 초과는 종료 입력란 안내
- 사용 상태에서 날짜가 모두 비어 있으면 시작 입력란 안내
- 날짜 없는 초안과 정확히 366일인 기간은 계속 유효
- 선택 버튼 이름·링크 한쪽 누락은 빈 필드 안내; 다른 필드를 자동 제거하지 않음
- 기존 2000자 ASCII HTTPS/사이트 경로 검증과 원문 URL 보존

ASCII space만 제목·버튼 이름에서 trim하고 CRLF/CR을 안내 문구의 LF로 바꾸는
기존 payload 정규화는 그대로다. NBSP와 비어 있지 않은 공백 안내 문구도 기존 정책을
따른다. Backend 400/422는 어느 필드가 잘못됐는지 서버가 제공하지 않으므로
필드별 원인을 만들어내지 않고 기존 요약을 표시한다.

503/network 재시도는 기존 동결 payload·mutation UUID, 409는 최신 팝업 비교,
401/403은 기존 private 자료 정리를 유지한다. 잘못된 중단 입력이면 확인창을 닫고
해당 입력란으로 이동하며 요청을 보내지 않는다. 정상 중단 확인·취소는 유지한다.

## Scope와 화면 경계

필드 설명은 현재 editing object·initialPage·actor·request generation에 묶인다.
입력 변경과 owner/actor 전환에서 지우며, 전환 직후 이전 설명은 렌더 대상에서도
제외한다. 이전 submit/invalid-preview 콜백이 새 화면에 필드 오류나 요청을 만들지
못하도록 현재 editor/scope를 다시 검사한다. 미리보기 열기도 현재 actor/source,
pending/로그아웃/IME/inert/aria-disabled 경계를 확인한다.

Composition 중에는 검증과 포커스를 적용하지 않는다. 저장·로그아웃 pending 및
inert/aria-disabled 조상에서도 오류 포커스와 POST를 적용하지 않는다.
기존 날짜/버튼 두 열과 ≤500px 한 열 배치를 유지하며 wrapper에 min-width:0을 둔다.
공식 green #146d63과 기존 오류 색 #8c3030을 사용한다.

## 증거 및 범위

소유 파일은 다음 네 개뿐이다.

- `apps/cms/src/components/PopupWorkspace.tsx`
- `apps/cms/src/components/popup-workspace.css`
- `apps/cms/tests/popup-field-feedback.test.tsx`
- 이 문서

실제 UI baseline RED는 신규 19개 중 18 FAIL/1 PASS였다. 구현 뒤 신규 19/19 PASS,
기존 popup/time/충돌/이탈/발견/기간 보기 회귀 포함 9 suites/174 PASS,
whole TypeScript exit0이다. 모든 Vitest 실행은 `--maxWorkers=1`을 사용했다.

증거: `artifacts/next-cms-cp357-popup-feedback-{red,green,related,typescript}.log`.
실제 React 컴포넌트와 synthetic mocked fetch/composition으로 검사했으며 실제 OS IME,
원격 브라우저 표시나 native 저장 성공 증명을 대신하지 않는다. Source/API/계약/native/
권한·write gate·자료를 변경하지 않았다. 공개 팝업 노출 정책을 구현했다는 주장도 없다.

설치된 Next forms 및 Server/Client Components guide를 읽고 기존 ClientComponent의
명시적 버튼 흐름에 적용했다. 서버의 권한 검증은 계속 정본이다.
