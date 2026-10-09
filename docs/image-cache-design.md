# 파생 이미지 전달과 로컬 캐시 (Plane #15)

## 현재 정책과 구현 범위

공개 목록/card320·640, 상세960·1600 WebP, srcset/sizes/lazy loading은 기존 기능이다.
CP21은 private WordPress file proxy의 cold/warm 검증과 digest URL을 구현한다.
실 Cloudflare/CDN 계정·DNS·버킷 정책은 변경하지 않는다.

공개 게이트웨이는 **매 요청 현재 animal 공개/보호 상태, association,
animal revision, asset version, rights/processing/deleted 여부**를 검사한다.
이 검사를 통과한 public derivative bytes만 캐시한다. 원본/미공개 미리보기/업로드는
캐시하지 않는다. 로그인·모든 Cookie·Authorization·nonce/알 수 없는 query도 BYPASS다.
외부 응답은 계속 `private, no-store`다. 내부 HIT는 CDN/browser HIT를 뜻하지 않는다.

## 불변 포인터와 무결성

새 URL은 `.../v<asset version>/<variant SHA256>/<variant>.webp`를 사용한다.
현재 manifest digest와 다르면 캐시 조회 전에404다. 기존 digest 없는 URL은 호환하되
같은 현재 공개 검사/바이트 checksum을 적용한다. 새 gallery projection의 URL도
digest를 포함하므로 pipeline/내용이 바뀌면 HTML cache 키와 이미지 포인터가 바뀐다.

manifest object key는 해당 asset UUID/version/variant의 `derivatives/` 경로만 허용한다.
원본 경로·다른 asset 경로를 참조할 수 없다. HIT/MISS/BYPASS 모두 SHA256과
RIFF/WEBP magic을 확인한다. ETag는 현재 파생 SHA256이며 private 서명 URL은 노출하지 않는다.

## 제한과 실패

ImageCache는 HtmlCache의 private0600 file envelope/atomic rename/TTL최대60초를
이용하며 binary를 base64로 보관한다. encoded entry는2MiB 상한이고 더 큰 이미지는
검증한 fresh bytes로 FALLBACK한다. 메모리 상한을 위한 실제 binary limit은20MiB다.
손상된 base64/checksum/만료 cache는 원본 파생 객체를 다시 읽는다. S3 읽기 실패에는
만료·변조된 cache body를 반환하지 않는다. preview는 기존 no-store 경로를 그대로 쓴다.

운영 DNS/CDN purge/고객 트래픽 비용과 성능은 후속 실제 환경에서 측정해야 한다.
이번 증거는 localhost→stage S3, public WebP의 상태·bytes·SHA256·naturalWidth를 구분한다.

## REST 경로와 최종 DB 검사

REST identity는 `get_url_params()`의 경로 캡처에서만 읽는다. GET/JSON 인자가
오래된 digest나 revision을 현재 값으로 덮어쓰지 못한다. stage RED→GREEN으로
잘못된 경로+현재 값 query 조합이404임을 확인했다.
manifest 조회는 animal을 함께 JOIN해 published/in_care/미삭제/현재 revision을
다시 검사한다. 앞선 animal 조회 직후 hidden 변경을 commit하는 query hook 테스트로
warm cache 전에 거절됨을 검증했다. 그 최종 조회 이후의 동시 변경까지 원자적으로
HTTP 전송과 잠그는 방식은 아니다.

WordPress의 GET→URL 우선순위와 경로 전용 accessor:
[get_parameter_order](https://developer.wordpress.org/reference/classes/wp_rest_request/get_parameter_order/),
[get_url_params](https://developer.wordpress.org/reference/classes/wp_rest_request/get_url_params/).

별도1800×1200 합성 소스의 실제 파생320/640/960/1600 폭을 검증한다.
본 실행 card 객체와 manifest만 교체하여 새 SHA의 URL/MISS, 이전 SHA의404,
digest 없는 호환 URL의 현재 bytes를 확인하고 원래 합성 파생 bytes를 복원한다.
원본·수집 자료·다른 실행 객체는 수정하지 않는다.
