# CP142 공개 사진 바이너리 조회 제한

MVP #59. `CmsMedia::serve`의 익명 경로가 원본 `get_post`/`clean_post_cache`로 본문 전체를 가져오던 부분을 SQL projection으로 변경했다. 인증된 운영자 nonce 경로는 기존 계약을 유지한다.

공개 owner의 제목 1200 bytes, 요약 64KiB, 본문 1MiB 제한을 같은 SELECT의 CASE로 적용한다. attachment는 여섯 필드만 읽는다. owner·attachment의 고정된 다섯 메타 키는 키당 하나, 합계 열 행 및 aggregate CASE를 사용하며 조회 단계 전체는 4MiB로 제한한다. 범위를 넘거나 중복된 자료는 오류로 처리한다. 선택·본문 참조·manifest는 기존 공개 정책을 사용하고 임시 metadata filter는 storage GET 전에 해제한다.

메타 해석·storage GET 이후 owner/attachment/metadata를 다시 읽어 전체 raw receipt가 같을 때만 응답한다. 기존 S3 GET, SHA, 크기, MIME 및 WebP header dimensions 검사와 private/no-store 응답을 보존한다. 이 네이티브 경로에 전체 이미지 decoder나 새 storage timeout을 추가했다는 의미는 아니다. Next 사진 BFF는 별도의 전체 decode 검사를 갖는다.

순환하는 serialized reference도 깊이 32 경계를 적용해 종료한다. 새 오프라인 테스트 167개, 실제 pinned WordPress core 경계 검사 165개 및 기존 미디어·라이브러리·사진 회귀가 통과했다. 실제 MariaDB/S3/HTTPS 검증은 후속 stage 배포에서 수행한다.
