# CP89 일정 관리 첫 구현 범위

Plane #68 MVP개발. 독립 `schedules` 메뉴 `/admin/schedules`에서 행사·일정을 등록·편집·중단한다. 고객 일정 corpus/운영 정본·공개 위치는 아직 조사 중이며 외부 캘린더 동기화·반복 일정은 이번 구현에 포함하지 않는다.

- 제목120 Unicode scalar/480bytes, plain 설명4000scalar/16000bytes, 선택 장소160scalar/640bytes, 선택 자세히 보기URL은 ASCII HTTPS/사이트 상대2000bytes. 단일줄은 ASCII space만 trim, 설명 CRLF/CR은 LF로 정규화하고 LF/TAB을 보존한다. 제어문자 거부는 팝업과 동일하다.
- 시작/종료 UTC seconds ISO는 둘 다 null이거나 모두 존재한다. 사용 상태에는 둘 다 필요하고 종료는 시작보다 뒤며 종료 시각은 미포함이다. 팝업의366일 기간 제한은 일정에 적용하지 않는다. 한국시간으로 편집·표시하며 종일/반복 이벤트는 별도 모델 확장으로 남긴다.
- 초안·사용·중단과 기간 기준 예약/진행 중/종료를 구분한다. 목록은 시작 시각순이며 날짜 미정은 마지막에 표시한다. UUID4/version/CAS/동일 UUID 재시도와 충돌 입력 보존을 사용한다.
- 최대100항목, ledger1MiB/receipt500개. 서버 응답6*1MiB+64KiB, 브라우저8MiB/45초, save raw JSON32768bytes로 제한한다.
- 고객 쓰기 gate는 disabled. 소유 `nextcms_schedule_{compactrun}` weact_client 계정의 별도 schedule marker/grant와 option collection에서만 저장 계약을 검증한다. 중앙 schedules view/create/edit policy를 사용하며 stop은 edit이다.
- 등록 id=mutationId/version1, 수정version+1, exact DTO는 contracts/schedules.ts를 따른다. Cookie/nonce/actor/run/storagekey는 브라우저에 보내지 않는다.

UI·Next BFF·native 저장은 별도 개발 lane으로 구현하고 Root가 모델/내비게이션/통합 검증을 맡는다. #68은 실제 운영 정본/공개 연결과 수용 증거 전 InProgress로 유지한다.


## CP89 구현과 검증 (2026-10-10)

일정 목록·등록·편집·초안/사용/중단·미리보기와 독립 로그인 반환 메뉴를 구현했다. publication과 예약/진행 중/종료를 구분한다. 읽기 전용/create-only, 동일 UUID 재시도,409 입력 보존,401/403 자료 제거,IME/취소/늦은 응답 차단을 적용했다.

- Next 전체3506 PASS /1 network SKIP, TypeScript 및 Docker production build PASS. 신규 backend177/UI94/SSR·메뉴9개 테스트를 포함한다.
- native input83/저장·권한104 assertions GREEN. 팝업 회귀/bridge128 assertions와 소유 stage protocol12개를 포함한 Python19개 PASS.
- 실제 stage native CLI run `255b86a0-85df-400c-9ba3-fcfae00840af`: 생성v1→장소·링크·366일보다 긴 기간의 사용 상태 수정v2→동일 요청 replayDML0→stale409→중단v3, invalid query400/disabled401/transactionClosed 확인.11.913초 PASS.
- 고객9개 도메인 테이블 전체 count/SHA before/after동일. 소유 계정1개·일정 변경3회를 검증한 뒤 users/sessions/options/markers/grants/journals 잔여는 모두0. S3/DDL/customer writes0이며 소유 fixture 변경은 별도다.
- proof `artifacts/next-cms-cp89-schedule-255b86a0-85df-400c-9ba3-fcfae00840af-proof.json`,0600/nativeCLIOnlytrue/httpValidatedfalse. 인증 HTTP/BFF·실제 브라우저 저장 성공 검증을 대신하지 않는다.

닫힌 Docker preview에서 일정 관리200/noindex·익명 API401·HEAD405/0bytes·method405·잘못된query400·private/no-store/Vary Cookie/nosniff를 확인했다. 쓰기 gate는 disabled다.

#68은 InProgress를 유지한다. 실제 운영 정본/기존 일정 자료 조사·공개 노출과 실제 HTTP·브라우저 저장 시연이 남아 있다. 시작/종료가 없는 원본 자료를 임의로 예정 행사로 만들어 넣지 않는다.
