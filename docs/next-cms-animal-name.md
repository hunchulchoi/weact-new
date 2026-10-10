# CP85 개체 이름 수정

기존 도메인 정본에 이름 수정 API와 Next 편집 화면을 연결했다. 실제 고객 쓰기는 계속 disabled다. 편집 권한은 별도 이름 수정 grant를 받은 UUID 소유 테스트 개체에만 제공한다. 고객 개체는 조회를 유지한다.

## 병렬 개발

| 담당 | 구현 |
| --- | --- |
| auth_stack | Next 입력 계약, 서버 어댑터, POST BFF, 상세 DTO 권한 |
| search_ui | 이름 편집 화면, 저장 중 표시, 재시도, 목록·사진·이력 갱신 |
| upload_input | native 입력 검증, Repository 잠금 후 hook, stage 생성·정리 코드 |
| root | native 권한·원자 저장·receipt, 기존 writer 우회 차단, 상세 재조회, 통합 검증 |

각 담당자는 제품 코드와 대응 테스트를 함께 구현했다. Plane 기록·issue 정리는 Devin에게 위임한다.

## API와 입력

- Next: `POST /api/cms/animals/{UUID}/name`
- Native: `POST /wp-json/weact/v1/next-cms/animals/{UUID}/name`
- 정확히 `{version, name, mutationId}`, query 없음, UTF-8 JSON 최대4096bytes.
- version은1–9007199254740990 정수. mutationId는 소문자 UUID4.
- name은 ASCII 제어문자·DEL을 먼저 거부하고 양끝 ASCII 공백만 제거한다. 1–120 Unicode scalar/최대480 UTF-8bytes이며 NBSP는 보존한다. 잘못된 Unicode와 중복·escaped 중복 key도 거부한다.
- 성공은 기존 `DomainAnimalDetail`이다. 대상 UUID와 이름이 일치하고 version이 정확히1 증가해야 한다. 다른 상태·종·성별·메모·publicTab은 보존한다.
- 모든 응답은 private/no-store/Vary:Cookie/nosniff. 서버는 native cookie와 nonce를 브라우저에 전달하지 않는다. BFF는 고정 원천, 정확한 Origin 및 same-origin 또는 미제공 Sec-Fetch-Site만 허용한다.
- upstream마다5초/최대4MiB/strict UTF-8·JSON·DTO 검증을 적용한다. 저장 뒤 native 상세를 다시 읽어 전체 DTO와 현재 편집 권한이 같은지 확인한다.

목록의 `canEdit`는 계속 false다. 상세 boolean만 native grant와 Next의 로컬 쓰기 설정을 함께 반영한다. 로컬 gate가 disabled이면 native 값이 true여도 숨긴다.

## 원자 저장과 재시도

`Repository::save`의 기존6인자 계약에 trusted PHP `beforeWrite`와 `transactionGuard`를 추가했다. 잠금 후 `beforeWrite`에서 UUID receipt를 검사하며, version 충돌 검사보다 앞서 동일 요청을 확인한다. 반환하는 replay 행은 잠긴 원래 행과 정확히 같아야 한다. replay는 ROLLBACK 후 반환하며 정본·receipt·이벤트 DML과 COMMIT을 실행하지 않는다.

native writer는 정확한 합성 계정·개체 slug·marker·grant·만료시각 및 보존 hash를 확인한다. 개체→coordination option 순서로 잠그고 `wp_options` receipt를 정본과 같은 트랜잭션에 저장한다. 새 테이블/DDL은 만들지 않는다. receipt는 actor/대상/action/정규 입력·UUID에 결합하고 현재 전체 정본과 관계 hash를 확인한다. 같은 UUID의 다른 입력·actor 또는 이후 버전 변경은409다. receipt는 최대100개/ledger64KiB이며 초과 시 저장을 거부한다.

mysqli strict exception과 handle/thread guard가 wpdb의 연결 재설정·SQL 재실행을 막는다. READ COMMITTED와 InnoDB를 확인하고 DML 전후 실제 트랜잭션을 검사한다. SQL 오류는 다음 guard의 SQL이 `last_error`를 지우기 전에 확인한다. 이름/version/updatedAt 외 정본과 사진·외부 링크·상태 이벤트·source·upload 관계를 보존하며 이름 수정 이벤트를 만들지 않는다.

