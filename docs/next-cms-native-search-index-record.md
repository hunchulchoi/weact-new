# CP203 독립 검색 저장용 레코드 계약

## API와 정확한 레코드

```php
$record = Weact\NativeSearchIndexRecord::fromPlan($trustedTokenPlan);
```

새 final class의 공개 메서드는 `fromPlan(array $plan): array`뿐입니다. 생성자는 private이며 분석기·DB·SQL·원격 endpoint·reader callback을 받지 않습니다. 입력은 CP196 `NativeSearchTokenPlan`의 정확한7개 필드입니다. 이 모듈은 WordPress를 불러오거나 Nori를 다시 호출하지 않습니다.

출력 필드 순서도 고정입니다.

| 필드 | 보존/생성 계약 |
| --- | --- |
| `id` | 원본 `document.id`: `content:UUID` 또는 `page:slug` |
| `document` | 입력 source DTO 전체를 변형 없이 보존 |
| `sourceDigest` | 원본 문서 digest와 일치 |
| `snapshotDigest` | 원본 receipt digest와 일치 |
| `planDigest` | 검증한 입력 plan digest 그대로 |
| `titleTokens`, `summaryTokens`, `bodyTokens` | 입력의 순서·반복을 포함한 토큰 문자열 그대로 |
| `titleTerms`, `summaryTerms`, `bodyTerms` | 필드별 `[{token: string, count: int}]` |
| `recordDigest` | 앞선11개 필드를 canonical JSON으로 직렬화한 SHA256 |

`document`의 title/summary/bodyText/label·URL·sourceIdentity·projectionVersion·게시일 null·수정일·digest를 새 값으로 치환하지 않습니다. 페이지에 UUID/native CAS를 추가하지 않습니다. 콘텐츠 projectionVersion을 WordPress native CAS나 공개 권한으로 해석하지 않습니다. `content:UUID`/`page:slug`와 Relevanssi native 숫자 post ID는 서로 다른 식별자입니다.

## 독립 검증

정확한 plan/source 필드 순서·형식·식별자·고정 상대 URL·kind/category/label·알려진 board 및 양의 JS-safe source idx/projectionVersion·날짜·UTF8·텍스트 크기를 독립 검증합니다. 추가 raw HTML/native ID/임의 URL/version 필드는 거절합니다. 페이지 본문/요약 LF/TAB/CR와 원문의 plain literal `<tag>`·URL·entity 문자열을 보존합니다. HTML로 실행하거나 decode/strip을 다시 하지 않습니다.

source digest를 기존 source JSON flags와 순서로 다시 계산합니다. plan 안의 sourceDigest/snapshotDigest 연결을 비교하고, planDigest도 원본7개 필드 중 digest를 제외한6개 필드로 다시 계산합니다. 문서만 바꾸거나 토큰만 바꾼 채 기존 digest를 붙인 입력은 거절합니다. 출력 recordDigest에도 같은 `JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR`를 적용합니다.

이 digest들은 **unkeyed integrity**입니다. 신뢰할 수 없는 호출자는 문서와 digest를 모두 재계산할 수 있습니다. digest 일치가 corpus source-authority·분석기 진위·현재 공개 grant·쓰기 grant를 보증하지 않습니다. 호출자는 신뢰할 수 있는 native source와 token plan을 공급해야 합니다.

## 빈도와 운영 한도

기존 `CmsSearch::documentTokens`는 Nori 토큰을 순서대로 연결하고 반복을 제거하지 않습니다. 기존 index 회귀도 제목의 동일 토큰 두 번을 빈도2로 검증합니다. 여기서는 그 **canonical Nori token 문자열의 필드별 빈도**를 계산합니다. 최초 등장 순서로 term entry를 만들고 반복 count를 올립니다. 본문에는 CP196에서 붙인 분류 label의 토큰이 이미 포함됩니다.

임의 stemming·lowercase·stopword 제거·dedup·title boost·TF-IDF·점수·Relevanssi SQL term 변환을 새로 적용하지 않습니다. 기존 Relevanssi의 후속 tokenizer/랭킹 결과와 이 빈도가 모든 경계에서 동일하다고 주장하지 않습니다. 실제 independent index 매핑/조회 정책은 후속 Root 통합 범위입니다.

토큰은 빈 문자열 또는 한 칸 ASCII 공백으로 연결된 2글자 이상 UTF8 문자열이어야 합니다. 개별 token은 최대320bytes이며 ASCII control/공백/DEL을 거절합니다. `12`와 `012`는 PHP 숫자 key로 합치지 않습니다. 빈 분석 결과는 빈 term 목록으로 유지합니다.

세 토큰 문자열의 UTF8 bytes 합계는1MiB 이하이고 구분 공백을 포함합니다. 세 필드의 **고유 term entry 수 합계는50000 이하**입니다. 같은 단어가 다른 필드에 있으면 그 필드 entry를 별도로 셉니다. 이는3개 TF 배열의 할당량을 제한하기 위한 운영 한도입니다. token count는 이 입력 크기로 자연히 안전 정수 범위 안에 있습니다.

최종 recordDigest까지 포함한 canonical JSON은4MiB 이하입니다. JSON 이스케이프로 커지는 quote/backslash도 포함합니다. PHP 배열의 실제 메모리 크기와 serialized bytes가 같다고 주장하지 않습니다. 모든 초과·형식·digest 실패는 일반 `Search index record unavailable`로 전체 거절합니다. 일부 term/원문을 조용히 잘라내거나 부분 record를 반환하지 않습니다.

## 현재성 및 쓰기 경계

prepared record는 persistence에 사용할 수 있는 자료형이지 실제 저장 완료나 공개 권한이 아닙니다. 실제 index 쓰기 직전과 serving 직전에는 최신 원문·publication·owner·receipt를 다시 확인해야 합니다. 콘텐츠의 CP202 selected-current 검증과 후속 페이지 current 검증 연결은 별도입니다. 이 모듈은 현재 source를 조회한 것으로 주장하지 않습니다.

DB/schema/DDL/index/alias/bootstrap/WordPress 옵션·Relevanssi post IDs·고객 자료는 변경하지 않습니다. 새로운 index를 만들거나 활성화하지 않습니다. 원격 분석과 실제 corpus·persistence·rank/serving은 검증하지 않았습니다.

## TDD 증거

모듈 부재 pinned PHP RED 이후 synthetic 계획과 실제 CP196 token plan을 사용했습니다. stable IDs/모든 source 필드·token 반복 빈도·숫자형 token 구분·exact candidate JSON roundtrip·source/plan 변조·잘못된 타입/UTF8/control/날짜/URL·빈 토큰·1MiB와1byte 초과·50000과50001 term entries·4MiB 이스케이프 초과를 검사합니다. 기존 source/Nori/토큰 회귀를 함께 실행합니다.

최종 pinned PHP398개 assertion, 관련 Python7개 테스트 및 제품/테스트 PHP 문법 검사가 통과했습니다. 실제 CP196 계획을 전달했을 때 Nori가 추가 호출되지 않고 원본 source/document와 후보 직렬화가 동일한 것도 확인했습니다.

실행은 repository read-only mount·network-none입니다. DB/S3/원격 Nori/index/customer 자료 접근이나 Git/Plane/stage 변경은 없습니다.

증거: `artifacts/next-cms-cp203-native-index-record-{red,green,assertions,related,lint}.log`.
