# 권한 변경 BFF — CP325

Plane #48. `/api/cms/client-permissions/change`는 POST만 지원하며 기존 읽기 전용 경로를 유지한다. 일반 여섯 HTTP 메서드는 명시적으로 405, HEAD는 빈 본문을 반환한다.

고유 WordPress 쿠키, 서버에 등록한 정확한 Origin 및 same-origin 출처, 고정 경로/쿼리 없음, 기존 fixture 쓰기 게이트를 확인한 뒤에만 32KiB JSON을 읽는다. 엄격 UTF8·중복 키·정수 표기 검사는 기존 permission 입력 계약을 사용한다. SHA 문자열 version을 정수 animal parser로 읽으면 정상 입력이 거절되는 첫 회귀 실패를 보존하고 permission parser로 바로잡았다.

브라우저 압축 본문을 거절하고 정확한 Content-Length, MIME 및 총 크기를 검증한다. 본문 5초, 전체 요청 10초의 취소 경계를 사용하며 대기 중인 reader/fetch가 취소를 무시해도 응답을 끝낸다. 재인증 비밀번호는 native POST 입력에만 전달하며 응답·오류·URL·로그에 넣지 않는다. 네이티브 연결은 현재 snapshot/actor/정책 버전 확인과 실제 재인증/CAS에 의존하며 자동 재시도는 없다.

모든 응답은 private/no-store, Vary Cookie, nosniff이며 Set-Cookie를 반환하지 않는다. 이 경로는 Stage 쓰기 게이트를 열거나 저장 UI를 활성화하지 않는다. 사용자·DB·fixture 작성은 0이다.

실제 missing-module RED와 첫 reader 회귀 실패: `artifacts/next-cms-cp325-route-red.log`, `artifacts/next-cms-cp325-route-green.log`. 수정 후 회귀: `artifacts/next-cms-cp325-route-green-retry.log`.
