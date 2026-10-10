# CP173 공개 목록 사진 뷰포트 활성화

## 실제 변경

`PublicStoryPhoto`는 현재 검증된 publicId/documentVersion/variant로 만든 고정 `/public/photos/{UUID}` URL만 사용합니다. 신규 `useViewportImage`는 사진 컨테이너가 viewport의200px margin에 들어오기 전까지 `img.src`를 만들지 않습니다. SSR 및 첫 hydration의 markup에는 src와 preload 대상이 없으며 alt와 기존 square placeholder만 유지합니다. viewport 활성화 뒤 slot을 기다리면 '사진을 불러올 준비 중…', 실제 src가 부여된 뒤에는 '사진을 불러오는 중…' 상태를 표시합니다.

IntersectionObserver 설정은 root=null, rootMargin='200px', threshold=0입니다. matching target의 isIntersecting=true만 한 번 활성화하며 false/다른 target/분리된 DOM은 무시합니다. 시작 시 observer를 disconnect하고 unmount cleanup도 exact-once로 처리합니다. StrictMode의 이전 effect/observer 콜백은 live guard로 현재 state를 바꾸지 못합니다.

현재 `Photo`의 src identity key는 유지합니다. publicId/documentVersion/variant가 바뀌면 새 child/hook을 mount하여 이전 가시성·decode·오류 상태를 초기화합니다. 오래된 observer/image callback은 새 identity의 URL을 만들거나 error를 남기지 않습니다. 정상 load와 error 표시, alt500Unicode/2000UTF8, 공식 녹색/작은 모바일 사진 CSS는 유지합니다.

## fallback과 범위

IntersectionObserver가 없거나 observer setup을 사용할 수 없으면 mount effect에서 활성화하여 기존 native loading=lazy 동작으로 fallback합니다. 이 fallback은 observer가 있는 브라우저와 같은 요청 범위 제한을 보장하지 않습니다.

같은 client module의 FIFO scheduler는 최대3개 active image operation token만 제공합니다. viewport 활성화 뒤에도 slot이 없으면 src 없이 기다립니다. 실제 load/error, unmount 또는 identity 교체에서 본인 token만 한 번 해제하며 다음 대기 항목이 시작됩니다. 성공한 사진은 slot을 해제한 뒤에도 src와 화면 표시를 유지합니다. 이 scheduler는 공개 권한·응답·사진 URL 캐시가 아니라 동시 operation quota이며 다른 token을 지우거나 실패 사진을 retry하지 않습니다. StrictMode 취소/재설정과 대기 unmount는 큐를 정리합니다. IntersectionObserver가 없는 fallback도 같은 최대3 제한을 사용합니다.

JavaScript가 실행되지 않으면 SSR 사진 src가 없으므로 사진은 표시되지 않습니다. 제목/요약/링크 및 alt의 의미는 SSR에 남습니다. 이번 정책의 no-JavaScript 사진 제한을 문서에 명시하며 제품 화면에 구현 설명을 추가하지 않습니다.

이번 변경은 BFF/native source, 권한 검증, source deadline, cache, 자동 retry를 변경하지 않습니다. 사진 실패 시 기존 fallback이 표시되며 observer가 다시 요청을 시작하지 않습니다. 원래 최대3 동시 operation 제한은 이 client module 안에서만 적용됩니다. 다른 consumer/탭/화면 요청의 총합이나 실제 서버 용량을 보장하지 않습니다. 여러 카드가 동시에 viewport200px 범위에 들어와도3개만 src를 받고 나머지는 기다립니다.

## 실측과 예측 구분

Root의 CP163 stage qualification에서는 browser burst21개 요청이 모두503이었고 sequential4개는 각각 약1초/200이었다고 보고했습니다. 후속 동일 browser의 Playwright route.fetch semaphore cap3 비교에서는21/21HTTP200·decoded21·fallback0이 확인되었으며 원문 응답 payload는 수정하지 않았습니다. 이 외부 proof는 `artifacts/next-cms-cp173-story-network-capped.log`에 별도 기록되어 있습니다.

viewport 활성화는 멀리 있는 카드 선요청을 줄이며 가까운 gallery의 여러 행도 추가 scheduler로 src 활성 operation3개에 제한합니다. 이를 실제 stage의503 완전 해소라고 주장하지 않습니다. 실제 stage 적용 후 요청/decoded/fallback 비교는 별도 검증입니다. 단위 테스트의21카드 중2개 intersection만2src,9개 동시 intersection 중3src 및 load/error 이후 FIFO 후속 시작은 통제된 observer/DOM event 입력의 동작 증명이며 실제 운영 서버 성능 측정으로 해석하지 않습니다.

## 개발 증거

신규 hook/scheduler missing-module RED와 기존 사진의 즉시 src/StrictMode 미지원 및6카드 동시 src6개의 실제 RED를 먼저 기록한 후 구현했습니다. `tests/image-request-scheduler.test.ts`, `tests/use-viewport-image.test.tsx` 및 `tests/public-story-photo.test.tsx`는 SSR noSrc, 실제 callback 활성화,200px 설정, matching/stale/unmount/StrictMode, fallback, 정확한 image authority key와 실패 정책을 검증합니다. 기존 `public-stories-photos.test.tsx`의 SSR src 기대만 새로운 SSR 정책으로 좁게 전환했습니다.

로그는 `artifacts/next-cms-cp173-viewport-photo-*`이며 단위 테스트/TypeScript 증거입니다. 여기서 실제 network 요청은 브라우저 이미지 src의 유무를 검증하고 원격 stage나 고객 DB를 변경하지 않았습니다.
