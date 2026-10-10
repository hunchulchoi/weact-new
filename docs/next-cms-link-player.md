# Next CMS 링크 카드 선택 재생 — CP76

Plane #47/M10의 유튜브 선택 재생 체크포인트다. Next 편집기와 기존 공개 WordPress
테마의 승인된 링크 카드에 **동영상 보기 / 동영상 닫기**를 제공한다. v1/v2/v3 저장 형식,
native writer·KSES·revision·미디어 참조 계약은 변경하지 않는다.

## 동작과 저장 경계

- 저장된 canonical `https://www.youtube.com/watch?v=ID`와 11자리 영상 ID만 사용한다.
  일반 사이트, 임의 embed 주소, query 추가, provider HTML은 플레이어 입력이 아니다.
- 처음에는 iframe이 없다. 버튼을 누른 뒤에만 아래 고정 주소를 iframe으로 요청한다.
  외부 스크립트·oEmbed·player API·preconnect·추가 이미지 조회는 하지 않는다.

  `https://www.youtube-nocookie.com/embed/ID?autoplay=0&playsinline=1&rel=0`

- 클릭 뒤 `loading=eager`를 적용한다. `allow`는 `encrypted-media; picture-in-picture;
  fullscreen`, sandbox는 `allow-scripts allow-same-origin allow-presentation`이다.
  `referrerpolicy=strict-origin-when-cross-origin`으로 YouTube의 origin 식별을 보존한다.
  autoplay 권한을 부여하지 않는다. `rel=0`은 관련 동영상을 같은 채널로 제한하며
  관련 동영상 자체를 모두 숨긴다는 뜻은 아니다.
- 플레이어·버튼은 일시적인 DOM이다. Tiptap NodeView의 `getHTML`, clipboard serializer,
  native 저장에는 포함하지 않는다. 저장·재열기는 원래 정적 카드로 돌아온다.
- 같은 카드에 iframe은 하나다. 닫기는 iframe을 제거하고 보기 버튼으로 포커스를 돌려준다.
  제목·URL 변경, 카드 삭제, 편집기 종료·재열기에서는 기존 플레이어를 제거한다.
- 편집기는 저장 중·한글 조합 중·권한 상실·바깥 inert 상태에서 열기를 막고 열린 플레이어를
  닫는다. reset 이벤트, editor transaction 및 기존 inert observer로 상태를 반영한다.
  기존 원문 링크와 편집기 **유튜브에서 보기** 링크로 직접 이동할 수 있다.
- 공개 테마는 `.cms-body`의 직접 자식인 exact native 카드만 확장한다. 카드·제목·출처·
  조회시각·managed 사진을 검사하며 변경·제거·inert 상태를 관찰한다. 정형 카드가 아니면
  기존 표시를 유지한다. 스크립트는 로컬 파일이며 콘텐츠 해시로 버전을 부여한다.
- 플레이어는 카드 전체 폭의 별도 행이다. 375/1440 화면에서 넘침 없이 최소 200×200을
  확보한다. 사진은 기존 작은 썸네일이며 500px 이하의 모바일 규칙을 유지한다.

공식 근거: [YouTube 플레이어 파라미터](https://developers.google.com/youtube/player_parameters),
[개인정보 보호 강화 모드](https://support.google.com/youtube/answer/171780?hl=en),
[임베드 클라이언트 식별과 Referer](https://developers.google.com/youtube/terms/required-minimum-functionality#embedded-player-api-client-identity).

## TDD 및 검증

- helper 미구현 RED, 기존 편집기 버튼 누락 RED, CP75 production image의 브라우저 RED를
  먼저 확인했다. helper 12개·실제 BlogEditor 18개가 GREEN이다. 공개 스크립트는 카드 제거·
  정책 변경·inert·제어 문자 RED를 거쳐 Node 34개가 통과했다.
- 최종 Next 전체 테스트: 94파일 중 93파일/2,204개 PASS, 네트워크 opt-in 1개 기본 skip.
  같은 최종 소스에서 실제 example.com DNS/TLS opt-in을 별도 실행해 1개 PASS했다.
  합계 2,205개 PASS다. TypeScript와 production build도 통과했다.
- 최종 production image의 loopback 편집기 브라우저 10개 PASS(10.864초). 375/1440에서
  클릭 전 요청 0, 클릭 뒤 정확한 iframe URL, 중복 방지, 닫기·포커스, 정적 복사·저장·재열기,
  기존 카드 붙여넣기·메타·썸네일 회귀를 확인했다. 원문 anchor 검사는 새 보조 링크와
  구분하도록 `:scope > a`로 좁혔으며 기존 URL 검증을 유지한다.
- 공개 테마·asset-version·합성 공개 브라우저 회귀 16개 PASS(10.540초), skip 없음.
  공개 브라우저는 375/1440 × v1/v2/v3를 확인한다. 플레이어 URL은 브라우저에서
  로컬 HTML로 intercept했다. 실제 YouTube 영상 재생·삭제/비공개 영상·오류 153·
  cross-origin 플레이어 내부 상태를 검증한 것은 아니다. 원문 링크는 항상 유지한다.
- CP76은 DB/S3 쓰기 0이다. 실제 stage 저장 검증은 CP75의 별도 증거다.
  CP75 요약 3곳의 최종 전환 명칭을 실제 stage 시나리오인 **일반 링크 왕복**으로 정정했다.
  썸네일 제거 후 v2 전환은 편집기 테스트 증거이며 그 stage 시나리오와 구분한다.
- readiness 200/writesEnabled=false, metadata/thumbnail GET·HEAD 405, 익명 POST 401,
  fixture 문자열 쿠키의 닫힌 gate POST 503을 확인했다. 이는 실제 인증 세션 검증이 아니다.
  WP/Next 쓰기 scope는 계속 disabled다.

증거: `artifacts/next-cms-cp76-node-final.log`, `next-cms-cp76-real-network.log`,
`next-cms-cp76-player-final-green.log`, `next-cms-cp76-typescript.log`,
`next-cms-cp76-build.log`, `next-cms-cp76-browser-all.log`,
`next-cms-cp76-player-browser-proof.json`, `next-cms-cp76-public-player-node.log`,
`next-cms-cp76-public-theme-regression.log`, `cp76-public-player-browser.json`,
`next-cms-cp76-runtime-closed.json` (모두 `artifacts/` 안에 있다).

## 남은 범위

oEmbed 조회, 실제 두 계정 인증 BFF/공개 Next 검증, OS IME 및 고객 인수 검수,
실제 자료 쓰기·단일 쓰기 경로 전환·G4/G5/main 전환은 완료 증거가 없다.
관련 broad issue를 이 체크포인트만으로 Done 처리하지 않는다. Plane 정리와 체크포인트
기록은 별도로 위임한 Devin이 담당한다.
