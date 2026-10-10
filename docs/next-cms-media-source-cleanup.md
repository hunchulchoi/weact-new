# CP288 관리자 사진 transport 정리

## 실제 수정

`WordPressMediaSource.read()`가 기존 5초 abortable fetch/body 대기 방식을 유지하면서 늦게 도착한 Response를 정리한다. timeout이 먼저 반환되어 `response`에 할당되지 않은 경우에도 fetch promise 후속 처리에서 body 취소를 한 번 요청한다. 이 경로는 reader를 얻거나 사진 bytes를 반환하지 않는다. body.cancel의 동기 throw, 비동기 reject, 영구 대기는 호출자의 timeout 결과를 바꾸지 않는다.

정상 응답에서는 reader만 한 번 취소하고 releaseLock을 한 번 시도한다. cleanup의 동기 예외와 거절은 격리하므로 검증된 bytes나 `AUTH_REQUIRED`/`FORBIDDEN`/`NOT_FOUND`/`INVALID_REQUEST`/`SOURCE_UNAVAILABLE` 안전한 결과를 raw 오류로 덮지 않는다. 취소 성공이나 producer 종료를 보장하는 것은 아니며 취소 요청은 await하지 않는다. 별도의 재시도나 추가 fetch를 만들지 않는다.

## 보존하는 계약

- 고정 WordPress origin·native media endpoint, 정확한 identity 입력, 온라인 session Cookie/nonce 서버 전달.
- GET/no-store/redirect:error, fetch+body에 같은 기존 5초 signal. aborted fetch가 늦게 응답해도 결과를 되살리지 않는다.
- 바이너리 20MiB 및 declared/actual length 검사, 기존 RIFF/WEBP header·SHA256 검사. 이 변경은 새로운 이미지 decoder나 추가 사진 권한을 제공하지 않는다.
- 공통 JSON source의 13MiB/5초/CP282 strict JSON 검증은 변경하지 않았다.
- 기존 native API/CAS·권한·write gates, 고객 자료, DB/S3와 배포는 변경하지 않았다.

## TDD 증거

실제 기존 source에서 늦은 fetch body 취소 누락과 cleanup 예외 결과 덮어쓰기를 RED로 재현했다(17개 중 14개 FAIL/3개 PASS, 실패한 timeout assertion의 미처리 거절 1개도 기록). 최종 새 17개 및 기존 media source 포함 83개 PASS; 관련 7개 파일 260개 PASS, 전체 TypeScript 검사 exit 0.

증거: `artifacts/next-cms-cp288-media-source-cleanup-{red,green,related-green,typescript}.log`. 시험 데이터는 synthetic 메모리 bytes/세션이며 실제 고객 사진·원격 계정·Stage HTTP 검증을 주장하지 않는다. 요청이 항상 성공적으로 upstream 작업을 중단한다는 보장도 없다.
