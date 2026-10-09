# CMS 초기 자료 이관 — 2026-10-09

## 반영 결과

- 소개·봉사 참여·후원·활동 소식 안내 4페이지.
- 상세 출처를 검증한 소식 9건: 소식 5, 공지 2, 활동 보고 2.
- 본문 사진 17개를 기존 stage MinIO에 원본과 4종 WebP 파생으로 저장. 활동 안내와 소식이 같은 사진을 공유하는 경우 첨부를 재사용.
- 기존 도메인 소식 3건의 UUID와 동물·소식 관계 유지.
- 재실행 결과 신규 페이지·글·사진 0, 기존 문서 13개 보존.
- 공개 동물 155개 유지, CMS 합성 테스트 잔여 fixture 0, 공개 읽기 모델 동기화 오류 없음.

원문에 없는 수치·연도·지원 내용은 제외했습니다. 게시일이 원문에서 확인되지 않은 글은 원래 게시일을 NULL로 보관합니다. WordPress 내부 게시 시각과 수집 글의 원래 게시일을 구분합니다.

`collection/cms-posts-full.json`은 전체 게시판 목록 800건의 후속 수집 자료입니다. 초기 9건 외의 791건은 `list_only`이며 상세 본문 이관을 완료했다는 의미가 아닙니다. 이 파일은 초기 이관 CLI 입력과 분리했습니다. UI 아이콘과 비디오 자리표시자는 본문 사진으로 취급하지 않습니다.

## 실행

기존 stage DB와 MinIO를 연결한 로컬 WordPress에서 실행했습니다. `wpcli`는 FPM과 같은 uid 33을 사용합니다.

```sh
docker compose --env-file .env --env-file .env.runtime run --rm -T --no-deps --user 33:33 \
  -e WEACT_CMS_IMPORT_ALLOW=1 wpcli eval-file /workspace/scripts/migration/import-cms.php

docker compose --env-file .env --env-file .env.runtime run --rm -T --no-deps --user 33:33 \
  wpcli eval-file /workspace/scripts/migration/cms-report.php
```

CLI는 staging·weact-new 범위를 확인하고 입력 전체를 검증한 뒤 쓰기 시작합니다. 최대 40개 입력과 서로 다른 고정 페이지 4개가 필요합니다. 이미 존재하는 출처 문서는 운영자 편집을 보호하기 위해 덮어쓰지 않습니다. 실패한 이관 초안은 동일한 입력 fingerprint·작성자·본문·제목이 유지된 경우만 재개합니다. 일부 사진 다운로드 실패는 결과의 `images_skipped`로 보고합니다.

## 검증

- focused offline suite 22 tests GREEN: CMS, media, import, theme, readmodel, domain, HTML cache, asset versions.
- 실제 Chrome 운영자: native media upload → 표·갤러리·사진 초안 저장 → 편집기 재열기 → 블록 유효성·이미지 디코드 → 로그인 미리보기 → 공개 → autosave 비공개 미리보기 → 숨김 → 글·사진 접근 차단. 합성 계정·글·첨부와 원본/파생 객체를 해당 run의 소유권 확인 후 정리.
- 이관 문서 13개의 블록 에디터 유효성, 본문 사진 17개 디코드, 모바일 375px에서 가로 넘침 없음, 소식/공지/활동 보고 분류 수와 잘못된 페이지404 확인.
- 한국어 WordPress 편집기 번역 설치·활성화.

테스트 원본·비밀·로그인 세션·인증 URL은 커밋하지 않습니다. 전체 회귀 테스트 완료를 뜻하지 않습니다.
