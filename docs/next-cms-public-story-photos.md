# CP123–126 공개 소식 사진

MVP #59/#60. native 공개 문서 authority와 대표사진→본문 첫 사진 선택, CmsMedia 현재 소유자/참조/fence/manifest를 이용해 익명 사진 metadata exact12필드만 반환한다. 독립 projection은 다른 native 글과 섞이지 않도록 사진 없음404다. URL/S3 key/raw metadata는 반환하지 않는다. 고정 metadata key를 SQL CASE cap/LIMIT2로 읽고 scoped native get_post_metadata filter 후 모든 touched값/글/첨부/문서 버전을 다시 확인한다.

Native 실제 helper/pinned gallery parser 포함68 assertions PASS. 실제 stage 기존 공개4owner·card_320/card_640 합계8개 metadata200, SHA/버전형식·크기/12keys 확인, 합계1.246초(0.142–0.177초/조회). native CLI만 검증했고 HTTP/UI 확인은 다음 배포 후 별도 기록한다.

Next 익명 source는 metadata→고정 native binary→metadata를 전체5초에 수행한다. 두 metadata와 caller 문서 버전, SHA/길이/dimensions, RIFF/chunk single frame, Sharp 전체 pixel decode를 검증하고 현재 공개 철회/변경은404/409로 바이트를 차단한다. width320/640, height16384, 40Mpixel,20MiB 한계를 사용해 세로 사진도 허용한다. Cookie/nonce/임의URL 입력은 없다.

/public/photos/{UUID}?documentVersion=sha256:…&variant=card_320 BFF는 검증된 source6필드·복사bytes·SHA/RIFF/Sharp metadata를 재확인하며 private/no-store/noindex/nosniff로 보낸다. HEAD405는 빈 body, 기타GET외405. URI는 current publicId/version/variant로만 만든다. 표시 사진은 제목 옆 장식 ALT이고 지연로딩/로딩/오류안내가 있으며 문서버전이 바뀌면 이전state를 버린다.

갤러리 card_640, 피드 card_320만 조회하고 게시판은 사진 요청이 없다. 피드는500px 초과시160px 사진을 글 옆에,500px 이하시 위에 놓는다. native 순서/날짜미상/5개 분류/layout와 글 escaping은 유지한다. 실제 사진 body gallery전체/본문서식 공개 이전까지 완료했다는 뜻은 아니다.

TDD source77+관련155=232 PASS, HTTP/UI 신규65/관련142 PASS, Root통합 genuine4RED→93GREEN. narrow /public/photos/ route 배포계약 genuineRED→9GREEN. 기존 WordPressroot/S3서비스·DB·write gates는 유지한다.

한계: 기존 CmsMedia fresh→get_post helper가 경합 중 새 거대본문을 raw read할 수 있다. 최종 bounded 문서 receipt가 응답을 거부하지만 기존 helper 전송 메모리까지 제한하지 못한다. scopedmetadata는 전체 unbounded meta cache 로드를 차단한다.

Root 고정 index03eb038126d029039d67b492325db43dd5018546 격리 검증: 전체5074 PASS/1 skip, TypeScript 및 production Docker build PASS. native 사진68 pinned assertions PASS.

## CP136 취소 정리 회귀

시간초과로 중단한 reader가 나중에 완료되면 abort listener와 finally가 cancel/release를 두 번 호출하는 결함을 실제2회콜 RED로 재현했다. 획득한 target/lock당 정리를 한 번만 수행하도록 바꿨다. 지연응답 소유·producer cleanup timeout bound·외부abort 동작은 유지한다. photo source/BFF/UI/목록사진 관련149 tests PASS.

Root index111a85ecf88d8ec1892ccc3f193acdc8816313a9 격리: 전체5155 PASS/1 skip, TypeScript 및 production Docker build PASS.
