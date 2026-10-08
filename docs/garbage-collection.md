# 파생 이미지 정리 (Plane #16)

## 실행 계약

관리 CLI만 제공한다. 웹/API/자동 cron에서는 삭제를 호출하지 않는다.

```sh
wp weact media collect --asset=<exact asset UUID>
wp weact media collect --asset=<same UUID> --apply --plan-hash=<dry-run hash>
```

첫 명령은 dry-run이다. apply는 명시적 flag와 현재 계획 SHA256이 필요하다.
허용 대상은 **해당 UUID의 등록된 파생 WebP**뿐이다. 원본은 계속 보존한다.
알 수 없는 S3 객체와 staging은 이 apply에서 삭제하지 않는다.
외부 lifecycle/버킷 전체 정리/객체 version history 정리도 추가하지 않았다.
S3 버전 관리가 켜져 있다면 현재 객체가 숨겨진 뒤 이전 버전 저장 비용은 남을 수 있다.

## 보존과 경쟁 방지

DB asset·variant가7일 이상이고, 실제 S3 LastModified도7일 이상일 때만 후보가 된다.
공개/비공개 animal/content 참조, accepted 미연결 복구 업로드, queued/retry_wait/
running job은 모두 보호한다. 오래된 cache URL 대비 유예7일은 HTML 최대60초보다 길다.

UUID별 DB advisory lock으로 apply 중복을 막는다. transaction의 asset row lock 후
dry-run을 다시 수행해 참조·작업·S3 metadata/ETag와 계획 해시를 검증한다.
gallery 첨부와 worker claim도 같은 asset row lock을 획득한다. 새 writer는 반드시
Media 서비스의 현재 deleted_at 검사/asset lock 계약을 따라야 한다.

네트워크 삭제 전에 `processing_status=deleted/deleted_at` tombstone을 commit한다.
따라서 프로세스 중단/부분 삭제/timeout 때 첨부·재처리가 차단되고 남은 manifest를
새 dry-run으로 재시도한다. S3 삭제는 plan의 ETag를 서명한 `If-Match` 조건부 요청이다.
객체가 달라지면 실패하며 객체를 보존한다. 성공한 키의 manifest만 제거한다.
S3 성공 후 DB 저장 실패도 다음 plan에서 tombstone+object absence를 확인해 복구한다.
삭제 권한/조건부 요청이 지원되지 않는 저장소에는 무조건 삭제로 fallback하지 않는다.

CLI는 asset UUID/derivative key/상태/일반 오류 코드만 출력하고 실패시 nonzero다.
최근 apply 결과는 `weact_media_collection_last_run` WordPress option에 기록한다.
bucket URL/credential/서명/원본 본문/상세 exception은 출력하지 않는다.

## 검증 범위

`tests/php/garbage-collection-integration.php`는 매 실행 UUID/actor/slug/객체를 소유하고
finally에서 그 자료만 정리한다. 원본은 적용 중 계속 유지되며 테스트 teardown에서만
본인 합성 원본을 제거한다. 운영 fixture와 collection 원본 자료는 수정하지 않는다.

- 실제 stage S3의 신선한 객체: DB 날짜만 오래돼도 후보 제외.
- 주입한 논리 시계+실제 본인 객체:7일 경계·조건부 삭제·물리적 current key 제거.
- 실제7일이 지나도록 기다린 데이터 검증은 아니다. 생산 CLI의 시계는 override 불가.
- private gallery/content 참조·live job·accepted recovery 보호, stale hash 거절.
- DELETE timeout → tombstone/manifest 유지 → 새 plan의 bounded retry 성공.
- tombstone asset을 gallery에 첨부/worker 처리하려 하면 거절.
- 다른 DB 연결이 advisory lock을 가지고 있으면 apply가 거절되고 asset은 그대로다.
- 원본 bytes 보존, 성공 manifest0, 재실행 중복 작업0.

stage 삭제 검증은 자기 합성 객체만 포함한다. 미등록/staging 물리 정리와 원본 장기
보관·version history 정책은 후속 검수로 남아 #16을 아직 전체 완료로 표시하지 않는다.

조건부 삭제 근거: [AWS S3 공식 문서](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-deletes.html).
stage S3 호환 서버 지원은 별도 mismatch/matching 실제 테스트로 확인한다.

집중 GC2 GREEN(6.005s), frozen 전체 회귀151 GREEN(371.776s, skipped1).
