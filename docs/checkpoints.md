# 체크포인트

## CP1 · DB 후보 스키마 (WK158999-3)

- Red: DDL 작성 전에 `python3 -m unittest discover -s tests -p test_schema.py -v` 실행.
  db/schema.sql 부재로 실패(2026-10-08).
- 구현: 상태 4축, 감사 기록, 사진 원본/파생/순서, 작업/업로드, 콘텐츠, 출처/301 후보 DDL.
- 테스트 환경: 포트 없음·network none·tmpfs 임시 MariaDB, digest 고정. 기존 .env 사용 안 함.
- 첫 Green 시도에서 초기 임시 DB의 socket readiness 문제 발생.
  TCP readiness로 수정하여 최종 서버만 테스트하도록 보정.
- Green: 9개 테스트 통과(2026-10-08, 8.088초). 커밋 해시는 Plane에 기록.
- API·권한·실 이전 완료가 아닌 설계 체크포인트이다.

## CP2 · 업로드 설계 및 수집 계약 (WK158999-13·14·21)

- Red: 수집 validator 작성 전 9개 테스트를 실행, 파일 부재로 실패.
- 구현: staging→비공개 원본→정제 파생→소유자 권한 gateway, 버전/재시도/철회 설계.
  JSONL 계약·출처/중복/권리/차단/NULL 검증기·agy 작업 지시.
- 첫 검증에서 선택적 date-time checker가 설치되지 않아 잘못된 시각을 허용함.
  시간대가 포함된 ISO8601을 직접 검증하도록 보정.
- 실제 업로드 구현·외부 저장소 연동은 후속 작업이다.
- Green: 수집 계약 테스트9개 통과(2026-10-08, 0.111초).

## CP3 · agy 조사 전달·실행

- 설계 커밋: eedd6ff(DB), 121b48a(업로드/수집 계약).
- 전체 회귀: 18개 테스트 통과(2026-10-08, 7.674초).
- agy 대화 ID: e1caf347-dc9a-4549-ae4e-2010efd68a77.
- 첫 headless 실행은 명령 권한 auto-denied, 수집물0. 응답의 SUCCESS는 실제 조사 완료가 아니었음.
- 대화형 모드로 동일 대화를 재개. 조사에 필요한 개별 명령을 검토해 승인하며,
  전역 권한/설정 변경 없이 작업한다.
- 조사 결과·검증 결과는 실행 완료 후 기록한다.

### 사용자 지정 pane으로 전달 경로 변경

- 사용자 지정 pane: `web-terminal-3756fa7a-2d33-4a23-a23b-fd1856bfd10d:e1597ca1-60a6-4eb8-88d6-8be2cf69505a`.
- 이전 pane 주소는 stale. `orca terminal list`에서 동일 recordedPaneKey의
  현재 handle `term_f804f727-3d12-4154-bd5c-077de26d42a4`(agy-y)를 확인.
- 별도로 띄운 agy 세션은 중단/종료, 결과 파일 생성 없음.
- 지정 pane이 tui-idle인 것을 확인하고 설계/커밋/수집 계약/출력 경로를 전달.
- 전달 receipt accepted=true, requestId `d30bba18-bf9b-4d01-aac8-7e47c47701f9`.
  provider는 turn_started 증빙 미지원. 입력 수락과 조사 완료를 구분한다.
- 수집 작업 소유권을 지정 agy pane에 넘겼다. 결과 완료를 기다리지 않고 전달을 마친다.

## CP5 · 저장/API·화면 시안·이미지 변환

- Repository 계약 RED: 구현 파일 없음 → GREEN. 실제 WordPress/MariaDB 통합
  검증에서 로컬 mount/CLI wrapper 문제를 해결한 뒤 한글 species 초기화 실패를 발견.
- 원인: WordPress wpdb가 ascii/utf8mb4 혼합 테이블의 쿼리를 ascii로 검사함.
  전체 문자셋은 utf8mb4, 식별자 비교는 utf8mb4_bin으로 통일.
  기존 ascii/latin1 컬럼은 비파괴 ALTER migration. 종 초기화 오류도 예외 처리.
- 통합 GREEN: 익명 POST401, draft GET404, 운영자 수정200, stale409,
  운영자 사망 전환 거절, 관리자 사망→hidden 및 축별 이력2건, 충돌 시 기존 값 유지.
- 화면 TDD: 테마 부재 RED→home/list/detail 렌더·필터·안전한 출력·신청 숨김 GREEN.
  크림/녹색 디자인, 모바일 2열 목록, 키보드 focus/skip, 선택 탭24건 추가 요청.
- ImageProcessor RED(파일 없음)→GREEN: MIME 위장·SVG·잘린 파일·20MiB 초과·
  애니메이션 거절, 실제 WebP4종, card crop/detail 비율 유지·확대 금지·metadata 제거·hash.
- theme hero는 imagegen으로 만든 합성 원본이며 실제 WEACT 개체 사진이 아니다.
  assets/README.md에 출처·프롬프트, 파이프라인 파생 경로를 기록.
- 아직 파일 업로드/API/worker/S3 adapter/갤러리 권한 gateway 연결은 후속 작업.
  theme 렌더 테스트는 실제 브라우저 모바일 검수를 대신하지 않는다.

## CP6 · 객체 저장소·사진 변환·공개 권한 연결

- AWS 공식 SigV4 GET 예제 벡터 RED→GREEN, private MinIO에서 adapter PUT/GET/DELETE 확인.
- Media 통합 RED(서비스 없음)→GREEN: staging snapshot hash, private immutable key,
  수락 재요청 동일 asset, 처리4종, worker 재실행 중복0, rights pending 공개 거절,
  self_created 갤러리 연결, 실제 HTTP WebP binary200, 숨김 후 같은 URL404.
- PHP CLI image에는 Imagick 확장은 있지만 PNG/WebP coder가 없음을 발견.
  codec feature detection과 bounded GD fallback을 추가, 로컬 실제 runtime에서도 통과.
- 공개 HTTP12 tests: missing view200/no-store 부재 RED→router404/HTML+REST no-store로 GREEN.
- 공개 API/frontend items 계약 불일치도 회귀로 확인하고 보정.
- 공개 사진은 owner revision+asset version 경로, private derivatives에서 gateway만 읽는다.
  원본 URL은 제공하지 않는다. 장기 CDN cache/실 provider/자동 orphan GC는 미구현이다.
- 현재 업로드/갤러리 service가 준비되었으며 관리자 REST+UI 연결은 후속 작업.

## CP7 · 사용자 요청으로 stage 전환

- 로컬 DB/MinIO container는 중지하고 볼륨을 보존. 기본 compose 및 테스트에서 로컬 저장소 기동 경로를 제거.
- 기존 프로젝트 .env stage 접속 사용: read-only MariaDB11.4 weact DB(empty) 연결 확인,
  S3 프로젝트 버킷 존재/private 확인. Infisical endpoint도 stage와 일치 확인.
- DB 스키마 테스트는 stage의 weactnew_test_{random}_ prefix16테이블만 생성·검증·정리.
  DROP DATABASE/인프라 재시작/기존 테이블 삭제 없음. Stage 9 tests GREEN(15.473s).
- Storage 설정 RED(HTTP stage 거절)→explicit staging+scope+allow+weact-new/ prefix로
  GREEN. production HTTP·unsafe namespace는 거절. credential은 출력하지 않았다.
- 실제 app은 weactnew_ WP 테이블, 기존 S3 버킷 weact-new/ 경로를 사용한다.
  환경6 GREEN(15.757s), 실제 stage 권한·저장·이미지 통합2 GREEN(5.060s).
- 관리자 GET/목록/비공개 preview·사진 업로드/권리/순서/이력 REST 연결. 관리자 UI는 후속.
- stage fixture seed/rerun은 Cursor pane에 전달하여 진행 중.

## CP8 · stage 합성 fixture

- c2c375d: 155개체·139사진·556 WebP. root가 정확한 fixture UUID/actor로 stage count 재확인.
- 최초 일시적인 전송 실패 후 재시도 완료. 재실행155skip/139gallery skip/version 변화0.
- fixture15 GREEN. 실측 baseline과 합성 자료, collection 사진을 분리.

## CP9 · 공개 목록 URL과 뒤로가기

- 3d982dc: 탭·이름/종/성별/나이/체중 필터 URL 저장·reload/popstate 복원.
- TDD 구현 전8중6실패 → Chrome8 GREEN(15.998s), 공개HTTP12 GREEN.
- inactive 이미지 요청0·페이지 중복/누락·HAR 증거는 추가 보강 중.

## CP10 · 관리자 필드·사진 화면

- 화면 계약 RED→GREEN. 초안 등록·수정·비공개 preview·4개 독립 상태·사유·이력 연결.
- 10파일 부분 실패 재시도/정렬/reload, 권리 확인과 공개 차단, 숨김 URL404,
  동시 수정409 입력 보존 Chrome GREEN(39.044s). 화면은 artifacts 경로.
- 새 미저장 사진이 공개 검수를 빠져나가는 순서 문제 RED→사진 선연결로 GREEN.
- 기본 후원 메뉴 경로 donate/donation 불일치 RED404→canonical donate GREEN200.
- 자동 worker/GC/미연결 업로드 재접속 복구·전체 권한·운영 CDN은 후속.

## CP11 · 업로드 재접속 복구

- 재접속 복구 service 부재 RED → schema1.4 owner FK/linked_at·pendingUploads 구현.
- 운영자 자기 업로드만/관리자 개체 범위, private ready preview. 삭제한 연결은 자동 복구하지 않음.
- stage 통합2 GREEN(5.180s), 새 미연결10사진 업로드 후 reload 복구 Chrome GREEN(36.195s).
- 스키마 stage9 GREEN, 기존16tables/seed 보존. up.sh가 schema version 차이만 upgrade.
- Schema/Media/상태 권한 추가 회귀와 상세 결과는 이어서 확인 중.

## CP12 · 공개 조사와 최종 회귀 증거

- agy 수집858 관찰, 미디어 metadata16,318건 모두 rights pending. 원본 사진/HTML/긴 서술 원문 미보관.
- 명예의 전당은 독립 라벨 관찰이며 입양·사망 상태를 추측하지 않는다. 별도 분류는 후속 스키마 제안.
- 원문 서술 저장 발견 → null/관찰 issues로 보정, collector 회귀 추가. 계약 검증858 GREEN,
  수집 단위10 GREEN(0.099s). 수집된 대상 범위를 전체 사이트 완전성으로 표현하지 않는다.
- stage 전체79 tests GREEN(118.526s); 영상 exporter 종료 순서 오류를 고친 뒤 재실행.
  새 collector 회귀1건은 전체 실행 이후 추가되어 별도 실행10 tests에서 통과.
- 관리자 영상·스크린샷은 Plane #5/#6 첨부. 공개 탭/필터13 Chrome tests 및 HAR/화면 증거 확보.
- 로컬 DB/MinIO는 계속 중지 상태. stage의 WEACT namespace 밖 자료·정책 변경 없음.
- 자동worker/GC·명예의 전당 분류·실자료 이전·CDN/부하/배포 검증은 후속 이슈에 남아 있다.

## CP13 · 명예 분류와 공개 상세 이미지 계약

- 도메인/조회/관리자/테마 4건 및 stage DB 1건 RED → schema1.5 strict boolean,
  네 번째 honorary 탭과 분류 입력 구현. 상태 네 축/권한/신청 정책은 독립적으로 적용.
- Cursor 합성 fixture 37개만 보정, stage rerun 155skip/변경0. fixture15 GREEN(0.927s).
- 명예 Chrome3 GREEN(10.251s): URL/reload, 네 탭 UUID 중복0/전체155, 390px overflow0.
- canonical/OG/detail 치수·srcset 부재 RED → 현재 공개 갤러리 메타 연결.
  실제 치수로 srcset 중복 제거, hidden 상세404/OG 사진 미노출을 stage에서 확인.
  원본이나 private preview URL을 공유 메타에 사용하지 않는다.
- domain9 GREEN(1.702s), stage schema10 GREEN(15.395s), 통합2 GREEN(6.529s).
- public-detail 15 Chrome 검수는 worker가 보강 중이며 다중 사진 표본은 별도 후속.
- 사용자 agy pane의 추가 collection 변경은 이 개발 체크포인트에서 제외한다.

## CP14 · 필터 경계와 상세·반응형 검수

- root 테마 초기화/Repository 형식 검증 RED2 → strict string/enum/numeric/pagination
  검증, 350ms 이름 debounce와 submit/tab/popstate 타이머 취소, 현재 탭을 유지하는 초기화.
- Cursor stage 필터2 GREEN: 고유 q로 8개 합성 개체 격리, 61 assertions.
  경계값 포함·다중 조건 기대 UUID·unknown 배제·비공개/사망 건수 누출0·잘못된 형식422.
- Devin 공개 상세 Chrome20 GREEN(skipped1,36.713s): debounce API1/submit중복0,
  초기화7필드/URL/offset0, 375/768/1440 홈/목록/상세 overflow0, skip link 키보드.
- 단일 사진 fixture로 생략되는 gallery 테스트는 root 관리자 Chrome에서 10사진 공개 후
  상세9사진 lazy/alt/실치수/srcset·명예 분류 저장/reload·OG 대표 사진 일치로 보완.
  관리자1 GREEN(43.050s), 기존 공개 목록13 GREEN(28.241s), domain9 GREEN(1.662s).
- #9/#10 검수 조건을 충족. #11 외부 영상/상태 날짜 등 남은 범위와 #12 접근성 도구
  검수는 별도 남긴다. 외부 서비스 운영 성능/전체 납품 완료를 주장하지 않는다.

## CP15 · 이미지 큐 복구와 정리 dry-run

- queue maintenance 부재 RED → 최대20건 실행기, 현재 pipeline/asset version과 DB lease
  재검사, transport backoff/3회 소진 failed 처리. 상태별 건수/failed UUID·오류 코드 CLI.
- 원본 GET timeout·파생 PUT 부분 실패 주입, 재시도4manifest/중복0, live lease 보호,
  expired lease 재개/소진, 60초 schedule 중복 등록0을 stage 합성 자료에서 검증.
- 7일 유예 dry-run은 draft gallery/content 참조·미연결 복구 업로드·대기/진행 job을
  보호한다. private 원본은 보존하고 실제 S3 삭제는 수행하지 않는다.
- stage 유지보수1 GREEN(3.931s), 통합2 GREEN(5.884s), 권한2 GREEN(5.918s).
  WP-CLI status/plan도 존재하지 않는 한 UUID 범위로 실제 호출 성공.
- worker flag는 stage 기본0, 배포 설정1은 방문 기반 WP-Cron hook을 등록한다.
  무트래픽 서버 실행은 별도 cron의 CLI work 호출이 필요하다.
- #16은 S3 inventory와 물리 정리/보관기간 검증이 남아 In Progress 유지한다.

## CP16 · 상세 구조 정보·영상과 접근성

