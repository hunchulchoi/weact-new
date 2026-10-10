# CP106–107 미리보기 사진 모듈

MVP #60/#59. 저장된 정본 본문에 연결된 사진을 현재 문서·사용자 권한으로 읽는 서버 모듈과 사진 컴포넌트, private GET 중계를 구현했다. 이 단계에서는 기존 미리보기 모달에 아직 연결하지 않았다. 공개 글의 읽기 전용 detail이 responsive 표시 HTML을 반환해 native photo identity를 잃는 경우도 후속 canonical 읽기 경로로 보완해야 한다.

입력은 resource/id/documentVersion/attachment/uuid/assetVersion/sha 식별자다. URL·S3 키·임의 HTML에서 사진 권한을 만들지 않는다. source는 인증→정본 본문→사진 라이브러리→바이트→라이브러리→인증→정본 재검사를 전체 5초 안에 수행한다. 현재 정본에 없는 pending upload를 허용하지 않는다. native media의 현재 view/body reference/fence 검사와 byte SHA를 재사용하며 metadata/본문/권한이 변경되면 거절한다.

WebP RIFF 전체 길이·허용 chunk·단일 frame·SHA256·sharp metadata 및 실제 pixel decode를 확인한다. 최대 20MiB, width≤960/height≤16384/40M pixels로 기존 producer 정책을 따른다. 800×1200 세로 사진도 정상이다. timeout 시 stream과 sharp decoder를 정리한다. 이미 시작된 libvips 계산의 즉시 취소까지 증명한 것은 아니다.

GET `/api/cms/content/wp%3A{id}/preview-photo`는 정확한 6개 query만 받는다. 잘못된 percent/UTF8, 중복 필드, 비정규 정수, 다른 owner 경로, 외부 browser origin을 거절한다. 응답은 private/no-store/Vary Cookie/noindex, image/webp와 길이·검증된 크기 header이며 URL·ETag를 반환하지 않는다. method 405와 익명 401은 upstream 없이 응답한다. HTTP 전체 제한도 5초다.

사진 컴포넌트는 검증된 identity와 바이트 callback만 받는다. SHA·전체 WebP 구조·브라우저 decode와 크기를 다시 확인한 후 Blob URL로 표시한다. 사용자/문서/사진 version 변경 시 이전 화면을 즉시 비우고 abort/revoke한다. 이전 scope의 늦은 401/403은 새 화면에 영향을 주지 않는다. 로딩 상태와 실패 안내를 제공하며 전체 화면 제한은 15초다.

TDD 서버49 PASS/관련274 PASS, 사진 UI56 PASS, HTTP32 PASS, 타입 검사 PASS다. missing module과 decoder 정리 누락·Blob 중복 정리·portrait 높이 제한 오류의 실제 RED 후 수정했다. source native read 관련 기존 97 assertions도 통과했다. 브라우저 decode는 단위 테스트 stub으로 동작을 확인했으며 실제 브라우저 사진 수용은 아직 아니다.

Root 정확한 Git index archive에서 전체 Next 4,464 PASS/1 skip, 타입 검사, standalone Docker 빌드 PASS다. 개발 중인 부모 화면 연결과 native canonical 형식 변경은 이 archive에서 제외했다.

## CP110 모달 연결

정본 형식을 명시해서 본문과 사진 identity를 보존한다. 읽기 전용 사용자는 현재 제목과 저장된 정본만 미리보기하며, 편집 권한이 있는 사용자는 저장 전 본문과 정본에 연결된 사진을 확인한다. 사진 메타데이터는 6개 필드와 순서를 검증한 뒤 figure/caption/table 구조를 React 트리로 렌더링한다. HTML 문자열 분할이나 임의 이미지 URL은 사용하지 않는다.

사진 요청은 최대 2개 동시 실행하며 대기 중인 사진은 실행 허가 후 시간 제한을 시작한다. 창 닫기·문서 변경·권한 철회 시 대기열, 진행 요청과 Blob을 정리한다. StrictMode에서 cleanup 이후 중복 GET 8개가 발생하는 실제 RED를 수정했고, 숫자 메타데이터의 지수/소수/-0 표현도 실제 RED 후 거절하도록 했다.

서버 관련 486개 및 UI 관련 167개 테스트, 타입 검사를 통과했다. 실제 stage 사진 HTTP·브라우저 검증은 별도의 CP112 시험 자료로 수행한다. 이 기록은 공개 사이트 전환 완료를 뜻하지 않는다.

Root CP110 정확한 Git index archive 전체 Next 4,539 PASS/1 skip, 타입 검사 및 standalone Docker 빌드 PASS. 공개 콘텐츠·독립 검색·사진 검수 fixture의 병렬 작업은 이 archive에 포함하지 않았다.

CP110 stage 배포 최종 검수 PASS: refs/tags/next-cms-cp110-stage-readonly / d30e8cc4b5618168b117bdd03cf67e99c4dde028. 초기 준비 중 service-not-healthy 및 cold admin-mismatch 검사 결과는 실패로 보존했고, 이후 실제 Next HTML/assets/private-no-store/noindex와 3개 healthy 서비스를 확인했다. 원래 favicon hash도 일치했다. CP112 native+HTTPS+실제 Chromium 사진 decode/닫기 정리는 별도 검수 문서에 기록했다.
