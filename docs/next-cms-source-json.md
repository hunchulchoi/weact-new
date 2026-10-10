# CP282 공통 CMS 원천 JSON 검증

## 실제 연결

`WordPressSource.request()`가 로그인 bootstrap, 로그아웃, 작업 공간, 목록/상세, 수정 이력, 생성/저장/복원/휴지통/공개 상태 응답에 `cmsSourceJson()`을 사용한다. 원천 응답의 동일 객체 중복 키는 마지막 값을 채택하지 않고 `SOURCE_UNAVAILABLE` 503으로 거절한다. Unicode escape를 해석한 키를 비교하므로 `id`와 `\u0069d`도 중복이다. 서로 다른 객체의 같은 키와 본문의 JSON처럼 보이는 문자열은 보존한다.

기존 숫자 JSON 표기와 DTO 검증 계약은 유지한다. 파서는 권한·사용자·소유권·CAS 검증을 대신하지 않는다. 기존 source 상태 매핑(400/401/403/404/409/422), Cookie/nonce 서버 경계, 응답 13MiB 상한, fetch 및 전체 body 대기 5초, 리다이렉트 거절, 기본 닫힌 쓰기 gate를 바꾸지 않는다. POST 후 모호한 응답은 이미 저장되었을 가능성이 있으므로 503은 저장 취소 증거가 아니다. 기존 mutationId/CAS 재시도 계약을 이용해야 한다.

## 명시적 상한

- UTF8 바이트: 최대 13MiB. 잘못된 UTF8, BOM, 빈 입력, trailing JSON 및 잘못된 JSON 문법 거절.
- 객체/배열 깊이: 최대 128. 객체 키 총 100,000개, 객체와 배열 합계 100,000개.
- `__proto__`, `prototype`, `constructor`는 decoded 객체 키로만 거절. 같은 문자열이 글 제목·HTML 등 값에 있으면 보존한다.
- 중복/구조 상한은 전체 JSON 객체 생성 전에 검사하며 마지막 `JSON.parse`가 문법을 확인한다. 파서 예외에는 원문·키·세션 값을 넣지 않는다.

상한은 운영 경계이며 임의 깊이의 모든 JSON 수락을 주장하지 않는다. 현재 CMS 응답은 본문을 HTML 문자열로 전달하므로 Tiptap 문서의 HTML 중첩은 JSON 컨테이너 깊이를 증가시키지 않는다. 합법적인 2MiB 편집기 본문을 JSON Unicode escape로 확장한 약 12MiB 응답과 13MiB 정확 경계를 시험한다. 동기적인 UTF8/JSON 처리 중 하드 선점은 제공하지 않으며 5초의 기존 비동기 fetch/body deadline은 그대로 유지한다.

## 재사용 판단과 검증

기존 `publicContentJson`은 유사한 decoded 키 검사지만 JSON 객체 생성 전에 깊이/개수를 제한하지 않는다. `animalNameJson`과 `publicPageJson`은 각각 version/숫자 lexeme 계약이 달라 공통 CMS SHA 문자열 응답에 직접 적용하지 않았다. 기존 모듈은 변경하지 않았다.

실제 adapter에서 중복 actor ID, edit 권한, 저장 본문 수락을 먼저 RED로 재현한다. 모든 공통 read/write 메서드의 합법적 응답과 중복 키 실패를 함께 검증하며, 큰 본문·시간 제한·상태 매핑·기존 API 회귀를 실행한다. 고객 DB/S3, 배포, 활성 gate와 실제 HTTP 계정 시험은 이 체크포인트 범위에 없다.

검증 결과: 신규 44개, 관련 12개 파일 275개 PASS. 전체 TypeScript 검사 exit 0. RED/최종 GREEN/관련 회귀/타입 검사 로그는 `artifacts/next-cms-cp282-source-json-{red,green,related-green,typescript}.log`에 보관한다.