- 상세 콘텐츠 3건 RED → 구조일/장소/프로젝트, 중성화/품종/체격과 입양 변경일 표시.
  최대3 YouTube/Vimeo 링크 canonical 저장·서버 allowlist·중복/악성 URL 거절,
  version 충돌 시 영상 변경도 원자적으로 거절한다.
- 영상은 클릭 전 iframe/외부 요청0, 클릭 후 nocookie/player iframe만 생성한다.
  관리자 저장/reload/공개 상세 연결과 10사진·미공개404 흐름을 실제 Chrome 검증.
- 공개 테마 system Korean font로 외부 폰트 요청 제거. axe-core4.14.0 npm 원본
  SHA256 pin/cache, 대비 부족 및 WP 메뉴 visible label/accessible name 오류 수정.
  공개375/768/1440·관리 UI/전체 document·메뉴 토글7 GREEN(21.355s), serious/critical0.
- stage 상세3 GREEN(12.743s), domain10 GREEN(1.774s), 통합2 GREEN(6.628s).
  관리자1 GREEN(36.966s).
  관리자 transport의 다중 부분 실패도 각 retry 버튼을 제한된 반복으로 검증하도록 보강.
  cleanup에 external_links FK 정리와 DB 실패 검사 추가, 해당 실행 잔여 합성 row 정리.
- #11 공개 후기 연결, #12 홈 최신 합성 소식은 다음 TDD 범위로 남긴다.
  수집 중인 agy collection 파일은 별도 유지한다.

## CP17 · 추가 공개 관찰과 상태 수용 검수

- agy 추가 조사 종료: 1,115 관찰(1,112 ok/3 missing), 19,624 media metadata.
  원본 사진/HTML·긴 서술 미보관, 미디어 rights pending 유지. 공개 링크 큐의
  발견 범위이며 비공개/미열거 영역을 포함한 전체 사이트 완전성은 주장하지 않는다.
- root 1,115 계약 검증 GREEN, collection10 tests GREEN(0.078s), 두 CSV의
  행 수와 metadata 권리 상태를 별도 재확인했다. 보고서 상대 링크를 보정했다.
- Cursor #7/#8 상태 수용2 GREEN, root 재검사4.962s. 46 assertions:
  adopted 접수닫힘/이력2축, admin 사망3축/사유, operator 사망변경 거절,
  dead manage/preview/history404, public hidden/dead 제외, stale409/사유422.
- #7 검수 완료. #8 메뉴·capability·markup과 개발자 대리 Chrome 흐름은 확인했으나
  실 운영자의 연습 후 시간/오류·피드백은 별도 남아 있다.

## CP18 · 공개 후기·홈 최신 소식

- Contents projection/bounds·소식 테마 부재 RED → 공개 story/notice/report API와
  소식 상세, 개체 관련 후기, 홈 최신3건 구현. 기존16tables/animal_content 활용.
  숨김/삭제/미래 날짜 제외, script/style 제거 후 escaped plain text로 표시한다.
- 관련 후기 조회는 전달받은 공개 배열과 현재 DB 공개 상태를 함께 확인한다.
  stale 배열+hidden DB 재조회0, private content404/no-store, limit 형식/범위422 검증.
- pane 테스트의 setup-finally 조기 정리와 Host 포트 누락301을 보정했고,
  root가 cleanup의 exact run slug/name/author·SQL 실패·반환값 검사를 보강했다.
  stage 콘텐츠6 GREEN(20.823s), 도메인10 GREEN(1.662s), text projection1 GREEN.
- 합성 소식4 tests GREEN(0.654s), 고정 UUID/slug/author 소유·전체 transaction·
  불일치 rollback·UTC 유효 날짜/TEXT byte 길이/연결된 합성 animal 소유 검증.
  stage 최초 created3/relations1, rerun skipped3/relations0. 동물 필드 수정 없음.
- news/content/related review 각375/768/1440의 9화면200·overflow0, 새 콘텐츠를
  포함한 axe8 GREEN(27.095s) serious/critical0. 뉴스375/소식1440 시각 검토,
  캡처는 Plane #11/#12에 첨부. gallery 캡처는 실제 이미지 decode를 기다리도록 보강,
  관리자 Chrome1 GREEN(37.660s).
- 전체 stage 회귀133 tests GREEN(270.910s, skipped1). 단일 사진 fixture의
  추가 gallery 항목 검사는 생략되며 root 10사진 관리자/공개 상세 흐름으로 보완한다.
- #11/#12의 자체 MVP 검수 범위 완료. #8 실 운영자 피드백, #16 물리 정리,
  #19 캐시·CDN 및 실제 자료 이전/운영 성능/배포 검수는 후속 이슈에 남긴다.

## CP19 · 공개 HTML 캐시와 갱신 격리

- HtmlCache 부재 RED → WordPress 한 계층의 HTML 렌더링 캐시 구현.
  현재 public projection/권한/갤러리 조회 후 query+projection+template SHA256로
  키를 만든다. HTTP/browser/REST는 계속 no-store, 로그인/모든 Cookie/인증/
  preview/unknown query/404는 BYPASS. 목록은 shell만 캐시하고 데이터 API는 fresh다.
- agy e159 pane을 개발 테스트 worker로 추가: 캐시 적격성/키/TTL/체크섬/2MiB/
  purge/fallback94 assertions GREEN. root 단위 재검사1 GREEN(0.302s),
  별도 policy18 assertions GREEN(0.237s): 실제 filesystem purge/write 실패를
  강제해 새 projection에 stale body가 사용되지 않는 것을 확인했다.
- Cursor HTTP11 GREEN(79.929s), root 재검사11 GREEN(87.580s).
  MISS/HIT/우회, 필터·페이지·언어 분리, 실제61초 만료, 상세 수정/숨김404,
  WP_ADMIN의 private manage200 이후 별도 익명404/no-store를 검증했다.
  operator/subscriber/anon 역할 범위는 별도 권한2 GREEN(6.351s)로 확인했다.
- root 실제 합성 사진1 GREEN(6.183s): warmed 상세의 adopted 변경→신청버튼 제거,
  사진 rights pending 변경→cached 상세/OG에서 사진 제거 + 기존 photo URL404.
- root 도메인10 GREEN(1.797s), 기존 queue1 GREEN(4.104s).
  캐시는 최대60초/2MiB/통상256개, private temp scope의 atomic rename으로 저장한다.
  삭제 실패에도 상태 fingerprint로 이전 항목은 사용되지 않는다.
- 실제 CDN/영어 번역/DB 성능 개선 수치를 주장하지 않는다. 현 단일 WordPress
  계층의 자체 MVP 검수 범위이며 전체 회귀는 CP20 통합에서 이어서 실행한다.

## CP20 · S3 인벤토리와 안전한 파생 물리 정리

- Devin scoped ListObjectsV2/opaque pagination/SigV4 query/XML parser/읽기 전용
  Collector 구현. 응답1MiB/XXE/root/타입/중복/범위/continuation 검증, partial 표시.
  If-Match mismatch412→객체 보존, match→현재 객체 제거를 stage 본인 객체로 확인했다.
- root 숫자 문자열 SigV4 lexical 순서·불가능한 LastModified 날짜 RED→GREEN.
  UTC exact 날짜와 size overflow/균형 ETag 인용/반복 continuation 처리,
  Collector cleanup exact UUID/actor/key/외부참조·SQL 실패·잔여 검사를 보강했다.
- root derivative collect는 exact asset UUID + 현재 dry-run SHA256이 필수다.
  DB/S3 각각7일 유예, 모든 public/private 참조·작업·accepted recovery 보호,
  다른 DB 연결 advisory lock/asset row lock으로 동시 apply·첨부/worker를 차단한다.
- 삭제 전 tombstone commit → If-Match delete → 성공 manifest만 제거한다.
  DELETE timeout은 원본/manifest를 보존하고 새 plan retry로 복구한다.
  source originals는 보존하며 unknown/staging/version history를 일괄 삭제하지 않는다.
  CLI unscoped/해시 없는 apply 거절, sanitized report와 최근 실행 option을 남긴다.
- 집중 검수: storage2 GREEN(3.106s), GC2 GREEN(6.005s), queue1 GREEN(4.104s).
  새 S3 객체의 실제 wall age와 DB 날짜만 backdate한 경우는 후보 제외한다.
  실제 own object 삭제의7일 경계는 주입한 논리 시계로 검증했으며 CLI override는 없다.
- CP20 frozen snapshot 전체 stage151 GREEN(371.776s, skipped1).
  10사진 관리자/공개 흐름·axe8·현재 캐시/상태/권한/스키마/S3도 포함한다.
  새 CP21 파일은 discovery 후 작성되어 이151건에는 포함하지 않았다.
- #19 단일 WP 계층 MVP 검수 완료. #16은 unknown/staging 물리 정리 및 원본 장기/
  version policy 후속 검수가 있어 In Progress 유지한다. 로컬 DB/MinIO는 실행하지 않았다.
- 최종 stage audit: animals155/assets139/variants556/contents3, cache/GC/Collector
  합성 row 잔여0. 초기 helper 보강 전에 생성된 테스트 user8개를 발견하여 정확한
  login/email/등록시각/operator 단일 역할·도메인/게시물 참조0을 모두 사전 검증한 뒤
  해당8개만 정리했다. 최종 cache 테스트 user 잔여0, 최신 helper 실행은 정상 cleanup된다.

## CP21 · 공개 이미지 digest와 private byte cache

- ImageCache 부재 RED→단일 WordPress private filesystem proxy를 구현했다.
  새 공개 gallery URL에 variant SHA256을 넣고 기존 digest 없는 경로도 호환한다.
  현재 공개/보호 상태·animal revision·association·asset version·rights/processing/
  deleted·정확한 derivative path를 확인한 뒤에만 lookup한다.
- 모든 응답은 private/no-store를 유지한다. 원본/미공개 preview는 캐시하지 않는다.
  로그인·Cookie·Authorization·nonce·unknown query는 BYPASS, 캐시 쓰기 실패나
  encoded2MiB 초과는 검증한 fresh bytes FALLBACK. TTL≤60초/통상256개,
  파일0600/atomic rename, HIT에도 WebP magic/SHA256을 확인한다.
- agy95 순수 assertions GREEN(추가 X-WP-Nonce 헤더/빈 헤더 포함), root policy9
  assertions GREEN. nonce 헤더 누락은 root 실패 테스트로 재현한 뒤 수정했다.
- root stage20 assertions GREEN(3.635s): warm entry에 S3 GET timeout을 주입해
  upstream 읽기 없이 동일 bytes 반환, cookie 우회/권리 회수/digest mismatch/
  original path를 거절한다.1800×1200 합성 소스는320/640/960/1600 실폭으로 처리되며
  card320 교체268 bytes의 새 digest/MISS·이전 digest404·legacy 현재 bytes를 검증했다.
- source review 발견2건을 실제 stage RED→GREEN으로 해결: GET query가 route
  digest/revision을 override하지 않도록 get_url_params만 사용한다. 최종 manifest
  query에 animal public/state/revision을 JOIN해 두 조회 사이 committed hidden을 거절한다.
- Cursor HTTP8 GREEN(45.165s): MISS→HIT(detail960710 bytes/SHA일치), auth/nonce
  BYPASS, revoke/stale404, private preview noHIT,375/1440 실제 digest/srcset 선택.
  작은32×32 fixture의 naturalWidth345/792는 density-corrected CSS pixels다.
  실제 encode32px와 분리하며 CDN hit/고객 성능·비용 감소를 주장하지 않는다.
- 첫 전체162 실행(403.372s)은160통과/1실패/1생략이었다. 공개4탭 총수155
  검사가 병렬 합성 fixture 때문에156을 관측했다. worker도 late stage probe
  겹침과 Storage DELETE 실패1건을 보고했다. 현재 동물155, 원본 소유 actor/UUID/
  filename/created_at·참조0·진행 job0을 모두 확인한 orphan asset1건만 정리했다.
- worker stage 작업을 동결한 후 해당 honorary suite3 GREEN(10.561s).
  baseline animals155/assets139/variants556/contents3, cache/GC/user 잔여0 확인.
  source 결함과 공유 stage fixture 간섭을 구분하며 전체 회귀 재실행은 CP22와 통합한다.
  새 CP22 테스트는162 discovery 뒤 작성되어 이 실행에는 포함되지 않았다.

## CP22 · REST 경로 대상 고정과 private preview 무결성

- agy offline callback RED→모든 남은 콘텐츠/동물/관리/업로드/process/rights/
  gallery/history/preview identity를 URL capture로 고정했다. query/JSON의 다른
  uuid/owner/asset/version/revision/variant가 대상을 바꾸거나 list/create와
  detail/update를 뒤집지 못한다.36 assertions GREEN(root 재검사0.197s).
  업로드의 is_uploaded_file 제약은 정적 계약이며 다른 callback은 실제 실행한다.
- root stage 실제 API 읽기/쓰기 RED→GREEN(2.829s, 후속 재검사2.714s):
  public/manage/preview/history/processing/rights/gallery/update/create 경로,
  잘못된 query/JSON 대상·stale preview revision 거절·기존 대상 보존 확인.
  기존 관리자 ID를 메모리에서만 설정하고 finally 원사용자로 복원한다.
- private preview의 original path 허용 RED→exact path/mime/현재 SHA 검증.
  fresh WebP magic/checksum을 검사하고 cache를 사용하지 않는다. 마지막 manifest
  조회가 animal revision/미삭제/operator 비사망을 함께 JOIN해 committed 변경을 거절한다.
  본인 합성 manifest의 original path/checksum 변경과 두 조회 사이 revision 변경 GREEN.
- test cleanup review의 nested finally 누락을 보강해 새 개체 정리 실패에도 별도
  gallery cleanup을 시도한다. 실제 DELETE timeout 주입 RED→exact owned5키의
  최대3회 retry(이 테스트는 재시도1회)·최종 asset잔여0을 확인했다.
  preview/cleanup2 GREEN(4.442s). 지속 실패는 manifest를 유지하고 오류를 보고한다.
- 집중 기존 회귀: image delivery+permissions3 GREEN(11.007s), queue1 GREEN(3.865s),
  domain10 GREEN(1.648s). source review에서 경로/preview gate의 새 결함 없음.
- Cursor tracked source security-gap audit를 작성했다. 실제 env/비밀은 읽지 않았다.
  저장 콘텐츠 XSS escape regression은 존재하며 전체 fuzz coverage는 주장하지 않는다.
  #20의 HTTPS/쿠키/로그인 제한/세션 폐기 검수는 후속 작업으로 In Progress 유지한다.
- worker stage fixture를 동결하고 직렬로 실행한 최종 전체 회귀166건
  GREEN(439.385s, 기존 단일 사진 fixture 검사1건 생략). CP21의 병렬 fixture
  총수 간섭 검사도 이번 실행에서 통과했다. 결과: artifacts/full-cp22.txt.
- 최종 stage audit: animals155/assets139/variants556/contents3,
  cache animal/asset/user 및 GC asset 잔여0. 로컬 DB/MinIO는 실행하지 않았다.

## CP23 · 합성 이관 입력과 관리자 read-only dry-run

