# CP113·115·116 공개 문서 파일럿

MVP #60. 익명 서버 소스는 고정된 native 공개 문서 endpoint를 두 번 읽어 공개 상태·UUID·버전·본문 receipt가 같은지 확인한다. 전체 5초와 응답 크기 제한을 적용하며 cookie/nonce·원문 URL·이미지/HTML 권한을 전달하지 않는다. private/future/trash 차단은 native 공개 정책과 새로운 bridge가 담당한다. 변경 중인 receipt는 거절하고 기존 endpoint로 자동 대체하지 않는다.

응답은 제목·요약·일반 텍스트 본문·5분류·원문 게시일/수정일이다. imported 원문 날짜 미상은 null로 보존하고 등록/수정 시간을 게시일로 보충하지 않는다. React 화면은 모든 문자열을 escape하며 문단을 보존한다. 공식 녹색 #146d63과 500px 모바일 기준을 적용했다. 사진·영상·표 레이아웃은 이 텍스트 파일럿의 구현 범위가 아니다.

새 경로 /public/content/{UUID}는 request-scoped React cache로 metadata와 본문에 같은 검증 결과를 사용한다. 기존 /?content=UUID를 canonical로 유지하며 파일럿은 noindex/nofollow다. public root/Traefik/layout cutover는 하지 않았다. 없는 글은 notFound404, 503/409 source 장애 안내는 Next page 제약 때문에 HTML200으로 렌더된다. 실제 공개 전환 전에 HTTP 상태 호환을 해결해야 한다.

TDD source/value 관련 최초 151 PASS, 응답 정리 누락 실제16FAIL 후 body/reader exact-once nonblocking cleanup 회귀60 PASS. article23 PASS, SSR관련119 PASS. SSR cache 단위 테스트는 request renderer 모형이며 실제 HTTP/RSC cache 검수 완료를 뜻하지 않는다. 실제 native bridge·외부 공개 경로/브라우저 검수는 후속 증거가 필요하다.

Root 정확한 Git index archive 전체 Next 4,675 PASS/1 skip, 타입 검사와 standalone Docker 빌드 PASS. 병렬 수정 이력 비교와 공개 목록/네이티브 bridge WIP는 이 archive에서 제외했다.
