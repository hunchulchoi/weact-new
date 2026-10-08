# 공개 후기·소식 설계

- 기존 `contents`/`animal_content` 테이블을 사용한다. 공개 story/notice/report만
  표시하고 숨김/삭제/미래 발행일/page/faq를 공개 조회에서 제외한다.
- 홈 최신3건, 상세에 연결된 공개 story 최대6건. 동물의 현재 DB 상태도 재확인한다.
  목록 카드 API에는 관련 본문을 포함하지 않아 상세 자료를 불필요하게 반복 전송하지 않는다.
- 본문은 script/style 제거 후 일반 텍스트로 표시한다. 제목/요약/본문은 모두 HTML escape한다.
  원문 첨부 이미지·외부 HTML·iframe을 콘텐츠에 직접 삽입하지 않는다.
- 따뜻한 배경과 초록 텍스트, 날짜/분류·제목·요약의 행 구조를 사용한다.
  375px에서는 분류/날짜가 제목 위로 이동하고 긴 제목은 화면 안에서 줄바꿈한다.
- `?content=UUID` canonical/공유 메타는 해당 공개 소식 기준이다. 숨김 후 즉시404,
  공개 응답도 현재는 no-store이며 CDN 캐시는 #19/#15에서 별도 검증한다.
- 합성 소식3건은 `fixtures/contents.json`에서 독립 고정 UUID와 원본 작성 문구를 사용한다.
  실제 성과·모집·입양 사례로 제시하지 않는다. 수집 자료는 자동 공개하거나 seed하지 않는다.

검수: `docs/public-content-tests.md`, `docs/content-fixtures.md`,
`docs/accessibility-tests.md`. 캡처는 Plane #11/#12에 첨부했다.

HTML에서 script/style 내용을 제거하는 동작은
[WordPress wp_strip_all_tags 문서](https://developer.wordpress.org/reference/functions/wp_strip_all_tags/)도 참고했다.
