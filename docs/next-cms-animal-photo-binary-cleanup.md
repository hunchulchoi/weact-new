# CP269 개체 사진 바이너리 응답 정리

## 실제 결함과 변경

`AnimalPhotos`의 사진 요청은 15초 제한과 현재 개체·버전 검사를 갖고 있었지만, reader를 얻기 전에 거절한 Response의 본문은 취소하지 않았다. fetch가 AbortSignal을 무시하고 늦게 응답하면 이미 요청이 종료된 뒤에도 그 본문을 남겼다.

응답을 요청 범위에서 추적하고, 상태·MIME·길이·리디렉션 검증 실패 시 잠기지 않은 본문을 취소한다. 제한 시간, 컴포넌트 해제, 개체 또는 버전 교체 뒤 도착한 응답도 즉시 취소한다. 취소 Promise가 끝나지 않거나 오류가 나더라도 대기하지 않는다. 이미 reader가 있는 요청은 기존 reader 취소와 lock 해제를 유지한다.

이는 브라우저 스트림에 취소를 요청하는 처리다. 취소를 무시하는 원격 서버 작업까지 중단됐다는 보증은 아니다. 새 요청, 저장, 업로드, 삭제 또는 native 권한 변경을 추가하지 않는다.

## 유지하는 계약

- 고정 same-origin GET, private body, 현재 owner/version/asset manifest와 20MiB 제한.
- 기존 15초 요청 제한, 동시 미리보기 2개, 같은 identity로 사용자 재시도.
- RIFF/WebP 크기 검증과 기존 Blob 생성 경계. 늦은 성공 또는 권한 오류는 Blob이나 현재 권한 콜백을 만들지 않는다.
- 기존 바이너리 Content-Length 정책. 압축 응답 정책 변경은 이 체크포인트 범위가 아니다.

## TDD 증거

기존 제품 코드에서 새 실제 React 갤러리 테스트 15개 중 14개가 본문 취소 누락으로 실패했고, 이미 reader를 잡은 stalled stream 취소 1개는 통과했다. 변경 후 성공 응답의 늦은 도착, 같은 개체의 버전 변경, StrictMode 해제 검증을 추가했다.

최종 테스트는 HTTP 401/403/404/409/503, 잘못된 MIME/길이/리디렉션, 15초 후 응답, 해제와 owner/version 교체, never-settling cancel, 큐 해제, 동일 identity 재시도를 실제 컴포넌트에서 검사한다. 합성 jsdom/fetch/ReadableStream 검증이며 실제 고객 이미지, stage 압축·네트워크, OS 이미지 디코더 또는 원격 서버 취소 증거는 아니다.

로그: `artifacts/next-cms-cp269-animal-photo-binary-cleanup-{red,green,related,typescript}.log`.
