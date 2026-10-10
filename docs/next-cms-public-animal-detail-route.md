# CP155 공개 동물 상세 SSR 파일럿

`/public/animals/{UUID}`는 CP149의 기존 익명 상세 소스와 CP153 `PublicAnimalDetailView({animal})`을 사용하는 독립 Next SSR 파일럿이다. 기존 `/?animal=UUID` 공개 루트·layout/header·Traefik·관리자 경로·native API·DB·고객 쓰기는 변경하지 않는다. 기존 공개 상세 링크를 새 경로로 cutover한 단계가 아니다.

## 조회와 요청 경계

Next 설치 문서에 따라 params/searchParams Promise를 await한다. params는 정확히 own id 하나이고 소문자 UUID여야 한다. decoded searchParams에는 어떤 키도 허용하지 않는다. 잘못된 params/query는 source/config를 읽기 전에 notFound로 처리한다.

`loadPublicAnimalDetailPage`는 primitive UUID를 키로 React `cache`를 사용한다. renderer request 내부에서 metadata/body가 같은 검증된 receipt를 재사용한다. 원본 `PublicAnimalDetailSource.detail` 한 번은 두 번의 fresh 익명 native GET과 전체 5초 제한을 포함한다. 로그인·nonce·worker·쓰기 gates로 공개 권한을 만들지 않는다. 영구 캐시·Redis·module Map을 사용하지 않으며 source는 no-store와 AbortController signal로 GET memoization을 우회한다.

현재 원본에는 공개 owner version이 없다. 이 파일럿도 이를 만들거나 mutation CAS·영구 공개 권한으로 주장하지 않는다. 서로 다른 renderer request는 새 source 조회를 수행한다. ready receipt의 현재 owner를 재확인하고 원본 plain DTO 및 관련 행/배열을 freeze하여 metadata/body 소비자가 이를 수정하지 않게 한다.

## 표시와 메타데이터

ready는 실제 이름·공개 기본 정보·nullable 설명·구조 정보·관련 소식만 표시한다. 사진 grant가 없는 현재 DTO로 사진·영상·신청 링크나 placeholder를 생성하지 않는다. 후속 사진 기능은 별도 권한 검증 소스와 별도 checkpoint로 연결해야 한다.

canonical은 검증된 UUID로만 `https://weact-new.devfor.link/?animal=UUID`를 생성하며 원본/DTO의 임의 URL을 신뢰하지 않는다. title은 실제 이름, description은 검증된 종류·성별 및 알고 있는 원본 개월 수·체중으로만 만든다. 생일 정확도가 exact가 아니면 나이에 화면과 동일한 추정 표시를 붙인다. nullable 나이·체중 값은 description에 생성하지 않는다. 별도 수정/게시일·버전·사진 OG 정보는 만들지 않는다. 모든 파일럿 상태는 noindex/nofollow이며 Googlebot도 동일하다.

400/404 source 오류는 `notFound()`를 사용한다. 409는 변경 안내, 503/일반 source/config 실패는 재시도 안내를 표시한다. 오류 상태는 실제 이름·원문 설명·canonical·OpenGraph·비밀 오류를 노출하지 않는다. 재시도는 고정된 현재 UUID 파일럿 경로이며 목록 이동은 `/public/animals`다.

**상태 코드 제한:** 친절한 409/503 안내는 page component의 일반 HTML200 응답이다. 오류 status 409/503 HTTP parity를 완료한 것으로 주장하지 않는다. 향후 실제 공개 cutover 전에 이 상태 코드 차이를 해결해야 한다.

## 검증 범위

새 오프라인 테스트는 실제 loader/route/view 조합, strict params/query, anonymous source 호출 공유, 새로운 request에서 권한 철회, verified canonical/noindex/원본 사실 SEO, source error→notFound/재시도, owner 불일치·비밀 오류 차단과 plain HTML 이스케이프를 확인한다. React cache는 테스트에서 renderer request를 모의하므로 실제 RSC runtime/외부 HTTPS status·브라우저·사진 전달 acceptance를 이 단계로 주장하지 않는다.
