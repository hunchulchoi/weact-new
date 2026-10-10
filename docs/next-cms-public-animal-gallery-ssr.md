# CP171 공개 동물 전체 갤러리 SSR 연결

MVP #59의 CP165 갤러리를 공개 동물 상세 파일럿 `/public/animals/{UUID}`에 실제 연결한다. 새 메타데이터 BFF 없이 서버의 `PublicAnimalGallerySource.gallery(UUID)`를 사용한다. 기존 동물 상세 source/loader와 공개 native 계약은 수정하지 않는다.

## 현재 읽기와 캐시

새 `loadPublicAnimalGalleryPage(UUID)`는 primitive UUID를 키로 하는 React renderer 요청 범위 cache다. `generateMetadata`와 페이지 본문이 같은 갤러리 조회 결과를 공유하며 다른 요청에는 유지하지 않는다. source의 두 번 전체 native detail 비교·공개 철회·현재 gallery order 확인과 전체 5초 예산은 그대로다. loader는 반환 owner가 요청 UUID와 일치하는지, 정확한 키/최대40/연속 position/ALT/크기를 다시 검증한 뒤 metadata, photos 배열과 각 사진 사실을 freeze한다.

기존 동물 detail 조회와 갤러리 조회는 별도 현재 읽기다. 각각 source의 5초 예산을 가진다. 페이지는 detail이 ready일 때 갤러리를 읽으므로 두 단계의 최대 대기 시간을 하나의 5초 예산이라고 주장하지 않는다. 공통 body CAS나 단일 원자적 DB snapshot/권한 grant를 제공하는 것으로도 주장하지 않는다.

## 공개 철회와 오류

같은 요청에서 갤러리 조회가 공개 철회/누락으로 404를 확인하면 `notFound()`를 호출한다. 이미 읽었던 동물 제목·본문·SEO를 그 요청에서 내보내지 않는다. body/metadata 경로가 동일하게 확인한다.

409·503 또는 대체 adapter가 잘못된 owner/사진 사실을 반환하면 전체 friendly retry 화면을 선택한다. 이전 동물 이름·본문·사진·canonical/OpenGraph를 렌더링하지 않는다. raw 예외, URL, 자산 grant, 저장소 키는 안내에 넣지 않는다. retry 링크는 고정 `/public/animals/{UUID}`이고 목록 링크는 `/public/animals`다.

페이지의 friendly retry는 기존처럼 보통 HTML 200 응답이다. 409/503 자체를 page HTTP status로 설정한 것으로 주장하지 않는다. `notFound()`의 실제 HTTP status는 Next의 streaming 상태에도 영향을 받으므로 실제 배포에서 별도 확인한다.

## 화면

`PublicAnimalDetailView`에 optional `gallery: PublicAnimalGalleryMetadata` prop을 추가한다. owner가 본문 animal UUID와 다르면 fail closed 한다. 실제 route는 `showPhoto` 대신 갤러리 metadata를 전달한다. 사진은 h1 뒤에 `PublicAnimalGallery`로 나타나고 CP165의 위치 선택·이전/다음·실제 ALT·고정 binary 경로·decode/current generation 검증을 그대로 사용한다.

`photos: []`는 이미지 영역·첫 사진 추정 요청·가짜 placeholder를 만들지 않는다. 기존 직접 사용하는 `showPhoto` opt-in 인터페이스는 보존하지만 explicit gallery가 있을 때는 gallery가 우선한다. 신규 gallery metadata에 원본 URL, asset UUID/version/SHA, body CAS나 권한 필드는 추가하지 않는다.

## TDD와 증거

신규 loader missing-module과 실제 화면 연결/empty/withdrawal/오류 미처리 RED를 먼저 기록했다. 이후 실제 loader·route·view를 구현하고 관련 6 suites, 198 tests를 통과했다. 전체 `tsc --noEmit --incremental false`도 exit 0이다.

- `artifacts/next-cms-cp171-gallery-ssr-red.log`
- `artifacts/next-cms-cp171-gallery-ssr-green.log`
- `artifacts/next-cms-cp171-gallery-ssr-typescript.log`

요청 cache 테스트는 renderer 요청 식별자를 쓰는 React cache 모델이다. 실제 배포 RSC/HTTP cache나 원격 DB/S3의 무변경을 실측한 증거는 아니다. 이 작업은 native/customer/storage/Git/Plane를 변경하지 않았으며 실제 HTTP·브라우저 통합은 Root의 후속 검증이다.
