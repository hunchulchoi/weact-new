# WEACT 신규 사이트 설계

현재 체크포인트는 **DB·파일 업로드 구조 설계 및 공개 자료 조사 계약**이다.
운영 DB 변경, 업로드 API, CMS 화면, 실제 이전 구현은 아직 없다.

- [DB 설계·상태 정책](docs/database-design.md)
- [후보 MariaDB DDL](db/schema.sql)
- [파일 업로드 설계](docs/upload-design.md)
- [agy 수집 지침](docs/agy-collection-task.md)
- [수집 계약](contracts/collection.schema.json)
- [체크포인트](docs/checkpoints.md)

## 검증

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-test.txt
.venv/bin/python -m unittest discover -s tests -v
```

스키마 테스트는 Docker에 포트를 노출하지 않는 임시 MariaDB 컨테이너를 만들고
테스트 종료 후 삭제한다. 이미지 digest를 고정했다. 기존 `.env`는 읽지 않는다.
`db/schema.sql`은 빈 테스트 DB 전용 후보 DDL이며 운영 마이그레이션이 아니다.

```sh
.venv/bin/python scripts/validate_collection.py collection/records.jsonl
```

실제 수집물은 관찰 자료이다. 합성 fixture와 구분하고,
이미지 바이너리/원문 전체의 복제·서비스 반영은 권리와 이전 권한 확인 후 진행한다.

