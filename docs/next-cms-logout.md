# Next CMS 현재 세션 로그아웃 — CP80

`feat/next-cms`의 관리자 화면에 현재 로그인 종료를 연결한다. 계정과 세션의 정본은
WordPress이며 Next 계정·비밀번호 저장소를 만들지 않는다. 콘텐츠 쓰기가 disabled인
환경에서도 현재 세션 종료는 동작한다. 고객 계정과 자료를 검증 대상으로 사용하지 않는다.

## 서버 경계

`POST /api/cms/logout`은 동일 공개 origin, 선택된 native logged-in 쿠키 한 개와 빈 JSON
객체만 허용한다. 다른 method는405, 익명·모호한 쿠키는401, 외부 origin은403이다.
query·추가 body 필드·과도한 body는 거절하며, body는256bytes/5초로 제한한다.

Next 서버는 고정 원천의 `weact_cms_logout_session` admin-post action으로 native 서명·
온라인 토큰·원래 만료를 확인하고, 받은 REST nonce로 고정 native logout route에 `{}`를
보낸다. 이 로그아웃 bootstrap/응답의 nonce·actor·쿠키 값을 브라우저 JSON이나 React props에 넣지 않는다.
콘텐츠 읽기 권한 철회나 계정 비활성화 이후에도 유효한 본인 세션은 종료할 수 있다.
Application Password와 worker 인증은 사용자 세션의 대체 수단이 아니다.

WordPress는 종료 직전에 사용자 캐시를 비우고 세션을 다시 검증한다. `wp_logout()`으로
현재 토큰만 폐기한 뒤 실제 토큰 소멸을 확인한다. 제품 경로는 모든 세션 폐기를 호출하지
않는다. 성공 응답은 정확히 `{loggedOut:true}`이며 Next는 선택된 logged-in 쿠키 이름
하나만 Path=/, Max-Age=0, HttpOnly, SameSite=Lax로 만료시킨다. HTTPS에는 Secure를 추가한다.
응답은 private/no-store, Vary:Cookie, nosniff다. 실패하면 쿠키 만료 헤더를 내보내지 않는다.
원천에서 이미 폐기한 후 네트워크가 실패할 수 있으므로 모든 실패에서 토큰 유지까지
보장하지 않는다. 상태와 오류는 고정된 안전한 값으로만 반환한다.

## 편집 화면

작업 화면의 로그아웃 버튼과 접근 권한이 사라진 로그인 안내 화면의 종료 버튼을 연결한다.
안내 화면에는 서버가 쿠키 형식의 존재 여부만 전달하고 실제 actor나 쿠키는 전달하지 않는다.
익명·형식이 잘못되었거나 중복된 쿠키에는 종료 버튼을 표시하지 않는다.

미저장 입력은 확인 취소 시 그대로 유지하며 요청을 만들지 않는다. 저장·업로드·생성·복원·
휴지통·공개 설정이나 한국어 composition 중에는 종료를 시작하지 않는다. 요청 중 중복
클릭과 편집을 막고 진행 상태를 표시한다. 실패 시 입력을 유지하고 한국어 오류와 재시도를
제공한다. 응답이 성공하면 고정 `/admin`으로 이동할 때까지 잠금을 유지한다.
unmount는 요청을 중단하고 늦은 응답을 적용하지 않는다. client timeout은10초다.

## 소유 검증

테스트 전 정확한 loopback 주소·UUID와 helper 컨테이너3/네트워크1의 소유권, 실행 상태,
원격 DB, 실제 WordPress/Next 콘텐츠 disabled gate를 확인한다. helper의 기존 CP77/79
기본값은 CP76 image+fixture gate 그대로이며 CP80 image+disabled 조합을 명시적으로 선택한다.

fixture는 UUID로 표시한 새 native 계정 하나와 독립 native 세션3개만 만든다. 글·미디어·
projection·S3객체를 만들지 않는다. 비밀번호는 폐기하며 로그인 폼의 증거로 사용하지 않는다.
쿠키는 캡처된 프로세스 메모리에서만 사용하고 증거는 허용된 판정·수량·소유 UUID만 기록한다.
setup 전 실패 증거를 남기고 finally에서 정책 복구와 정확한 소유 계정·세션·journal 정리를
검사한다. fixture 정리에서만 소유 테스트 계정의 전체 토큰을 폐기한다.

PHP는 클래스 부재 RED 이후107 assertions GREEN이다. Next는 client/server/UI의 실패
테스트를 먼저 확인하고 전체2,275 tests PASS+network opt-in1 SKIP, 타입 검사와 production
image 빌드를 통과했다. 기존 standalone PHP 테스트의 Policy require와 anonymous theme
mock 누락을 보완하고 명시적 hero 이미지 입력과 assertions를 추가했다. 해당 제품 코드는
변경하지 않았다. 응답 캡처 검증을 포함한 최종 offline64 tests /3.581초 PASS다.

실제 stage **10 tests /32.944초 PASS**(protocol9+live scenario1)다. 새 계정1과 세션3에서
종료3회를 검증했다. 375px 작업 화면과1440px 권한 철회 안내의 실제 버튼을 누르고,
현재 토큰만 소멸·다른 세션 유지·재사용401·view403 이후 종료 허용을 확인했다. 마지막
비활성 세션의 workspace401과 종료200도 확인했다. 거절6개 요청의 native snapshot은
그대로다. 고객 쓰기0, fixture 계정/글/미디어/projection/options/S3 잔여는 모두0이다.

처음 live 시도는 페이지 이동 뒤 이전 fetch body를 읽는 테스트 단계에서 실패했다.
서버 직접 검증은200/토큰3→2였고 해당 테스트 fixture도 모두 정리됐다. 회귀 테스트를
추가한 뒤 UI의 실제 BFF 요청을 route.fetch(redirect0)로 읽어 원래 status/body/headers를
변경하지 않고 그대로 fulfill하는 검사로 바꿨다. 응답을 navigation 전에 검증하는
intercepted live UI 증거이며, unintercepted CDP body 검증으로 표현하지 않는다.

generated_at 제외 scoped census는 baseline과 일치하고 changedSections=[]다.16개 custom
tables의 부분 대조이며 전체 본문/메타/사진 bytes 백업은 아니다. 소유 임시 컨테이너3·
네트워크1을 정리하고 닫힌 preview를 CP80 image로 복구했다. `/api/health/ready`200과
writesEnabled=false, logout/링크 API의12개 method·익명·malformed/닫힌 gate 응답을
확인했다. WP/Next 콘텐츠 쓰기는 계속 disabled다.

증거: `artifacts/next-cms-cp80-logout-{backend-red.log,capture-red.log,http-stage.log,http-proof.json}`,
`next-cms-cp80-{node-all.log,typescript.log,production-build.log,offline-final-green.log}`,
`next-cms-cp80-census-comparison.json`, `next-cms-cp80-http-stack-cleanup.json`,
`next-cms-cp80-runtime-closed.json`.

## 남은 범위

비밀번호 로그인·메일 수신/복구·패스키·기기 철회·위임과 전체 고객 corpus 검수는 별도다.
고객 콘텐츠 쓰기, main/G4/G5 전환과 WordPress 제거를 수행한 체크포인트가 아니다.
Plane 정리와 체크포인트 기록은 Devin에게 위임한다.
