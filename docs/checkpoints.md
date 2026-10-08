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
