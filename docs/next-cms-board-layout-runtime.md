# CP348 게시판 표시형 설정 화면 연결

`/admin/board-layouts`는 서버에서 현재 WordPress 세션으로 `BoardLayoutSource.read()`를 호출하고, 검증한 다섯 탭의 설정만 `AuthenticatedBoardLayouts`에 전달한다. 쿠키, REST nonce, 내부 source 주소는 브라우저 props에 포함하지 않는다. 쿼리 인자는 받지 않으며 익명·권한 거절·연결 실패는 원문 오류 없이 한국어 안내를 표시한다. 실제 관리자 로그인과 로그아웃 연결 및 기존 위액트 로고를 사용한다.

## 저장과 다시 확인

- 갤러리형·게시판형·피드형 현재값은 기존 `BoardLayoutWorkspace`에서 표시한다. 원천 `writesEnabled`와 해당 탭 `canEdit`가 허용할 때만 저장을 연결한다. 로컬 쓰기 설정이 꺼진 source 응답에는 저장 callback을 전달하지 않는다.
- 저장은 고정 같은 출처 `POST /api/cms/board-layouts/save`, 다시 확인은 `GET /api/cms/board-layouts`를 사용한다. 브라우저는 같은 출처 자격 정보만 보내며 쿠키나 nonce header를 직접 만들지 않는다.
- 저장의 원래 resource/layout/version/mutationId를 한 번 전달한다. 자동 재시도하지 않는다. 성공 시 현재 담당자와 새 버전, 요청한 탭의 표시형, 나머지 네 탭의 표시형과 모든 탭 이름을 검증한다. 원천이 다시 반환한 권한은 다음 작업에도 적용된다.
- 충돌·시간 초과·불확실한 결과는 기존 변경안을 다시 전송하지 않고 현재 설정 재조회로 이어진다. 시간 초과가 저장 미실행을 의미하지는 않는다. 401/403은 이전 설정을 지우고 고정 관리자 경로에서 로그인과 권한을 다시 확인하게 한다.

## 요청과 화면의 경계

각 브라우저 요청은 fetch부터 마지막 body read까지 총 5초, 응답 64 KiB로 제한한다. 리디렉션, 잘못된 JSON MIME/encoding/길이, 빈 body, 잘못된 UTF-8/BOM, 잘못된 전체 설정 구조는 거절한다. 읽은 chunk는 생산자가 재사용하기 전에 복사한다. BFF/source가 원문 JSON의 중복 키 및 native receipt를 별도로 검증하며 이 화면은 decoded 전체 설정을 다시 검증한다.

원천 props의 객체·전체 내용·담당자·버전 변경과 unmount는 진행 중 요청을 중단하고 늦은 결과를 폐기한다. fetch가 abort를 무시하고 늦게 응답해도 reader를 획득하지 않고 body를 한 번 취소한다. reader 취소와 lock 해제의 동기 예외나 끝나지 않는 취소는 caller의 종료를 막지 않는다. 표시형 편집·IME·한 번에 한 탭 저장·spinner는 CP344의 기존 UI 계약을 유지한다.

## 검증 범위

누락된 SSR route와 wrapper를 실제 missing-module RED로 확인한 뒤 구현했다. 실제 Response의 다른 realm `Uint8Array`를 `instanceof`로 거절하는 문제도 RED로 재현하고 기존 안전한 view/type 판별과 같은 방식으로 고쳤다. 신규 route/wrapper 및 기존 표시형 UI/검증기의 로컬 테스트를 수행했다. 사용자 권한 만료, 원천 내용의 제자리 변경, 다른 탭의 예상 밖 변경, 늦은 응답, 무한 reader/cancel, chunk 재사용, 읽기 전용 회복을 포함한다.

이 체크포인트는 화면과 고정 BFF 연결의 로컬 구현 증거다. native 저장, 실제 HTTP/브라우저, stage 일반 쓰기 허용 및 배포 완료를 대신 주장하지 않는다. 관리자 메뉴 등록은 별도 통합 작업이다. 고객 자료·옵션·계정·DB·S3 및 stage 설정 변경은 수행하지 않았다.
