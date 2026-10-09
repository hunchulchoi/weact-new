# 합성 시험 이관 dry-run · CP23

## 실행

기존 관리자 ID를 지정해 현재 stage 연결을 사용한다. 입력 파일은
`/workspace/fixtures/migration/` 아래 JSON으로 제한한다.

```sh
docker compose --env-file .env --env-file .env.runtime run --rm -T --no-deps \
  wpcli --user=<administrator-id> weact migrate dry-run \
  --file=/workspace/fixtures/migration/trial-v1.json
```

실제 ID로 placeholder를 바꾼다. 관리자 역할은 `weact_admin` capability를 통해
확인한다. user 없는 CLI와 operator는 거절된다. 파일 URI/경로 탈출도 거절된다.
환경 파일 내용이나 확장된 Compose 설정은 로그에 저장하지 않는다.

## 결과

| 필드 | 의미 |
| --- | --- |
| manifest_sha256 | 읽은 JSON 원본 bytes의 SHA256; 공백 수정도 다른 manifest다 |
| counts | total/ready/needs_review/rejected 행 수 |
| items | 입력 index/source_key/public_id/state/issues 및 ready의 normalized projection |
| existing_batch | 같은 manifest로 등록된 batch UUID/state 또는 null |
| read_only | 항상 true |
| can_apply | 항상 false; 이번 체크포인트에 apply 명령은 없다 |

missing explicit mapped field는 needs_review, 잘못된 타입/값/중복은 rejected다.
source_key의 ASCII 앞뒤 공백은 DB UNIQUE의 PAD SPACE 충돌을 방지하기 위해
거절한다. weight_kg는 저장 소수점 3자리에서 양수로 유지되어야 한다.
content/page 및 사진이 있는 입력은 후속 지원 전까지 needs_review다.
이 출력은 실행 예약이나 전체 이관 승인 결과가 아니다.

## 확인한 범위

- agy offline 306 assertions: 입력 경계/상태/날짜/타입/중복/누락/공백 및 명시적 합성25행.
- root offline: admin/CLI/파일 경계/기존 source·target 충돌/비활성 종/DB 오류 정리/쓰기 0.
- 실제 stage: 같은 입력2회 결과 동일, domain16개 테이블 전체 row serialization SHA 동일.
  HTTP 요청을 차단하고 dry-run의 SELECT 외 SQL을 거절하는 테스트로 검증했다.
- stage 표본은 total25/ready0/needs_review25/rejected0이다. 기존 seed와 target UUID·slug가
  겹치므로 덮어쓰지 않는다. 입력 자체의 offline ready25와 stage 충돌 결과를 구분한다.
- 실제 WP-CLI: user 없는 실행 거절, 기존 관리자 실행 JSON 보고 성공.
- 통합170 tests OK(449.281s, 기존 fixture1 skip). 최종 stage 기준 데이터155개체/
  139asset/556variant/3content, cache/GC/user 합성 잔여0.
- 원본/파생물 파일 처리, apply·재시작·rollback·backup 복원은 아직 검수하지 않았다.
  후속 계약은 [이관 설계](migration-trial-design.md)에 기록했다.
