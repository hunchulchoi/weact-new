# CP119–122 공개 활동 소식 목록 파일럿

MVP #60. 익명 native 목록을 Next SSR에서 분류별24건으로 표시하고 gallery/feed/board 운영자 설정을 그대로 적용한다. 구조 소식·구조 동물 소식·언론 보도·공지사항·활동 보고5개 탭만 있다. 전체 탭·검색을 새로 추가하지 않는다.

native CmsOrder source-v1의 검증된 원본 게시일·원본 board/idx 순서를 사용한다. 날짜 미상은 null/날짜 미상으로 표시한다. 25번째 sentinel과 문서 전체 receipt까지 비교하고 현재 공개/소유자/암호/미래 게시/삭제·분류·layout·페이지 순서 변화를 거부한다. 현재 코퍼스는 native-backed weact_story만 대상으로 한다.

/public/stories?category=rescue&page=1 파일럿의 metadata/body는 요청 내 동일 소스를 공유한다. 원래 canonical /?view=stories&tab=rescue&page=1을 보존하고 파일럿은 noindex/nofollow다. malformed query는404, 소스503/변경409는 재시도 안내 HTML200으로 표시된다. 공개 root 전환 전 상태 코드 동등성은 추가 작업이다.

CP119 native76 assertions, CP120 UI37+기사23 tests, CP121 SSR36+관련208 tests 및 TypeScript PASS. 해당 체크포인트는 글자 목록이며 공개 사진은 CP123–126에서 연결한다.

CP122 narrow Traefik 경로는 /public/content/, exact /public/stories와 trailing slash만 추가한다. WordPress root·wp-admin·wp-json routing, DB/S3 network·write gates를 보존한다. 배포 계약 테스트 genuine2 RED→9 GREEN. 실제 stage 배포 완료는 별도 건강 검증 증거로 기록한다.

Root exact index97c5c974ecda8ea86987a602d6672686e728de6d 격리: 전체4887 PASS/1 skip, TypeScript 및 production Docker build PASS.
