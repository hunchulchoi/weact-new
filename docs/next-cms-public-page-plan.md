# CP144 공개 안내 페이지 텍스트 receipt

MVP #60. `Cms::PAGE_KEYS`의 실제 native slug는 `about`, `volunteer`, `donate`, `stories`다. 관리자 resource `stories.intro`는 native slug `stories`에 대응한다. 새 익명 GET `/weact/v1/public-cms/pages/{slug}`는 이 네 개의 저장된 `weact_page`만 읽는다. query는 비어 있어야 하며 HEAD를 포함한 다른 메서드는 405다. 기존 테마의 저장된 페이지가 없는 상황에서 static 안내가 나오는 동작을 bridge에서 흉내 내지 않는다. 정본이 없으면 404이며 자동 대체나 새 자료 생성은 없다.

정확한 8필드 DTO는 `{page, version, title, summary, bodyText, publishedAt, modifiedAt, publication:'published'}`다. `page`는 위 고정 slug, `version`은 실제 `CmsBridge::version`의 sha256 digest다. URL/native ID/작성자/HTML/미디어·S3 identity는 추가하지 않는다. 후속 Next 소비자는 원래 canonical `/?view={slug}`를 자체 생성해야 한다. imported 원문 게시일 미상은 null이며 생성·수정 시각으로 보충하지 않는다. 공개 여부는 현재 `Cms::isPublicPost`의 publish/빈 password/native GMT 날짜1000..9999/현재시각 이하 정책을 그대로 따른다. author0도 기존 공개 정책대로 허용하며 raw owner/버전의 일부로 전후 비교한다.

SQL은 SELECT * 및 `get_posts/get_post`를 사용하지 않는다. post type와 slug indexed prefilter 및 BINARY exact comparison으로 공개 후보를 LIMIT2 조회하고 중복 공개 slug는 거절한다. 제목1200bytes/excerpt64KiB/body1MiB 초과값은 같은 SQL statement의 CASE guard로 전송하지 않는다. 전체 메타데이터는 같은 statement의 aggregate guard로 최대1000rows/합계6MiB/value2MiB를 제한하며 LIMIT1001 sentinel과 PHP 재검증을 적용한다. 중복 meta_id/순서 오류는 거절하고 반복 custom meta key의 native first/list 의미는 유지한다.

raw owner→bounded metadata→owner-scoped page/global defaults로 버전·날짜 계산→fresh metadata→최종 raw owner의 4 SELECT를 사용한다. metadata hook 이후의 공개 상태/slug/owner/title/body/metadata 변화를 검사하고, 변경 중 receipt는409, 사라지거나 비공개가 된 정본은404, SQL/자료 오류는 상세 없이503이다. 최종 owner receipt 이후 metadata hook·WP resolver는 호출하지 않는다. 임시 metadata filter는 finally에서 해제하며 private snapshot을 WP cache에 저장하지 않는다. default resolver는 `weact_page`와 global defaults만 사용해서 missing metadata를 처리하는 WP 내부 `get_post_type`의 무제한 owner reload를 막는다.

본문은 현재 공개 글 transformer와 동일하게 script/style·태그를 제거하고 엔티티를 한 번 decode하며 문단/표 셀 경계를 일반 텍스트로 보존한다. 코드 실행·shortcode/render/body media request는 없다. 이것은 텍스트 읽기 구현으로, 페이지 레이아웃·사진·후원 PG·실제 접수·공개 root cutover를 완료했다는 뜻이 아니다. 새 클래스와 register 메서드만 제공하며 bootstrap wiring/Next route/source/UI 연결·실제 HTTP/stage 검수는 후속 checkpoint다. 응답은 private/no-store 및 nosniff다.

검증은 network-none pinned WordPress PHP에서 실제 `Cms`/`CmsBridge`를 로드한 행동 검사와 WP core metadata defaults를 로드하는 별도 stdin 검사다. 순수 snapshot transformer parity, page/global default 우선순위, imported unknown 날짜, 중복·oversize·late hook·SQL 실패·HEAD 거절·filter cleanup을 검사한다. 고객 DB와 쓰기 권한·공개 endpoint는 변경하지 않는다.
