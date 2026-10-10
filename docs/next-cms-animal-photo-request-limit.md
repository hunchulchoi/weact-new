# CP180 공개 동물 사진 요청 제한

## 실제 연결

`PublicAnimalPhoto` 내부의 기존 사진 frame DIV에 `useViewportImage`를 연결했습니다. 이미지의 HTMLImageElement ref는 그대로 유지합니다. 공유 hook이나 사진 BFF/source/native 갤러리 계약은 변경하지 않았습니다.

서버 렌더와 최초 hydration에는 이미지 `src`를 넣지 않습니다. mount 이후 사진 영역이 viewport 또는 200px 근처에 들어오면 공유 `acquireImageRequest` 대기열에 참여합니다. IntersectionObserver가 없거나 작동하지 않을 때도 mount 이후 같은 대기열로 시작합니다.

대기열은 공개 소식 사진과 동물 사진이 함께 사용하는 일시적 FIFO이며 활성 작업은 최대 3개입니다. 인증·이미지 응답 캐시나 추가 읽기 권한을 만들지 않습니다. 각 사진이 슬롯을 얻은 후에만 기존 고정 `/public/animal-photos/{UUID}?variant=...` URL을 `src`에 넣습니다. 위치가 명시된 갤러리는 기존 `&position=N`과 실제 검증된 ALT를 그대로 사용합니다.

## 완료·해제·현재성

동물 사진은 `load` 이벤트만으로 슬롯을 해제하지 않습니다. 기존 `img.decode()`와 실제 치수 검증까지 성공한 뒤 해제합니다. 디코딩 실패·없음·5초 초과·이미지 오류에도 자기 슬롯만 해제합니다. unmount 또는 publicId/variant/position src identity 교체 시 활성 슬롯이나 대기 중 작업을 취소합니다. 반환된 해제 함수는 idempotent이며, 이미 완료된 사진의 중복 이벤트가 다른 사진의 슬롯을 해제하지 않습니다.

시작 전의 `load`/`error`는 무시합니다. 현재 슬롯으로 시작했다는 ref와 mounted/img ref/정확한 src/generation/AbortController 조건을 함께 확인합니다. 이전 사진·이전 decoder·해제된 observer·StrictMode 첫 effect의 늦은 결과는 현재 사진을 되살리거나 새 작업을 해제할 수 없습니다.

기존 320 정사각형, 640 원래 종횡비, 자연 치수·세로 16384·면적 40M 검증, lazy/async, 5초 decode 제한, 위치/ALT 입력 검증은 유지합니다. 준비 중인 사진과 시작한 사진은 각각 한국어 안내로 표시합니다. source의 현재 공개 owner·자산 연결·SHA·전체 WebP decode 검증을 완화하지 않습니다.

## 범위와 한계

JavaScript가 꺼져 있으면 이 위젯은 사진 `src`를 활성화하지 않습니다. 따라서 SSR 텍스트/사진 영역 label만 보이며 사진 표시에는 client hydration이 필요합니다. 이것은 실제 본문·이름·공개 권한을 새로 추정하는 fallback으로 보충하지 않습니다.

3개 제한은 이 앱 runtime의 공유 스케줄러 작업 수입니다. 여러 탭·서버·다른 종류의 이미지에 대한 전역 제한이나 네이티브 요청량 자체의 절대 상한이 아닙니다. 5초는 이미지 load 이후 decode 대기 제한이며 브라우저 다운로드 전체의 timeout이 아닙니다. 브라우저가 load/error를 내지 않는 정지한 다운로드는 해제/identity 교체 전까지 슬롯을 점유할 수 있습니다. decode 함수 자체에는 강제 취소 API가 없지만 대기와 늦은 결과 반영은 중단합니다.

이번 체크포인트의 증거는 synthetic decoder/IntersectionObserver를 사용한 jsdom, SSR 출력 및 TypeScript 검사입니다. 실제 동물 목록 HTTP 동시 요청·브라우저 사진 노출·배포 성능은 Root의 별도 검증 대상이며, 이전 소식 페이지의 부하 측정 결과를 동물 페이지의 실제 증거로 주장하지 않습니다.

## TDD 증거

기존 즉시 src 구현에서 SSR src, viewport 무시, 3개 초과, queue 이벤트, 해제/StrictMode 관련 10개 실패를 실제 RED로 기록한 뒤 연결했습니다. 기존 decode/identity 테스트와 신규 슬롯 검증을 함께 실행합니다.

- `artifacts/next-cms-cp180-animal-photo-red.log`
- `artifacts/next-cms-cp180-animal-photo-green.log`
- `artifacts/next-cms-cp180-animal-photo-related.log`
- `artifacts/next-cms-cp180-animal-photo-typescript.log`

코드·테스트·문서만 변경했으며 DB/S3/네트워크 업로드/삭제/Git/Plane/운영 설정은 변경하지 않았습니다.
