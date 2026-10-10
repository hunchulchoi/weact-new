# CP267 — 충돌 복구 뒤 현재 버전 업로드 사진 선택

## 실제 제품 동작

CP262의 명시 충돌 복구는 최신 canonical body/featured에 없는 사진을 보존하면서 저장을 막는다. 이전 업로드 token을 새 버전의 권한으로 사용할 수 없지만, 새 버전에서 실제 업로드를 완료한 사진까지 같은 제한을 받는 사용자 경로가 남아 있었다. 이 변경은 **현재 버전에서 검증 완료된 업로드 응답**에 한해 개별 사진·대표 사진·갤러리를 선택하고 저장 준비 상태로 만드는 연결을 추가한다. 기존 사진·caption·ALT·순서·표·제목·본문·큐·sourceTokens는 이 과정에서 삭제하거나 재작성하지 않는다.

## callback과 로컬 eligibility

`CmsMediaSelectionReceipt`는 기존 `CmsMediaUploadQuery`와 `CmsMediaUploadResult`의 쌍 `{query,result}`다. query는 resource/id/version/mutationId, result는 resource/id/mutationId/expiresAt/pending/asset만 포함한다. 문서 버전 `query.version`과 이미지 `asset.image.version`은 서로 다른 값이다. 새 서버 DTO/nonce/권한 descriptor는 추가하지 않는다.

PendingMediaUploads의 optional 추가 인자:

- `onInsert(asset,token,receipt?)`
- `onFeatured(asset,token,receipt?)`
- `onInsertGallery(assets,token,sourceTokens?,receipts?)`

기존 validator의 owner·mutation·expiry·두 variant 검증과 pluck을 재사용한다. 선택 순간에 mounted/current owner/현재 query.version/enabled/외부 inert/유효기간을 재검사한다. 갤러리 assets/receipts/sourceTokens는 선택한 동일 순서다. 옛 insertedTokens 행은 canonical 사진 참조를 다시 선택하는 기존 경로를 유지하지만, 새 버전의 receipt는 발행하지 않는다. 잘못되거나 만료된 현재 행은 새 receipt/selection을 보내지 않고 재선택을 안내한다.

Workspace는 현재 actor generation, SSR/권한 scope, resource/id/documentVersion, query/result mutation 일치, exact keys, asset identity/SHA, pending=true, 유효기간을 확인한다. props가 바뀌고 passive reset이 아직 실행되지 않은 구간도 동기 live-scope 비교로 거부한다. 선택 당시 IME/save/restore/visibility/trash/logout/외부 inert에서는 승인하지 않는다. actorLabel 문자열은 권한 proof로 사용하지 않는다.

검증된 값을 mutable asset/result 전체로 보관하지 않고 identity만 복사·freeze한 최대20개의 `CmsCurrentMediaReceipt` 로컬 ledger에 보관한다. 다음 두 집합만 충돌 뒤 사진 저장 준비 검사에 사용한다.

1. 최신 조회의 canonical body/featured identity
2. 같은 현재 문서 버전의 만료되지 않은 receipt identity

옛 token 문자열, 다른 owner·버전·actor generation, unknown credential 필드, 변경된 asset SHA는 허용 집합을 넓히지 않는다. 다른 미정리 옛 사진은 신규 receipt가 있어도 계속 저장을 막는다. 명시 재복구/버전 변화/owner·scope 변화/권한 철회 시 ledger를 비우며 큐 자체를 새로운 권한으로 복제하지 않는다.

## 만료·저장 경계

최초 expiry의 로컬 timer가 ledger를 다시 평가한다. timer는 네트워크/자동 retry/원격 삭제를 하지 않으며 owner/generation이 바뀌면 폐기된다. 충돌 복구 뒤 렌더·선택·실제 저장 시점마다 expiry를 검사하므로 만료된 로컬 eligibility는 버튼 표시 또는 저장 함수에서 다시 거부된다. 충돌 복구 밖의 기존 업로드 저장 경로와 native expiry 검사는 유지한다. 실패/만료 뒤에도 입력 사진을 자동 삭제하지 않는다.

로컬 receipt는 현재 UI의 eligibility일 뿐 새 서버 grant나 영구 권한 보증이 아니다. Native `CmsUpload::mayReadPending`는 기존 actor, fixtureRun, expiry, attachment/requestHash와 upload receipt의 문서 version이 현재 `CmsBridge::version(owner)`에 일치하는지 최종 확인한다. 실제 저장은 기존 native CAS/권한/사진 참조 검사를 그대로 수행한다. nonce는 기존 BFF 서버 인증에만 있으며 callback/ledger/browser 응답에 운반하지 않는다. 기존 파일/File·MIME·동일 UUID retry 계약은 바꾸지 않는다.

이 slice는 PendingMediaUploads의 현재-version receipt 선택 경로다. 다른 사진 공급자나 링크 thumbnail callback의 권한 계약을 확장하지 않는다. 기존 saved-library 참조 선택은 canonical 집합을 사용한다. 고객 DB/S3·index·DDL·stage·쓰기 gate·API/native는 변경하지 않는다. 합성 disposable 테스트만 사용한다.

## 증거

- 실제 제품 baseline RED: `artifacts/next-cms-cp267-current-media-red.log` (6실패/2성공): 신규 업로드 photo/gallery 저장 차단, featured 선택 거절, receipt 전달 누락, inert 선택 누락.
- exact symbol boundary RED: `next-cms-cp267-current-receipt-boundary-red.log` (1실패/48성공).
- captured inert callback RED: `next-cms-cp267-current-media-lifecycle-red.log` (1실패/6성공).
- actor 전환 passive-reset 전 callback RED: `next-cms-cp267-current-media-scope-red.log` (1실패/7성공).
- 최종 focused3 suites62건: `next-cms-cp267-current-media-focused.log`.
- 관련18 suites216건 통과: `next-cms-cp267-current-media-related-green.log`.
- `next-cms-cp267-current-media-related.log`의 유일 실패는 기존 `cms-photo-editor` callback2인자 assertion이다. 새 optional receipt의 현재 version/mutationId/result.asset만 추가 검증하도록 그 assertion을 좁게 적응했으며 기존 ack/옛 버전/큐 보존 검증은 유지했다.
- 타입 검사 exit0: `next-cms-cp267-current-media-typescript.log`.

실제 OS IME나 고객·stage 쓰기/서버 활성화 증거를 주장하지 않는다. composition/inert/stale-owner는 실제 React/ProseMirror 및 DOM event 기반 합성 회귀다.
