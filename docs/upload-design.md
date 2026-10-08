# 파일 업로드 구조 v1

설계 대상: 운영자가 여러 사진을 올리면 검증·WebP 생성·순서 지정 후 공개한다.
DB의 media_assets/variants, upload_sessions, media_jobs, animal_media/content_media에 대응한다.
사용자 요청에 따라 DB·MinIO는 stage.devfor.link의 기존 프로젝트 자원을 사용한다.
stage에서는 같은 private 버킷 안의 `weact-new/` namespace로 staging/originals/derivatives를 나눈다.
이 문서는 최초 설계 계약이다. 현재 multipart proxy 업로드·동기 처리 호출·SigV4 adapter·
권한 gateway·관리자 UI 구현은 [사진 구현](media-implementation.md)과
[관리자 구현](admin-implementation.md)을 따른다. 자동 worker/GC와 운영 CDN은 후속이다.

## 흐름

```mermaid
sequenceDiagram
    participant A as 인증된 운영자
    participant API as CMS API
    participant S as 비공개 객체 저장소
    participant W as 이미지 worker
    participant V as 방문자/CDN
    A->>API: 업로드 세션 요청(이름·MIME·크기·재요청 키)
    API->>API: 권한·CSRF·할당량 확인, staging key 발급
    API-->>A: 짧은 만료 업로드 URL 또는 proxy 경로
    A->>S: staging 파일 전송
    A->>API: 완료 요청(session ID)
    API->>S: 고정된 객체 snapshot 읽기·실제 파일 검증
    API->>S: 비공개 immutable 원본 저장
    API->>API: asset+job 트랜잭션 저장
    API-->>A: 202 처리 중
    W->>S: decode·회전·메타 제거·WebP 생성
    W->>API: 파생 manifest 확정·ready
    A->>API: 갤러리 연결·정렬·공개 요청
    API->>API: 상태·권리·필수 파생 검수, 공개 revision 증가
    V->>API: 소유 개체/revision별 파생 이미지 요청
    API->>API: 현재 공개 권한 확인
    API->>S: 파생 조회(원본 제외)
    API-->>V: 공개 이미지·캐시 헤더
```

## 버킷·객체 key

버킷 이름은 환경 설정, DB에는 key만 저장한다. 세 버킷 모두 저장소 원점의 익명
조회/list/write를 거절한다. `derivatives`는 공개 가능한 파생을 보관하지만,
방문자 공개는 권한 gateway/CDN 경유로 제공한다. 단순 public bucket보다
숨김 후 직접 URL 접근을 통제하기 쉽다. CDN의 원점은 gateway이고 MinIO 원점을 공개하지 않는다.

| 위치 | key 예 | 정책 |
|---|---|---|
| staging | `staging/{upload_uuid}/input` | 인증 upload 전용, 5분 발급 후보, session 만료 15분, 24시간 후 정리 후보 |
| originals | `originals/{asset_uuid}/v{n}/source.{validated_ext}` | 비공개, 운영자도 API에서 권한 확인 후 제한 조회 |
| derivatives | `derivatives/{asset_uuid}/v{n}/{pipeline}/{variant}.webp` | 정제 파생, 원점은 private, 익명 공개는 현재 소유자 상태 검증 후 |

사용자 파일명은 key로 쓰지 않고 metadata로만 보관한다. 경로 traversal·URL injection을 피한다.
공개 URL은 `/media/{owner_kind}/{owner_uuid}/{publication_revision}/{asset_uuid}/v{n}/{variant}.webp`.
원본 key·실 서명 URL은 공개 API/HTML/로그에 노출하지 않는다.
서명 URL을 DB에 저장하거나 현재 주소를 영구 링크처럼 사용하지 않는다.

## API 계약 후보

| 요청 | 응답·검수 |
|---|---|
| POST /admin/uploads | session_id, expires_at, method, upload_url, required_headers. 인증·CSRF·크기·MIME·quota·Idempotency-Key |
| POST /admin/uploads/{id}/complete | 202+asset_id+pending, 같은 요청 반복은 같은 asset. 다른 행위자/만료/거절 세션 불가 |
| GET /admin/media/{id} | 처리 상태·파생 목록·구조화 오류. 접근 권한 확인 |
| PUT /admin/animals/{id}/gallery | asset_id/position/alt+expected_version. 소유 권한·ready 확인, 원자적 정렬 |
| POST /admin/animals/{id}/publish | 개체·권리·필수 파생·신청 경로 검수, revision/version 충돌은409 |
| GET /media/... | 현재 게시 상태/삭제/소유 연결/버전 검사. 비공개404, no-store; 원본 경로 없음 |

