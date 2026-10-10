# CP252 개체 사진 처리 상태 조회·실패 복구 연결

## 조사와 실제 범위

CMS 문서 업로드는 `CmsUpload::create`에서 `ImageProcessor::process`를 먼저 동기 실행하고, `CmsMedia::storePrepared`가 원본과 네 종류 파생 이미지를 모두 기록한 다음 attachment/receipt/COMMIT을 완료해 성공을 반환한다. `pending:true`는 **글에 저장하기 전 임시 보관**을 의미한다. CMS 성공 DTO에 별도 비동기 processing 상태가 있다고 가정해 폴링/재처리 API를 만들지 않았다.

독립 개체 도메인 `Media::ingest/process`는 실제 pending/processing/ready/failed 상태와 media_jobs를 갖는다. `AnimalPhotos`는 기존 버전 고정 GET로 최대 40개 사진의 여섯 처리 상태를 표시하고 **사진 다시 불러오기**로 현재 상태를 조회한다. 해당 metadata 조회의 `fetch` 또는 `response.json()`이 끝나지 않으면 loading/pending이 영구 유지되어 처리 중 → 준비 완료 갱신과 실패 재시도가 막히는 실제 문제가 있었다.

## 제품 변경

새 `requestAnimalPhotoList(id,version,signal)`을 기존 metadata load에 연결했다.

- 고정 `/api/cms/animals/{lower UUID}/photos?version={positive safe integer}` GET만 허용한다. cookie same-origin, no-store, redirect error를 유지한다.
- fetch 헤더부터 전체 본문/JSON 읽기까지 15초 전체 제한을 적용한다. 기존 `readLinkResponseJson`을 재사용하여 JSON MIME/512KiB decoded 본문/UTF-8/중복 JSON 키를 검사한다. 원본 Content-Length 형식과 상한 검사는 유지하며 압축 wire 길이와 decoded 길이가 같다고 요구하지 않는다.
- 원래 `photosValue`의 exact owner/version/40개/고유 asset UUID/assetVersion/ALT/여섯 상태/권리 상태/파생 SHA·크기 검증과 바이너리 요청의 native/BFF 권한·현재 association 검증을 변경하지 않는다.
- timeout 및 일시 오류는 safe 503 안내 후 같은 owner/version으로 조회를 재시도할 수 있게 한다. 처리 중인 사진은 바이너리를 요청하지 않는다. 최신 ready metadata가 검증됐을 때만 기존 고정 바이너리 경로로 읽는다.
- 현재 401/403은 metadata/이미지/재시도를 제거하고 부모 권한 철회 callback을 호출한다. 409는 상세 재열기 정책을 유지한다. 소유/버전 변경과 이전 요청의 늦은 권한 오류는 새 화면에 영향을 주지 않는다.
- timer/listener/reader를 정리하며 끝나지 않는 reader.cancel promise가 복구를 막지 않는다. abort 무시 fetch의 늦은 body도 취소한다.

원본 저장 키, 이미지 ID, 처리 작업, 사진 순서·ALT·대표사진·write gate를 수정하지 않는다. 외부 GET이나 실제 API/DB/S3 작업도 실행하지 않았다.

## TDD 증거

초기 13개 중 7개가 기존 코드에서 실패했다. 무응답 조회/본문·느린 헤더 후 본문·MIME/크기/중복 키 검사가 실패 복구를 막거나 검증 없이 받아들이는 동작을 재현했다.

최종 신규 17개 통과: 처리 중 → stalled refresh → 복구 → 같은 개체/asset identity의 ready metadata → 실제 합성 WebP 응답·기존 Blob 표시 흐름, 늦은 결과/권한 오류 차단, 현재 권한 철회, 512KiB/UTF-8/MIME/중복 키, gzip/br 투명 해제, 40개×500 emoji의 JSON escape 최대 envelope, StrictMode unmount와 timer 정리. 관련 6 suites 124개 통과, 전체 TypeScript 검사 exit 0.

로그: `artifacts/next-cms-cp252-animal-photo-refresh-{red,green,related,typescript}.log`.

이는 합성 로컬 HTTP/DOM 검증이며 실제 고객 자료·storage worker·OS IME 검수 완료가 아니다.

## 남은 쓰기 연결

native `RestApi`에는 `/manage/media/{asset}/process` POST와 `Media::process`가 존재하지만 Next 개체 사진 slice는 읽기 전용이다. 처리 실패 **재처리 실행**과 도메인 upload/pending association 관리의 Next 연결은 본 변경에 포함하지 않았다. 후속 #59 작업은 현재 개체·실제 연결/owned upload·asset version·원본키 보존·native 관리 권한과 작업 lease를 확인한 좁은 adapter 계약이 먼저 필요하다. 단순 조회 버튼으로 재처리 쓰기 완료를 주장하지 않는다.
