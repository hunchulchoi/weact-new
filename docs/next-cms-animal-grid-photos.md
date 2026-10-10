# CP101 개체 목록 사진

MVP #42. 현재 목록의 최대 24개 개체 `(id,version)`를 하나의 GET metadata batch로 조회한다. native는 현재 개체 열람 권한, 버전, 연결된 사진 행과 actor 권한을 응답 전에 다시 읽는다. 준비 완료·사용 권한 확인된 사진 중 첫 `card_320`을 선택하며 없으면 null이다. metadata에는 S3 키·원본 URL·사진 bytes를 넣지 않는다.

`/api/cms/animals/thumbnails` 중계는 인증→목록→권한 재검사 전체 5초 제한이다. UTF8·원본 정수·중복 JSON key·원본 query escape·owner 순서/버전·정사각 카드 manifest를 검증한다. 최대 응답은 512KiB로 기존 500자/2000UTF8 byte alt와 24개 JSON escaping을 허용한다. GET 이외 405, private/no-store/Vary Cookie다.

화면 사진 열은 이름 옆에 고정한다. 데스크톱 80px, 500px 이하 48px다. null은 `사진 없음`, 실패는 `사진 조회 불가`로 표시한다. 사진 bytes는 기존 private photo endpoint에서 최대 2개씩 읽고 SHA256·WebP RIFF·크기·manifest를 검증한 뒤 Blob URL로 표시한다. 이름 편집·상세 이동을 막지 않는다. 페이지/필터/actor/버전 변경 시 이전 작업을 중단하고 Blob URL을 폐기한다. 늦은 이전 응답으로 새 목록을 지우지 않는다. 현재 권한 401/403이면 부모 화면도 비운다.

TDD: native 없는 구현 RED→184 assertions PASS 및 기존 photo 계약 PASS. BFF 신규82건·관련318건 PASS, 누적 deadline/정지 reader/늦은 fetch 실패 후 수정 검증. UI 기본 기능3건 RED 및 transport10건 RED→신규48건·관련231건 PASS. 기존 독립 navigation/name 테스트 4파일은 새 사진 provider만 mock했고 실제 Workspace 통합 신규 테스트는 provider를 사용한다. 새 서버/화면 타입 검사 PASS.

이 단계는 고객 사진의 실제 브라우저 표시나 전용 stage HTTP 수용 완료 기록이 아니다. native metadata 전용 stage qualification은 CP103에서 별도로 개발한다. 단일 HTTP batch이며 DB query 한 번이라는 의미는 아니다.

Root exact Git index archive의 전체 Next 4,194 PASS/1 skip, 타입 검사, standalone Docker 빌드 PASS. native 사진/썸네일/집계 및 배포·계획 계약 27건 PASS. 이 archive에는 CP102 파비콘 라우팅 수정이 포함되며 개발 중 CP103/CP104 코드는 제외했다.

원격 stage는 `next-cms-cp101-stage-readonly` / `cae12d27e25e929a259110ad8d3dbf2b48b15120`으로 배포했고 stack38 active 및 Next/WordPress/nginx healthy를 확인했다. `/admin`은 HTTPS 200과 Next assets, 익명 animals/thumbnails BFF는 401/private/no-store다. Vary는 RSC 행과 별도 Cookie 행 모두 존재하므로 header의 모든 값을 합쳐 확인해야 한다. `/favicon.ico`는 200/image-x-icon 4,286 bytes이며 원래 위액트 파일 SHA256 `76b56e0fe2df905894c3f3c735b7fc3f2f96179c7995623d4c6f705f76afdb48`과 일치했다. write gate는 닫혀 있다. 이는 인증된 브라우저 사진 표시 수용을 대신하지 않는다.
