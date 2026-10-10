# 개체 저장 전 SQL 실패 처리 — CP84

Next 개체 편집을 연결하기 전에 기존 도메인 Repository의 조회 실패 처리를 보완한다.
새 이름 수정 API/UI, UUID replay 또는 고객 쓰기 활성화는 이번 체크포인트의 구현이 아니다.
[이름 수정 계획](next-cms-animal-name-plan.md)은 별도 후속 설계다.

## 변경

- `get(UUID, true)`의 잠금 조회가 오류를 반환하면 저장을 중단한다. 정상 누락은 SQL 오류 없는 null만 허용한다. false·빈 배열·잘못된 타입이나 오류를 새 개체 생성/버전 충돌로 오인하지 않는다.
- 종 조회의 SQL 오류를 `Unknown species`의 입력 오류와 구분한다.
- 공개 개체 저장의 사진 안전성 COUNT는 변환 전에 검사한다. 정상 native 문자열 `"0"`과 기존 모형의 정수0을 허용한다. null·bool·음수·소수·지수·앞뒤 공백·비정규 표기·PHP 정수 초과·SQL 오류는 안전 사진0개로 취급하지 않는다.
- 저장 결과 재조회도 SQL 오류를 receipt 콜백 전에 거부한다. `last_error`가 문자열 `"0"`이면 오류로 취급한다. 정상 빈 문자열과 기존 모형의 null은 유지한다.
- 오류 메시지는 고정이며 SQL/행/원천 오류를 포함하지 않는다. 기존 저장 트랜잭션과 receipt 콜백 계약을 유지한다.

잠금 조회·종·COUNT 실패는 정본 DML과 receipt 전에 차단하고 ROLLBACK한다. 저장 결과
조회 실패는 이미 수행한 정본/이력/외부 링크 DML을 ROLLBACK하며 receipt를 호출하지 않는다.
동일 요청 replay, reconnect·트랜잭션 소실, 늦은 세션/권한 회수 및 COMMIT 응답 유실은
새 이름 수정 writer에서 별도로 검증해야 한다.

## 범위와 호출자

일반 `get(UUID)`의 기존 읽기 계약은 유지한다. 공개 REST 상세와 공개 테마에는 예외를
직접 처리하지 않는 호출자가 있어 전역 읽기 오류 정책은 이번 변경에 포함하지 않는다.
새 Next 읽기 bridge는 기존 catch/last_error 검사로503을 반환한다.

잠금 get은 기존 `Repository::save`와 native `Media::ingest/setGallery`에서 사용한다.
해당 경로의 기존 트랜잭션 오류 처리로 전달한다. native media의 업로드 앞단 S3 동작이나
전체 원자성·로그인·권한 정책을 이번 SQL 보완으로 검증 완료했다고 주장하지 않는다.
기존 CMS writer gate, 개체 편집 UI와 bootstrap의 미등록 Client* 자료는 변경하지 않는다.

## 검증

기존 source4830c9f와 최종 동결 테스트를 격리된 읽기 전용 PHP에 조합해 **57 실패 사례**를
재현했다. 최종 수정은 **525 assertions GREEN**이며 기존 receipt 모형을 그대로 실행한다.
초기323 검증에 잠금 반환 타입과 DML 후 마지막 조회 실패의202개 검증을 추가했다.
최초 RED 로그를 에이전트가 재실행으로 덮어쓴 뒤, 실제 baseline source에서 다시 실행한
로그로 교체했다. 도구 출력 재작성 결과를 원본 실행 로그로 취급하지 않는다.

최종 offline **105 tests /4.347초 PASS**다. Next 파일은 CP83 이후 변경하지 않았으며
CP83의2,639 PASS+network1 SKIP, TypeScript/production 빌드 증거를 유지한다.
이번 native PHP의 문법 검사도 통과했다. Next 이미지는 CP83 닫힌 preview를 유지한다.

실제 remote stage는 **9 tests /13.976초 PASS**(protocol8+native scenario1)다.
필수 UUID를 소유 개체 UUID로 사용해 synthetic draft1개를 만들고, 소유 publication 이력1개를
기록했다. 네 SQL 오류(잠금·종·안전 사진 COUNT·최종 조회)와 COUNT NULL 한 경우를
정확한 소유 쿼리에만 주입해5개 ROLLBACK과 callback 미실행을 확인했다. 최종 조회 오류는
정본 UPDATE 후의 실제 롤백 증거다. 정상 native COUNT 문자열"0" 경로는 version3의
소유 자료 COMMIT과 callback1회를 확인했다. setup 생성과 publication COMMIT은 이
최종 정상 경로의 positiveCommits1과 구분한다. 고객 자료의 쓰기는0이다.

query filter는 해당 save의 정확한 UUID 잠금 조회 뒤에만 활성화하며 finally에서 제거한다.
오류 SQL/원천 정보는 출력하지 않는다. Python은 setup 전에 UUID별 FAIL journal을 저장한다.
KeyboardInterrupt도 finally cleanup과 FAIL 증거를 유지하는 프로토콜 회귀를 추가했다.
소유 개체·이력·연결 잔여는0이고 트랜잭션은 종료 상태다. fixture 제외 고객9개 도메인
테이블의 전체 행 count/hash는 setup 전과 cleanup 후 동일하며 부분16-table census도 동일하다.
계정·S3·DDL 쓰기0, 로컬 DB/MinIO 생성0, 기존 remote stage 설정을 유지했다.
새 HTTP stack은 만들지 않았고 WP/Next write scope disabled, worker0, ready200/writesEnabled=false다.

이는 trusted native PHP Repository 저장 검증이다. native 사용자 로그인/BFF 쓰기 권한,
UUID idempotency, 고객 본문 왕복 및 writer cutover 완료로 취급하지 않는다. 일반 get 읽기의
장애/404 구분, reconnect와 COMMIT 유실도 후속 검증 범위다.

증거: `artifacts/next-cms-cp84-repository-query-failures-{red,native-green}.log`,
`next-cms-cp84-repository-query-failures-followup-{native-green,python-green}.log`,
`next-cms-cp84-offline-final.log`, `next-cms-cp84-query-stage.log`,
`next-cms-cp84-repository-query-proof.json`, UUID별 `next-cms-cp84-query-{UUID}-proof.json`,
`next-cms-cp84-{census-comparison,runtime-closed}.json`, stage 프로토콜/interrupt/gates RED–GREEN 로그.
Plane 기록과 broad issue 정리는 Devin에게 위임한다.
