# CP105 격리된 읽기 검수 계정

MVP #73의 인증된 stage 검수 준비 도구다. 원격 stage WordPress 환경에서 소유 UUID로 합성 계정 2개와 draft 구조 글 4개를 만든다. 각 계정은 자신의 글 2개만 읽는다. 전체 역할을 바꾸지 않고 per-user 편집·게시·삭제·계정·업로드 권한을 명시적으로 거절하며 native/Next write gate를 열지 않는다. 실제 고객 계정 인수·권한 위임(#72)과 일반 WordPress 전체 격리 합격을 의미하지 않는다.

fixture는 staging/weactnew_/weact-new/정확한 공개 origin/worker0/writeScopedisabled를 확인한다. 원격 FPM의 DB `mariadb:3306`, S3 `http://minio:9000` 환경은 전용 internal opt-in으로 실행한다. 로컬에서 원격 DB를 사용하는 별도 모드도 명시적 opt-in이 필요하다. 무표식 부분 계정·다른 소유자·예상하지 않은 자식/참조·변형된 fixture는 정리 대상으로 채택하지 않는다.

setup/verify/session/cleanup의 정확한 프로토콜과 지속 proof를 제공한다. 세션은 AES-GCM 봉인 값으로만 반환하고 `openSession(run,actor,sealed)`은 소유권·만료·단일 native 세션을 확인한 후 trusted 호출자 메모리에 쿠키를 반환한다. Root의 검증 과정에서 쿠키/봉인 값은 출력·파일·proof에 기록하지 않았다. 실패 시에도 exact ownership cleanup과 고객 해시 비교를 수행한다.

TDD missing fixture/전송 및 소유권 RED→오프라인 8 PASS/기본 stage 1 SKIP. 이전 격리·계정 관련 회귀 포함 23 PASS/2 SKIP와 network-none 고정 PHP lint를 통과했다. Root 오프라인 재실행도 8 PASS/1 SKIP다.

Root 실제 원격 FPM+HTTPS run `d715709f-c3f5-4467-862d-6d5479be11fa`은 31.215초 PASS였다. stage runtime은 CP101 hash `cae12d27e25e929a259110ad8d3dbf2b48b15120`이다. setup은 계정2/글4/세션2, metadata user36/post20/projection4 행을 생성했다. native verify는 만료 scope·외부 계정·개체/팝업/일정 거절과 쓰기 비활성을 검증하며 전용 scope metadata만 4회 변경·복원했다. HTTP 전후 verify를 각각 실행했다.

HTTPS 19개 요청에서 두 계정 workspace/items/detail 200, 각 2개 글만 조회, 다른 계정 detail404, 개체/팝업/일정403, save503, 익명 workspace401을 확인했다. 모든 BFF 결과는 private/no-store/Vary Cookie다. 실제 remote WordPress가 발급한 세션으로 검증했으며 로컬 WP salt의 세션을 재사용하지 않았다.

고객 도메인 9개 테이블 및 고객 contents 전체 행 해시는 유지됐다. cleanup users/posts/revisions/projections/sessions/journals 여섯 영역은 모두 0이다. 고객·DDL·S3 쓰기=0이다. proof는 `artifacts/next-cms-cp105-remote-d715709f-c3f5-4467-862d-6d5479be11fa-proof.json`이다. `httpValidated=true`, `browserValidated=false`: 실제 브라우저·OS IME·사진 bytes·새 미리보기 endpoint 수용은 이 실행에 포함되지 않았다.

CP105 runtime `12e057fe4504b74414947224189893f02a83839e` / `next-cms-cp105-stage-readonly` 배포도 완료됐다. stack38 active, Next/WordPress/nginx healthy, mount0/전체 write gate disabled, 원래 파비콘 digest를 확인했다. 첫 `/admin` 확인은 Next assets/no-store 조건을 만족하지 않아 배포 수용에 사용하지 않았고, 재확인에서는 CMS title/Next assets/noindex/private-no-store와 미리보기 익명 POST401/GET405가 모두 맞았다. proof `artifacts/next-cms-cp105-stage-health.json`이다. 후속 미리보기 HTTPS run과 첫 시험 입력 실패는 `next-cms-content-preview.md`에 기록했다.
