# Next CMS 목록·관리자 메뉴 조회 중 권한 철회 — CP78

CP77의 이력 조회 재검사에 이어 `CmsBridge::items`와 `workspace`의 읽기 경합을 수정했다.
목록을 읽거나 관리자 메뉴의 작업 권한을 계산하는 동안 세션·개인 권한이 철회되면,
이전 제목·건수·작업 버튼을 응답하지 않는다. Next 코드와 production 이미지는 CP76 그대로다.

## 동작 계약

- 내부 snapshot은 사용자 ID·역할·native capability·개인 정책이다. 응답에 넣지 않는다.
- 목록은 기존 최대 5,000행 조회와 정렬 뒤, 페이지·전체 건수 응답 전에 온라인 세션과
  resource.view를 다시 검사한다. snapshot이 달라지면 해당 요청은403이다.
- 관리 메뉴는 최초 작업 목록과 재조회한 목록을 비교한다. 작업 권한 계산 뒤에도 세션을
  다시 확인해 토큰 철회나 create grant 변경으로 오래된 버튼이 노출되는 것을 막는다.
- 토큰 철회·비활성화는401, view/read/역할/정책 또는 작업 목록 변경은403이다.
  일부 권한만 바뀐 경우에도 진행 중이던 요청은 거절한다. 다음 안정된 요청에서는 남은
  승인 메뉴를200으로 반환한다. 같은 resource의 승인된 다른 작성자 글 조회는 유지한다.
- 정렬·페이지·읽기 전용 작업 표시를 유지한다. 모든 정본 변경의 동시성 제어를 대신하는
  계약은 아니며 실제 stage 요청 중 철회 시점을 주입한 검증도 아니다.

## TDD와 회귀 검증

실제 PHP 행동 RED는 목록 조회 중 토큰 철회 후에도 제목을 반환하는 것으로 실패했다.
고정 PHP 이미지와 network:none에서 새48 assertions, CP77 이력28·기존 bridge52·이력45,
총173 assertions를 통과했다. 조회·정렬 중 토큰/비활성화/read/view/edit/역할/capability
변경과 메뉴 작업 계산 중 create grant 철회, 정상 공유 보기와 안정된 재요청을 포함한다.
Root 최종 offline 회귀는 **29 tests / 1.032초 PASS**다.

두 새 계정의 Next BFF→WP REST→원격 stage DB/MinIO 회귀는 **5 tests / 115.208초 PASS**다.
업로드2·신규 S3객체10·canonical writes4이며, 두 계정의375/1440 화면에서 저장 사진 로드와
overflow 부재를 확인했다. 권한/세션 철회 거절, 교차 계정 pending 사진 격리, 승인된 저장
사진 공유 보기와 재시도 무변경도 통과했다. 비밀번호 로그인 폼은 검증하지 않았다.

각 fixture의 users/posts/media/projections/options/S3objects 잔여0이다. generated_at 제외
16 custom tables를 포함한 scoped census는 baseline과 일치, changedSections=[]다.
이 census는 전체 본문·메타·사진 bytes 백업이 아니다. 고객 자료 쓰기는0이다.
임시 컨테이너3·네트워크1을 소유권 label 확인 후 정리하고 CP76 닫힌 preview를 복구했다.
실제 WP/Next 쓰기 gate는 disabled이며 ready200/writesEnabled=false와 링크 API의
405/익명401/닫힌 gate503을 다시 확인했다. 로컬 DB·MinIO를 생성하지 않았다.

HTTP harness는 증거 파일 체크포인트를 cp77/cp78만 허용해 이전 PASS 기록을 덮어쓰지 않는다.
fixture 생성 전에 정확한 두 소유 UUID를 증거에 남겨 중단 후 제한된 정리를 가능하게 한다.
파일명 검증의 RED는 이미 커밋된 CP77 harness와의 비교이며, 제품 PHP 경합의 RED와 구분한다.

증거: `artifacts/next-cms-cp78-list-refresh-{red,green}.log`,
`next-cms-cp78-offline-final.log`, `next-cms-cp78-http-{stage.log,proof.json}`,
`next-cms-cp78-census-comparison.json`, `next-cms-cp78-http-stack-cleanup.json`,
`next-cms-cp78-runtime-closed.json`.

## 다음 범위

실제 HTTP의 managed revision 복원, 로그인/복구/패스키/위임, 실제 OG 사진 업로드,
고객 corpus 전수 왕복, OS IME, 공개 Next와 단일 writer cutover는 남아 있다.
Plane 정리·체크포인트 기록은 Devin에게 위임한다. 이 검증만으로 broad issue를 Done 처리하지 않는다.
