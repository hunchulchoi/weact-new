# 이미지 작업 유지보수 · WK158999-16

## 작업 실행

root가 처리 lease와 작업 큐 실행기를 구현한다. 한 번에 최대 20건, queued/retry_wait
또는 lease가 만료된 running만 처리한다. 원본은 private로 보존하며 서버 내부 worker만
admin service 경로를 사용한다. 공개 API나 임의 actor 입력으로 worker 권한을 부여하지 않는다.
실패 로그에는 UUID·오류 코드·attempts만 남긴다. S3 서명·키·원본 바이트·예외 메시지는 제외한다.
3회 소진 후 failed, transport failure는 제한된 backoff, invalid_image는 즉시 failed이다.

## 정리 계획

정리는 먼저 DB manifest 기준 dry-run으로 구현한다. 모든 공개/비공개 animal_media와
content_media 참조, 미연결 accepted upload, 진행 중/대기 job을 보호한다.
7일 유예 이후 참조가 없는 파생 이미지와 만료 staging만 후보로 표시한다.
private 원본은 보관기간이 확정되지 않아 후보로 표시하지 않는다.
미등록 S3 객체의 inventory 대조와 실제 삭제는 이 단계의 완료로 주장하지 않는다.
서버/bucket 전체 목록·정책 변경이나 다른 namespace 삭제를 수행하지 않는다.

stage 테스트는 run-scoped 합성 개체/사진/사용자만 생성·정리한다.
DB/S3는 stage.devfor.link만 사용하고 worker 환경 재시작과 테스트를 동시에 실행하지 않는다.

## CLI와 스케줄

```sh
docker compose --env-file .env --env-file .env.runtime run --rm --no-deps wpcli weact media work --limit=5
docker compose --env-file .env --env-file .env.runtime run --rm --no-deps wpcli weact media status --limit=20
docker compose --env-file .env --env-file .env.runtime run --rm --no-deps wpcli weact media plan --limit=20
```

`--asset=<uuid>`는 한 개체 사진으로 범위를 좁힌다. plan은 dry-run만 제공한다.
`WEACT_WORKER_ENABLED=1` 배포 설정 시 init에서 60초 schedule을 하나 등록한다.
WP-Cron은 방문으로 실행되므로 무트래픽 환경은 서버 cron으로 CLI work를 호출한다.
stage 기본 0은 장애 주입/lease 검증의 결정성을 위해 유지한다.
Worker는 권리 확인·갤러리 연결·공개 상태를 바꾸지 않는다. status는 큐 상태별 건수와
최근 failed UUID/attempts/오류 코드만 제공한다. plugin 비활성화는 본 hook만 해제한다.

근거: [WordPress schedule](https://developer.wordpress.org/reference/functions/wp_schedule_event/),
[WP-CLI command registration](https://make.wordpress.org/cli/handbook/references/internal-api/wp-cli-add-command/).

## TDD 증거

서비스 부재 RED, status 부재 RED를 각각 실제 확인 후 stage 통합 GREEN.
GET/부분 PUT timeout, backoff, lease 재개/소진, 4variant idempotency, private
animal/content 참조, 복구 업로드, 원본/파생 dry-run 미삭제 및 schedule 중복을 검증한다.
새 테스트는 본인 합성 row/object만 finally에서 정리한다. 계획은 DB manifest 한정이며
S3 inventory에 없는 객체를 실제로 존재한다고 주장하지 않는다.
