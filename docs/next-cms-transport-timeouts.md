# CP88 공통 CMS 통신 대기 제한

Plane #20 MVP개발의 공통 `WordPressSource.request()`를 수정했다. fetch의 AbortSignal만으로 응답 본문 전체 읽기와 취소 완료를 제한할 수 없어 별도의5초 Promise deadline을 적용한다.

- fetch headers와 마지막 body byte까지 같은5초를 사용한다. abort를 무시하는 injected fetch/reader에서도 호출자는503으로 종료한다.
- timeout 뒤 도착한 응답/byte는 원천 세션이나 성공 결과로 사용하지 않는다. 늦은 fetch의 stream도 최선으로 취소한다.
- reader cancel/release는 성공이나 실패 응답을 붙잡지 않는다. 취소 자체의 예외·미종료를 호출자의 결과로 바꾸지 않는다.
- 경로/nonce·Cookie·POST·no-store·오류 code/UTF-8·JSON·13MiB 한도는 기존 계약을 유지한다. 공개 probe, bootstrap, 조회/변경/로그아웃의 공통 요청에 적용된다.
- 이것은 요청별 I/O 대기 한도다. 여러 원천 호출이 있는 업무 전체의 합계나 동기 CPU 처리의 강제 종료를 보장하지 않는다. abort/cancel을 무시하는 구현의 내부 작업 자체를 강제로 종료할 수는 없고 결과 사용을 차단한다.

## TDD와 검증

신규10개 중8개가 실패하는 실제 RED를 먼저 확보했다. ignored abort·headers4500ms+stalled body·늦은 bootstrap·never-ending cancel·late byte·cleanup 예외·로그아웃 POST를 재현했다. 수정 뒤10개 모두 GREEN, 관련238개 테스트와 TypeScript PASS. 전체 Next3226 PASS/1 network SKIP (CP89 일정 개발 파일은 별도 검사/체크포인트다).

#20은 InProgress를 유지한다. 이 변경은 HTTPS/로그인 속도 제한/복구·패스키/전체 보안 수용 완료를 대신하지 않는다. stage 고객 자료나 DB/S3에 변경하지 않았다.
