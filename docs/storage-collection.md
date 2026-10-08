# 스토리지 인벤토리 + 수집 dry-run (WK158999-16)

작성 2026-10-09 · 담당 Devin c344. 소유: `src/Storage.php`, `src/SigV4.php`,
`src/Collector.php`, `tests/php/storage-inventory-integration.php`,
`tests/php/collector.php`, `tests/test_storage_inventory.py`, 본 문서.
physical apply는 root의 `GarbageCollector`(별도, DB row lock + plan hash +
S3 LastModified 7일 재확인) 소유 — 본 작업은 읽기 전용이다.

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p 'test_storage_inventory.py' -v
```

## 구현

- `SigV4::canonicalQuery(array)` — RFC3986(rawurlencode) 인코딩 + 인코딩된
  키/값 기준 정렬; `headers(...)`가 마지막 선택 인자 `array $query`를 받아
  canonical request의 query 줄에 넣는다. query 없는 호출은 기존과 바이트
  동일(공식 AWS 벡터 `storage-signature.php` 통과로 하위호환 확인).
- `Storage::inventory(kind, prefix='', limit=100, continuation=null)` —
  ListObjectsV2, 물리 버킷 + `weact-new/` 네임스페이스 + 호출 prefix 범위.
  `{items:[{key(네임스페이스 상대),last_modified,size,etag}],next_token,
  truncated}` 반환. limit은 strict 1..100, prefix/continuation 검증
  (traversal/절대경로/비ASCII 거절). 응답은 `parseListXml`이 처리:
  1MiB 크기 상한, `<!DOCTYPE`/`<!ENTITY` 거절(XXE 차단), LIBXML_NONET,
  반환 키가 요청 scope를 벗어나면 즉시 거절. root 요소는 정확히
  `ListBucketResult`, `IsTruncated`는 `true`/`false`만, `Size`는 정수,
  `LastModified`은 strict ISO UTC(`YYYY-MM-DDTHH:MM:SS[.ffffff]Z` +
  `strtotime` 검증), 중복 Key 거절, `truncated=true`인데
  `NextContinuationToken` 없거나 2048자 초과면 거절 — GC가 fail-closed로
  쓸 수 있는 형태만 통과한다.
- `Storage::deleteMatching(kind,key,etag)` — If-Match 조건부 삭제
  (AWS conditional-deletes). ETag는 quote/hex allowlist
  (`"?[0-9a-f]{32}(-N)?"?)만 허용, 서명 헤더로 서명, 412 →
  `DomainException('ETag mismatch')`. 기존 `delete`는 그대로 유지.
- `Collector::report(limit=100, maxPages=50)` — `Maintenance::orphanPlan`
  소비 + 세 kind를 kind 디렉터리 prefix로 bounded 페이지 스캔 +
  DB manifest(registered keys) 수집 → `evaluate()`로 조인.
  `evaluate(plan,registered,inventory,now)`는 순수 정적 함수:
  candidates(plan key 존재 + LastModified>7d) / skipped_recent(grace 내) /
  missing(plan만 존재) / unknowns(인벤토리에만 존재·미등록 — 별도 보고,
  절대 삭제 후보 아님). originals는 관찰만(`original_retention:preserved`).
  매니페스트 쿼리는 각각 `last_error` 즉시 검사. 페이지 한계에 걸린 kind는
  `incomplete_kinds` + `partial=true`로 표기해 전체 스캔과 혼동하지 않는다.

## TDD

- Red: 테스트 선작성 후 `FAILED (failures=2)` — canonicalQuery/
  parseListXml/evaluate 부재.
- Green: `Ran 2 tests — OK` (3.150s).
  - SigV4: query 정렬 무관 동일 서명, query 유무로 서명 변화, RFC3986
    인코딩(공백→%20, `/` `+` `=` 이스케이프), AWS 공식 벡터 재통과
  - parseListXml: 2객체/필드/ETag unquote/truncated/next_token 파싱,
    XXE·초과크기·scope 이탈·비XML 거절
  - stage: own-run prefix에 3객체 생성 → max-keys=2 페이지네이션
    disjoint+완전, 상대키, limit/prefix/kind 거절, finally 정확한 객체 삭제
    + 잔여0 검증
  - deleteMatching: 비hex/주입형/경로형 ETag 사전 거절, mismatched ETag →
    stage MinIO가 삭제 거절하고 객체 보존(If-Match 지원 확인), matching →
    삭제 성공
  - Collector: 순수 evaluate로 candidates/skipped_recent/missing/unknowns
    정확 분류; stage에서는 backdated asset+variant row + 실제 객체로
    orphanPlan→inventory 결합, 신선 객체는 grace 내 skip, 미등록 객체는
    unknowns 보고

## 제약·메모

- deleteMatching 대상은 항상 본인 run의 exact 객체; 전체 버킷/originals
  일괄 삭제 없음. stage MinIO의 If-Match 지원은 테스트로 확인했고,
  미지원 환경이라면 mismatch 삭제 성공을 진단으로 실패시키도록 테스트가
  잡는다(`DIAGNOSTIC: ...physical GC unsafe`).
- Collector는 evaluate 이외에 삭제 경로가 없다. physical apply/race/DB
  locking은 root GarbageCollector + plan-hash 별도 설계.
- 인벤토리 키는 `weact-new/` 네임스페이스 상대(`derivatives/x.webp`처럼
  kind 디렉터리 포함)로 반환되어 DB `object_key`와 직접 비교 가능.
- Collector/GarbageCollector는 root가 bootstrap에 등록했다. `weact media inventory`
  (limit1..100/max-pages1..50)는 읽기 전용이고 `collect --asset`는 기본 dry-run이다.
- root 추가 검수: numeric canonical key lexical ordering와 불가능한 날짜 RED→GREEN,
  균형 ETag/size overflow/반복 continuation 처리, cleanup 소유·외부참조·잔여 검사.
  집중2 GREEN(3.106s), frozen 전체151 GREEN(371.776s, skipped1).
