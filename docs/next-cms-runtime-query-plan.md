# CP208 기존 검색 런타임의 독립 planner 연결

기존 `/weact/v1/search`를 제공하는 `CmsSearch::search()`가 CP205 `NativeSearchQueryPlan`을 실제 호출하도록 연결했습니다. 신규 독립 색인이나 검색 reader를 활성화하는 변경은 아닙니다. 기존 Relevanssi의 문서 ID·조회·순위·현재 공개 여부 검증을 그대로 사용합니다.

## 제품 변경

- `CmsSearch.php`에서 planner를 `require_once`합니다. planner가 기존 `Nori`와 `SearchText`를 순수 파일 의존성으로 로드하므로 WordPress bootstrap 또는 plugin 등록 추가는 없습니다.
- 기존 검색 서비스의 신뢰된 Nori 인스턴스를 planner에 전달합니다. 중복 제거, 마지막 단어 보완, 32개 term 제한, limit/offset 계산은 planner를 사용합니다.
- 준비된 offset과 limit에서 기존 `WP_Query`의 `paged`를 계산합니다. `results`는 요청 페이지, `suggest`는 요청 페이지가 1000이어도 실제 첫 페이지입니다. `has_more`의 기준도 동일한 `offset + limit`입니다.
- native 응답의 정확한 필드 `query/items/page/has_more/terms`를 유지합니다. planner-only `mode/offset`은 API 응답에 추가하지 않습니다.

## 유지한 계약

입력 검증 → Relevanssi 존재 확인 → analyzer 구성/분석의 기존 오류 순서를 유지합니다. 이 순서를 지키기 위해 서비스가 `SearchText`와 page/mode를 먼저 검사하고 planner도 독립 API 방어를 위해 다시 검사합니다. 정상 입력의 morphology·fallback·term 계산을 두 번 수행하지 않습니다. 설정이 없는 환경의 잘못된 검색어도 설정 오류 대신 기존 입력 오류가 됩니다. index가 없으면 Nori를 호출하지 않습니다.

기존 REST의 한국어 400/503 메시지와 private/no-store·nosniff 헤더를 유지합니다. planner가 원래 analyzer 예외를 일반 오류로 바꾸어도 REST에는 기존 고정 503 메시지만 반환됩니다. 응답·표시용 제목/발췌/하이라이트, 현재 post/status/password/date/digest fence, ranking과 scope hooks는 바꾸지 않았습니다. AND/OR fallback 비활성·suggest prefix·results conditional fuzzy 설정도 기존 등록을 그대로 사용합니다.

## TDD

1. 기존 WP offline harness가 `CmsSearch`만 로드했을 때 planner가 없다는 실제 RED를 기록했습니다. Nori callback의 호출 stack도 `NativeSearchQueryPlan::prepare()`를 확인하므로 단순 include만으로 통과하지 않습니다.
2. 첫 연결에서 analyzer constructor가 입력 검증보다 먼저 평가되는 오류 순서를 별도 RED로 재현한 뒤, 기존 검증 순서를 유지하도록 수정했습니다.
3. 기존 public scope·fresh highlight에 더해 요청 page, results/suggest limit, 빈 terms의 조회 생략, 중복·fallback·32개 제한, 후반 분석 실패의 부분 조회 방지, REST 오류·헤더, index 미설치의 Nori 미호출을 검증했습니다.
4. 기존 검색 색인 harness는 Relevanssi 옵션·prefix hooks와 late visibility/digest fences를 회귀 검증합니다.

로그는 `artifacts/next-cms-cp208-runtime-query-plan-*.log`에 있습니다. 검증은 고정 PHP 이미지와 synthetic WP/Relevanssi/Nori seam으로 수행했습니다. 실제 stage 검색 API·원격 Nori·고객 corpus 결과 순위 검증은 Root의 후속 qualification 범위입니다. DB/index/alias/schema/권한 gate 변경은 없습니다.
