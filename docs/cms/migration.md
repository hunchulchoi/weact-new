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

## 추가 게시글 분할 이관

수집 중인 파일을 직접 입력으로 쓰지 않고 원자적으로 저장된 JSON을 별도 스냅샷으로 고정합니다. `prepare_cms_details.py`로 전체 목록과 기존 9건의 출처 식별자를 대조하고, 최대 40건씩 분리합니다. 게시판·글 번호와 일치하는 JPEG/PNG/WebP 사진만 허용하며 UI 이미지와 중복 참조는 제외합니다.

- 실제 본문 발췌는 출처·제목·분류·관찰시각·게시일이 일치하는 보완 자료만 사용하고 `source_excerpt`로 표시합니다. 첫 문단 최대 300자와 짧은 요약을 보존하며 전체 내용은 원문으로 연결합니다.
- 공통 템플릿 본문은 중립적인 원문 안내로 바꾸고 `source_linked_summary`로 기록합니다. 상세 본문을 모두 이관했다고 표시하지 않습니다.
- 현재 사진 이관은 기존 초기 이관과 같은 글당 대표 사진 최대 2장입니다. 전체 사진 URL 목록은 배치 파일에 보존합니다.
- 출처 URL이 이미 존재하는 글과 운영자가 편집한 글은 덮어쓰지 않습니다. 이관의 원래 출처를 별도 메타에 보존해 공개 출처 링크를 지워도 같은 글을 재생성하지 않습니다.

변경 전 `WEACT_CMS_BACKUP_ALLOW=1 wp eval-file /workspace/scripts/migration/backup-cms.php`의 stdout을 비공개·git 제외 파일(0600)로 보관합니다. 배치는 다음과 같이 명시적으로 지정합니다.

```sh
docker compose --env-file .env --env-file .env.runtime run --rm -T --no-deps --user 33:33 \
  -e WEACT_CMS_IMPORT_ALLOW=1 \
  -e WEACT_CMS_POSTS_FILE=/workspace/collection/cms-details-applied/batch-001.json \
  wpcli eval-file /workspace/scripts/migration/import-cms.php
```

이 모드는 고정 페이지와 기존 seed 입력을 실행하지 않습니다. 명시한 파일이 잘못되거나 비어 있으면 종료하고, 전체 배치의 날짜·출처·본문·사진을 DB/S3 쓰기 전에 검증합니다. 실행별 생성·보존·사진·실패 수를 기록하고 같은 배치를 재실행해 중복이 생기지 않는지 확인합니다.

## CP43: 언론 보도와 후속 수집

공식 언론 보도는 `press_read.php`의 board 19만 허용합니다. 기존 800건 중 최초 9건·1차 준비 400건을 제외한 구조 동물 소식 391건은 `collection/cms-details-remaining`, 추가 언론 보도 55건은 `collection/cms-press-applied`에 최대 40건씩 동결했습니다. `*-input`의 원본 입력·보강·출처 목록·제외 목록·provenance와 각 manifest의 SHA256으로 다시 준비할 수 있습니다.

준비된 본문은 원문 일부 발췌 또는 출처 안내입니다. 확인되지 않은 게시일을 생성하지 않으며, 수집기 안내·HTML 수집 잔재는 발췌로 표시하지 않습니다. 전체 사진 주소는 동결 자료에 보존하고, 실제 CMS 이관은 글당 대표 사진 최대 2장을 내려받아 검사한 뒤 stage 저장소로 옮깁니다. 이관 완료 건수와 사진 수는 실행 receipt 및 `cms-report.php`로 확인하며, 준비 완료와 이관 완료를 구분합니다.
