# CP347: 게시판 표시 설정 Next API

GET `/api/cms/board-layouts`와 POST `/api/cms/board-layouts/save`는 server-only BoardLayoutSource를 사용한다. 다른 common method는 405/Allow이고 HEAD body는 비운다. Cookie의 단일 native 로그인 세션만 전달하며 actor/nonce를 JSON/query에서 받지 않는다. pathname/query/fragment를 고정하고 POST는 정확한 공개 Origin과 same-origin fetch를 요구한다.

저장은 local 쓰기 게이트가 닫혔으면 원문 body 및 native를 읽기 전에 503이다. 8KiB raw UTF8 JSON 및 정확한4필드 input, 중복 키·BOM·prototype key·MIME/압축/길이를 검증한다. chunk를 복사하며 body5초/전체10초 상한, 원래 요청 abort와 nonblocking cleanup을 적용한다. source POST를 자동으로 반복하지 않는다.

응답은 private/no-store, Vary Cookie, nosniff이고 Cookie/nonce/내부 origin을 반환하지 않는다. raw 예외는 고정 한국어 오류다. native422는 변경 없음 안내다. 테스트는 실제 Next exported handlers를 source double과 합성 Cookie로 호출한다. 실제 Stage option 저장이나 현재 쓰기 게이트 활성화의 증거가 아니다. 이 API는 위액트 CMS 표시 설정만 다루며 WordPress 사이트 설정 전체를 재현하지 않는다.
