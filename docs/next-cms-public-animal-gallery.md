# CP165 공개 동물 사진 갤러리

MVP #59의 기존 첫 사진 읽기를 실제 공개 갤러리 최대 40장으로 확장한다. 기존 사진 기본 경로와 첫 사진의 기본 동작은 유지한다. 동물 상세 뷰/라우트 연결과 메타데이터 BFF는 Root의 후속 소유 작업이다.

## 서버 계약

`PublicAnimalPhotoInput`은 `{publicId, variant, position?}`다. `variant`는 `card_320|card_640`, `position`은 정수 0~39다. 생략하면 0번 사진을 선택한다. 음수, -0, 실수, 문자열, null, 명시적인 undefined, 추가 키, 상속 객체를 거절한다.

바이너리 BFF는 기존 `/public/animal-photos/UUID?variant=card_640`를 유지한다. 선택 위치는 `/public/animal-photos/UUID?variant=card_640&position=N`으로 표현한다. 기존처럼 query의 원문 철자/순서를 검증하므로 중복·추가 키·인코딩된 키/숫자·선행 0·과학 표기·잘못된 UTF8는 400이다.

새 `PublicAnimalGallerySource(origin, fetcher=fetch).gallery(publicId, signal?)`는 기존 고정 native 동물 상세 API를 익명으로 두 번 읽는다. 전체 5초, JSON 상한/엄격 UTF8·decoded duplicate key·canonical number, no-store/redirect error/credentials omit을 공유한다. 전체 native detail 원본이 달라지면 409, 공개 철회/누락은 404, 잘못된 source는 503이다. 두 요청을 비교할 때 사진 밖 원문 필드나 갤러리 순서 변경도 포함한다. stalled fetch/read 및 늦은 응답은 취소하며 untrusted cleanup을 기다리지 않는다.

새 DTO는 정확히 다음 필드만 가진다.

```ts
type PublicAnimalGalleryMetadata = {
 publicId:string;
 photos:{position:number;alt:string;width:number;height:number}[];
};
```

순서는 원래 native gallery 배열 순서이며 position은 0부터 연속이다. 사진은 최대 40장, ALT는 최대 500 Unicode scalar/2000 UTF8 bytes이고 LF/TAB/CR을 보존한다. card640 width 1~640, height 1~16384, area 최대 40M이다. 메타데이터에는 원본 URL, asset UUID/version/SHA, 저장소 키, 본문, 권한, body CAS를 전달하지 않는다. native main card640 URL은 허용된 origin의 고정 animal/owner 경로여야 한다. 브라우저가 이 메타데이터로 임의 URL에 권한을 부여할 수 없다.

바이너리 읽기는 요청 위치에 실제 존재하는 사진의 고정 native URL만 사용한다. 이전처럼 full native detail before/after와 SHA, 정적 단일 frame WebP 구조, sharp 전체 픽셀 decode 및 정확한 크기를 확인한 뒤에만 바이트를 반환한다. 위치가 사라지면 404, 순서/자산/텍스트 변경은 409, 공개 철회는 404다. 320 derivative는 실제 작은 사진을 확대하지 않고 native srcset의 실제 정사각형 크기를 유지한다.

## UI

`PublicAnimalGallery({metadata})`는 props만 받는다. 메타데이터 fetch, 업로드, 삭제, 저장은 없다. 실제 사진이 없는 갤러리에는 영역/사진 placeholder를 만들지 않는다. 사진이 한 장이면 이동 버튼을 만들지 않는다. 여러 장이면 한국어 이전/다음, 번호 선택 버튼, 현재 순서 안내가 나타난다. 첫/마지막은 경계 이동을 막고 선택 버튼은 `aria-pressed`로 표시한다.

기존 `PublicAnimalPhoto`에 optional `position`/`alt`를 추가했다. 위치를 생략한 기존 카드의 빈 ALT와 경로는 그대로다. 명시적 위치에는 갤러리에서 받은 검증된 실제 ALT를 사용할 수 있다. 임의 URL prop은 계속 무시한다. 선택/owner/메타데이터 변경은 새 image generation을 사용하며 이전 decoder 결과를 반영하지 않는다. lazy/async와 5초 browser decode 경계, 현재 img/src/mount/generation 확인, 실제 natural dimensions 검증을 재사용한다.

서버는 각 요청 시점의 현재 공개 상태를 검증한다. DTO에 자산 버전/CAS가 없는 이 범위는 열린 화면을 자동 갱신하거나 사진 권리의 영구 보장을 주장하지 않는다. 원격 저장은 수행하지 않는다.

## 검증과 한계

기존 source/HTTP/widget의 위치 선택 실패와 신규 모듈 부재를 먼저 RED로 기록한 뒤 구현했다. source 전체 2-read fence, 철회/다른 owner/갤러리 삭제·순서 변경, 원문 밖 필드 변경, 최대40/position39, 작은320, strict query, 잘못된 JSON/UTF8/number/length, 시간 초과/늦은 body, UI 순서/keyboard/empty/StrictMode/late decode를 검증한다.

로그는 `artifacts/next-cms-cp165-gallery-{red,green,typescript}.log`다. 실제 DB/S3/원격 HTTP/모바일 픽셀 배치 검증이나 상세 뷰 연결 완료로 주장하지 않는다. Root가 별도 metadata BFF와 공개 상세에 연결하여 실제 통합 검증한다.

최종 검증 결과: 관련 8 suites, 319 tests PASS. CP165 TypeScript 진단은 0. 전체 타입 검사는 병렬 작업 중인 `public-rich-page-source/value` 미완성 모듈과 파생 implicit-any 진단 3개 때문에 exit 2였으므로 통합 후 Root가 재검증한다.
