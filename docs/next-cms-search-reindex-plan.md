# CP283 검색 재색인 읽기 전용 계획

MVP #61/#63의 검색 원천 대사와 복구 준비 도구다. CP260 실제 Stage270 읽기 진단에서 공개 CMS 659개 중 현재 지문 일치 6개, 불일치 653개와 WordPress 검색의 CMS fence 제외를 확인했다. 새 도구의 실제 Stage 실행 또는 재색인 완료 증거로 바꾸어 주장하지 않는다.

## 제품 기능

`CmsSearchReindexPlan::prepare`는 최대 1000개 ID·현재 공개 여부·현재 sourceDigest·저장된 marker만 검토한다. 현재 일치, 오래된 지문, 지문 없음, 잘못된 지문, 비공개/UUID 불합격을 구분한다. 오직 현재 공개로 허용되고 지문이 맞지 않는 글만 내부 복구 후보에 포함한다. 입력은 변경하지 않으며 duplicate ID·잘못된 shape/타입/UTF8/길이를 거절한다.

source와 marker를 ID 순으로 정렬한 전체 계획 지문을 생성한다. 순서만 바뀌면 같은 지문이고, 본문·분류/작성자 등을 포함하는 현재 sourceDigest, 공개 허용 여부 또는 저장 marker가 바뀌면 계획 지문도 바뀐다. 출력은 count와 전체 fingerprint뿐이며 ID, 제목, 본문, 개별 source/marker 지문은 출력하지 않는다. 내부 targets에는 ID와 예상 현재 sourceDigest만 있으며 CLI 출력에 포함하지 않는다.

새 `scripts/search/reindex-plan.php`는 기존 WordPress CLI bootstrap 안에서만 작동한다. `WEACT_SEARCH_AUDIT_ALLOW=1`, `WEACT_DATA_SCOPE=weact-new`, 실제 staging, 정확한 `weactnew_` prefix, 닫힌 native write scope와 꺼진 worker를 요구한다. 동시에 재색인 opt-in이 켜졌거나 외부 object cache가 있으면 거절한다. 기존 `reindex.php`와 허용 조건은 변경하지 않는다.

초기 게시글/메타 집계와 최대 1001개의 ID 조회로 과한 corpus를 거절한다. 게시글 최대 1000개, 본문 1MiB, 본문·제목·요약 합계 16MiB, 메타 최대 100000개/값 1MiB/합계 16MiB다. 이후 실제 본문을 다시 검사하고 현재 core `Cms::isPublicPost`, 원래 UUID 정책, 실제 `CmsSearch::digest`와 저장 marker를 사용한다. marker가 여러 개면 정본을 임의로 택하지 않는다.

읽기 함수만 호출하며 분석 요청, index/delete/update, marker 수정, 크론 예약 또는 source 파일 저장을 하지 않는다. SQL error suppression을 잠시 적용·복원하고 중간 stdout을 버린 후 fixed FAIL 또는 안전한 summary만 출력한다.

## 운영 경계

이 도구는 복구를 수행하지 않는다. 향후 실제 복구 시 계획을 다시 만들고 동일한 source/marker fingerprint와 개별 현재 지문, 공개 허용 여부를 재확인한 뒤 기존 index writer의 자체 race fence를 사용해야 한다. 오래된 계획을 실행 허가로 사용해서는 안 된다.

원자적인 DB snapshot 또는 persistent WordPress vendor parity를 증명하지 않는다. 30초 제한은 함수 경계에서 검사하는 cooperative deadline이며 DB query 자체를 중단하는 제한이 아니다. 첫 크기 집계 이후 동시 변경 가능성이 있으며, 이 도구는 전역 쓰기 동결이나 트랜잭션을 만들지 않는다. marker가 일치해도 실제 vendor term rows의 무결성까지 뜻하지 않는다. WordPress bootstrap 및 그 외 hook의 효과는 caller가 따로 통제해야 한다.

## TDD

실제 신규 모듈/CLI 없는 상태의 RED 2개 뒤 계획 및 CLI를 구현했다. 추가 회귀로 음수/잘못된 집계값 수락 2개 실패, 중간 출력 노출 1개 실패, 외부 object cache 허용 1개 실패를 각각 보존하고 수정했다. Offline network-none PHP 모델에서 core plugin의 실제 digest와 공개 정책을 호출하며 write/index/analyze 함수 없이 정상 계획이 완료되는지 검사한다. empty/1000/1001, duplicate IDs/markers, 순서/현재 내용/marker/public 변경, 과한 본문·메타, source race/SQL 실패, 닫힌 scope와 고정 실패 출력도 검사한다.

실제 고객/Stage/MinIO/DB/색인 쓰기는 없었다. 증거: `artifacts/next-cms-cp283-reindex-plan-*.log`.

최종 offline 4개 계획/CLI 테스트(18 CLI 거절 시나리오 포함), 계획 PHP assertion 27개와 기존 검색 색인 회귀 12개가 통과했다. checkout와 immutable product image 모두 기존 NativeSearchModuleLoader로 모듈을 찾는다. 전체 archive/build 검사는 Root 체크포인트에서 별도로 수행한다.