기존 native save와 사진 writer의 locked get은 controlled marker가 있는 개체를 scoped writer 밖에서 수정하지 못한다. gate가 꺼져도 guard는 유지되며 일반 조회와 marker 없는 기존 개체의 동작은 보존한다.

커밋 응답이 불확실하면503을 반환하고 같은 UUID 재시도로 확인한다. 커밋 뒤 세션·권한 거절에는 성공 자료를 보내지 않으며 별도 보상 쓰기를 수행하지 않는다. 상세 조회도 편집 권한 확인 뒤 정본을 재조회해 오래된 이름/version/메모를200으로 반환하지 않는다.

## 화면

현재 상세 `canEdit:true`일 때 이름 필드와 Unicode 문자 수, 저장 버튼을 표시한다. 저장 중 spinner와 한국어 상태를 제공하고 중복 제출·IME 조합 중 제출을 막는다. 불확실한 실패의 재시도는 동결한 body/UUID를 재사용한다.409는 입력을 유지하고 상세 재조회를 안내하며401/403은 목록·상세·사진·이력 캐시를 폐기한다. 늦은 응답과 닫힌 개체의 결과는 무시한다.

성공하면 상세 이름/version과 사진·이력 key를 갱신한다. 상세를 유지하며 목록으로 돌아갈 때 목록을 다시 조회한다.

## 검증 범위

구현 전 RED와 보존·상세 race·정수 JSON 형식 추가 RED를 남겼다. Next 신규208개, 전체 **2847 PASS+network1 SKIP/120 files**, 타입 검사와 production image 빌드가 통과했다. native 입력109, trusted hook163, 이름 writer36 assertions 및 기존 SQL failure525/receipt65 계약을 검사했다. 최종 offline **118 tests/37.778초 PASS**다.

실제 stage **native CLI 1 test/15.298초 PASS**다. 정확한 테스트 계정1개/세션3개/초안 개체1개를 생성해 이름 저장1회, 동일 UUID replay DML0, 충돌2개, 기존 native 경로 우회 거절, grant 회수와 receipt SQL 오류의 롤백2개, 비활성 계정 거절을 확인했다. grant 주입은 같은 트랜잭션 안의 실패 주입이며 별도 연결에서 경쟁하는 권한 회수 증거는 아니다.

고객 도메인9개 테이블의 전체 행 count/SHA가 전후 동일하며 개체·이벤트·계정·세션·option·참조 잔여6항목은 모두0이다. S3/DDL/고객 정본 쓰기는0이며 실제 배포의 gate를 바꾸지 않고 검증 CLI 과정에서만 fixture scope를 사용했다. session cookie는 UUID를 AAD로 하는 AES-GCM 암호문으로 소유 journal에 저장하고 stdout/proof에는 내보내지 않는다.

16개 custom table의 부분 census도 전후 일치한다. 닫힌 로컬 preview는 CP85 image로 교체하고 write-disabled 상태를 유지했다. 이 부분 census는 고객9개 도메인 테이블 full-row hash와 별개이며 전체 WordPress 본문/메타 또는 S3 bytes 백업을 대신하지 않는다.

계정 생성 후 marker 생성 전 중단한 경우는 자동 삭제의 소유권 증명이 부족해 cleanup이 거부하고 journal을 보존한다. 이번 검증은 정상 setup·위 두 롤백·정리를 확인했으며 모든 중간 실패의 자동 복구를 주장하지 않는다. 실제 mysqli 경로를 실행했지만 연결 종료/재접속과 COMMIT 응답 유실은 offline 모형 범위이고 실제 주입은 후속이다.

native CLI 검증은 실제 HTTP/BFF/브라우저 저장 검증을 대신하지 않는다. 이름 외 상태 편집, 개체 생성·삭제, 사진 업로드/권리/정렬, 홈·후원 관리, 고객 쓰기와 G4/G5 전환도 후속이다.

증거: `artifacts/next-cms-cp85-*`의 RED/GREEN, 전체 Next/타입/빌드, native 회귀, UUID stage proof와 고객 대조 기록. 기존 [설계](next-cms-animal-name-plan.md)는 CP84 시점의 제안이며 이 문서가 구현 범위를 갱신한다.
