# 개체 관리자 UI · CP10

WordPress `WEACT 개체` 메뉴는 `weact_manage` 권한으로 표시하고 화면 콜백과 REST에서도
권한을 검사한다. 브라우저가 보낸 역할은 사용하지 않는다. 로그인 세션과 `wp_rest`
nonce로 요청한다. [메뉴 공식 문서](https://developer.wordpress.org/reference/functions/add_menu_page/),
[REST 인증 공식 문서](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/).

## 화면 흐름

- 이름 검색·24개 목록·새 개체 등록·수정. 기본 정보/구조와 돌봄/사진/상태 이력 분리.
- 첫 저장은 비공개 초안. 상태 변경은 사유 필수, 낙관적 version 검증으로 충돌409.
- 임시 저장·재접속 편집·로그인 전용 미리보기. 공개 전 연결 사진의 처리/권리/파생 검증.
- JPEG/PNG/WebP 다중 파일 선택 또는 끌어 놓기. 파일별 진행률·처리/실패 표시·동일 재요청 키 재시도.
- 첫 사진이 대표. 드래그 또는 위/아래 버튼 정렬·사진 설명·목록에서 제거·권리 근거 저장.
- 새 사진은 저장된 비공개 개체에 먼저 연결한 후 공개를 검증한다. 미확인 사진이 공개 검사를
  빠져나가는 부분 저장 순서 문제를 브라우저 회귀 테스트로 막았다.
- 저장 도중 편집을 잠그고 오류 시 입력을 유지한다. 사진 순서 저장은 본문 변경 표시를 지우지 않는다.
- preview 파생은 cookie+nonce 및 현재 개체/역할/연결/버전 검사. 원본 URL은 제공하지 않는다.
- 사망 옵션은 관리자에게만 표시; 서버도 운영자 요청을 거절한다. 사망이면 숨김·신청 닫힘과 축별 이력.

## TDD와 브라우저 증거

```sh
.venv/bin/python -m unittest discover -s tests -p test_domain.py -v
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p test_admin_browser.py -v
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p test_integration.py -v
```

- Admin 계약: 파일 없음 RED → 25 화면/필드/역할 assertions GREEN.
- 문자열 타입·DB 컬럼 길이·500자 사유·한국 날짜 경계 RED → Domain8 suites GREEN.
- 실제 stage Chrome: 10 PNG 중 첫 업로드 실패 주입 → 실패 파일만 재시도 → 10개 고유 사진,
  alt/순서 저장 후 reload 동일. 미확인 사진 공개 거절·draft404, 권리 확인 후 공개200/WebP,
  익명 private preview401/403, 숨김 뒤 상세/이전 이미지404, 두 편집 창 충돌409·입력 유지.
- 390px 가로 넘침 없음, 데스크탑/모바일 화면은 `artifacts/admin-desktop.png`,
  `artifacts/admin-mobile.png`. 10파일 흐름 영상은 `artifacts/admin-flow.webm`.
  Playwright1.63+system Chrome. context를 닫은 뒤 영상 저장, browser 종료 순서를 따른다.
  [영상 기록 공식 문서](https://playwright.dev/python/docs/videos).
- browser run은 무작위 UUID 이름/파일명으로 합성 자료만 만들고 정확히 자신의 자료만 정리한다.

## 남은 범위

자동 worker scheduler와 자동 orphan GC는 후속이다.
CP11에서 새 업로드의 소유 개체·최초 연결 시각을 저장하여 미연결 업로드 재접속 복구를 추가했다.
처리 대기/실패 사진은 처리 재시도 버튼을 표시하며, ready 사진은 로그인 전용 파생 미리보기를
제공한다. 운영자는 자신이 올린 사진만 복구하고 관리자는 해당 개체의 미연결 사진을 확인한다.
한 번 연결한 뒤 제거한 사진은 복구 목록에 다시 나타나지 않는다. 기존 owner 정보가 없는
1.3 이전 업로드는 자동 추정하지 않는다. 기존 원본/작업은 보존한다.
실제 운영자 전체 권한 매트릭스와 운영 CDN 검수는 별도 진행한다.

명예의 전당은 1.5에서 일반/명예 분류 select로 추가했다. 실제 boolean으로 전송하며 재접속 시 0/1 select로 복원한다. 보호·입양·신청 상태는 별도로 설정한다.
