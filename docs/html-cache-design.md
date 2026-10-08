# 공개 HTML 캐시 (Plane #19)

## 계층과 키

WordPress 테마의 **렌더링된 공개 HTML**만 앱 전용 `/tmp/weact-html-<scope hash>`에
저장한다. Nginx/CDN/browser 캐시는 추가하지 않았다. 응답은 계속 `no-store`다.
REST 목록·이미지·관리 API도 기존 `private, no-store`를 유지한다.

키는 SHA256(contract version + 정렬된 query + **현재 public projection** +
index/template SHA256)다. 객체 키 순서를 정규화하고 gallery 순서는 보존한다.
`view/animal/content/tab/q/species/sex/min_age/max_age/min_weight/max_weight/page/
per_page/lang`를 별도로 포함한다. 언어 키 `ko/en` 분리는 향후 번역을 위한 것이며,
현재 영어 번역을 제공한다는 의미는 아니다.

매 요청 DB에서 공개/보호 상태, 신청 가능 여부, 현재 gallery 및 media rights,
영상, 관련 공개 후기와 홈 최신 소식을 조회한 **뒤** 캐시를 읽는다.
공개→숨김/사망은 조회 시404+BYPASS, 공개 필드·사진·권리·후기 변경은 새 키가 된다.
입양 목록은 HTML shell만 캐시하고 실제 항목·총수는 no-store REST에서 읽는다.
DB 조회 자체를 생략하는 캐시가 아니므로 DB 성능 개선 수치는 별도 측정해야 한다.

## 제외

- GET/200/유효 공개 view만 허용한다. HEAD/POST/404·미리보기는 제외한다.
- 로그인, 모든 Cookie, Authorization/PHP_AUTH, 알 수 없는 query(REST/nonce 포함),
  배열 값·제어 문자·480byte 초과 값은 BYPASS다.
- admin/login/신청 API는 이 테마 캐시를 실행하지 않는다. 신청 view도 allowlist 밖이다.
- 유효한 공개 값만 렌더러에 전달한다. cache status 헤더에는 상태 코드만 담는다.

## 잔존과 실패

생성 시각으로 TTL **최대60초**, 정확히60초에서 만료한다. 미래 생성 시각,
깨진 JSON/체크섬, 2MiB 초과 HTML, symlink/경로 이탈은 재사용하지 않는다.
파일은0600, 디렉터리0700, 같은 디렉터리 temp+rename으로 원자 저장한다.
쓰기 시 만료/오래된 항목을 정리하여 보통 최대256개로 제한한다. 동시 쓰기 중에는
일시적으로 늘어날 수 있으며 다음 쓰기에서 다시 정리한다. 메모리/디스크가 실패하면
fresh HTML을 `FALLBACK`으로 반환한다.

무효화는 삭제 성공에 의존하지 않는다. 오래된 파일 삭제 실패/권한 오류가 있어도
새 projection 키를 사용하므로 변경 전 body/OG를 반환하지 않는다. 오래된 파일은
최대60초 후 읽기 불가능하다. 수동 `HtmlCache::purge()`는 해당 scope의64hex JSON만
정리하며 unrelated 파일은 유지한다. private 원본/업로드와 연결된 storage가 아니다.

이 보장은 현재 로컬 앱→stage DB/S3의 단일 WordPress 계층 범위다. 실 CDN5초,
고객 운영 계정·고객 보안 기준 및 운영 부하는 검수 범위에 포함하지 않는다.
