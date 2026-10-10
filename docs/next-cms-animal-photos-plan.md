# Next 개체관리 사진 읽기 계획 (CP83)

CP83 구현 기록은 [개체 사진 읽기](next-cms-animal-photos.md)를 따른다. 아래는 설계 시점의 계획이다.

현재 CP81 개체 조회와 CP82 상태 이력의 동물 관리 권한을 그대로 사용한다. 첫 사진 단계는 연결된 사진의 조회와 비공개 파생본 읽기만 제공한다.

## 식별자와 DTO

- `id`는 `weact_animals.public_id`의 개체 UUID, `version`은 개체의 현재 정수 버전이다.
- `assetId`는 `weact_media_assets.public_id`의 사진 자산 UUID, `assetVersion`은 그 사진의 버전이다. CMS의 `wp:N`, WordPress 첨부파일 숫자 ID와 혼용하지 않는다.
- UUID는 소문자 정규 형식, 버전은 양의 JS safe integer로 검증한다.
- 목록은 개체 UUID와 요청 버전에 결합한 `{id, version, items}`이며 `items`는 연결 순서대로 최대 40개, 자산 UUID 중복 없이 반환한다. 초과 자료를 임의로 잘라내지 않는다.
- 사진 항목의 제안 필드는 `{assetId, assetVersion, alt, processingStatus, rightsStatus, variants}`이다. 최종 구현 전에 공유 계약을 확정한다.
- `alt`는 null 또는 원문 문자열이며 최대 500 Unicode 문자 / 2,000 UTF-8 bytes다. 유효한 Unicode와 기존 도메인의 제어 문자 정책을 적용하고 LF/TAB/CR과 문자 그대로의 HTML 표기를 보존한다. 텍스트로만 렌더링한다.
- 처리 상태는 `pending`, `processing`, `ready`, `failed`, `quarantined`, `deleted` 여섯 가지다. 권리 상태는 `pending`, `authorized`, `self_created`, `rejected` 네 가지다.
- `ready` 사진은 정확히 `card_320`, `detail_960` 두 파생본의 제한된 manifest를 제공한다. 각 항목은 `{sha, width, height, byteSize}`이며 MIME은 WebP로 고정한다. 해시는 **해당 파생본의 SHA-256**으로, 원본의 `original_sha256`과 다르다. 크기·치수는 양의 정수와 기존 처리기 한계 안에서 검증한다.
- 비준비 상태는 `variants: null`이다. 상태 안내만 표시하며 이미지 요청을 만들지 않는다. `ready`인데 필수 파생본이 없거나 손상된 경우 성공 자료를 추정하지 않고 503을 반환한다.
- SQL 내부 ID, 저장소 key/bucket, 원본 URL/파일명, 업로더/actor, 권리 증빙, 미연결 업로드는 DTO에 포함하지 않는다. 이미지 URL은 검증된 식별자로 **같은 출처의 BFF 경로만** 생성하며 외부/네이티브 URL을 클라이언트로 전달하지 않는다.

## 읽기 경로

| 용도 | Next BFF | 네이티브 |
| --- | --- | --- |
| 목록 | `GET /api/cms/animals/{id}/photos?version=N` | `GET /wp-json/weact/v1/next-cms/animals/{id}/photos?version=N` |
| 파생본 | `GET /api/cms/animals/{id}/photos/{assetId}?version=N&assetVersion=M&sha=HEX&variant=card_320` | 동일한 `next-cms` 경로, `asset_version=M`으로 매핑 |

바이너리 경로의 `variant`는 `card_320` 또는 `detail_960`만 허용한다. 필드의 누락·중복·추가·배열·숫자 비정규 표기와 잘못된 UUID/SHA를 거부한다. 호출자가 원본 URL, 저장소 key, actor 또는 권한을 지정할 수 없다.

인증은 기존 `weact_animal_session`과 선택된 WordPress 로그인 쿠키, 서버 전용 REST nonce를 사용한다. CMS 글별 권한과 분리된 현재 `weact_manage` 및 `operator/admin` 정책을 유지한다. 모든 성공·실패는 `private, no-store`, `Vary: Cookie`, `nosniff`를 적용한다. GET 외 메서드는 405로 거부한다. HEAD를 별도 제공할 경우 GET과 동일한 인증·관계·무결성 검사를 거친다.

## 네이티브 검사와 읽은 뒤 재검사

1. 현재 세션·계정 비활성화·동물 관리 권한을 확인하고 actor/역할/caps를 기록한다.
2. 현재 개체를 읽어 도메인 읽기 정책과 요청 개체 버전을 확인한다. 삭제 자료와 운영자에게 제한된 사망 개체는 노출하지 않는다.
3. `animal_media`의 **실제 연결만** 조회한다. 기존 `previewServe`의 미연결 `upload_sessions` 허용 분기는 새 경로에서 사용하지 않는다.
4. 파생본은 현재 자산 버전, 비삭제·ready 자산, 허용 variant, 정확한 derivative 경로, 파생 SHA/byte size로 고정한다. 비공개 관리 사진은 권리 검토 중/거절 상태도 기존 관리 정책에 따라 읽을 수 있으며 공개 갤러리 권리 조건을 적용하지 않는다.
5. S3 GET 뒤 WebP 식별 바이트, 12 bytes 이상/20 MiB 이하, 실제 SHA와 길이를 검증한다.
6. 응답 직전에 세션/계정/actor/역할/caps를 갱신하고 개체 정책·버전, 실제 연결, 현재 자산 버전/처리 상태, 동일 파생본 key/SHA/크기 정보를 다시 조회한다. 읽는 도중 삭제·연결 해제·버전 변경·권한 취소가 발생하면 바이트를 내보내지 않는다. 목록도 조회 뒤 권한·개체 버전과 조회 관계를 재검사한다.

