# 업로드 대기열의 서버 권한 철회 처리 — CP442

## 실제 사용자 흐름의 결함

MVP #59는 작업 중 사진 접근·업로드 권한 철회 검증을 요구한다. 기존
`PendingMediaUploads`는 업로드 API의 401/403을 해당 사진의 실패로만 표시하고
대기 중인 다음 파일을 자동 전송했다. 이미 완료된 사진의 서버 대체 텍스트·
설명·썸네일과 본문/대표/갤러리 선택도 그대로 남았다. 부모의 `enabled=false`
변경 테스트만으로는 서버 응답에서 철회를 처음 알게 된 흐름을 확인하지 못했다.

## 제품 동작

고정 same-origin 업로드 응답의 실제 HTTP 상태가 401/403이면 현재 owner
대기열에 로컬 차단 상태를 기록한다. 다음 파일을 보내지 않고, picker·일반
재시도·본문/대표/갤러리 선택을 차단한다. 모든 서버 결과와 갤러리 선택을
제거하고 로그인 또는 권한 확인을 위해 글을 다시 열도록 한국어로 안내한다.

원본 File, 로컬 파일 이름, 원래 query·mutation UUID는 대기열 메모리에
유지한다. 대기/완료 행은 권한 확인 전 차단 상태로 표시한다. 업로드가 실제로
취소되거나 서버 파일이 삭제됐다고 표시하지 않는다. 본문에 이미 삽입한
노드·대표 사진·사용자의 편집 입력을 변경하거나 서버 파일을 삭제하지 않는다.

동일 owner에서 `enabled`를 껐다 켜거나 document version만 바꾸어도 차단을
해제하지 않는다. 기존 resource:id owner key 교체/컴포넌트 재생성은 이전
대기열과 요청을 버리고 새 화면에서 권한을 다시 확인하는 기존 경계를 따른다.
별도 actor prop이나 새 권한/재인증 API를 추가하지 않았다.

## 내부 transport와 guard

기존 bounded upload reader의 내부 반환에 HTTP `status`를 추가했다. 고정
응답의 401/403은 본문을 해석하지 않고 `body:null`로 전달하며, 열린 body는
기존 finally에서 대기 없이 cancel한다. 민감한 오류 원문을 UI로 전달하지
않는다. 오류 JSON의 `code:'FORBIDDEN'`만으로 서버 권한 철회를 추정하지 않는다.

다른 응답은 기존 JSON MIME·UTF-8·64KiB decoded/wire 한도·압축 길이 처리·
65초 제한을 유지한다. 503/네트워크/시간 초과는 기존 File·query·UUID 재시도를
유지한다. 오래된 insert/featured/gallery 콜백도 현재 차단 ref를 검사하여
서버 결과 제거 직후 원래 receipt를 다시 전달하지 않는다.

## 검증과 범위

신규 실제 React 테스트 3건이 최초 RED였다. 401/403 뒤 두 번째 POST가
실행됐고, 이미 완료한 사진 뒤의 403에서도 다음 파일이 전송됐다.

- `artifacts/next-cms-cp442-upload-authority-red.log`
- `artifacts/next-cms-cp442-upload-authority-green.log`
- `artifacts/next-cms-cp442-upload-authority-related.log`
- `artifacts/next-cms-cp442-upload-authority-typescript.log`

추가 회귀는 private 결과/선택 제거, 같은 owner 버전·enabled 차단 유지,
새 owner 격리, 늦은 이전 owner 응답, 캡처한 이전 콜백, 503 동일 File/UUID
재시도, 읽지 않는 401/403 body와 끝나지 않는 cancel을 다룬다.

Node 24.21.0, `apps/cms` 작업 경로, Vitest `--maxWorkers=1`에서 신규 12건 PASS,
기존 업로드·본문 사진·갤러리·라이브러리·툴바 연결을 포함한 23개 suite 322건
PASS(20.32초), 전체 TypeScript `--noEmit --incremental false` exit0이다.

합성 fetch 응답과 실제 컴포넌트를 사용하는 로컬 검증이다. 실제 Stage HTTP,
고객 데이터, DB/S3 쓰기, OS IME 검증을 수행했다는 뜻이 아니다. 서버·native
권한, public API DTO, schema, 저장 키, 쓰기 gate를 변경하지 않았다. 이 로컬
차단은 부모 전체 워크스페이스의 재인증 완료나 영속 권한 증명이 아니다.