- 기존 collection 관찰 계약과 별도 trial1.0 계약/합성25행을 만들었다.
  agy offline RED→입력1MiB/1000행·필수 명시 필드·enum/date/type·중복·원본 계약
  혼입·unsupported content/media 검사를 구현,306 assertions GREEN(root0.375s).
- root pure/admin/path/CLI/충돌/DB 오류 검사를 구현했다. 실제 WP-CLI에서 user 없는
  실행은 거절하고 기존 관리자는 read_only=true/can_apply=false JSON을 받는다.
  원본 URL fetch나 DB/S3 쓰기를 수행하지 않으며 apply 명령은 등록하지 않았다.
- root stage2회 보고 동일, domain16테이블의 전체 row serialization SHA 불변,
  HTTP 요청 차단 및 SELECT 외 SQL 거절 확인. 합성25행 offline ready25와 달리
  stage의 기존 UUID/slug 충돌25는 needs_review다(ready0/rejected0). 덮어쓰지 않았다.
  schema+offline+실제CLI/stage 집중3 GREEN(6.488s), 후속 stage7 assertions GREEN.
- read-only review3건 RED→GREEN: 저장3자리에서0이 되는 weight0.0001을 domain에서
  거절, 실제 active species SELECT 추가, source_key의 ASCII 앞뒤 공백을 거절.
  stage utf8mb4_bin PAD SPACE 비교도 확인했다. domain10 GREEN(1.779s).
- input/schema/현재 구현과 backup/durable intent/child 소유권/중단 reconciliation/
  부분 rollback 계획을 구분했다. 초기 draft 생성 시 provenance를 Repository 소유
  트랜잭션에 함께 commit해야 한다. #22 apply/retry/rollback 검수는 남아 In Progress다.
- 최종 전체170 GREEN(449.281s, 기존 단일 사진 fixture 검사1건 생략),
  artifacts/full-cp23.txt. CP21/22 캐시·경로·권한·preview 및 기존 브라우저/스키마/
  S3 회귀와 새 이관4 tests를 통합했다. 모든 worker stage 작업은 동결 상태였다.
- 최종 stage audit: animals155/assets139/variants556/contents3,
  cache animal/asset/user 및 GC asset 잔여0. 로컬 DB/MinIO는 실행하지 않았다.

## CP24 · domain 저장과 DB receipt의 같은 트랜잭션

- actual stage에서 receipt 미호출 RED→Repository::save의 선택적인 마지막
  trusted PHP beforeCommit callback을 구현했다. 저장된 UUID/version 배열을
  전달하고 같은 connection의 InnoDB receipt DML 뒤 COMMIT한다. 기존5인자 호환.
  API/JSON에서 callable을 받지 않으며 실제 importer/원장 DDL은 후속 범위다.
- agy offline65 assertions GREEN(root0.344s): create/update commit 순서,
  receipt write 후 예외의 domain/events/receipt rollback, 역할/종/version 거절과
  callback 미호출, null callback 및 마지막 projection 누락 처리. fake receipt table은
  현재 source_records의 컬럼과 구분한 테스트 observer다.
- 마지막 저장 get이 null인데 COMMIT 후 return TypeError가 나는 실제 stage RED를
  재현했다. 이제 final read 누락/SQL 오류는 callback/COMMIT 전에 예외·ROLLBACK이다.
- root stage18 assertions GREEN(1.969s, 최종 preflight 재검사2.510s): 성공 create/update와 receipt, receipt 쓰기 후
  생성/상태 수정 실패 rollback 및 원래 name/version/publication/event 수 보존,
  마지막 read 누락 rollback. own UUID3개와 무작위 InnoDB receipt 테이블만 사용한다.
- review의 count SELECT 실패→int0 문제도 missing table 주입 RED→GREEN 보강했다.
  참조/다른 actor count 및 cleanup get 조회 오류 시 삭제하지 않고 오류를 보고한다.
  receipt callback은 transactional 테이블 DML만 쓰고 이미 읽은 domain을 수정하지 않는다.
- 기존 focused 회귀9 GREEN(24.335s): DB/API/미디어 업로드/권한/경로/이관 dry-run/
  queue 복구. domain10 GREEN(1.632s). CP23 전체170 GREEN은 이 변경 이전이며
  CP24 전체172 회귀 완료로 주장하지 않는다.
- stage baseline animals155/assets139/variants556/contents3, cache/GC/user0,
  무작위 receipt fixture table0 확인. 로컬 DB/MinIO는 실행하지 않았다.
  #22의 backup/per-item intent/apply/retry/rollback은 후속 작업으로 In Progress다.

## CP49 · 합성 자료 삭제와 실제 사진 대표 이미지

- 사용자 요청으로 stage 합성 fixture UUID를 정확히 대조한 개체155건·소식3건을
  삭제 처리했다. 비공개 baseline SHA·출처 없음·native CMS 투영 없음 확인 후
  한 트랜잭션에서 deleted_at/감사 이력/재실행 receipt를 기록했다.
- 직전16개 domain 테이블의 일관된 스냅샷을 ignored artifacts에0600으로 보관했다.
  재실행은 추가 삭제0건이며, 비대상 행과 미디어 테이블은 전체 직렬화 비교로 불변이다.
  복구용 사진·연결·기존 이력은 보존하고 S3 객체를 삭제하지 않았다.
- 현재 관리 개체155건, 공개 소식655건. 관리자 공개 탭과 방문자 목록의 UUID/정렬을
  전 페이지 비교: 가족 대기43/만남 준비29/입양 완료77/명예6, 모두 일치한다.
- 홈의 합성 PNG/WebP를 제거하고 실제 출처·공개·권리 확인·처리 완료 조건을 통과한
  개체 사진의 revocable detail_1600 파생 URL을 사용한다. 사진이 없으면 초록 배경으로 표시한다.
- TDD: 삭제 스크립트17 시나리오, 공유 공개 조건/삭제 접근 차단, 실제 대표 이미지와
  템플릿 검사를 통과했다. 커밋 대상 snapshot3 Python tests GREEN 및 관리 목록52 assertions GREEN.
- 진행 중인 관리자 CMS 변경은 별도 작업으로 유지한다. 이 체크포인트는 합성 삭제/실제
  대표 이미지/기존 관리자 공개 탭 비교 기능만 포함한다.

## CP50 · 피드 사진의 모바일/좌우 배치

- 사용자 지정500px 기준으로 피드 세로 배치 breakpoint를760px에서500px로 변경했다.
  500px 이하는 사진 위/글 아래,501px부터240×180 썸네일 왼쪽/글 오른쪽이다.
  responsive image sizes도 같은500px 기준으로 맞췄다.
- 실제 PHP 피드 마크업과 테마 CSS를 offline Chrome에서 검증했다.
  기존600px 작업의601/640/760 좌우 배치3 RED와 사용자500px 변경 RED를 확인했다.
  모바일375/499/500, 좌우501/525/600/640/760/768/1024/1440 및
  사진 없는 행 전체 폭 검사 통과. CMS 테마 회귀를 포함한16 tests GREEN.

## CP51 · 본문 위 고정 블로그 편집 메뉴

- CMS 소식/페이지의 본문 위에 스크롤 중에도 유지되는 한국어 도구 모음을 추가했다.
  본문·소제목·사진·갤러리·표·목록·링크, 임시 저장/변경 저장·미리보기·게시를 제공한다.
  Gutenberg 기본 블록과 저장 형식을 그대로 사용하며 표는 기본3행2열로 시작한다.
- 운영자 화면에서 패턴/템플릿/코드/외부 이미지 검색 등 불필요한 선택을 줄였다.
  대체 메뉴가 정상 장착됐을 때만 중복 저장/게시/미리보기 버튼을 숨긴다.
  개발자 기본 도구와 native 블록 캔버스/검사창/미저장 이탈 확인은 유지한다.
- TDD: context/권한·URL 검증·저장 실패/중복 저장·읽기 전용·키보드와
  모바일 고정 메뉴·운영자 화면 범위를 검증했다. 실제 WordPress의
  관리자/운영자 임시 계정에서도 도구 삽입,375/1440 화면,긴 본문 스크롤,
  방향키/Home 및 포커스 표시,저장/재접속/이미지 decode/미리보기 검증을 통과했다.
- native 검증의 초기 RED는 새 계정의 기본 환영 안내창과 blob 편집 프레임
  처리를 빠뜨린 테스트에서 발생했다. 실제 안내창 닫기와 동일 origin 프레임 검사로
  보완했다.운영자 화면 축소를 포함한16 tests GREEN(40.278s), 테스트
  계정/글/사진/projection/옵션 잔여 모두0.
  실제 DB에 저장된 본문에는 임시 이미지 nonce가 남지 않는 것도 확인했다.
- 링크/게시 오류를 열린 창 안에서 안내하고 입력을 보존한다. 게시 실패 때에는
  게시 전 상태만 복원해 다음 임시 저장이 의도 없이 게시를 다시 시도하지 않도록 했다.
  이 보완과 native 검증을 합친 최종18 tests GREEN(39.609s), 정리 후 잔여 모두0.
- 테스트 전후16개 domain 테이블의 전체 행 직렬화 비교는 변경0이었다.
  관리 개체155건/공개 소식655건을 유지한다. 로컬 DB/MinIO를 실행하지 않았다.
- 진행 중인 전체 CMS workspace/개인별 권한/새 글 최초 저장 기능은 별도 변경으로
  보존한다. Plane #43에는 이번 고정 메뉴 검증을 기록하고 전체 수용 검수는 이어간다.


## CP52–CP54 — Next.js CMS 전환 기반 (feat/next-cms)

- CP52 `275825a`: Node24.21.0/Next16.4.0/React19.3.0/Tiptap3.31.4,
  lockfile, standalone 컨테이너, 서버 전용 설정과 원천 어댑터, 한국어 진입 화면 및 원래 로고/파비콘.
- CP53 `a4062c9`: 한국어 업무 목록과 Tiptap 고정 편집 메뉴를 합성 예시 화면에 연결.
  모바일 고정 메뉴 높이165px, 데스크톱127px; 실제 컨테이너 375/1440 hydration·표·목록 왕복 검증 GREEN.
  Gutenberg metadata/bindings·사진 묶음·캡션·표 머리/꼬리 그룹은 원문 손실을 막기 위해 읽기 전용.
  공유 사진 URL 정책은 정확한 CmsMedia 파생 경로만 허용하며 원격 이미지와 nonce/서명 query를 거절.
- CP54 `8ebb2e2`: 읽기 전용 일관 스냅샷 조사와 PHP8.2 고정 이미지의16개 오프라인 시나리오 GREEN.
  소식655, 안내 페이지4, 리비전660, WP첨부1196(사진manifest1195/fenced1), 도메인사진1012.
  개체 활성155+tombstone155, contents655매핑+tombstone3. UUID충돌 및 상태 불일치0.
  분류203/393/55/2/2. 두 차례 실측에서16DDL hash와 명시한ID/상태/미디어 checksum동일.
- Node 고정 builder의 clean npm ci/build 및 단위60개 GREEN. 프로세스 live/기존 원천 ready200,
  기본 prototype404, private API401/no-store, root 아닌 node 사용자, 재기동 성공.
- 원천 DB/MinIO/Nori를 재사용하며 운영 main은 전환하지 않았다.
  실제 auth/인가·원자적 revision·고객 원문 왕복·미디어·native OS IME·G4/G5 cutover는 후속 작업이다.
  합성 예시 결과를 고객 원문 이전 완료로 취급하지 않는다. Plane M10 #50–65에 진행과 범위를 기록한다.

## CP55 · 기존 계정 인증과 실제 CMS 읽기

- WordPress 계정·세션을 정본으로 사용한다. 서버 전용 GET bootstrap과 REST nonce로
  Next workspace/items/detail을 연결하고, 날짜 미상 null·공개 UUID·native ID·읽기 지문을 구분한다.
  응답은 형식을 검증하며 원천 쿠키/nonce/오류 본문을 브라우저에 전달하지 않는다.
- 편집 capability가 없는 실제 `weact_client`도 read와 승인된 개인 resource view 정책으로
  읽기 전용 진입이 가능하다. 객체/분류 권한을 적용한 뒤 목록 total을 계산하며 다른 분류의
  객체 요청은404다. 만료·비활성·세션 철회는 요청마다 확인한다.
- 기존 AdminChrome의 강제 이동을 정확한 활성 bootstrap GET에만 예외 처리했다.
  로그인 복귀도 고정 공개 Next/admin 및 로컬 staging Next18081만 허용한다.
  공개 사진은 실제 글 owner로 재바인딩한다. 비공개 사진 프록시·편집/저장은 후속이다.
- Cursor는 API 계약, agy는 인증 문서, Devin은 에디터 보존 회귀6개를 담당했다.
  별도 보안 검토에서 보기 전용 계정의 cap gate와 native redirect 차단을 찾아 TDD로 보완했다.
- PHP8.2 고정 이미지30 assertions, Next 단위79 tests GREEN. 실제 stage MariaDB를 사용하는
  테스트 소유 계정의401/403/404·목록/상세·disable/enable/revoke 및 production375/1440
  hydration/overflow/읽기 전용 원문 검사 GREEN(16.733s). OS IME 검증은 포함하지 않는다.
- 개발 서버에서는 이전 SSR 작업 버튼과 새 client 코드가 섞이는 hydration 오류를 관측했다.
  깨끗한 production build에서 실제 자료 검증을 다시 수행해 통과했다. 테스트 계정은 정리했다.
  조사 재실행의16DDL 및 명시한ID/상태/미디어 checksum·자료수·분류·역할 통계는 CP54와 같았다.
- 브리지 기본값은 꺼짐이다. 운영 main은 전환하지 않았다. 실제 원자 저장·계정 위임/복구·
  미디어·전체 원문 왕복·G4/G5 cutover를 완료한 것으로 취급하지 않는다.

## CP56 — 소유 stage 초안의 원자 저장과 충돌 보존 (2026-10-10)

- Plane WK158999-54를 In Progress로 전환하고53/57/58 범위를 이어서 구현했다.
- Cursor pane: 순수 입력 검증 및34개 PHP assertion. Devin pane: 코드별 한국어
  오류 및 편집 버퍼/버전 보존6개 회귀. agy pane: 저장 훅 조사. Root가 실제
  저장 경로·DB 트랜잭션·세션 재검사·Next BFF·화면 연결을 통합했다.
- 실제 자료는 읽기 전용이다. stage의 현재 사용자 소유 마커 있는 초안만
  fixture 플래그 아래 저장할 수 있다. native 업데이트도 이 글에서는 차단한다.
- 행 잠금 후 정본 버전과 UUID 영수증을 확인한다. 원문 스냅샷, 전후 native
  리비전, 정본·프로젝션, 증가 버전, 영수증과 후처리 마커를 함께 커밋한다.
- DB 자동 재연결/SQL 재실행을 막고, 권한·계정·토큰 캐시를 잠금 후 다시 읽는다.
  strict 프로젝션 실패를 전파하고 롤백한 리비전 객체 캐시도 제거한다.
- 공백-only 변경의 native 리비전 생략을 방지했다. HTML2MiB에 비해 JSON 응답
  한도가 작은 문제도 escape를 고려한13MiB 한도로 수정했다.
