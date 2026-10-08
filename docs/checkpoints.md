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
