# 사진 라이브러리 목록 로딩 복구 — CP458

## 실제 작업 결함

MVP #59 기존 사진 선택과 #43 본문 삽입 흐름에서 `DocumentMedia`는 목록
`fetch()`와 `response.json()`을 제한 없이 기다렸다. 응답 헤더나 본문이
멈추면 계속 로딩 중이라 기존 **다시 시도** 버튼이 나타나지 않았다.
운영자는 저장된 사진을 본문·대표사진·갤러리 대상으로 선택할 수 없었다.
개별 썸네일/큰 사진 decode 제한만으로 목록 대기를 해결하지 못했다.

## 수정한 흐름

현재 글·현재 페이지의 고정 `/api/cms/media-library` GET에 헤더와 전체 본문을
포함한 15초 제한을 적용한다. 시간이 지나면 로딩을 끝내고
**사진 목록을 불러오는 시간이 초과되었습니다. 다시 시도해 주세요.**를
표시한다. 사용자가 기존 **다시 시도**를 누르면 같은 글·같은 페이지를
새로 요청한다. 결과를 받은 후 원래 asset identity/ALT/캡션 그대로 기존
선택·본문 삽입·대표사진·갤러리 흐름을 사용한다. 자동 재시도는 없다.

재조회 중 기존 페이지의 선택은 계속 초기화한다. 두 번째 페이지에서
시간 초과가 나면 두 번째 페이지만 재시도하며 다른 페이지 선택을 합치지
않는다. 주변 에디터 입력은 수정하지 않는다. 편집 권한이 내려가더라도
현재 BFF가 허용하는 읽기 전용 목록 재시도는 가능하고 삽입 기능은 숨긴다.

## 요청·정리 경계

- same-origin 쿠키, no-store, redirect error를 사용하고 고정 경로/owner/page
  query만 만든다. 응답은 200 JSON만 목록으로 해석한다.
- Content-Length wire와 fetch가 반환하는 decoded 본문은 각각 2MiB 이하로
  제한한다. identity는 길이를 대조하고 gzip/br/deflate는 압축 길이를 decoded
  길이로 오해하지 않는다. 직접 압축 해제 구현은 추가하지 않는다.
- fatal UTF-8, BOM 거절, MIME·길이·기존 owner/page/중복 attachment 검사로
  잘못된 목록을 사용하지 않는다. 원래 metadata 계약은 변경하지 않는다.
- 401/403/404는 고정 한국어 안내로 표시하고 오류 본문을 읽지 않는다.
  원격 메시지나 임의 오류 코드를 화면에 전달하지 않는다.
- timeout/닫기/글 변경/unmount 시 요청을 abort하고 timer/listener를 정리한다.
  fetch가 abort를 무시하고 늦게 응답해도 본문을 cancel하고 현재 목록을
  덮지 않는다. reader/body cancel Promise는 기다리지 않는다.

서버 API·저장소·asset ID·권한/gate·네트워크 업로드/삭제를 변경하지 않았다.
기존 한국어 재시도 버튼과 스타일을 재사용한다. 클라이언트 제한은 서버의
현재 사용자/문서/media 권한 검사를 대신하지 않는다.

## TDD 증거와 범위

최초 2건이 실제 RED였다. abort를 무시하는 fetch와 10초 뒤 헤더가 온 후
멈추는 body 모두 15초 후에도 로딩에서 벗어나지 못했다.

- RED: `artifacts/next-cms-cp458-library-recovery-red.log`
- 신규: `artifacts/next-cms-cp458-library-recovery-green.log`
- 관련 회귀: `artifacts/next-cms-cp458-library-recovery-related.log`
- 타입: `artifacts/next-cms-cp458-library-recovery-typescript.log`

신규 23건은 timeout→재시도→실제 본문 삽입 callback, 헤더+body 누적 제한,
정리 Promise가 멈춰도 복구 가능, 늦은 응답, close/owner/unmount, 현재 페이지
선택 초기화, 읽기 전용 재시도, 상태별 오류 본문 무소비, 압축 길이 분리,
초과 길이·MIME·UTF-8·BOM 거절을 검증한다. 확장 테스트의 timer 정리는
비동기 finally가 끝난 후 확인하며 중간 테스트 진단 로그는
`artifacts/next-cms-cp458-library-recovery-expanded-red.log`에 보존했다.

검증은 합성 fetch/stream과 실제 React 컴포넌트를 사용한다. 실제 Stage HTTP,
고객 DB/S3, OS IME를 검증했다는 뜻이 아니다.

Node 24.21.0, `apps/cms` 작업 경로, Vitest `--maxWorkers=1`에서 신규 23건
PASS(0.791초), 라이브러리·선택 사진·본문 사진/갤러리·업로드 툴바·대기 업로드
관련 23개 suite 282건 PASS(22.21초)다. 전체 TypeScript
`--noEmit --incremental false` exit0이며 소유 파일 diff check도 통과했다.