- Node24.21.0 pinned builder:16파일90테스트 GREEN. PHP 원자 저장27, 입력34,
  읽기 브리지30 assertions GREEN. 타입 검사·production build·diff 검사 통과.
- 실제 stage MariaDB/Next BFF 테스트54.195초 GREEN: 동시200/409, 같은 UUID
  재시도 무중복, 원문·후문 리비전/스냅샷, 실제 자료403, native 우회 차단,
  receipt 오류와 DB 연결 닫기503/전체 변경 유지 없음, 잠금 중 권한403/토큰401,
  공백 변경,375/1440px 저장·다시 열기·두 창 충돌·입력/버전/UUID 유지.
- 소유 계정·글·리비전·프로젝션은 finally로 정리했다. 전후 census와 CP55는
  생성 시각 외 모든 섹션이 같았다.16DDL 및 명시한 ID/상태/매체 checksum의
  부분 검증이며 전체 원문 백업은 아니다.
- 게시/예약/비공개/휴지통/복원, 사진·표 편집 왕복, 고객 쓰기, 검색 후처리의
  완전한 재처리와 G4/G5 컷오버는 계속 미완료다. 운영 main을 전환하지 않았다.

## CP57 — 수정 이력과 편집 화면 이동 보호 (2026-10-10)

- 실제 인증 작업 화면에 권한 검사된 최근 수정 이력의 제목·시간 목록을 연결했다.
  복원·이력 본문 편집을 구현한 것으로 취급하지 않는다.
- A 글의 저장이 진행 중인 동안 B 글로 이동했을 때 늦은 A 응답이 B 편집기를
  교체하는 문제를 회귀 테스트로 재현했다. 화면 이동 세대를 확인하고 요청 ID가
  일치할 때만 재시도 기록을 초기화하도록 수정했다.
- 미저장 화면 이동은 취소할 수 있고, 입력을 유지한다. 저장 전 이력 응답이
  저장 후 목록을 다시 채우는 문제도 요청 취소로 막았다.
- 내부 Docker 전송 주소와 별개로 지정한 preview 로그인 복귀 URL을 사용한다.
  외부 임의 복귀 주소는 거절한다. 제품 안내에서 테스트/구현 설명을 제거했다.
- TDD: 기존 CP56 화면에 새4회귀를 실행해 RED, 수정 후 GREEN. 별도 이력
  경합 RED도 확인했다. Node24.21.0 pinned95테스트, 타입 검사·build·diff 통과.
- 최신 production image의 stage MariaDB/BFF/375·1440px 검증57.377초 GREEN.
  CP56 저장·오류 주입 검증에 이력 표시 및 미저장 이동 취소를 추가했다.
- 쓰기 플래그를 다시 닫은 뒤 실제 조회 전용 계정 회귀18.934초 및 합성
  편집기/고정 도구모음 브라우저 회귀3.272초 GREEN. 실제 OS IME 검증은 아니다.
- 테스트 계정0/마커 있는 테스트 글0을 확인했다. CP56 전 조사와 CP57 후
  census는 생성 시각 외 모든 섹션이 일치했다. 기존 자료의 전체 원문 검증은 아니다.
- WP fixture 쓰기 범위는 disabled, Next 쓰기 플래그는0으로 복구했다.
  main/G4/G5 전환과 실제 고객 자료 편집은 계속 닫혀 있다.
- 병렬 미디어 조사에서 현재 private gateway가 native 편집 권한을 요구하는
  것을 확인했다.59 후속은 resource.view + 정확한 저장 참조 + WebP 무결성의
  별도 조회 경로와 인증정보 없는 Next binary proxy를 구현하는 것으로 정리했다.

## CP58 — 조회 권한으로 비공개 사진 표시 (2026-10-10)

- Plane59를 In Progress로 전환했다. 병렬 agent가 고정 원천의 인증 binary
  proxy 및 저장 URL 검증을 구현했고 Root가 PHP 조회와 에디터 표시를 연결했다.
- resource.view, 정본 owner, 정확한 saved attachment 참조와 manifest를 확인한다.
  편집 권한이나 attachment parent만으로 사진을 공개하지 않는다.
- 기존 derivatives만 읽고, 원본·S3 키·nonce를 브라우저에 보내지 않는다.
  길이·SHA·MIME·치수 검사 뒤 온라인 세션·정책·참조·첨부 차단을 재검사한다.
- GET/HEAD에 동일 인증·무결성 검사와 private/no-store를 적용했다.
  리뷰에서 발견한 native HEAD binary echo를 막고 기존/native 두 경로를 회귀 검사했다.
- 사진·캡션은 계속 읽기 전용이다. URL 재바인딩은 정본 저장 바이트를 바꾸지 않는다.
  저장된 이미지 링크의 nonce도 제거했다.
- TDD: missing method/import, 표시 URL과 링크 RED 후 GREEN.
  Node24.21.0 pinned CP58 단위247개, 새 PHP30개 및 native media125개 assertions,
  기존 bridge30·mutation27·input34개 통과. production build·타입 검사 통과.
- stage 실제 파생 파일·MariaDB·Next BFF·375/1440 브라우저37.496초 GREEN:
  GET/HEAD SHA·길이, 익명401, 미승인403, 미연결404, 기존 비공개 경로404,
  실제 Storage GET 직후 정책403/토큰401/첨부 차단404/참조 제거404 및 바이트 미반환.
- stage 모바일에서 긴 제목의 가로 넘침을 재현하고 읽기 전용 제목 줄바꿈과
  본문 내부 스크롤로 수정했다. 최종375/1440에서 넘침·runtime 오류 없이 사진을 디코딩했다.
- 기존 조회 계정 브라우저17.598초 및 합성 에디터1.494초 회귀도 통과했다.
  실제 OS IME나 업로드 검증은 아니다.
- 임시 계정·글·첨부·프로젝션·옵션 잔여0. 테스트의 원문·리비전·프로젝션과
  재사용한 원본 attachment row/meta hash 보존을 확인했다. S3 PUT/DELETE는 하지 않았다.
- CP57 후/CP58 전 및 CP58 전후 census는 생성 시각 외 같았다.
  이 census는 ID/상태/매체 checksum/16DDL의 부분 검증이며 전체 원문 백업은 아니다.
- 쓰기 플래그는 닫혀 있다. 업로드·사진 편집 왕복·라이브러리 선택·고객 쓰기·
  G4/G5 전환은 완료하지 않았으며59 전체를 Done으로 바꾸지 않는다.

## CP59 — 문서에 저장된 사진 목록과 썸네일 (2026-10-10)

- Plane59의 다음 단계로 정본 문서에 저장된 사진만 반환하는 library를 연결했다.
  parent-only/다른 문서/차단·휴지통·잘못된 manifest는 목록에 포함하지 않는다.
- 대표 사진과 image/gallery/cover/media-text/중첩 참조를 순서대로 수집하고 중복을
  제거한다. 최대1000개, 페이지당50개이며 전체 native media 목록을 열지 않는다.
- 반환 값은 승인 owner/resource에 묶인 card_320/detail_960 identity와 안전한
  alt/첨부 설명·치수·페이지 정보다. filename/guid/원본/저장소 키/nonce를 반환하지 않는다.
  UTF-16 길이 제한은 emoji surrogate를 보존한다. 잘못된 UUID/SHA scalar 타입도 제외한다.
- 메타 목록을 재수집한 뒤 토큰·권한·정본 본문·대표 사진을 최종 확인한다.
  두 번째 수집 중 토큰·참조·대표 사진 철회도 RED로 재현해 차단했다.
- 조회 API의 GET/HEAD 및 실패 응답은 private/no-store/Vary Cookie/nosniff다.
  Next는 고정 원천·JSON2MiB·5초 한도와 owner/첨부 쌍·UUID/버전·총계 계약을 검사한다.
- 화면의 사진 목록에 로딩·재시도·빈 목록·썸네일 실패 안내·페이지 이동을 제공한다.
  요청 취소와 문서별 key로 이전 응답/페이지를 새 문서에 표시하지 않는다. 편집 입력을 유지한다.
- TDD: library import/method 및 썸네일 오류, 두 번째 메타 수집 철회·대표 사진 변경·
  잘못된 manifest 타입 RED→GREEN. Node24.21.0 pinned22파일322테스트 및 build/타입 검사 통과.
  pinned PHP library31(+media30), native media125, bridge30, mutation27, input34 assertions 통과.
- 병렬 stage 검증73.906초 GREEN: CP58 binary 회귀 및 native/BFF library GET/HEAD,
  정확한 saved1건/미연결 제외, page2빈 목록,401/403/400, 메타 읽기 중4회수403/401/404/404,
  375/1440px 실제 썸네일·설명·닫기/새 조회·가로 넘침/runtime 오류 없음.
- 실제 stage의 블록 범위는 core/image1건이다. 다른 블록 종류와 중복·순서는 오프라인
  테스트로 검증했다. 실제 OS IME, 업로드·삽입·사진 편집 왕복은 검증하지 않았다.
- fixture 원문·리비전·프로젝션, 원본 첨부 row/meta hash 보존을 확인했다.
  테스트 계정/글/첨부/프로젝션/옵션 잔여0, S3 PUT/DELETE와 업로드0이다.
- CP58→CP59 후 census 생성시각 외 동일. ID/상태/매체 checksum/16DDL의 부분 검증이다.
- stage 쓰기 플래그는 계속 닫혀 있다.59 전체, 고객 쓰기와 main/G4/G5 전환은 미완료다.

## CP60 — fixture 사진 업로드·비공개 임시 사진·재시도 (2026-10-10)

- #59/#53/#57/#58, `feat/next-cms`. 기존 stage MariaDB/S3와 CmsMedia/ImageProcessor 재사용.
  별도 DB/버킷/로컬 업로드 디렉터리 파일을 만들지 않았다. 실제 고객 자료의 쓰기는 닫혀 있다.
- TDD RED: PHP 입력/서비스/공통 저장 함수 및 Next source/UI 부재, workspace 연결 부재,
  같은 UUID에서 MIME 변경409 및 READ COMMITTED 설정 누락을 먼저 재현했다.
- 정확한4query+raw MIME3/12..20MiB 전송, 공개 Origin·온라인 쿠키·nonce·fixture 버전 검사.
  Next60초/JSON64KiB 제한과 취소 전파. 응답은 owner에 묶인 derivative identity만 반환한다.
- owner 행 잠금과 다음 트랜잭션만 READ COMMITTED로 지정하여 외부 연결의 권한 철회를 확인한다.
  새 UUID의 두 namespace가 비어 있는지 검사한 뒤 기존 native 경로에 원본1개/WebP4개를 저장한다.
  native attachment 생성의 일시적 offload 예외는 owner/actor/name/MIME/manifest/pending/file marker
  전체가 일치하는 동기 호출에만 적용한다. 전역 edit/upload capability는 추가하지 않았다.
- 동일 actor/version/File/mutation UUID 재시도는 같은 attachment/만료 시간을 반환하고 PUT하지 않는다.
  다른 파일/MIME/버전은409. 글당20개 영수증을 보존하며21번째 신규 요청은400으로 거절한다.
- pending 사진은 current owner/actor/resource/fixture·30분 만료·현재 버전의 receipt와 편집 권한을
  검사하며 storage 조회 뒤에도 재검사한다. 기존 global native gateway나 저장된 사진 목록에
  추가하지 않는다. 업로드는 원문의 제목/본문/시간/버전/리비전/도메인 프로젝션을 변경하지 않는다.
- 여러 파일의 순차 처리·spinner·취소·동일 UUID 재시도·비공개 썸네일·이미지 실패 안내를 연결했다.
  소유 문서 변경/권한 철회/늦은 응답을 처리하고 입력 File을 실패·취소 재시도에 보존한다.
  현재 본문 삽입은 제공하지 않는다. canonical 사진/캡션/순서/대표 사진 저장은 후속이다.
- pinned Node24.21.0 전체24파일387 tests GREEN, production build/TypeScript GREEN.
  pinned PHP8.2 입력166/업로드82/공통 매체22 assertions와 기존 native125/bridge30/
  media30/library31/mutation27/mutation-input34 회귀 GREEN.
- 실제 stage proof88.648초 GREEN: API1+375px/1440px 브라우저 각1=3attachments/15objects,
  native/BFF 동일 요청 replay 및 주입 Storage PUT0, WebP GET/HEAD SHA/길이,
  원본 익명 접근 차단·기존 gateway404·고객 자료 업로드403·만료/차단/편집/계정/토큰5fences.
  두 번째 real PUT 실패503 및 첫 real PUT 후 별도 DB 연결의 정책 철회403에서 새 namespace0,
  native attachment/receipt/원문·버전·이력·프로젝션 불변을 확인했다.
- Stage 크기 경계는 Content-Length20MiB+1 헤더만 보내400을 확인했다. 과대 body 전체를 전송한
  검증으로 주장하지 않는다. 실제 stream 경계는 Next 단위 테스트에서 확인했다.
- 초기 proof의 복수 Vary 헤더 읽기, 조기400과 urllib 전송 충돌, 소유 fixture 목록 필터 누락을
  테스트 코드에서 수정했다. 세 실패 시도 모두 소유 fixture DB/S3 잔여6종0으로 정리했다.
- COMMIT 이전 실패 시 계획된 신규5키만 삭제를 시도한다. DELETE 실패 또는 COMMIT 응답 손실에는
  비공개 객체를 보존한다. 모호한 COMMIT의 성공 receipt 재시도 회수는 순수 테스트로 확인했으며
  네트워크 COMMIT 손실의 실제 stage 주입이나 완전 orphan 재처리는 #63 후속이다.
- CP59 후→CP60 전, CP60 전후 census는 generated_at 외 동일. 식별자/상태/매체 checksum/DDL의
  부분 보존 검증이며 전체 원문 백업이 아니다. 테스트 후 WP WRITE_SCOPE=disabled,
  Next WRITE_ENABLED=0으로 복구했다. #59 전체 완료나 main/G4/G5 전환을 주장하지 않는다.

## CP61 — 사진 본문 삽입·캡션·순서·정본 저장 왕복 (2026-10-10)

- #59/#53/#54/#57/#58, `feat/next-cms`. CP60 비공개 업로드를 전용 Tiptap atom으로
  연결했다. 사진 설명·대체 텍스트·앞/뒤 이동·본문에서 삭제하며 File/업로드 대기열과
  삽입 ack를 글의 버전 갱신 후에도 보존한다. 조합/저장 중 삽입은 미루며 성공 저장 후
  stale 미삽입 사진과 삽입 요청은 차단·안내한다. 새 파일은 갱신된 버전을 사용한다.
- wire figure의 정확한 ID/UUID/버전/SHA·현재 owner BFF URL·plain caption을 검증한다.
  정본에는 정확한5개 comment attrs의 native core/image를 생성하고 원천 URL만 저장한다.
  캡션/alt는 HTML에만 기록하여 block JSON string KSES가 원문을 지우지 않는다.
