# 계정 생성·비활성화 BFF — CP333

Plane #48. `/api/cms/client-accounts/change` POST 경로는 현재 native 계정관리 snapshot/operation별 위임/비밀번호 재인증/CAS 결과에 의존한다. create는 제한된 계정 입력, delete는 계정 비활성화이며 기존 작성 자료를 보존한다. Next는 물리 계정 제거·권한 주입·역할 선택을 지원하지 않는다.

기존 fixture 쓰기 게이트를 유지하고 cookie/Origin/same-origin/정확한 경로·query없음을 검증한다. 32KiB UTF8·엄격 duplicate/canonical integer JSON 계약과 5초 body, 10초 전체 요청 취소를 사용한다. POST는 한 번이며 자동 재시도·낙관적 성공·native 오류 원문 노출이 없다.

password(새 계정)와 reauthPassword(현재 관리자)는 private native 본문에만 전달한다. 모든 응답은 private/no-store, Vary Cookie, nosniff이며 Set-Cookie가 없다. GET/HEAD/PUT/PATCH/DELETE/OPTIONS는 405/Allow POST, HEAD 빈 본문.

실제 missing-module RED: `artifacts/next-cms-cp333-route-red.log`. 입력/create/delete 비활성화·원문 정수·인증·출처·gate·시간제한·비밀 오류 처리 GREEN: `artifacts/next-cms-cp333-route-green.log`. 실제 Stage 사용자/fixture/DB 작성은 0이다. 계정 writer는 후속 구현 범위이며 이 API 등록만으로 실제 계정 작업을 완료했다는 의미가 아니다.
