# Next CMS 개체 사진 읽기 — CP83

개체관리 상세에서 기존 `animal_media`에 연결된 사진을 불러오고 확대한다.
공개 입양 화면 및 WordPress 글의 첨부 사진과 구분하며 도메인 UUID/version을 유지한다.

## 조회 계약

- `GET /api/cms/animals/{id}/photos?version=N`: `{id, version, items}`.
- `GET /api/cms/animals/{id}/photos/{assetId}?version=N&assetVersion=M&variant=V&sha=HEX`: 검증을 마친 WebP 바이트.
- 정확한 query만 허용하며 GET 외 메서드는405다. native 바이트 경로는 `asset_version`을 사용한다.
- 최대40개, 연결 순서, 고유 UUID의 `{assetId, assetVersion, alt, processingStatus, rightsStatus, variants}`만 반환한다.
- ready는 정확히 `card_320`, `detail_960`의 `{sha, width, height, byteSize}`를 제공한다. SHA는 원본이 아닌 해당 파생본의 해시다.
- 비준비 상태는 variants:null이며 사진 요청 대신 한국어 상태 안내를 표시한다. ready manifest 누락·손상은503이다.

card는 정사각형이며 한 변320 이하다. 기존 처리기의 detail 제한은 너비960 이하이며
세로 사진의 높이는960을 넘을 수 있다. 읽기 상한은 높이16,384, 면적4천만 픽셀,
12 bytes–20 MiB다. alt는 null 또는500 Unicode 문자/2,000 UTF-8 bytes 이하이며
LF/TAB/CR을 보존한 텍스트다. 내부 ID, 저장소 key, 원본 URL/파일명, 업로더와 권리 증빙은 노출하지 않는다.

## 현재 권한과 바이트 검증

현재 native 로그인 세션과 `weact_manage`, operator/admin 정책을 사용한다. CMS 글 view와
독립적이며 관리 권한으로 권리 검토 중·거절 사진도 읽을 수 있다. 미연결 업로드는 읽지 않는다.
Repository는 prepared SELECT와 최대81행 조회로 제한 초과를 감지한다. 공개 필터나 업로드 수용 분기는 사용하지 않는다.

native는 조회 전·SQL 후 현재 세션/비활성화/역할/caps 및 개체 정책/version을 재확인한다.
바이트 조회는 S3 GET 직전에도 개체를 확인하고, GET 후 연결/자산/파생 manifest의 전체
raw 행과 현재 개체를 다시 조회한다. 도중에 삭제·연결 해제·버전·권한·manifest가 바뀌면
바이트를 반환하지 않는다. 실제 길이/SHA/RIFF 길이와 WebP 치수도 검사한다.

BFF는 고정 원천에 서버 전용 쿠키/nonce를 전달한다. metadata512KiB, 바이트20MiB,
각 원천 요청5초, 엄격한 UTF-8/중복 JSON key/DTO를 적용한다. 바이트는 완료 전 노출하지
않고 SHA, RIFF chunk 구조, 단일 프레임, 실제 치수를 검사한 뒤 native metadata를 다시
조회한다. 같은 개체·자산 버전/SHA/치수/크기가 유지되어야 브라우저에 반환한다.
모든 응답에 private/no-store, Vary:Cookie, nosniff를 적용하며 ETag를 제공하지 않는다.

401/403은 이전 목록·상세·사진을 지운다.409는 같은 상세의 재시도를 중지하고 목록에서
다시 열도록 안내한다. 미연결/비준비 사진404, 연결된 ready 사진의 자산 버전/SHA 충돌409,
무결성·저장소·조회 실패503이다. 원천 오류 본문과 인증 값은 노출하지 않는다.

## 화면과 제한

명시적인 사진 불러오기, 로딩과 재시도, 모바일2열/데스크톱4열, 확대 대화상자를 제공한다.
썸네일은 동시에2개까지 읽고 확대에는 detail을 사용한다. 같은 출처 인증 API만 호출하며
검증한 바이트로 blob URL을 만든다. 늦은 응답을 무시하고 상세 변경·권한 오류·닫기·해제 시
관련 요청/URL을 정리한다. 확대를 닫으면 원래 버튼으로 포커스를 돌린다.