- 실제 pinned WordPress KSES로 `<img … />`와 속성 apostrophe `&apos;`/본문 `&#039;`
  정규화를 재현해 고정 형식으로 맞췄다. literal `&amp;`, `<text>`, Unicode·따옴표 보존.
  정형사진만 편집 가능으로 변환하며 기존 임의 media·갤러리 구조는 읽기 전용을 유지한다.
- owner+정렬한 attachment 행을 잠그고 saved reference/유효 pending·manifest·fence·원본
  identity를 검사한다. 검증한 pending 전체가 일치할 때 state만 saved로 승격한다.
  본문·리비전·프로젝션·승격·버전·receipt는 같은 트랜잭션이며 사진 저장은 S3 PUT/DELETE하지 않는다.
- READ COMMITTED와 커밋 직전 온라인 세션/정책·본문/버전/미디어 재검증으로 저장 도중
  다른 DB 연결에서 커밋된 권한/토큰 철회를 확인한다. 실패 경로의 리비전·pending 캐시도 비운다.
  pending이 저장 중 만료되면 커밋하지 않는다. 동일 저장 UUID 재시도는 리비전을 복제하지 않는다.
- TDD: 변환/사진 atom·workspace 부재 및 late 권한 철회 저장 성공을 RED로 재현했다.
  중복 속성 오인·DOM 태그 복구·WordPress KSES apostrophe/XHTML 정규화 회귀를 추가했다.
- 최종 pinned Node24.21.0 전체28파일460 tests GREEN, production build/TypeScript GREEN.
  pinned PHP8.2 사진31/저장32 assertions와 입력166/업로드82/공통매체22/native125/
  조회30/라이브러리31/bridge30/저장입력34 기존 회귀 GREEN. fixture protocol2 tests GREEN.
- 최종 실제 stage172.011초 PASS. API2+375/1440 browser각1로 own attachment4/new S3객체20,
  canonical save7(본문 삽입·순서 변경·삭제·browser저장·own 충돌 writer)을 검증했다.
  native 정본/프로젝션/원래 본문 snapshot·alt/캡션 literal entity/따옴표/emoji 왕복,
  동일 저장 UUID replay 및 이전 업로드 버전409, 삭제된 참조404·보기 전용 saved 사진 조회 통과.
- 잘못된/다른 문서의 identity·SHA·markup·차단·만료422, stale409 선검사,
  실제 고객 자료 저장403. 독립 DB 연결로 native update 이후 편집 권한403/토큰401을
  철회해 본문·리비전·프로젝션·pending 상태 롤백과 warmed revision 캐시 제거를 확인했다.
  browser409 두 회에서 입력·사진 identity/순서·취소한 navigation을 보존했다.
  DOM composition 중 저장/구조 편집 잠금이며 실제 OS IME 합격은 별도 #58 검수다.
- 초기 stage2회는 KSES apostrophe 변형으로503이 발생했고 매번 cleanup6종0.
  수정 뒤 stage121.955초 PASS, 마지막 UI guard 보완 후 위172.011초 PASS로 다시 검증했다.
  각 실행이 만든 user/post/media/projection/option/S3객체는 모두0으로 정리했다.
- CP60 후→CP61 전, CP61 전후 census는 generated_at 외 동일. ID/상태/매체 checksum/DDL의
  부분 검증이며 전체 원문 백업은 아니다. WP WRITE_SCOPE=disabled와 Next WRITE_ENABLED=0/
  WRITE_SCOPE=disabled로 복구했다. 대표 사진·갤러리·기존 사진 선택 삽입/고객 본문 및
  발행·삭제·승인·orphan 정리는 후속이며 #59 전체 완료나 main/G4/G5 전환을 주장하지 않는다.

## CP62 — 대표사진·갤러리·기존 사진 선택 저장 (2026-10-10)

- #59/#53/#54/#57/#58, `feat/next-cms`. 업로드 대기열과 현재 글의 saved 사진 보관함에서
  본문 삽입·대표사진 선택·2~20장 갤러리 삽입을 연결했다. 갤러리 사진별 설명/alt/순서/삭제,
  2→1 단일 사진 전환, 대표사진 해제와 IME·저장·버전 보호를 제공한다.
- 선택적 `featuredMedia` 생략은 보존, null은 해제, 정확한 owner-bound detail_960 identity는
  선택이다. native `_thumbnail_id`에 연결하고 정본 version 지문에 포함한다. source detail은
  제한된 파생본 identity·크기·설명만 반환하고 메타 조회 뒤 세션/권한/버전을 재검사한다.
- 정형 갤러리는 marker1의 native core/gallery와 CP61 core/image 자식으로 저장한다.
  중첩·추가 속성·임의 레거시 갤러리는 원문 SHA와 읽기 전용을 유지한다.
  본문·대표사진·리비전·프로젝션·pending 승격·버전·receipt가 한 트랜잭션이다.
- 최초 snapshot version2에 대표사진 ID를 포함하고 기존 snapshot은 수정하지 않는다.
  새 리비전 반환 ID의 부모/타입/본문을 검증하고 update_metadata로 리비전 자체에
  당시 대표사진 ID를 기록한다. 같은 본문의 대표사진 변경도 별도 전/후 이력을 만든다.
- TDD RED→GREEN: 갤러리/대표사진 UI·변환, JSON 필드 순서, revision-to-parent 메타 redirect,
  리비전 생성0 결과의 과거 이력 재사용, quoted alt 속성의 literal </figure>/</div> 조기 종료.
  실제 Tiptap serializer와 pinned WordPress KSES 왕복을 확인했다.
- 최종 pinned Node24.21.0 전체33파일527 tests, production build/TypeScript GREEN.
  pinned PHP8.2 사진31/갤러리20/저장42/저장입력42/bridge32/library35 및 기존
  업로드입력166/업로드82/공통매체22/native125/조회30 회귀 GREEN. protocol4 tests GREEN.
- 실제 stage 최종152.935초 PASS: API2+375 browser1=own attachments3/new S3객체15,
  canonical saves7. 대표사진-only 승격·최신버전 추가 업로드, gallery2/재정렬/제거,
  omitted 대표사진 보존·null 해제, literal entity/태그문자/따옴표/emoji 보존을 검증했다.
  본문 제거 후 대표사진 참조 GET/HEAD와 보기 전용200, 마지막 참조 해제404/S3보존 통과.
- native write 후 별도 DB 연결의 권한403/토큰401 철회에서 대표사진·본문·리비전·프로젝션·
  pending 상태와 warmed cache 롤백을 확인했다. own 레거시 초안 전체 row/meta/revisions/
  projection hash 불변·저장422, 실제 고객 문맥의 저장403을 확인했다.
- 실제375 신규 사진·대표사진 저장/재열기,1440 기존 A/C 보관함 선택·갤러리 편집·2→1 전환·
  재삽입·대표사진 해제/선택/저장/재열기 및 마지막375 갤러리 디코딩·가로폭 검증 통과.
- 초기38.587초 시도는 revision 메타 redirect503, 다음127.728초 시도는 고객 거부 테스트의
  잘못된 owner 문맥400으로 실패했다. 수정 후 최종 통과했으며 각 시도의 cleanup6종 모두0.
- CP61 후→CP62 전, CP62 전후 census는 generated_at 외 동일. ID/상태/매체 checksum/DDL의
  부분 보존 검증이며 전체 원문 백업은 아니다. WP WRITE_SCOPE=disabled와 Next WRITE_ENABLED=0/
  WRITE_SCOPE=disabled로 복구했다. 표 편집·발행/삭제/승인·복원·고객 쓰기·OS IME 최종 검수·
  orphan 재처리와 main/G4/G5 전환은 후속이며 #59 전체 완료로 표시하지 않는다.

## CP63 — 표 편집·네이티브 저장 왕복 (2026-10-10)

- #50/#53/#54/#57/#58, `feat/next-cms`. 고정된 한국어 편집 도구에 행·열 추가/삭제,
  셀 병합/분할, 머리글 행·열·셀 전환과 표 삭제를 연결했다. IME·저장 중 구조 변경을
  잠그고 실제 명령의 결과를 미리 검사해 크기·span 한도를 넘는 작업을 비활성화한다.
- 표는 루트의 정확한 `data-weact-table="1"`, tbody/tr, 명시적 colspan/rowspan,
  한 개 이상 문단과 기본 인라인 서식으로 제한한다. 1~50행·1~20논리열·최대1,000셀,
  span1~20의 완전한 직사각형을 검사한다. 이전 rowspan이 전부 덮은 빈 행은 허용한다.
- 겹침·빈 공간·중첩·추가 속성·링크·미디어·목록·정렬·shortcode 및 파서의 자동 복구를
  거절한다. 브라우저/libxml의 엔티티 해석 차이를 숫자 Unicode 범위와 제한된 완전한
  named entity 검증으로 차단하고 literal entity·태그문자·따옴표·emoji를 보존한다.
- 정본은 정확한 marker1 속성의 native core/table과 wp-block-table figure다. 역변환은
  정본 바이트를 재생성해 일치하는 블록만 허용한다. 기존 표는 원문 SHA를 보존하는
  읽기 전용이며 삭제하거나 변환해서 저장하지 않는다. 표는 사진·갤러리와 공존한다.
- 기존 atomic 저장에서 본문·리비전·프로젝션·버전·receipt를 함께 기록한다.
  표는 첨부나 S3 객체를 만들지 않는다. 기존 대표사진·미디어 트랜잭션 경계를 유지한다.
- TDD RED→GREEN: 표 변환/편집 기능 부재, HTML 구조 자동 복구, 엔티티 차이,
  IME 중 inherited Delete 명령, 다시 열 때 연속 공백·탭·LF가 축약되는 문제를 재현했다.
  td/th 파싱에만 preserveWhitespace:full을 적용하고 실제 BlogEditor 저장·재열기와
  serialize→reopen→serialize에서 LF 텍스트와 명시적 br을 각각 보존하는 것을 확인했다.
- 최종 Node24.21.0 전체36파일618 tests, production build/TypeScript GREEN.
  pinned PHP8.2 표53/사진31/갤러리20/저장42/저장입력42/bridge32/library35 및 기존
  업로드입력166/업로드82/공통매체22/native125/조회30 회귀 GREEN. protocol3 tests GREEN.
- 실제 stage 최종116.880초 PASS. API2+375/1440 browser각 표 저장·삭제 저장2로
  canonical saves6. 실제 마우스 CellSelection의 병합/분할·행열·머리글 전환과
  native 구조·내용·서식·span·리비전·프로젝션·최초 원문 snapshot 일치를 확인했다.
  API로 저장한 공백/tab/LF의 browser 재열기와 직접 입력한 literal entity·태그문자·
  따옴표·emoji·NBSP·공백/tab/줄바꿈 구조 저장 왕복 및 computed pre-wrap을 검증했다.
- 잘못된 표22종(엔티티8종 포함)422, stale409 선검사, 저장 UUID replay의 중복 쓰기 없음,
  실제 고객 문맥 저장403, own 레거시 표의 row/meta/revisions/projection hash 불변 통과.
  native write 뒤 독립 DB 연결의 정책403/토큰401 철회에서 전체 저장 롤백과 warmed
  revision 캐시 제거를 확인했다. 실제 OS IME 합격은 별도 #58 검수다.
- 최초123.697초 실행은 PASS. 공백 보존 추가 검증 중84.303초 실행은 테스트 local 변수의
  초기화 누락으로 실패했으며, 수정하고 최종 CSS 포함 빌드에서 위116.880초로 통과했다.
  각 실행의 users/posts/media/projections/options/S3Objects cleanup6종 모두0,
  uploads/S3Writes0. CP62 후→CP63 전, CP63 전후 census는 generated_at 외 동일.
  census는 ID/상태/매체 checksum/DDL의 부분 검증이며 전체 본문 백업은 아니다.
- WP WRITE_SCOPE=disabled, Next WRITE_ENABLED=0/WRITE_SCOPE=disabled로 복구했다.
  신규 글·발행/삭제/승인·복원·고객 쓰기·OS IME 최종 검수·orphan 재처리와 main/G4/G5
  전환은 후속이며 이번 표 checkpoint로 전체 이슈를 완료 표시하지 않는다.

## CP64 — 활동글 신규 초안 생성 (2026-10-10)

- #50/#53/#54/#57/#58, `feat/next-cms`. 활동 게시판 5개의 새 글 작성 화면에서 제목으로
  native 초안을 생성하고 기존 블로그 편집·사진·갤러리·표 경로로 이어진다. 한국어 안내,
  생성 중 spinner·중복 제출 방지, 실패 입력/동일 UUID 보존 및 화면 이동 후 늦은 응답 차단을 제공한다.
- 정확한 입력 resource/title/category/mutationId만 허용한다. 분류 일치, Unicode trim,
  제목 1~300 Unicode 문자/1200 UTF-8 bytes 및 제어문자·태그·shortcode 거절을 양쪽에서 검증한다.
  작성자·공개 UUID·초기 버전·빈 본문은 서버가 지정하며 응답 public UUID는 필수다.
- 서버 usermeta의 최대1시간 fixture grant와 온라인 세션·개인 view/create/edit를 확인한다.
  READ COMMITTED 사용자 행 잠금으로 같은 actor의 할당을 직렬화하고 잠금 뒤/COMMIT 직전
  세션·정책·grant를 재검사한다. 동일 mysqli 연결/엄격 SQL 오류 가드를 유지한다.
- native owner·원문 snapshot v2·최초 리비전/대표사진0·domain draft 프로젝션·origin 메타·
  내구성 생성 receipt·검색 후처리 marker를 원자적으로 기록하고 재검증한다. 실패 시 전부
  롤백하고 신규 객체/옵션 캐시를 비운다. 생성 receipt는 autoload=false이며 오래된 UUID를
  20건 제한으로 잊지 않는다. 같은 요청은 편집 후 현재 초안을 반환하며 다른 입력은409다.
- TDD RED→GREEN: 입력/권한/동시 재시도·실패 롤백·늦은 UI 응답·공개 UUID 누락과
  300 emoji 제목을 검증했다. 최초 stage63.183초는 bare ampersand의 KSES 제목 정규화로
  strict byte 검사503이었다. 해당 owner/자식 리비전의 알려진 평문 변환만 보정하고
  임의 훅 변형은 거절한다. 본문 필터는 유지하며 요청 종료 시 제목 필터를 제거한다.
- 최종 Node24.21.0 전체41파일730 tests, production build/TypeScript GREEN.
  pinned PHP8.2 제목22/생성입력45/생성34/bridge38 및 표53/사진31/갤러리20/저장42/
  저장입력42/library35/업로드입력166/업로드82/공통매체22/native125/조회30 회귀 GREEN.
  offline protocol2 tests GREEN, actual stage는 별도로 실행했다.
- 실제 stage 최종112.126초 PASS. 같은 UUID 동시2요청은 draft/receipt/초기 리비전 각1개,
  bare ampersand·따옴표·apostrophe·emoji 보존, 생성 후 기존 API 저장과 원래 생성 UUID
  재시도의 현재 제목/본문/버전/ID 반환·추가 쓰기 없음 및 native HTTP replay200을 확인했다.
