# CP87 팝업 관리 구현 범위

Plane #67 `MVP개발`. 기본 관리 기능은 공지 제목·안내 문구·선택 링크 버튼, 노출 시작/종료, 초안·사용·중단 상태다. 기존 팝업 corpus는 아직 조사되지 않았고 자동 이관이나 공개 사이트 전체 노출을 완료했다고 간주하지 않는다.

## 모델과 화면

- 독립 관리 메뉴 `popups`. 기존 활동 소식의 공지사항 분류와 다른 관리 대상이다.
- ID는 lowercase UUID4, 버전은 양의 safe integer, 수정 시각은 서버 UTC다. 표시/편집 시간대는 Asia/Seoul이다.
- 안내 문구는 이 단계에서 plain text이며 줄바꿈을 보존한다. HTML·이미지 업로드·개인정보·외부 임베드는 추가하지 않는다. 기존 블로그 에디터 기능과 별개로 입력 범위를 명시한다.
- 시작/종료는 둘 다 없거나 둘 다 존재한다. 사용 상태는 둘 다 필요하고 종료가 시작보다 뒤여야 한다. 기간은 최대366일이다. 현재 기간 안에서 사용이면 노출 중, 시작 전이면 예약, 종료 후면 종료로 표시한다. 종료 시각은 미포함이다.
- 선택 버튼은 이름과 URL이 함께 필요하다. 사이트 상대 경로나 자격 증명 없는 HTTPS 링크만 허용한다. URL 콘텐츠는 서버에서 가져오지 않는다.
- 저장은 버전 충돌 때 입력을 보존하고, 응답 유실 재시도는 같은 mutation UUID/본문을 보낸다. 고객 원천과 연결되기 전 소유 fixture에서만 변경한다.

## 저장·권한 경계

임시 WP adapter는 고객 게시글·contents·메타 스키마에 팝업 레코드를 끼워 넣지 않는다. 소유한 테스트 account/run에만 결합된 option JSON collection을 사용해 쓰기 계약과 UI를 먼저 연결한다. 이는 실제 운영용 팝업 정본/전수 이전 완료가 아니다.

fixture ledger는 정확한 `{run,actor,expiresAt,revision,items,receipts}`이며 최대20개 item, 최대100개 receipt와256KiB를 제한한다. 계정 marker와 별도 팝업 fixture grant, 중앙 메뉴 policy를 함께 확인한다. create/edit와 조회를 구분하고 중단은 edit 권한이다. global write gate는 disabled를 유지하며 시험 프로세스만 fixture scope를 연다.

native writer는 actor→ledger 잠금과 transaction/connection fence에서 CAS와 동일 요청 receipt를 확인한다. WP option API를 통해 저장하고 원자적 JSON readback을 확인한다. 같은 요청의 현재 결과만 재생하며 변경된 결과를 이전 성공처럼 돌려주지 않는다. 불확실한 COMMIT은503이며 보상 쓰기를 하지 않는다.

Next session bootstrap/read/save와 `/admin/popups`를 연결한다. 쿠키·nonce·actor/run·원천 저장 키는 브라우저 DTO에 보내지 않는다. no-store/CSRF/메서드·크기·시간 제한과 반환 전 권한 재확인을 적용한다. 공개 페이지 노출은 후속 단계에서 source와 메뉴 policy를 확정해 연결한다.

세 개발 lane은 native policy/ledger writer, Next source/BFF, 한국어 편집·목록 UI다. Root는 모델·시간대·내비게이션·충돌 UX·통합을 담당한다. 구현 결과와 미완료 조건은 #67에 분리 기록한다.


## CP87 구현·검증 결과 (2026-10-10)

`/admin/popups` 목록·등록·편집·초안/사용/중단·미리보기와 Next/native API를 구현했다. readonly/create-only 권한, 한국시간 입력, UUID 동일 재시도,409 입력 보존,401/403 전체 자료 제거와45초 요청 제한을 적용했다. 로그인 반환 `/admin`에서 팝업만 허용된 계정도 메뉴를 찾을 수 있다.

- CP87 전체 Next 테스트3216 PASS /1 network SKIP, TypeScript와 Docker production build PASS. 병렬로 먼저 작성한 CP88의 RED 테스트 파일은 이 체크포인트 검사에서 제외했다.
- 입력76/native 저장·권한97 assertions, 기존 bridge128·개체 집계137 assertions 회귀 PASS. 소유 stage 검증 protocol12개 PASS.
- 실제 stage native CLI run `52045997-8e09-4974-81c1-88c952b80e0c`: 생성v1→수정v2→동일 요청 재시도 DML0→stale409→중단v3, invalid query400/비활성 계정401, 종료된 transaction 확인.12.213초 PASS.
- 고객9개 도메인 테이블 전체 행 수/SHA before/after 동일. 소유 계정1개·팝업 변경3회 검증 후 users/sessions/options/markers/grants/journals 잔여는 모두0. S3/DDL/고객 자료 쓰기0. fixture account 생성과 팝업 변경은 이 숫자와 별도다.
- proof: `artifacts/next-cms-cp87-popup-52045997-8e09-4974-81c1-88c952b80e0c-proof.json`,0600. native CLI 검증이며 인증 HTTP/BFF/실제 브라우저 저장 성공 증거를 대신하지 않는다.
- 닫힌 Docker preview: 관리 화면200/noindex, 익명 API401, HEAD405/0bytes, POST405, 잘못된 query400, private/no-store/Vary Cookie/nosniff 확인. 쓰기 gate는 disabled다.

#67은 InProgress를 유지한다. 운영 정본/고객 자료 조사와 공개 페이지 노출, 실제 HTTP·브라우저 저장 시연은 남아 있다. 원본이 없는 날짜나 데이터는 만들어 이관하지 않는다.
