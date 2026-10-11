# CP434 — CMS 콘텐츠 목록 복귀의 키보드 포커스

Plane MVP #42 (`b13e82b3-af4c-48c1-86cc-261c1e249e92`)의 행 편집·키보드·상태/필터 뒤로가기 복원을 연결합니다. 기존 필터, 정렬, 페이지, 보조 열은 복귀 시 보존됐지만 행의 작업 버튼이 편집 화면과 함께 제거되어 포커스가 body로 사라졌습니다.

## 제품 동작

- 편집 화면의 **목록으로**, 또는 소유한 browser Back 위치로 같은 resource/필터/페이지의 목록에 돌아오면 새 목록 조회가 완료된 뒤 정확한 `wp:N` 행의 수정/보기 버튼에 한 번 포커스를 복원합니다.
- 원래 행이 새 결과에 없거나 더 이상 열람할 수 없다면 제목 검색으로 이동합니다. 현재 읽기 전용 행은 **보기** 버튼으로 이동합니다.
- 조회 대기 중 사용자가 다른 입력에 포커스를 옮기면 그 입력을 유지합니다. 처음 SSR·deep-link 진입이나 평상시 필터 조회로는 포커스를 자동 이동하지 않습니다.
- dirty 확인 취소, busy/IME 이동 차단, inert 상태에서는 이전 행으로 이동하지 않습니다. actor, resource, 필터, 페이지 및 초기 SSR scope 변경은 이전 복귀 의도를 폐기합니다.

## 구현 경계

`ContentGridProps`의 optional `returnFocus`는 클라이언트 내부의 ID/token/기존 포커스 origin만 전달합니다. API DTO를 바꾸지 않으며 이 값은 URL/history/storage에 저장하지 않습니다. 부모는 현재 scope와 목록 navigation을 비교하고, 그리드는 새 결과의 resource/ID/열람 권한 및 현재 DOM을 확인합니다. token은 한 번 소비되어 뒤늦게 IME/inert가 풀려도 재시도하여 포커스를 가져오지 않습니다.

기존 AnimalWorkspace의 명시적 이동과 사용자 포커스 보존 관례를 따릅니다. 초점 변경은 source/CAS 권한 proof가 아니며 저장·복원·사진·게시 상태·서버 조회 정책을 추가하거나 변경하지 않습니다.

## 증거

실제 AuthenticatedWorkspace와 ContentGrid를 연결한 최초 세 시험(정확한 행, 사라진 행, known Back)이 모두 실패했습니다. `artifacts/next-cms-cp434-list-focus-red.log`. 수정 후 새 필터/페이지 조회, 권한·초기 scope 교체, dirty 취소, 입력 중 응답, inert/IME 및 현재 읽기 전용 행을 검증합니다. IME는 synthetic composition 이벤트이며 실제 OS IME 시험을 주장하지 않습니다. Vitest는 Node 24.21.0과 `--maxWorkers=1`로 실행합니다.