- 잘못된 입력12종400·Origin403·미인증401·서버 grant 없는 계정403, view/create/edit 회수·
  grant 만료/불일치403·토큰/비활성401과 native insert 뒤 독립 DB 연결의 정책403/토큰401
  회수에서 전체 할당 롤백/warmed cache 제거를 확인했다. 375/1440 실제 browser 각각
  초안 생성→본문/표 저장→reload/reopen 통과. 최종 owned draft3/counter[2,2,2],
  canonical saves3/revisions9/생성 receipts3, uploads/S3Writes0이다.
- 최초 실패와 최종 실행 모두 users/posts/media/projections/options/S3Objects cleanup6종0.
  CP63 후→CP64 전 및 CP64 전후 census는 generated_at 외 동일. ID/상태/매체 checksum/
  DDL 부분 검증이며 전체 본문 백업은 아니다. WP WRITE_SCOPE=disabled와 Next
  WRITE_ENABLED=0/WRITE_SCOPE=disabled로 복구하고 ready 응답을 확인했다.
- 발행/비공개/예약/휴지통·복원·실제 고객 쓰기·OS IME 최종 검수·orphan 재처리 및
  main/G4/G5 전환은 후속이다. 이번 초안 checkpoint로 관련 전체 이슈를 완료 표시하지 않는다.

## CP65 — 활동글 게시·공개 수정·초안 전환 (2026-10-10)

- #50/#53/#54/#57/#58, `feat/next-cms`. 본인 fixture 초안의 게시, 공개 상태 본문 저장,
  명시적인 초안 전환을 기존 save 경로에 연결했다. 한국어 확인·취소·진행 spinner,
  공개된 글 보기, 현재 응답의 권한 갱신과 실패 시 제목/본문/dirty 상태 보존을 제공한다.
- 개인 view/edit와 온라인 세션 외에 게시/초안 전환은 명시적인 publish 정책을 확인한다.
  최대1시간의 run/resource/action 서버 lifecycle grant를 잠금 전·후와 COMMIT 직전에
  다시 검증한다. 공개 글 편집에는 별도 editPublished grant가 필요하며 다른 작성자의
  fixture나 고객 글, 비공개·예약·휴지통은 열지 않는다.
- draft publish는 서버에서 local/GMT 공개 시각을 한 번 정한다. 공개 save와 unpublish는
  마지막 공개 날짜를 유지한다. 공개 글의 draft intent는422이며 같은 publish UUID replay는
  추가 전환/리비전을 만들지 않는다. 과거 버전의 요청은409다.
- native 상태/날짜·본문/대표사진·리비전·프로젝션·버전·receipt를 원자적으로 저장한다.
  새 리비전에 부모 당시 상태/local/GMT 날짜를 기록하고 최초 lifecycle snapshot은 불변이다.
  UUID·slug·작성자·암호·분류·원본 URL/날짜·creation origin과 원문 snapshot을 비교한다.
  편집 가능한 공개 사진은 표시용 responsive HTML 대신 native 정본 바이트로 반환한다.
- TDD RED→GREEN: 발행 UI/권한/전환 규칙·동시 replay·공개 원문 편집과 최종 프로젝션
  불일치를 검증했다. 최초 stage67.586초는 native 초 단위 날짜와 SQL DATETIME(6)의
  `.000000` 표현 차이로503이었다. 같은 시각의 두 정확한 표현만 허용하며 다른 날짜와
  0이 아닌/부분 소수초·null을 거절하는 회귀를 추가했다.
- 최종 Node24.21.0 전체44파일781 tests, production build/TypeScript GREEN.
  pinned PHP8.2 lifecycle33/추가 lifecycle mutation25(기존42 포함67)/bridge46/저장입력43,
  제목22/생성입력45/생성34/표53/사진31/갤러리20/library35/업로드입력166/업로드82/
  공통매체22/native125/조회30 기존 회귀 및 lint GREEN. offline protocol2 tests GREEN.
- 실제 stage 최종182.309초 PASS. own 초안1/counter11/canonical saves10, 게시3/초안 전환3,
  리비전의 상태·날짜 메타를 검증했다. 같은 UUID 동시 게시2요청200은 한 번만 저장되며 공개 수정 시
  날짜·사진 정본·대표사진·original metadata·프로젝션이 유지됐다.
- 게시·초안 전환 각각 native write 후 별도 DB 연결의 정책403/토큰401/grant403 회수,
  총6건에서 전체 저장과 warmed cache 롤백을 확인했다. 다른 actor403, grant 부재/만료/
  action 거부, 개인 publish 거부, 미인증·stale409·암묵적 draft422도 검증했다.
- 실제375/1440 browser의 게시 취소/수락→공개 저장→초안 전환 취소/수락→재열기,
  오래된 표시 권한의403 이후 dirty 입력 보존·권한 복구 후 재시도와 composition 이벤트
  동안 게시 잠금이 통과했다. 실제 OS 키보드 IME 합격을 대신하지 않는다.
- 공개 페이지/목록/사진 GET·HEAD/검색은 게시 시 노출되고 초안 전환 후404·목록/검색
  제외다. 공개 철회 뒤 owner 비공개 사진은200이며 S3 원본/파생본은 보존된다.
  새 업로드1/객체5개만 사용하고 전체 전환 중 같은 객체 inventory를 유지했다.
- 최초 실패와 최종 실행 cleanup6종은 모두0이다. 진단 harness8.714초 실패에서는 같은
  날짜 assertion이 cleanup도 중단시켰고, 해당 테스트만 수정해 동일 owned run의 자료를
  정리하여6종0을 확인했다. 후속 비공개 진단22.737초도6종0이다. 최종 own 검색 색인/
  cron까지 정리했으며 raw SQL/본문/쿠키/토큰은 artifact에 저장하지 않았다.
- CP64 후→CP65 전 및 CP65 전후 census는 generated_at 외 동일. ID/상태/매체 checksum/
  DDL 부분 검증이며 전체 본문 백업은 아니다. WP WRITE_SCOPE=disabled와 Next
  WRITE_ENABLED=0/WRITE_SCOPE=disabled로 복구하고 ready 응답을 확인했다.
- 비공개·예약·휴지통·리비전 복원·실제 고객 쓰기·OS IME 최종 검수·orphan 재처리 및
  main/G4/G5 전환은 후속이다. 이번 checkpoint로 관련 전체 이슈를 완료 표시하지 않는다.

## CP66 — 수정 이력 미리보기·내용 복원 (2026-10-10)

- #50/#53/#54/#57/#58, `feat/next-cms`. 기존 최근20건 이력 목록에 선택/미리보기와
  한국어 복원 확인·취소·spinner를 연결했다. 현재 글/선택한 이력의 version을 확인하고,
  실패하면 편집 입력/dirty/미리보기를 보존하며 성공하면 서버 본문으로 편집기를 다시 연다.
- 서버 최대1시간 restore grant와 현재 owner/run의 view/edit를 확인한다. 공개 글은 별도
  editPublished grant도 필요하다. 두 번째 비공개 원문 검사 뒤 세션/권한/owner version을
  다시 확인하며 다른 작성자/부모·자동저장·중복/누락 메타·임의 원문은 복원 대상에서 제외한다.
- GET revision의 native 정본은 Next에서 inert preview로 정제한다. 과거 사진은 안내 문구로
  대체하고 img/src/href/미디어 identity를 제거한다. 과거 사진 bytes나 snapshot 메타를
  반환하지 않는다. 기존 권한의 제목/시간 metadata 목록은 호환되며 빠진 복원 권한은 false다.
- POST restore는 정확한 id/resource/version/revisionId/revisionVersion/mutationId만 받는다.
  owner와 선택한 revision 행을 잠그고 두 version을 확인한다. 서버가 선택한 제목/본문/
  대표사진을 적용하며 현재 공개 상태/local·GMT 날짜/요약/source identity와 원문 snapshot을
  유지한다. 새 전/후 리비전 및 restoreSource receipt를 같은 저장 트랜잭션에 기록한다.
- 제거된 본인 saved 사진·갤러리·표도 native 정본 바이트로 복원한다. 정렬한 attachment 행
  잠금 뒤 manifest/UUID/version/SHA/fence·부모/작성자/run/resource·정확한 saved 메타를
  검사한다. 과거 pending 만료 시각은 saved 복원을 막지 않으며 pending 승격이나 S3 쓰기는 없다.
- COMMIT 직전에 온라인 정책/토큰/동일 restore grant·선택한 이력 hash·원문 identity와
  모든 사진 proof를 다시 확인한다. 실패 시 본문/상태/대표사진/리비전/프로젝션/버전/receipt를
  롤백하고 owner·선택한 이력·새 리비전·검사한 사진 캐시를 비운다. 검색 예약은 COMMIT 뒤다.
- TDD RED→GREEN: 입력/리비전 모듈·미리보기/복원 UI·HTTP 경로 부재 및 saved 사진
  restore resolver 부재를 재현했다. 현재 상태 보존·UUID 재사용·이력 변조·private 두 번째
  scan 뒤 권한/토큰 회수와 실패/늦은 UI 응답·업로드 취소 후 네트워크 종료 잠금 회귀를 추가했다.
- 최종 Node24.21.0 전체50파일903 tests, production build/TypeScript GREEN.
  pinned PHP8.2 revisions43/추가restore15(기존67 포함82)/restore media15/추가body8
  (사진31 포함39), 기존 lifecycle33/bridge46/저장42/저장입력43/제목22/생성입력45/생성34/
  표53/갤러리20/library35/업로드입력166/업로드82/공통매체22/native125/조회30 및 lint GREEN.
  offline protocol2 tests GREEN, actual stage는 별도 opt-in으로 실행했다.
- 실제 stage181.208초 PASS. own created posts2/counters[12,1], canonical saves11 중
  restore4/native revisions24, 새 사진2/S3 객체10개를 검증했다. 같은 UUID 동시 restore2요청은
  한 번만 커밋했고 replay 추가 쓰기 없음, 과거 gallery2/표/대표사진 복원과 draft 이력을
  publish에 복원할 때 현재 공개 상태/날짜 보존 및 다시 연결된 사진 GET·HEAD가 통과했다.
- unknown/다른 부모404, autosave/메타 없는·보호 원문422, 이력 변조/stale409, fenced 사진422,
  restore grant 부재/만료/변조403·다른 actor403·미인증401을 확인했다. native write 뒤
  별도 DB 연결의 정책403/토큰401/restore grant403 회수3건에서 전체 롤백/cache 제거 통과.
- 실제375/1440 browser에서 미리보기에는 사진 요청이 없고 현재 본문/DB가 불변이며,
  닫기·복원 취소·composition 잠금·403 후 dirty 입력 보존·권한 복구 후 재시도와
  복원 성공/재열기가 통과했다. 실제 OS 키보드 IME 합격을 대신하지 않는다.
- users/posts/media/projections/options/S3Objects cleanup6종 모두0, own 검색 색인/cron 정리.
  CP65 후→CP66 전 및 CP66 전후 census는 generated_at 외 동일. ID/상태/매체 checksum/
  DDL 부분 검증이며 전체 본문 백업은 아니다. WP WRITE_SCOPE=disabled와 Next
  WRITE_ENABLED=0/WRITE_SCOPE=disabled로 복구하고 ready 응답을 확인했다.
- 비공개·예약·휴지통·실제 고객 쓰기·OS IME 최종 검수·orphan 재처리 및 main/G4/G5 전환은
  후속이다. 관련 전체 이슈는 이번 내용 복원 checkpoint로 완료 표시하지 않는다.


## CP67 — 휴지통·초안 되돌리기 (2026-10-10)

- #50/#53/#54/#57/#58, `feat/next-cms`. 활동 글에 한국어 휴지통 이동/되돌리기 확인·취소·
  처리중 표시를 연결했다. 되돌린 글은 항상 초안이다. 공개였던 글도 다시 게시해야 공개된다.
  휴지통 화면은 편집기·사진·수정 이력을 숨기며 실패 시 미저장 입력과 요청 UUID를 보존한다.
- 정확한 id/resource/version/mutationId만 받는 trash/untrash API와 별도 최대1시간 서버
  trash grant를 구현했다. 본인/run·view/edit/delete 및 native 운영자의 객체 권한을 검증한다.
  잠금 전/뒤/COMMIT 직전에 같은 grant와 온라인 정책/토큰을 다시 확인한다.
- 기존 동일 연결·READ COMMITTED 저장 트랜잭션과 owner 행 잠금으로 native 상태, domain
  archived/draft, 전·후 리비전·버전·receipt·검색 마커를 원자 기록한다. route action을
  request hash에 포함한다. 현재 결과의 같은 요청 replay는 추가 쓰기가 없고 다른 action의
  UUID 재사용/오래된 버전은409, 새 UUID로 같은 전환 반복은422다.
- 제목·본문·요약·대표사진·UUID·slug·작성자·source URL/날짜와 기존 원문 snapshot을
  보존한다. 이전 상태/local·GMT 날짜의 정확한 단일 trash 메타를 저장하고 버전 해시에
  포함하며 undo에서 검증 후 제거한다. 사진 관계와 S3 원본/파생본은 삭제·승격하지 않는다.
- pinned WP가 trash 업데이트 전에 slug를 __trashed로 바꾸는 동작을 확인했다. 잠긴 owner의
  native data filter로 기존 UUID slug를 유지하고 정확한 단일 desired slug 메타를 같은
  트랜잭션에서 정리한다. 다른 글의 slug 재배정도 scoped filter로 막는다. 기존 native
  trash 메타가 있는 글은 거절하며 purge 시각/댓글 메타와 영구 삭제 API는 만들지 않는다.
- native trash/untrash와 controlled trash의 영구 삭제를 막는다. read-only 검토에서
  쓰기 disabled일 때 native update guard가 등록되지 않는 우회를 발견하고, 마커 글의
  insert/update 차단을 항상 유지하도록 고쳤다. 일반 customer native writer는 영향 없다.
- trash detail의 본문은 빈 문자열·대표사진 null, edit/발행 false다. private media/library404,
  selected revision preview/restore403 및 공개 본문/목록/사진/검색 차단을 검증했다.
  undo 뒤 saved 사진은 비공개 조회 가능하고 public은 별도 게시 전까지 차단된다.
- TDD RED→GREEN: 새 native trash 모듈/공유 writer 경로 부재, BFF·HTTP 경로 및 UI 부재를
  재현했다. save/restore/upload/IME 잠금·double submit·late generation·dirty 실패 보존·
  same UUID 재시도·서버 응답 상태/identity 검사를 추가했다. UI 성공 시 서버 문서로 remount,
  로컬 사진 대기열/선택만 초기화하며 기존 저장 사진을 삭제하지 않는다.
- 최종 Node24.21.0 전체55파일1,021 tests, TypeScript와 production build GREEN.
  pinned PHP8.2 trash48/추가mutation20(기존67 포함87)/disabled native guard5(기존42 포함47),
  bridge52와 기존 revisions43/restore82/restore media15/restore body39/lifecycle33/제목22/
  생성입력45/생성34/표53/갤러리20/업로드입력166/업로드82/공통매체22/native125/조회30/
  library35/저장42/저장입력43 및 lint GREEN. offline fixture protocol2 GREEN.
