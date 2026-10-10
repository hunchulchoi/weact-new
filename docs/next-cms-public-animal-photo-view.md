# CP156 공개 동물 사진 위젯

## 계약과 표시

`PublicAnimalPhoto({publicId, variant='card_640'})`는 현재 공개 동물의 소문자 UUID와 `card_320` 또는 `card_640`만 받는다. URL은 `/public/animal-photos/{UUID}?variant={variant}`로 자체 생성한다. 원문 URL·native REST/S3 주소·ALT·원본 caption·documentVersion·asset version을 props에서 가져오거나 사진 권한으로 해석하지 않는다. 잘못된 UUID나 variant에는 `img`를 만들지 않는다.

사진 영역의 이름은 `친구 사진`이다. 사진은 인접한 실제 동물 이름으로 식별되는 장식 이미지로 표시하므로 ALT는 항상 빈 문자열이다. 위젯의 고정 `figcaption`은 사진 영역 label이며 수집한 원문 caption이라는 주장이 아니다. 이미지에 `loading=lazy`, `decoding=async`, `referrerPolicy=no-referrer`를 사용한다. 고객 화면의 로딩·실패 안내는 한국어이며 내부 URL, 에러 이유 또는 저장소 값을 출력하지 않는다.

320은 디코딩된 실제 정사각형에만 허용하고 정사각형 frame에 담는다. 640은 원래 종횡비를 유지하고 `object-fit: contain`으로 자르지 않는다. 실제640 이미지 너비를 불필요하게 확대하지 않고 모바일에서는 컨테이너를 넘지 않도록 줄인다. 로딩 때에는 이미지를 숨겨 디코딩 전의 원문 intrinsic height가 레이아웃을 결정하지 않도록 한다. 640 로딩 frame의 최소 높이는160px이며 320에는 별도 높이 강제를 적용하지 않아 작은 컨테이너에서도 정사각형을 유지한다.

## 디코딩·현재성

브라우저 `load`만으로 사진을 완료 상태로 바꾸지 않고 `img.decode()` 완료를 기다린다. 실제 `naturalWidth/naturalHeight`는 양의 safe integer여야 한다. 320은 가로와 세로가 같고 최대320, 640은 가로 최대640·세로 최대16384·면적 최대40M을 확인한다. 성공 후에만 intrinsic width/height 속성과 완료 상태를 반영한다. 디코더가 없거나 실패하거나5초 안에 완료되지 않으면 사진을 제거하고 일반 실패 안내를 표시한다. 같은 현재 이미지의 새 load도 이전 완료 상태와 dimensions를 지우고 다시 검증한다.

현재 src key로 child를 remount하며, publicId/variant가 바뀌면 이전 상태와 ref를 재사용하지 않는다. mounted/ref/src/generation/AbortController 조건을 모두 만족한 완료만 반영한다. 이전 동물·variant·중복 load·이미지 오류 뒤의 늦은 성공은 현재 상태를 되살리지 않는다. unmount와 StrictMode effect cleanup에서는 대기 중 decode race를 abort하고 timer/listener를 해제한다. 브라우저 decode 함수 자체는 취소 API가 없으므로 그 작업 종료를 기다리지 않는다.

5초는 load 이후 브라우저 decode 대기 한도다. 브라우저 이미지 다운로드 전체에 대한 별도 취소·시간 제한 또는 JS SHA 검증을 구현했다는 뜻은 아니다. 현재 공개 owner/linked association/manifest/SHA/WebP와 전체 디코딩·전후 receipt 검증은 Root의 별도 공개 사진 BFF/source 범위다. 이 위젯은 그 고정 BFF 경로만 소비한다. 이미 표시된 공개 사진의 상태를 주기적으로 polling하거나 이후의 권한 변경을 실시간 제거하지 않는다.

## 검증과 연결 범위

컴포넌트가 없는 import 실패를 먼저 RED로 기록하고 실제 구현 후 전용 테스트를 통과했다. 추가로 완료된 사진의 재로드 동안 검증 전 상태를 숨기지 않던 실패를 RED로 재현한 뒤 수정했다. 고정 경로/ALT/variant, 브라우저 실제 치수 경계, 320 비정사각형 거부, 디코딩 대기·실패·없음·timeout, 이전 src/ref callback, 중복 load generation, 오류 뒤 늦은 완료, unmount timer 정리, StrictMode, 임의 props 무시, SSR no fetch,640 contain/320 square/500px CSS를 검사한다.

증거는 `artifacts/next-cms-cp156-public-animal-photo-{red,reload-red,green,dedicated,typescript}.log`다. synthetic decoder를 사용한 jsdom/CSS 정적 검증은 실제 브라우저 디코딩·레이아웃·S3 사진 조회나 현재 공개 권한의 실제 HTTP 검수 증거가 아니다. 기존 글·목록 사진과 동물 상세·목록 UI 회귀도 함께 실행한다.

이번 checkpoint는 신규 component/CSS/test/doc만 추가한다. 기존 list/detail에 사진을 연결하지 않으며 source/native/routes/DB/S3/Git/Plane/운영 gate를 변경하지 않는다. parent 화면 연결과 production build·실제 브라우저 및 HTTP qualification은 Root가 후속 checkpoint로 진행한다.