S3 client의 기존 native timeout/retry는 BFF5초보다 길다. BFF가503을 반환한 후에도 native
GET이 잠시 진행될 수 있다. 원본 업로드·변환·권리 수정·개체 편집·DDL·writer 전환은 이 단계에 없다.
기존 native `Media::previewServe` 경로를 새 bridge의 검증 완료 경로로 간주하지 않는다.

## 검증

메서드·route·UI 부재, 초기 자산 충돌404와 native HEAD 출력 경로를 RED로 확인했다.
순수 PHP base64/photo84/HEAD82,Repository 사진72 assertions가 통과했다. 전체 Next는
2,639 PASS + network opt-in1 SKIP /116 files, TypeScript와 production image 빌드가 통과했다.
최종 offline95 tests /3.612초 PASS다.

실제 stage **8 tests /53.732초 PASS**(protocol7+live scenario1)다. 소유한 새 native 계정1개와
세션3개로 고객 사진을 읽기만 했다. ready 사진6개, metadata4회, 바이너리16회(직접 두 variant
각1회,375/1440 각각6개 썸네일+1개 확대)를 검증했다. 두 화면에서 자연 치수,2/4열,
가로 넘침 없음, 확대 닫기 후 포커스 복원을 확인했다. 비준비 사진은 실제 선택 개체에0개였으며
placeholder 상태별 동작은 단위 테스트 증거다. 실제 stage의 거절16건과 CMS view403/사진200,
비활성 계정401 및 조회 동안 native 세션/정책 snapshot 보존을 확인했다.

브라우저의 실제 API GET을 route.fetch로 전달해 DTO/bytes/헤더를 확인하고 동일 응답을 그대로
fulfill했다. receipt는 fulfill 전에 기록하고 응답은 dispose한다. 합성 자료나 미중계 CDP body
검증으로 취급하지 않는다. 조회 도중 권한/관계 변경 주입은 순수 테스트이며 실제 고객 행을 변경하지 않았다.

animals/animal_media/media_assets/media_variants/animal_state_events 전체 행의 SELECT/hash는
검증 전후 동일하다. domain/customer 쓰기0, 별도16개 custom table의 부분 census도 동일하다.
이 census는 전체 WP 본문/메타/사진 bytes 백업이 아니다. fixture 계정·글·미디어·projection·
options·S3 잔여는 모두0이다. 소유 임시 컨테이너3/네트워크1을 제거한 뒤 CP83 닫힌 preview를
복구하고 ready200/writesEnabled=false 및 WP/Next disabled gate, 익명/잘못된 method6건을 확인했다.

증거: `artifacts/next-cms-cp83-{node-all.log,typescript.log,production-build.log,offline-final.log}`,
`next-cms-cp83-native-photos-{red,green}.log`, `next-cms-cp83-prestorage-owner-red.log`,
`next-cms-cp83-repository-photo-{red,green}.log`, 사진 source/UI/충돌/HEAD RED–GREEN 로그,
`next-cms-cp83-photos-http-protocol-{red,green}.log`,
`next-cms-cp83-animal-photos-http-{stage.log,proof.json}`,
`next-cms-cp83-{census-comparison.json,http-stack-cleanup.json,runtime-closed.json}`.
Plane 기록과 issue 정리는 Devin에게 위임하며 broad issue를 이번 읽기 완료만으로 Done 처리하지 않는다.

## 다음 범위

[이름 수정 계획](next-cms-animal-name-plan.md)과 [CP84 SQL 실패 보완](next-cms-repository-query-failures.md)에 이어
개체 편집은 별도 UUID 소유 fixture에서 atomic write·버전·재시도 receipt·온라인 권한 회수를
먼저 검증해야 한다. 기존 Repository beforeCommit만으로 UUID replay를 구현할 수 없으며,
현재 고객 쓰기는 disabled다. 홈·후원 관리, 로그인/복구/패스키·위임, 고객 corpus 전수 및
단일 writer/G4/G5 전환은 후속 범위다.
