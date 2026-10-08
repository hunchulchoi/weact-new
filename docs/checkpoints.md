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