- 실제 stage266.720초 PASS. 새 소유 글1/counter13, canonical writes12/native revisions25,
  trash4+untrash4를 확인했다. 같은 UUID 동시 trash2요청은 한 번만 커밋하며 replay 추가
  쓰기 없음. 게시 글 undo의 초안 상태·날짜 보존과 이후 명시적 게시가 통과했다.
- separate DB connection의 정책403/토큰401/grant403 회수 각각 trash/undo, 총6건에서
  전체 상태·본문·이력·메타/receipt 롤백 및 warmed cache 제거를 검증했다. grant 부재/만료/
  다른 resource/action·delete 거부403, 다른 actor403·미인증401, invalid400/stale409도 통과했다.
- 실제375/1440 browser에서 취소·composition 잠금·403 후 dirty 입력 보존/재시도·
  처리중 inert·휴지통 재열기/되돌리기·본문/사진 재열기·가로 overflow 없음이 통과했다.
  실제 OS 키보드 IME 합격을 대신하지 않는다. native enabled 및 owned CLI process disabled
  양쪽에서 직접 update/trash/untrash/delete 우회가 차단되고 native snapshot이 불변이었다.
- 신규 업로드1/S3 객체5개는 전환 중 같은 inventory를 유지했다. users/posts/media/
  projections/options/S3Objects cleanup6종 모두0, own 검색 색인/cron도 정리했다.
  CP66 후→CP67 전 및 CP67 전후 census는 generated_at 외 동일. ID/상태/매체 checksum/DDL
  부분 검증이며 전체 본문 백업은 아니다. WP scope=disabled와 Next write=0/scope=disabled로
  복구하고 ready 및 flags를 확인했다. SQL/본문/쿠키/토큰은 artifact에 저장하지 않았다.
- 비공개·예약·실제 고객 쓰기·OS IME 최종 검수·orphan/검색 후처리 재처리 및 main/G4/G5
  전환은 후속이다. checkpoint 완료로 관련 전체 이슈를 완료 표시하지 않는다.


## CP68 — 비공개·예약 게시 (2026-10-10)

- #50/#53/#54/#57/#58, `feat/next-cms`. 상태 전용 공개 관리 메뉴와 비공개→초안,
  초안→예약, 예약→초안 취소를 연결했다. 미저장 변경은 전환으로 저장되지 않음을 알리고
  실패/취소는 dirty 입력을 보존한다. 저장/복원/휴지통/사진 처리/IME 중 전환 잠금,
  한국어 확인·처리중 표시, 성공 remount와 최신 문서 재열기를 구현했다.
- 정확한 id/resource/version/intent/mutationId와 schedule 전용 canonical UTC scheduledAt만
  받는다. 활동5종 본인 fixture에 최대1시간 별도 visibility grant 및 view/edit/publish를
  검증한다. private/draft의 editPrivate, schedule의 editScheduled+runSchedule,
  cancel의 editScheduled, worker의 editScheduled+schedule 의존성을 별도로 확인한다.
- 상태만 변경하며 제목·본문·요약·대표사진·UUID·slug·작성자·source·원문 snapshot을 보존한다.
  private/draft/cancel은 날짜를 보존하고 schedule은 UTC→WP local 날짜를 서버에서 설정한다.
  private/future 일반 save는 현재 상태/날짜/plan을 유지하며 due future save는422로 막는다.
  선택한 이력 preview/restore와 trash는 계속 draft/publish 전용이며 이 상태에서 닫힌다.
- 예약 plan8필드와 상태/프로젝션/전후 리비전/버전/receipt를 동일 연결·READ COMMITTED·owner
  행 잠금 트랜잭션으로 기록한다. plan을 버전 해시에 포함하고 취소/발행 때 원자 제거한다.
  잠금 전/뒤/COMMIT 직전에 같은 grant·현재 계정·정책을 검사한다. browser의 같은 현재 결과
  receipt는 쓰기 없이 재전달하며 새 UUID 반복422/오래된 version·route·입력 변경409다.
- server job UUID와 exact grant SHA256로 due worker를 제한하고 현재 read/view/edit/publish,
  계정 비활성화/권한·grant 철회/만료를 재검사한다. 쿠키/세션 토큰을 plan에 저장하지 않으며
  로그아웃만으로 승인된 예약은 취소되지 않는다. scoped server session은 지정 owner/resource
  전용이고 REST 인증으로 인정하지 않는다. unknown/early/canceled/published job은 no-op.
  같은 pre-lock snapshot의 동시 worker receipt 경합409로 실제 발행 한 번만 성공한다.
- native future hook을 scoped writer 안에서 제거/복구하고 native 무조건 발행 callback은
  마커 글에서만 차단한다. custom exact id/job 이벤트는 COMMIT 뒤 등록/정리한다. 리뷰에서
  scheduler false/error 및 single-event 소비 후 실패의 재시도 누락을 찾아 고쳤다. durable
  plan을 live authority로 재검사해 누락 작업을 재등록하며 due 재시도는30초다. init 복구는
  count1행+최대100 plan을30초 슬롯의 페이지 순환으로 읽어 뒤쪽 ID의 누락도 검사한다.
- 사진/S3 삭제·승격은 없고 검색 enqueue는 COMMIT 뒤다. private/future 공개 본문·목록·
  검색·공개 사진은 qualification으로 차단되며 본인 승인 관리자 사진/library는 유지된다.
- TDD RED→GREEN: native module/shared writer, BFF input/source/HTTP, UI 부재를 재현했다.
  날짜/기한·의존 grant·dirty 실패·동일 UUID·처리 잠금·late generation·server 응답 검증,
  누락 cron 복구·소비 후 worker503 재시도·scoped actor 복구·동시 worker receipt를 추가했다.
- 최종 Node24.21.0 전체60파일1,168 tests, TypeScript·production build GREEN.
  pinned PHP8.2 visibility35/추가mutation40(기존67 포함107), 전체25 suite 및 lint GREEN.
  기존 trash48/mutation87/nativeguard47, revisions43/restore82/media15/body39/lifecycle33,
  제목22/생성입력45/생성34/표53/갤러리20/업로드입력166/업로드82/native125/library35/
  bridge52/저장42/저장입력43 회귀를 통과했다. offline fixture protocol2 GREEN.
- 첫 실기462.970초(진단 HOLD 포함)는 fixture가 cron timestamp를 최초 예약 시각으로만
  검사해 legitimate durable retry 이벤트를 거부하며 RED였다. exact own id/job/plan을 유지하고
  최초 시각 또는 due 이후 현재+31초 이내 retry만 허용하도록 fixture 검사를 고쳤다.
  원래 실행을 엄격히 inspect/cleanup하여 잔여6종0을 확인한 뒤 새 실행으로 재검증했다.
  initial-red-proof/recovery-proof/stage-proof artifact를 별도로 보존했다.
- 최종 stage 실기531.115초 PASS. canonical writes19/counter20/native revisions39,
  private/future 일반 저장과 상태 전환의 본문·사진·날짜·plan 보존, receipt replay/409,
  별도 DB connection 정책403/grant403/계정401 회수6건의 완전 롤백 및 cache 제거를 통과했다.
- 375/1440 browser에서 취소·dirty403 재시도·composition 잠금·busy/inert·재열기·사진 overflow를
  검증했다. 실제 OS 키보드 IME 합격을 대신하지 않는다. 공개 본문/목록/검색/사진 GET·HEAD/
  library 차단과 private/future 선택 이력·trash 차단을 확인했다.
- due worker의 정책/누락 grant/만료/runSchedule 제거/계정 비활성화5종 차단을 확인했다.
  쿠키 없이 세션 토큰 제거 후 동시 owned CLI worker2개 중 발행은 정확히1회(counter+1)였다.
  early/unknown/stale/canceled job no-op, native future cron0 및 native hook enabled/disabled
  우회 차단을 검증했다. 전환 중 업로드1/S3 객체5개의 inventory는 변하지 않았다.
- users/posts/media/projections/options/S3Objects cleanup6종 모두0, own 검색/cron도 정리했다.
  CP67 후=CP68 전=CP68 후 census가 generated_at 외 동일했다. ID/상태/매체 checksum/DDL
  부분 검증이며 전체 본문 백업은 아니다. WP scope=disabled, Next write=0/scope=disabled로
  복구하고 ready 및 runtime flags를 확인했다. SQL/본문/쿠키/토큰을 artifact에 저장하지 않았다.
- 실제 고객 쓰기·OS IME 최종 검수·orphan/검색 후처리 재처리 및 main/G4/G5 전환은 후속이다.
  checkpoint 완료로 관련 전체 이슈를 완료 표시하지 않는다.


## CP69 — 커밋된 검색 후처리 복구 (2026-10-10)

- #50/#53/#54/#62, `feat/next-cms`. 검색 작업 예약만으로 완료 마커를 지우던 경로를
  내구성 있는 버전별 복구 worker로 바꿨다. 생성/저장/복원/상태 전환의 성공 receipt는
  정본 COMMIT으로 결정하고 scheduler/Nori 장애가 그 성공을 취소하지 않는다.
- 검색 handoff는 정확한 `[postId,version]`만 사용한다. 오래된 비공개 snapshot의 직접
  legacy enqueue가 새 공개 색인을 지우는 경합을 리뷰에서 찾아 controlled writer에서
  직접 호출을 제거했다. 실제 index/delete readback까지 transactional marker를 유지한다.
- 같은 stage fixture gate, 명시적 단일 활동분류/run/publicUUID/마커, 현재 bridge 버전을
  확인한다. 고객 글·중복/변형 메타·stale 작업·disabled는 처리하지 않는다. HTTP 재처리
  route나 쿠키/사용자 권한 복제는 없다. worker는 정본 본문/상태/날짜/버전/이력을 수정하지 않는다.
- 공개 색인과 비공개 제거에 같은 native 잠금을 사용한다. 잠금 충돌/중간 상태 변경은
  완료로 인정하지 않는다. 두 public worker가 같은 digest를 읽고 분석했더라도 잠금 뒤
  이미 완료된 digest를 다시 DELETE하지 않는다. 일치 digest의 초기 빠른 경로도 잠금을 확인한다.
- 공개는 최신 공개 자격/현재 digest/pending 부재, 비공개는 digest/pending 부재 및 native
  doc/item 행0을 확인한다. exact id+BINARY key/value 조정 메타 CAS로만 마커를 삭제하고
  metadata cache를 비운다. native metadata API의 선행 ID 선택 후 교체 행 삭제 경합을 피한다.
  잠금 해제도 exact token/value CAS로 변경했다. 정본 WP post 직접 SQL 쓰기는 없다.
- 실패/소비된 이벤트는 같은 현재 버전일 때30초 retry, 누락 이벤트는 count1행+최대100 ID를
  30초 슬롯의 페이지 순환으로 복구한다. 다른 버전 마커·이벤트·worker 토큰은 지우지 않는다.
  전역 cursor/옵션/DDL/S3 쓰기는 없고 실제 복구는 요청/cron 실행에 의존한다.
- TDD RED→GREEN: CP68 원본 writer에 새 완료 마커 보존/COMMIT 뒤 handoff 테스트를 실행해
  생성/저장 RED를 확인했다. 공개/비공개 잠금·중복 DML·잠금 해제 CAS·SQL/네트워크 실패와
  새 버전 ACK 경합, 301개 owner의100개 제한 페이지 순환 테스트를 추가했다.
- 최종 PHP8.2 Next CMS26 suite GREEN: effects172/저장47/생성37, lifecycle mutation72/
  visibility mutation112/trash mutation92/restore87 및 기존 미디어·본문·권한 회귀.
  검색15 tests 및 추가 remover 누락2 assertions, PHP11파일 lint, fixture protocol2 GREEN.
  Node24.21.0 전체60파일1,168 tests 및 TypeScript GREEN. Linux 컨테이너에 host의 macOS
  node_modules를 연결한 첫 시도는 native binding 초기화에 실패해 별도 artifact로 보존하고,
  같은 고정 버전의 host Node에서 전체 검증했다. Next 소스/HTTP 계약 변경은 없다.
- 첫 stage73.785초 PASS 뒤 private missing-event repair를 추가한 새 실행61.717초 PASS.
  canonical writes7/counter7/native revisions13, 효과 완료6, writer 원격 분석0을 확인했다.
  실제 Nori/Relevanssi 공개 검색·digest와 비공개 doc/item 행0, scheduler 실패 후 커밋 성공,
  분석 실패 후+30초 retry, draft/private 누락 cron 복구, stale job·disabled·wrong fixture
  no-op, cookie 없는 actor0 worker와 같은 버전의 중복 worker 무변경을 검증했다.
- 비공개 상태에서 이전 공개 index 행/digest를 보존한 채 공개 query fresh fence로 숨기고,
  잠금 충돌 때 완료 표시 없이 그대로 보존한 뒤 제거했다. ACK SQL 직전 동일 연결의 query
  callback에서 새 native API 저장을 주입해 새 marker 보존을 확인했다. 실제 병렬 별도 DB
  연결 CAS 테스트라고 주장하지 않는다. S3 작업/새 업로드와 browser/OS IME 검수는 이 구간에 없다.
- users/posts/media/projections/options/S3Objects 잔여6종 모두0, own 검색 행/cron0.
  CP68 후=CP69 전=CP69 후 census가 generated_at 외 동일했다. ID/상태/매체 checksum/DDL
  부분 검증이며 전체 본문 백업은 아니다. WP/Next 런타임 쓰기는 계속 disabled였고 각 owned
  CLI process에만 fixture gate를 열었다. 종료 뒤 runtime flags 및 ready를 재확인했다.
  SQL/본문/쿠키/nonce는 메모리에만 두고 aggregate artifact만 보존했다.
- 고객 쓰기·독립된 검색 source adapter·고아 S3 재처리·OS IME·공개 Next 전환/G4/G5/main은
  후속이다. 기존 native search smoke의 cleanup 반환 계약은 갱신했으나 별도8글 실제 smoke를
  이번에 재실행한 것은 아니다. 관련 전체 이슈는 checkpoint만으로 완료 표시하지 않는다.


## CP70 — 정적 링크 카드 저장·복원 (2026-10-10)

- #47/#43/#44/#53, M10 `feat/next-cms`. 한국어 고정 도구에서 URL·제목을 입력해 출처
  도메인을 가진 정적 카드를 삽입한다. 유튜브 승인 URL은 검증한 영상 ID의 watch 주소로
  정규화한다. 선택한 카드 삭제·일반 링크 전환·저장 후 재편집을 연결했다.
- [링크 카드 계약](next-cms-link-cards.md)의 정확한 루트 wire atom/native 표시 블록만
  지원한다. 추가 속성·파서 복구·문단 내부 카드·모호한 entity·비정상 URL/제목을 거부하고,
  기존 임의 core/html과 미지원 레거시는 읽기 전용 보호를 유지한다. 최대100카드다.
  provider/영상 ID/출처는 URL에서 유도하며 메타 조회·썸네일·iframe·외부 HTTP/DNS는 없다.