직접 PUT은 provider별 checksum/header 지원을 확인한다. presigned URL은 만료 전
재사용/덮어쓰기될 수 있으므로 완료 요청 때 HEAD만 검사하고 즉시 신뢰하지 않는다.
version_id 또는 If-Match로 객체 snapshot을 고정해 읽고, 서버에서 SHA-256/크기를
검증한 뒤 신규 immutable 원본 key로 저장한다. 승인이 끝난 원본에 staging 쓰기가 영향을 주면 안 된다.
서명 PUT 자체의 byte 상한이 보장되지 않으면 streaming proxy 제한을 사용한다.
서명 URL의 5분과 별개로 서비스는 만료 세션 complete를 거절한다.

## 파일 검증·파생

- 초기 후보: JPEG/PNG/WebP, 파일20MiB 이하, decode 후40MP 이하, 애니메이션 거절.
  SVG/GIF/HEIC/임의 문서 업로드와 영상 업로드는 확장 계약으로 분리한다.
  기존 영상은 외부 링크 조사 후 embed allowlist를 검토한다.
- 확장자/신고 MIME만 신뢰하지 않는다. magic bytes→실제 decode→픽셀/프레임 제한→
  회전 적용→EXIF/GPS 제거→재인코딩 순서. decode timeout/memory 제한도 둔다.
- card_320/card_640은 정사각 crop 후보(운영자 초점 조정 필요),
  detail_960/detail_1600은 비율 유지·원본보다 확대하지 않음.
  실제 width/height/bytes/hash를 manifest에 저장한다.
- 목록30~50KB는 화질검수 전 목표. 용량 맞추려고 무제한 품질을 낮추지 않는다.
  작은 원본이면 실제 치수로 srcset을 만들고 동일 파일 복제 대신 manifest 대응을 관리한다.
- 임의 원격 URL을 worker가 그대로 fetch하지 않는다. 이전 source adapter의 허용 host/
  scheme/redirect/IP/크기/timeout 검증을 별도로 구현하여 SSRF와 내부 주소 접근을 차단한다.

## 작업·공개·철회

원본은 수락 후 변경하지 않고 교체할 때 asset_version을 올린다.
작업 고유키 `(asset_id,asset_version,pipeline_version)`와 DB unique로 재시도 중복을 막는다.
worker는 lease 획득→임시 파생→해시 검증→immutable key 확정→variants upsert→ready.
버전이 바뀌었거나 연결이 해제된 오래된 작업은 공개 manifest를 갱신하지 않는다.
3회 재시도+backoff 후보, 최종 failed와 오류 코드/운영자 재시도 제공.
원본 hash는 조회 인덱스이고 전역 unique가 아니다. 서로 다른 권리/소유자 파일을
hash만 같다고 병합하지 않는다.

공개 revision과 캐시 철회 outbox는 후속 구현에서 도입할 별도 migration이다.
현재 DDL의 version은 변경 충돌 확인용이며 CDN manifest 구현을 대신하지 않는다.
같은 asset이 여러 글에 연결될 수 있으므로 전달 경로의 owner를 검증한다.
숨겨진 글을 공개 글의 asset URL로 조회하도록 alias를 만들지 않는다.

숨김/사망/삭제 때 DB 상태와 원점 접근을 먼저 차단하고 revision 폐기→CDN purge.
응답 TTL 최대60초/철회5초 목표는 후보로 두며 공개취소 요구를 합의하기 전 장기 immutable
캐시를 적용하지 않는다. CDN의 stale-if-error/stale-while-revalidate는 철회 자원에서 금지한다.
purge 실패는 재시도 작업과 감사 로그에 기록한다. 이미 내려받은 공개 사본은 회수할 수 없다.
원본/미리보기/로그인 응답은 no-store이며 공개 HTML도 권한 정책을 별도 적용한다.

## 정리·실제 검증 게이트

연결 안 된 staging/실패 파생은 보관 유예 후 정리. 참조/작업 lease/이전 batch를 확인하고
mark→재확인→delete 단계로 진행한다. DB 삭제를 S3 삭제와 한 트랜잭션으로 가정하지 않는다.
원본 보관/복원기간·최종 삭제 권한·백업도 클라이언트 합의 대상이다.

후속 TDD: MIME 위장/잘린 파일/초과 픽셀/EXIF, URL 재전송·snapshot race,
인증·행위자 변경·만료, worker 실패/중복/오래된 버전, 공개→숨김·사망·직접 URL·CDN purge 실패,
stage MinIO upload/get/delete/익명 거절을 자신의 합성 객체 범위에서 확인한다.
실제 S3/R2 CORS·서명·권한·CDN 검증은 계정 제공 후 별도 수행한다.

참고: [AWS S3 presigned upload](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html).
