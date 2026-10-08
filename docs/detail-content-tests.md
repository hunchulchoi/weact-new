# 상세 콘텐츠 테스트 (WK158999-11)

작성 2026-10-09 · 담당 Devin c344. 소유:
`tests/test_detail_content.py`, `tests/php/detail-content-integration.php`,
본 문서. stage 대상이며 `WEACT_STAGE_TEST_ALLOW=1` + `weactnew_` prefix +
본인 `WEACT_TEST_RUN_ID`(uuid) 합성 row만 사용하고 finally로 정리한다.

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p 'test_detail_content.py' -v
```

`detail-content-integration.php`는 `WEACT_TEST_MODE`로 동작이 나뉜다:
`full`(기본, 전체 assertion + finally cleanup) / `setup`(합성 개체+영상
생성·publish 후 `WEACT_TEST_ANIMAL=<uuid>` 출력, row 유지) /
`cleanup`(`WEACT_TEST_UUID` 지정 row + run 사용자 삭제). Python 측이
setup → 브라우저 검증 → cleanup 순서로 호출한다.

## 최신 결과 (2026-10-09): `Ran 3 tests — OK` (12.039s)

root 구현 완료로 전부 GREEN. manage GET은 canonical `url`
(`www.youtube.com/watch?v=ID` / `vimeo.com/ID`) + computed `provider` +
`embed_url`(nocookie/vimeo player 호스트)을 반환하고, 공개 상세는
구조·중성화·품종·체격·상태 변경일을 표기하며, 영상은 클릭 전 iframe·외부
요청 0 / 클릭 후 allowlist iframe만 동작한다. Pretendard CDN이 제거되어
클릭 전 외부 요청 0이 실제 충족됨을 확인했다.

계약 메모: `provider`는 대소문자를 구분하지 않고 비교한다(root 구현값
`YouTube`; 의미값만 검증).

## RED 기록 (2026-10-09): `Ran 3 tests — FAILED (failures=3)`

### test_detail_content_integration (PHP, eval-file)

- RED였음 → GREEN: 첫 실행은 `Manage GET returns videos: [0,3]`에서 실패.
  구현 후 검증됨: manage GET `videos` 3건(canonical url+provider+embed_url
  +label),
  공개 상세 JSON에 `rescue_date`/`rescue_location`/`rescue_project`/
  `adoption_changed_at`, stale `expected_version` 거부 후 videos 보존,
  `Weact\ExternalVideo::normalizeEntries` 존재, 거절 케이스:
  javascript:/userinfo/명시 포트/호스트 스푸핑/임의 호스트/traversal/
  11자 미만 ID/중복(youtu.be와 watch 동일 ID)/4건 초과 — 각각
  normalizeEntries와 save 양쪽에서 거절 + 데이터 불변.

### test_detail_facts_render_new_fields (브라우저)

- RED: 상세 `.facts`에 중성화/품종/체격/구조 필드 부재
  (현재 동물 종류·성별·나이·체중만). 기대: 중성화/품종/체격 +
  구조일/구조 장소/구조 프로젝트 + 입양 상태 변경일 표기.
- 라벨 문구는 root 확정 시 그대로 사용; 현재 assertion은 '중성화','품종',
  '체격','구조' 포함 + 저장된 값('코리안 숏헤어','합성 구조 장소',
  '합성 프로젝트') + 본문에 '변경' 문자.

### test_video_iframe_click_gate (브라우저)

- 이미 GREEN인 부분: 클릭 전 `iframe` 0개 + youtube/vimeo 계열 요청 0건.
- RED: `[data-video]` 버튼 미렌더(0개). 기대 계약: 버튼 클릭 시에만
  iframe 생성, src는 `youtube-nocookie.com`/`player.vimeo.com`만 허용,
  클릭 후 발생한 외부 요청도 같은 allowlist 내.
- `[data-video]` 선택자는 임의 계약 — root가 다른 마크업을 쓰면
  selector만 조정한다(테스트 소유).

## 제약·메모

- stage row는 본인 run id의 `합성 상세-<run8>` + `weactnew-detail-<run12>`
  사용자뿐. `finally`/cleanup 모드로 external_links·animal_media·
  animal_state_events·animals·user 정리. 다른 데이터/버킷 불변.
- 브라우저 컨텍스트: facts 테스트는 localhost 전용 라우트, video 테스트는
  localhost + video allowlist만 통과(나머지 외부 abort — CDN 폰트는
  페이지 자체 자산이라 클릭 전후 스냅샷으로 분리해 판정).
- publicProjection에 버전/actor/original_key 같은 내부 필드 불포함은
  기존 `test_public_http.py`가 커버한다(중복 assertion 없음).
