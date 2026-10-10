# CP254 블로그 상단 사진·갤러리 업로드 연결

## 실제 기능

실제 WordPress 문서의 상단 `사진`과 `갤러리` 버튼에서 기존 임시 사진 업로드 큐의 파일 선택창을 연다. 사진은 단일 선택, 갤러리는 여러 파일 선택이다. 선택창은 클릭 핸들러 안에서 동기적으로 열며, effect나 네트워크 응답 뒤에 열지 않는다. 아래 `사진 선택` 버튼의 여러 파일 선택도 유지한다.

파일 선택만으로 본문을 바꾸지 않는다. 기존 큐가 파일을 업로드하고, 완료된 사진의 `본문에 넣기` 또는 2~20장 `선택한 사진을 갤러리로 넣기`로 삽입한다. 클릭한 선택 순서, 사진 ID·UUID·원본 SHA·ALT·캡션·sourceTokens를 기존 경로에서 유지한다. 대표 사진 선택 및 원래 mutationId를 사용하는 실패 재시도도 같은 큐를 사용한다.

## 경계

- BlogEditor는 현재 문서와 원본의 owner/resource/source, 편집·조회 권한, 지원 본문, 문서 버전, IME/composition, 저장 작업, inert, 표 내부 선택을 검사한다.
- AuthenticatedWorkspace는 최신 문서 ref와 generation, owner/resource/version, 편집·조회 권한, IME, 저장·복원·휴지통·공개상태·업로드·일괄작업·새 초안 작업을 다시 검사한다.
- PendingMediaUploads의 제한된 imperative handle은 현재 연결된 input, 최신 owner/version/enabled와 업로드 작업을 검사한다. 선택창이 열린 뒤 버전·권한이 바뀌면 선택한 파일을 큐에 넣지 않는다. owner 변경은 기존 큐를 unmount하고, retained handle도 거절한다.
- 실제 작업 화면은 일반 MediaAsset `onUpload`에 연결하지 않는다. 기존 canonical 업로드·삽입 경로를 사용한다. 프로토타입의 기존 `onUpload`는 유지한다.
- 새 API, 업로드 UUID 정책, native 쓰기 gate, DB/S3 구조를 추가하거나 활성화하지 않는다.

## 검증

신규 통합 테스트에서 실제 상단 버튼이 기존 큐를 열지 못한 baseline 2건 RED를 확보했다. 현재 신규 10건은 동기 단일/다중 선택, 실제 큐 업로드→선택순 갤러리 삽입, busy/IME/inert, 늦은 파일 선택의 owner/version/권한 변경, 기존 프로토타입, StrictMode와 unmount를 검사한다.

신규 10건 및 관련 10개 suite의 96건이 통과했다. 전체 TypeScript 검사에는 CP254 파일 진단이 없지만, 병렬 진행 중인 animal-state 신규 테스트의 미구현 모듈/계약 진단 8건이 남아 exit 2였다. 전체 타입 통과로 주장하지 않는다.

로그: `artifacts/next-cms-cp254-toolbar-upload-{red,green,related,typescript}.log`.

이는 jsdom/실제 Tiptap 및 합성 File/응답을 사용한 동작 검증이다. 운영 서버 업로드, 고객 자료 저장, 실제 OS 파일 선택창이나 OS IME 검증을 수행했다는 의미는 아니다.
