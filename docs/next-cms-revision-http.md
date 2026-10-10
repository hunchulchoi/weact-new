# Next CMS managed 이력의 실제 HTTP 복원 — CP79

CP66의 managed 이력 계약을 CP77 임시 스택에서 실제 Next BFF→WordPress REST→원격
stage DB/MinIO 경로로 검증한다. 새 owner와 control 계정만 사용하며 native edit/upload
capability는 주지 않는다. native WP가 만든 logged-in 세션을 사용한다. 비밀번호 로그인
폼이나 고객 계정/자료의 복원을 증명하는 검증은 아니다.

## 실행과 소유권

기존 `scripts/fixtures/next-cms-revisions.php`와 stage 시나리오를 재사용한다. owner에만
같은 run/resource의 만료되는 생성·발행·복원 grant를 부여한다. 날짜가 있는 native 신규
초안을 BFF로 생성하고, 실제 업로드한 두 사진으로 과거 갤러리·표·대표사진을 구성한다.
원격 stage DB와 MinIO를 사용하며 로컬 DB·저장소 서비스는 만들지 않는다.

runner는 기존 stage/revision opt-in 외에 HTTP opt-in을 요구한다. fixture를 만들기 전에
정확한 `http://127.0.0.1:18082`와 외부 v4 UUID, CP77 helper의 network+3 containers 소유
label·이름·실행 상태·단일 네트워크·fixture gate·loopback port·원격 DB를 확인한다.
검사 실패는 비밀 Docker 환경값을 오류로 내보내지 않는다.

fixture 생성 전 증거 파일에 정확한 소유 UUID를 남긴다. 실패해도 잔여 수량/FAIL을 남기고,
정리에 실패하면 recovery UUID와 cleanupFailed를 유지한다. 증거는 allowlist의 판정·수량·
소유 ID만 허용한다. 응답은 크기·UTF-8·중복 JSON 키·쿠키/nonce 노출을 검사하며 redirect를
따라가지 않는다. 외부 계정이나 검색 결과를 이용해 정리 대상을 확장하지 않는다.

## HTTP 시나리오

- 과거 사진·표·제목·대표사진을 저장한 뒤 현재 본문과 대표사진에서 사진 참조를 제거한다.
  저장 사진의 GET/HEAD는404가 된다. 과거 managed 이력은 미리보기/복원 대상으로 유지한다.
- owner 미리보기는200이며 사진은 placeholder다. 이미지 태그·인증 사진 URL·nonce는 없다.
  control은 승인된 이력 metadata를200으로 읽지만 canRestore=false, 미리보기/복원은403이다.
  익명 미리보기/복원은401이다.
- 복원 grant 제거·만료·다른 resource, edit 철회·비활성화·토큰 철회는 복원을 거절한다.
  각 fence를 복구한 뒤 native owner/revision/projection/receipt snapshot이 변하지 않았음을 확인한다.
- 다른 부모/없는 이력404, fingerprint 변조409, autosave/관리되지 않은/보호된 이력 및
  fenced 사진422를 거절한다. fixture만 잠시 변조하고 같은 소유권 검사로 되돌린다.
- native 쓰기 도중 별도 DB 연결의 정책·토큰·grant 철회를 주입하는3개 fixture 경합은
  canonical 변경 뒤 COMMIT 전 거절과 신규 revision/caches 롤백을 검증한다. 이 부분은
  fixture CLI의 실제 DB 호출이며 BFF 처리 중 시점을 직접 주입한 증거와 구분한다.
- 동시 동일 복원과 재시도는 결과 version이 같고 추가 쓰기가 없다. stale owner version/
  revision hash는409다. 공개 중 복원도 현재 상태·local/GMT 날짜를 유지한다.
- 375/1440의 실제 편집 화면에서 미저장 입력, 미리보기 닫기, 확인 취소, 권한 오류,
  확인 후 복원과 재열기를 검사한다. 취소는 복원 요청을 만들지 않는다. 한국어 composition
  이벤트는 합성 입력 검증이며 실제 OS IME로 취급하지 않는다.

## 검증 결과

실제 stage HTTP **3 tests / 258.787초 PASS**. 새 계정2·생성글2·업로드2·신규S3객체10,
생성 이후 정본 변경11(복원4 포함)과 native revision24를 확인했다. 증거의 기존 필드
`canonicalSaves=11`은 복원도 포함한 변경 수이며, 일반 저장11+복원4로 더하지 않는다.
실제 편집 화면2개 viewport, 온라인 계정 fence3개와 별도 DB 연결 rollback3개가 통과했다.
고객 자료 쓰기는0이다. 계정/글/미디어/projection/options/S3객체 잔여는 모두0이다.

protocol TDD는 소유권/증거 함수 부재 RED 뒤 GREEN을 확인했다. 최종 offline **41 tests /
0.884초 PASS**와 pinned network:none 복원 PHP **45+88+39+15 assertions PASS**다.
프로토콜 mock 검증, 실제 BFF HTTP, fixture CLI 경합, 합성 composition 이벤트의 범위를
서로 구분한다. Next production 코드/이미지는 CP76이고 제품 PHP 변경은 CP78 그대로다.

generated_at 제외 scoped census는 baseline과 일치, changedSections=[]다. 16 custom tables를
포함한 부분 대조이며 전체 본문/메타/사진 bytes 백업은 아니다. 임시 컨테이너3·네트워크1을
소유권 검사 후 정리하고 닫힌 CP76 preview를 복구했다. 실제 WP/Next의 쓰기는 disabled이며
ready200/writesEnabled=false와 링크 API의405/익명401/닫힌 gate503을 재확인했다.

증거: `artifacts/next-cms-cp79-revision-http-protocol-{red,green}.log`,
`next-cms-cp79-offline-final.log`, `next-cms-cp79-restoration-offline.log`,
`next-cms-cp79-revisions-http-{stage.log,proof.json}`, `next-cms-cp79-census-comparison.json`,
`next-cms-cp79-http-stack-cleanup.json`, `next-cms-cp79-runtime-closed.json`.

## 후속 범위

이 시나리오는 gallery/table/featured와 draft/publish의 managed 복원이다. v2/v3 링크 카드의
기존 native/참조 유지 복원 검증을 대체하지 않으며, 현재 참조를 모두 제거한 v3 썸네일의
실제 HTTP 복원은 별도 후속이다. private/future 복원, 고객 corpus 전체, 로그인/복구/
패스키/위임, 실제 OS IME, 공개 Next와 단일 writer cutover도 남아 있다.
Plane 정리와 체크포인트 기록은 Devin에게 위임한다. broad issue 전체를 Done 처리하지 않는다.
