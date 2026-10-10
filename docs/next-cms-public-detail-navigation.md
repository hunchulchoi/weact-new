# CP174 공개 목록과 관련 소식의 Next 상세 연결

MVP #60의 공개 소식 목록 → 실제 Next 콘텐츠 상세 이동을 연결한다. `PublicStoriesView`와 `PublicAnimalDetailView`에 optional `pilotLinks?: boolean`을 추가했다. 기본은 false이며 기존 직접 사용하는 뷰의 `/?content=UUID` 링크는 유지한다. 정확히 true일 때만 기존 `publicPilotLink('/?content='+검증된UUID)`를 사용하여 `/public/content/UUID`로 연결한다.

실제 `/public/stories` SSR route와 `/public/animals/{UUID}` SSR route가 explicit true를 전달한다. 갤러리·피드 카드 및 게시판의 제목 링크와 동물의 관련 소식 링크가 대상이다. 분류·페이지 이동·목록으로 돌아가기 링크와 원문 순서는 변경하지 않는다. DTO의 임의 URL을 링크 생성에 사용하지 않으며 lowercase canonical UUID 외에 새 출처/경로 권한을 허용하지 않는다. UUID 길이도 36으로 확인하여 정규식 `$`의 trailing-newline 허용이 exact helper에 넘어가지 않게 한다.

CP171에서 연결한 gallery metadata, 현재 owner 확인, 공개 철회 시 notFound, 오류 시 전체 friendly retry, 현재 canonical/noindex 정책은 유지한다. detail/source/native/bootstrap/gallery 모듈에는 변경하지 않는다. public 루트 컷오버, 레거시 canonical 변경, 새 query 허용이나 고객 자료 수정은 수행하지 않는다.

새 링크 opt-in이 없어서 실제 UI·SSR wiring 테스트 6개가 실패하는 RED를 기록한 뒤 구현했다. 기본 false/명시 false/비boolean truthy 값의 기존 링크 유지, gallery/feed/board와 related 순서, 검증된 UUID만 고정 링크, 임의 URL 무시, malformed identity fail closed, SSR fetch 미호출을 확인한다. 실제 원격 HTTP·브라우저 이동은 Root의 후속 검증이며 여기서는 완료로 주장하지 않는다.

로그: `artifacts/next-cms-cp174-public-detail-navigation-{red,green,typescript}.log`.

최종 검증: 관련 6 suites, 227 tests PASS. 전체 `tsc --noEmit --incremental false` exit 0. 승인된 기존 view/route/test 8파일과 이 신규 문서만 소유 변경했다.