기존 `Media::manageGallery`는 증빙/네이티브 URL을 포함하고 파생 SHA·조회 후 fence가 없어 그대로 전달하지 않는다. `Media::previewServe`는 S3 읽기 뒤 fence가 없고 미연결 업로드도 허용한다. 기존 도메인 관리 화면을 바꾸기보다 새 읽기 전용 bridge/service가 필요한 제한된 조회와 검사를 수행한다.

`ImageCache`는 인증된 요청과 nonce 요청을 캐시 대상에서 제외한다. 첫 비공개 사진 단계도 직접 S3 읽기를 유지하고 Next 이미지 최적화·공개 CDN·파일 캐시·공개 미디어 URL을 경유하지 않는다. DDL, 업로드, 변환 작업, 사진/권리 편집은 추가하지 않는다.

## BFF 검사와 오류

고정된 설정 원본만 호출한다. 바이너리는 스트리밍으로 조기 노출하지 않고 5초 제한, 최대 20 MiB, 엄격한 MIME/길이/WebP 식별 바이트/실제 SHA 검사를 마친다. 네이티브 바이트를 받은 뒤에도 현재 권한으로 목록을 다시 읽고 같은 개체 버전·자산 버전·variant SHA가 존재하는지 확인한 후 브라우저로 반환한다. 이 재조회는 네트워크 수신 중 발생한 권한 취소·연결 해제도 거부한다.

- 400 `INVALID_REQUEST`: 잘못된 경로/식별자/쿼리
- 401 `AUTH_REQUIRED`: 세션 없음·만료·취소·비활성 계정
- 403 `FORBIDDEN`: 현재 관리 권한이 없음/취소됨
- 404 `NOT_FOUND`: 읽을 수 없는 개체·연결되지 않은 자산·삭제/비준비 파생본
- 409 `CONFLICT`: 요청 개체 버전 또는 읽는 도중 버전/관계가 달라짐
- 503 `SOURCE_UNAVAILABLE`: 조회 오류·잘못된 DTO/manifest·저장소 실패·무결성/시간 제한 실패

외부 응답 본문, SQL, 저장소 경로와 인증 값은 오류 메시지에 포함하지 않는다. 이전 개체의 사진 또는 공개 이미지로 대체하지 않는다.

## TDD 및 증거 계획

1. 네이티브 순수 테스트: exact DTO, 최대 40/중복/정렬, 6+4 상태, alt null/500 astral 문자/LF/TAB/CR, 원본 SHA와 다른 파생 SHA, ready 필수 manifest, SQL 실패.
2. 권한/관계 테스트: 익명·권한 없는 계정·비활성 계정, 관리자/운영자 및 사망·삭제 개체, 다른 개체 사진과 미연결 업로드 거부, 요청 버전 충돌. 공개/비공개·권리 검토 상태가 관리 권한과 독립적으로 처리되는지 확인한다.
3. S3 읽기 hook에서 세션 취소·계정 비활성·caps 변경·개체 변경·연결 해제·자산 버전/상태/SHA 변경을 주입한다. 성공 바이트가 나오지 않음을 확인한다. metadata/byte 읽기마다 DB/S3/canonical mutation이 없음을 확인한다.
4. Node DTO/HTTP/바이너리 테스트: 쿼리 중복/추가/과대 safe integer/UUID/SHA/variant 거부, 서버 전용 쿠키/nonce, 고정 출처, 401/403/404/409의 안전한 전달, 잘못된 MIME/UTF-8/JSON/manifest, 실제 byte SHA/길이와 5초 stall·비정상 cancel·20 MiB 초과 거부.
5. Node 수신 완료 뒤 마지막 네이티브 재조회에서 revoke/연결 해제/버전 변경을 주입해 이미지 응답이 차단되는지 확인한다. 비준비 placeholder가 이미지 요청을 하지 않고 권한 거부 시 이전 사진/개체 자료가 사라지는지 UI 테스트한다.
6. 실제 검증은 별도 승인된 소유 fixture와 직렬 실행으로 한다. 현재 customer 자료/권한 설정/업로드를 변경하지 않고 실제 DB·S3 GET 및 처리 결과만 구분해서 보고한다. 기존 CMS 첨부파일 테스트를 동물 사진 통합 증거로 사용하지 않는다.

관련 기존 증거: `tests/php/media-integration.php`, `tests/php/permissions-integration.php`, `tests/php/image-cache-policy.php`, `tests/test_image_cache_http.py`, Next `media-source` 테스트. 새 도메인 사진 전용 테스트는 각 CP83 계약과 조회 후 fence를 별도로 증명한다.
