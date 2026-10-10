# CP127 공개 native 조회 인덱스 사용

MVP #60. exact binary UUID/metadata 비교만 사용하던 SELECT에 기존 indexed equality prefilter를 추가했다. binary exact 조건은 그대로 유지해 대소문자/identity 검증을 보존한다. schema/index/DML·권한 정책·문서 receipt 변경은 없다.

실제 stage readonly PHP 실행에서 상세4건 합계16.729초→0.258초. projection SELECT 최대2.36초→12.39ms, 같은 DTO keys/본문 byte수/null 게시일/버전 형식 확인. 기록 artifacts/next-cms-cp127-native-profile-{before,after}.log. 이는 native CLI 검증이며 HTTP/UI 검증 완료 주장이 아니다.

native 목록 join에도 indexed identity key와 public_id equality prefilter를 추가했다.5개 분류 첫 페이지 결과 item수/layout/hasMore/jsonBytes/null수 그대로이며 rescue39.983→3.993초, animal_updates75.530→5.180초, press13.159→4.454초, notice1.403→0.248초, report1.378→0.286초. 목록은 여전히531 SELECT/category로 2회 조회 전체5초 요구를 충족하지 못한다. CP130에서 bounded batch API를 구현한다. timeout을 늘리거나 current receipt fence를 생략하지 않는다.

actual missing indexed predicate RED→상세79 assertions/목록79 pinned assertions GREEN.

CP130 준비: receiptFromSnapshot은 이미 검증된 snapshot의 기존 DTO 변환만 수행하는 내부 API다. get()의 after snapshot 비교는 유지한다. SQL을 추가하지 않는 동등성/미래 게시 거부 테스트 RED→GREEN, 상세82 assertions PASS.