- 서버의 버전 CAS/원자적 저장/원본 snapshot/managed revision/읽기 모델 계약을 재사용했다.
  일반 링크의 href-only 속성을 native KSES와 일치시키고 Tiptap 기본 target/rel이 재편집 때
  붙어 저장 불가가 되는 회귀를 RED→GREEN으로 수정했다. PHP/TS query/path 직렬화 및
  HTML4/HTML5 entity 해석의 차이를 교차 검사했다. 별도 최종 읽기 리뷰에 새 blocker가 없었다.
- 실제 stage 저장에서 GMT 작성일이 없는 draft의 wp_update_post가 local 작성일을 다시
  설정하는 문제를 발견했다. 명시한 날짜를 유지하는 edit_date=true를 추가하고 격리한 기존
  writer에 날짜 회귀 테스트를 실행해 RED를 확인했다. 잘못된 날짜의 기존 이력은 보호하며
  복원 가능한 날짜를 임의로 만들지 않는다. 정상 fixture의 최초 작성일만 CmsCreate와 맞췄다.
- TDD 본문·atom·UI·native bootstrap·일반 링크·중복 submit·재편집·URL 보안·날짜 회귀
  RED→GREEN. 최종 Node24.21.0 전체66파일1,346 tests, TypeScript 및 production build GREEN.
  pinned PHP8.2 전체29 suite GREEN(card102/href36/저장48/표53/사진31 등), PHP8파일 lint GREEN.
  build는 --load --provenance=false로 현재 Colima image store에 명시적으로 적재했다.
- 실제 stage protocol2+정상/zero-GMT2 =4 tests/18.661초 PASS. 정상 정본 쓰기4회에서 카드
  저장·일반 본문 변경·선택 managed 이력 복원·일반 링크 저장을 검증했다. 별도 zero-GMT
  쓰기1회는 날짜 보존/미지원 이력 보호를 검증했다. 잘못된 카드 URL422에서 글/리비전/읽기
  모델 무변경, native KSES 고정점, own HTTP 관찰0을 확인했다. 새 업로드/S3 작업은 없다.
- 375/1440 메모리 prototype 카드 browser3 tests/3.623초 PASS. 각2카드, 중복0, 저장/재열기
  3회, 일반 링크 전환1·삭제1, 외부 요청0·runtime/hydration오류0·화면 넘침0이었다.
  synthetic composition만 검증했으며 실제 OS IME나 고객 HTTP 쓰기 합격을 대신하지 않는다.
- 기존 sticky browser는 모바일406.42px/데스크톱187.67px로180px 기준 RED였다. 제목/분류와
  카드 form을 고정 영역 밖으로 옮기고 표 도구를 한 줄 가로 스크롤로 수정했다. 기준을 유지한
  재실행1 test/2.556초 PASS, 높이118.58/122.58px, overflow·오류0, 표 저장/재열기 보존이었다.
- 기존 CP63 exact own seed/cleanup을 재사용해 users/posts/media/projections/options/S3Objects
  잔여6종0, own cron도 정리했다. CP70 전/후 census는 generated_at 외 동일하다. ID/상태/
  매체 checksum/DDL의 부분 보존 검사이며 전체 본문 백업은 아니다. SQL/본문/쿠키/토큰은
  aggregate artifact에 저장하지 않았다. loopback preview만 교체했고 WP scope disabled,
  Next write0/scope disabled를 확인했다. 새 preview 최초 ready503 후 재확인 ready200이었다.
- #47은 In Progress다. 단독 URL 자동 붙여넣기·안전한 메타 조회·SSRF 방어·썸네일·재시도/
  cache·선택 재생은 후속이다. 고객 쓰기·독립 source adapter·G4/G5/main 전환은 후속이다.


## CP71 — 단독 URL 붙여넣기·본문/입력 서식 보존 (2026-10-10)

- #47/#43/#44, M10 `feat/next-cms`. CP70 정적 카드 계약에서 plain text HTTPS URL 하나를
  빈 루트 문단에 붙여 넣으면 카드로 만든다. 제목은 canonical URL 그대로이며 조회한 기사/
  영상 제목이 아니다. 새 외부 metadata API·썸네일·native/DB/S3 저장 계약은 없다.
- TextSelection의 빈 커서/루트 paragraph/편집 가능/현재 권한·동기적 busy/composition ref/
  EditorView composing·바깥 inert를 검사한다. 카드100개 및 제목300 UTF16자 경계를 지킨다.
  HTML·파일·여러 줄·혼합 텍스트·선택·채워진 문단·중첩/표/제목·미승인 URL은 기본 paste로
  넘기고 새로운 카드나 링크 속성을 만들지 않는다. 같은 event는 WeakSet으로 중복 삽입하지 않는다.
- 정확한 빈 문단 하나만 [card,기존 문단]으로 바꾸는 단일 transaction을 사용한다. 앞뒤 본문,
  가운데 정렬 등 문단 attrs와 입력 storedMarks, 다음 문단 커서·Undo/redo를 보존한다.
  저장 중 일반 입력을 잠그지 않고 붙인 원문·dirty 상태가 실패 뒤에도 남게 한다.
- 기존 Tiptap link paste rule이 사설 URL fallback에 자동 href를 붙여 native 저장 검증에 막히는
  실제 EditorView RED를 확인했다. linkOnPaste:false 및 shouldAutoLink:false로 literal plain text를
  유지했다. 기존 HTML 링크·수동 링크·카드→일반 링크는 유지한다. 기존 미지원 본문 보호도 유지한다.
- storedMarks 회귀 RED(빈 문단 bold/italic→null)를 발견해 다음 커서 설정 뒤 원래 marks를
  복구했다. TDD missing helper·fallback 자동 anchor·stored marks RED→GREEN. 소유 단위15+
  실제 BlogEditor6+독립 보존/보안79 =100 추가 tests, 최종 Node24.21.0 전체69파일1,446 tests,
  TypeScript 및 production build GREEN. 별도 읽기 리뷰와 임시 실제 에디터2 tests도 통과했다.
- 최초 CP70 빌드의 actual browser는 card0으로 기대한 RED였다. CP71 새 빌드 첫 반복에서
  Playwright fill('')가 기존 atom을 완전히 지우지 못한 test setup RED가 있었다. 실제 전체선택/
  Backspace로 초기화하고 카드0을 먼저 검사하도록 바꿨다. 제품 기준을 약화하지 않았다.
- 최종 375/1440 synthetic clipboard browser2 tests/2.826초 PASS. 각 URL2카드(YT/amp query),
  굵게 이어쓰기·prototype 저장/재열기1회, fallback6종·기존 본문·composition literal 보존,
  외부 요청0·오류0·overflow0을 확인했다. OS 클립보드/실제 한글 IME나 고객 HTTP 저장 검수가 아니다.
- 기존 정적 카드/전환/삭제/재편집 및 표/기존 레거시/sticky browser4 tests/5.362초 PASS.
  고객 정본·DB schema·S3를 변경하지 않았다. loopback preview만 CP71 빌드로 교체했고 ready200,
  WP scope disabled·Next write0/scope disabled를 확인했다. SQL/본문/쿠키/토큰 artifact는 없다.
- #47 In Progress 유지. 인증/CSRF/객체 권한이 있는 metadata 조회·실접속 pinning을 포함한
  DNS/IP/redirect/이미지 SSRF 방어·TTL cache/한도·썸네일·선택 재생이 후속이다.
  공개 Next·독립 source adapter·고객 쓰기 및 G4/G5/main 전환은 후속이다.

## CP72 — 인증된 링크 메타 조회·DNS/TLS pinning 기반 (2026-10-10)

- #47/#44/#50/#53, M10 `feat/next-cms`. [링크 메타 조회 계약](next-cms-link-metadata.md)의
  POST API, bounded head OG/title/description 파서, 실제 DNS/TLS transport 및 quota/cache를 추가했다.
  카드 UI 자동 적용·썸네일·oEmbed/플레이어는 후속이고 기존 wire/native 저장 계약은 그대로다.
- 쿠키/정확한 Origin/쓰기 gate, 조회 전/후 현재 사용자·객체 view/edit/compatibility/version을
  검사한다. strict 4문자열 JSON/중복 키/body 한도와 private 오류·405/HEAD 응답을 적용했다.
  캐시도 현재 권한을 재확인하며 취소/권한 변경/버전 충돌 뒤 메타를 내보내지 않는다.
- IPv4 A만 사용하고 전부 public인지 검사해 한 주소에 lookup을 고정한다. IANA special-purpose
  및 모든 IPv6를 거부한다. 실제 peer IP/443/TLS 인증을 검사하고 redirect 최대2회마다 재검증한다.
  총 transport5초/헤더16KiB/HTML512KiB/UTF8/identity 한도며 쿠키·proxy·연결 재사용이 없다.
- head 직접 자식의 OG 우선/키 부재 시 title-description fallback이다. 중복/모호/비정상/초과
  메타는 null이며 body/script/image/iframe은 사용하지 않는다. 제목300/설명500 UTF16자다.
- 프로세스별 분당 actor20/domain20/global60, redirect 도메인 한도, pending4/cache256/TTL10분을
  적용했다. cache key는 actor/resource/id/version/canonical URL SHA다. 취소된 waiter만 끝내고
  공유 작업은 유지하며 작업 완료 전 pending 슬롯을 해제하지 않는다. 실패는 캐시하지 않는다.
- missing-module RED→GREEN, 독립 transport의 public IP predicate 역전 RED→GREEN,
  waiter 취소 대기 RED→GREEN. 최종 Node24.21.0 전체75파일1,661 tests/18.00초 PASS,
  TypeScript 및 production Docker build PASS. 실제 example.com DNS/TLS opt-in1개 포함이다.
  mock source/transport 권한·공격 검사가 실제 고객 인증 fixture 성공을 의미하지 않는다.
- 새 loopback 빌드의 기존375/1440 붙여넣기/정적 카드/전환/삭제/재편집/표/sticky browser
  6 tests/8.440초 PASS. 메모리 prototype/synthetic clipboard 검사이며 OS IME 검수가 아니다.
- ready200/write false, actual GET/HEAD405/anonymous POST401 및 형식만 맞는 가짜 쿠키 POST
  WRITE_DISABLED503을 확인했다. harness의 헤더 case/WP gate 변수 이름을 수정해 재검증했다.
  WP scope disabled/Next write0 scope disabled 유지, own loopback preview만 교체했다.
  정본/DB schema/S3 쓰기·새 stage 인증 쓰기 fixture/census는 수행하지 않았다.
- #47 In Progress 유지. 조회/수동 재시도 UI·stale 응답/사용자 제목 보존·썸네일 transport/cache·
  선택 재생은 후속이다. 독립 source adapter·고객 쓰기·공개 Next 및 G4/G5/main 전환은 후속이다.

## CP73 — 에디터 링크 정보 조회·재시도·제목 보존 (2026-10-10)

- #47/#43/#44/#50/#53, M10 `feat/next-cms`. [메타 UI 계약](next-cms-link-metadata.md)에 따라
  현재 편집 가능한 WordPress 문서에 조회 callback을 연결했다. 단독 URL 붙여넣기는 원래 정적
  카드를 먼저 만든 뒤 자동 조회한다. form/선택 카드의 명시적 조회·재시도·spinner/live status와
  직접 제목 편집을 제공한다. 한 에디터에 활성 조회1개, 같은 대상 중복 요청은 시작하지 않는다.
- 빈 form 제목과 현재 paste provenance가 있는 URL 기본 제목만 자동으로 채운다. 조회 전/중
  직접 입력한 제목과 작성 의도가 불명확한 기존/재접속 제목은 유지한다. 조회 제목을 명시적으로
  적용하는 버튼은 정확한 원래 선택 node에만 작동한다. 원래 URL/출처를 유지하고 title만 기존
  wire/native에 저장한다. description/fetchedAt/provider 메타·썸네일은 저장 계약에 추가하지 않았다.
- PM transaction mapping+immutable node reference로 이동/주변 본문 입력을 추적하고 삭제·재생성·
  Undo/redo의 늦은 응답을 거부한다. source/document/version/권한/busy/IME/바깥 inert/unmount도
  확인한다. 자동 제목 transaction은 selection/storedMarks를 보존하고 별도 Undo 단계를 만들지 않는다.
- workspace 동기 owner ref/화면 generation/전후 권한·잠금을 검사한다. 같은 owner/version으로
  재열어도 과거 callback은 유효하지 않다. StrictMode setup/cleanup과 leave/unmount 취소를 검증했다.
  조회 실패는 입력/카드/저장을 잠그지 않는다. 저장을 시작하면 pending 조회 대기를 취소한다.
- client는 fixed same-origin POST/no-store/credentials same-origin/redirect error, exact4 input/
  exact7 result·중복 JSON 키·canonical URL/메타/시각·8KiB/fatal UTF8/20초와 취소 race를 검사한다.
  원시 서버 message는 버린다. prototype에는 callback을 연결하지 않아 조회 메뉴/요청이 없다.
- missing client/미구현 UI RED→GREEN, duplicate JSON 수용 및 같은 owner 재열기 callback RED→GREEN.
  직접 쓴 URL 제목과 기존 URL 제목 덮어쓰기, 선택 제목의 빈/IME 입력 손실, manual edit Undo→redo
  후 stale input/blur가 redo를 되돌리는 실제 RED를 수정했다. 새 UI27+client/workspace27+독립
  security103 =157 tests다. 독립 final 읽기 리뷰에 새 blocker가 없다.
- 기본 병렬 전체 실행2회는 서로 다른 기존 trash-workspace UI 대기1건씩 실패했다. 전용11 tests는
  통과했다. timeout/assertion/제품 기준을 바꾸지 않고 maxWorkers=4로 실행한 최종 Node24.21.0
  전체80파일1,818 tests/14.30초 PASS(실제 example.com DNS/TLS opt-in 포함), TypeScript/build PASS.
  기본 최대 병렬 설정에서의 안정성을 보장하는 결과는 아니다. 실패 로그와 최종 로그를 보존했다.
- 새 loopback production build의375/1440 metadata-optional/붙여넣기/카드/표/sticky browser
  8 tests/13.806초 PASS. prototype에서 lookup 메뉴 숨김/metadata 요청0/외부 요청0/오류0/
  overflow0·직접 카드 제목 편집과 원래 href 보존을 확인했다. 메모리/synthetic clipboard/IME
  검사이며 실제 authenticated metadata HTTP 성공·OS clipboard/IME 검수는 아니다.
- ready200/write false, 실제 GET/HEAD405/anonymous POST401/형식만 맞는 가짜 쿠키 POST
  WRITE_DISABLED503을 확인했다. own loopback preview만 교체하고 Next write0 scope disabled /
  WP scope disabled를 유지했다. 정본/DB schema/S3 변경·stage 인증 쓰기 fixture/census는 없다.
- #47 In Progress 유지. 설명/조회시각 등의 구조화 저장·썸네일 transport/cache·oEmbed/선택
  재생·실제 고객 검수는 후속이다. 독립 source adapter·공개 Next·고객 쓰기·G4/G5/main은 후속이다.
