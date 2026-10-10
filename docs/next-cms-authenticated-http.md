# Next CMS 실제 세션 HTTP 검증 — CP77

Plane #53/#57/#59/#43/#44/#47의 검증 공백을 줄이는 체크포인트다. 두 개의 새
`weact_client` 계정과 각자 소유한 draft를 사용해 Next BFF → WordPress REST → stage
DB/MinIO 왕복을 확인했다. 비밀번호 로그인 폼을 자동화한 검증은 아니다. native WP가 만든
만료되는 logged-in 쿠키를 온라인 세션 검증 경로에 전달했다. 비밀번호·쿠키·nonce·원문은
테스트 프로세스 메모리 안에서만 처리하며 공개 증거에는 수량과 판정만 남긴다.

## 임시 실행 구조

`scripts/fixtures/next-cms-http-stack.py`는 root의 두 opt-in과 exact v4 UUID를 요구한다.
현재 stage WP/nginx의 고정 이미지·원격 DB/MinIO·데이터 scope·닫힌 gate·mount allowlist를
확인하고 임시 WP/nginx/Next와 별도 네트워크를 만든다. 공유 마운트는 읽기 전용이고
WP entrypoint 대신 php-fpm을 직접 시작해 기존 볼륨 설정을 쓰지 않는다. 비밀 환경값은
Docker CLI stdin으로 넘기며 argv·receipt·오류에 넣지 않는다.

Next만 `127.0.0.1:18082`에 노출한다. 고정 원천 별칭은 임시 네트워크 안에서만 사용한다.
그 안의 WP/Next만 fixture 쓰기를 열고 실제 WP의 gate는 disabled를 유지한다.
18081의 기존 개발 서버는 사용하지 않았다. Root 소유 CP76의 닫힌 preview를 잠시
교체했으며 검증 뒤 동일한 닫힌 preview를 복구했다. 로컬 DB/MinIO는 생성하지 않았다.

중지에는 fixture 정리 확인이 필요하고, 모든 대상의 UUID 소유권 label을 먼저 검사한다.
외부 container·network·volume은 제거하지 않는다. Docker의 실제 missing-network 오류
표현을 추가 RED로 확인하고 정확한 이름이 일치할 때만 absent로 처리하도록 보완했다.

## 실제 HTTP 합격 범위

- 두 계정 모두 native edit/upload capability 없이 자기 draft만 편집한다.
- 각자 메타 API에서 실제 example.com DNS/TLS·제목 조회 성공. 썸네일 후보 없음은
  `{upload:null}`이며 업로드를 만들지 않는다. 실제 OG 이미지 다운로드 성공 증거는 아니다.
- 계정별 synthetic PNG 업로드 1회: pending attachment와 원본/4변형 총5객체 생성.
  업로드가 owner 본문·version을 저장하지 않음을 확인한다.
- 다른 계정의 pending 사진은404, 다른 owner 업로드/저장은403, 다른 owner 사진을
  자기 본문에 재연결하면422다. 같은 resource의 승인된 초안·이력 metadata는200으로
  읽을 수 있지만 edit/restore 권한이 생기지 않고 다른 owner의 이력 preview는403이다.
- 사진 identity·alt·caption 저장/재열기, pending→saved 승격, revision metadata,
  정본/projection 일치와 exact mutation 재시도의 무변경을 확인했다.
- 저장된 사진은 resource.view를 가진 두 계정 모두200이다. 저자격리를 읽기 권한으로
  오해하지 않는다. 익명 조회는401이다.
- 두 계정 × 375/1440의 실제 `/admin`에서 저장 사진이 로드되고 overflow/runtime error가
  없다. 각 계정의 1440 화면에서 제목을 수정·저장하고 native owner에서 다시 확인했다.
- edit 철회403, 비활성화401, 세션 토큰 철회401: save/upload/metadata/thumbnail 요청을
  거절하고 두 owner의 snapshot·미디어 inventory를 유지한다. 한 계정의 철회가 다른
  계정의 유효한 세션/사진 조회를 막지 않는다.

최종 **4 tests / 116.367초 PASS**, 업로드2 / 신규 S3객체10 / canonical writes4.
계정별 users/posts/media/projections/options/S3objects 잔여0이다. 처음 브라우저 제목 수정
후 CP61 fixture가 원래 제목만 인정해 inspect/cleanup을 거부했다. 정확한 run/actor/UUID/
author 검사는 그대로 두고 CP77 opt-in에서만 고정 검수 제목을 허용했다. PHP 11 assertions
RED→GREEN 후 실패 실행의 두 fixture도 같은 소유권 검사로 정리했다. 최초 실패 실행도
업로드2/객체10/canonical writes4이며 최종 PASS 실행의 수량과 구분한다.

실패 정리 후와 최종 정리 후 scoped census 모두 baseline과 generated_at 제외 일치,
changedSections=[]다. 16 custom tables를 포함하지만 전체 본문/메타/사진 bytes 백업은 아니다.
임시 컨테이너3·네트워크1을 정리하고 실제 WP와 복구한 Next preview의 쓰기 gate를 닫았다.

## 발견한 수정 이력 권한 누락

`CmsBridge::revisions`는 복원 가능한 계정에서만 조회 후 인증을 다시 확인했다. 다른
owner의 이력 metadata나 edit 철회 후 읽기 전용 경로에서는 조회 도중 토큰이 철회돼도
제목을 반환했다. 실제 PHP 행동 RED로 재현해 모든 이력 조회에 최종 session/view 재검사를
추가했다. controlled 경로는 기존 edit/restore grant/version 검사도 유지한다.

새28 assertions, 기존 revisions45/bridge52 assertions PASS. CP77 offline 최종26 tests PASS
(스택16·HTTP protocol3·이력 재검사1·fixture 소유권1·기존 thumbnail/photo protocol5).
stage HTTP 결과가 mid-read 회수 시점을 직접 주입한 증거는 아니며 그 경합은 PHP 행동
테스트 증거다. Next 코드/production image는 CP76 것을 사용했다.

증거는 `artifacts/next-cms-cp77-http-{stage.log,proof.json}`, `next-cms-cp77-offline-final.log`,
`next-cms-cp77-census-comparison.json`, `next-cms-cp77-red-cleanup.json`,
`next-cms-cp77-http-stack-{receipt,cleanup}.json`, `next-cms-cp77-runtime-closed.json`에 있다.

## 남은 범위

실제 두 계정 BFF의 사진 업로드·저장 검증 공백은 이번에 확인했다. 고객 계정의 로그인
폼/복구/패스키/관리자 위임, 실제 OG 썸네일 HTTP 업로드,
고객 corpus 전수 왕복, 실제 OS IME, 공개 Next 및 단일 writer cutover는 남아 있다.
Plane 정리·체크포인트 기록은 Devin에게 위임하며 이 증거만으로 broad issue를 Done 처리하지 않는다.

CP77의 후속이던 managed revision 내용 복원 HTTP는 [CP79 검증](next-cms-revision-http.md)에서
gallery/table/featured 및 draft/publish 범위로 통과했다. 고객 corpus 전체나 private/future 복원을
완료했다는 의미는 아니다.
