# CP205 독립 검색어 계획

`NativeSearchQueryPlan`은 기존 `CmsSearch::search()`의 검색어 준비를 WordPress 없이 수행합니다. 검색 실행, 색인 쓰기, 현재 공개 권한 확인은 후속 단계입니다. 기존 `SearchText`, `Nori`, `CmsSearch`는 변경하지 않았습니다.

## API와 반환값

```php
$planner = new \Weact\NativeSearchQueryPlan($trustedNori);
$plan = $planner->prepare('구조 동물', 2, 'results');
// ['query' => '구조 동물', 'terms' => [...], 'mode' => 'results',
//  'page' => 2, 'limit' => 24, 'offset' => 24]
```

공개 메서드는 생성자와 `prepare($value, int $page = 1, string $mode = 'results'): array`뿐입니다. 반환 필드는 위 순서의 정확한 여섯 개입니다. 생성자는 신뢰할 수 있는 서버 코드가 구성한 기존 `Nori` 인스턴스를 받습니다. 검색어로 분석 서버 주소를 선택하지 않습니다. WP-free 실제 HTTP 연결에는 별도 `NativeNoriTransport`를 주입할 수 있지만 이 체크포인트에서는 원격 호출을 검증하지 않았습니다.

| mode | 요청 page | limit | offset |
| --- | --- | --- | --- |
| results | 1..1000 | 24 | `(page - 1) * 24` |
| suggest | 1..1000 | 6 | 항상 0 |

`suggest`도 기존 응답처럼 요청 `page`를 보존합니다. 실제 조회 위치는 기존 `paged = 1`과 동일한 `offset = 0`입니다. 따라서 후속 reader는 `page` 대신 준비된 `offset`과 `limit`을 사용해야 합니다. 가장 큰 결과 offset은 23,976입니다.

## 기존 규칙과 일치하는 준비

1. `SearchText::query()`가 원래 입력 UTF-8, 480바이트, ASCII 제어문자와 DEL을 검사합니다. 제어문자는 공백 정규화 전에 거절하므로 탭·줄바꿈·CR도 허용하지 않습니다. Unicode 공백은 한 칸으로 합치고 앞뒤 공백을 제거하며, 빈 검색어 또는 정규화 후 120문자 초과를 거절합니다. 원문에 문자로 적힌 `<tag>`나 URL을 새로 제거하지 않습니다.
2. Nori 분석 토큰을 최초 등장 순서로 중복 제거합니다. 문서 색인의 TF 계산과 달리 검색어의 반복은 검색 조건을 늘리지 않습니다. 숫자처럼 보이는 서로 다른 문자열 `12`와 `012`도 서로 다른 term입니다.
3. 마지막 단어가 Unicode 문자/숫자만으로 구성된 두 문자 이상이고, 그 단어의 별도 Nori 분석 결과가 비어 있으면 소문자 마지막 단어를 추가합니다. 단일 문자, 구두점, 결합기호, 이모지는 이 보완 조건에 해당하지 않습니다. 보완 후에도 최초 순서로 중복 제거합니다. 기존 Nori의 요청 단위 메모를 그대로 사용하므로 검색어 전체와 마지막 단어가 같으면 분석 전송은 한 번입니다.
4. 최종 고유 term은 최대 32개입니다. 분석 결과가 비어 있고 보완도 해당하지 않으면 정상적인 `terms: []`를 반환하며, 후속 reader는 전체 문서 조회로 해석하면 안 됩니다.

## AND와 부분 일치의 범위

모든 준비된 term은 **AND 조건**입니다. 일부 term만 성공시키는 OR fallback은 이 계약에 없습니다. 두 mode는 조회 목적과 페이지 크기를 구별합니다. 기존 Relevanssi 연결은 `suggest`에서 term의 시작 부분이 일치하는 **prefix** 조건(`term LIKE '검색어%'`)을 사용합니다. 중간 위치부터 맞는 **substring** 조건(`'%검색어%'`)과는 다릅니다. `results`는 기존 Relevanssi의 조건부 fuzzy(`sometimes`) 설정을 사용합니다.

이 모듈은 SQL, prefix/substring 비교, fuzzy 확장, 결과 순위 또는 Relevanssi TF를 실행하지 않습니다. 따라서 독립 reader를 연결할 때 해당 비교 방식을 별도로 구현·검증해야 하며, 이 계획만으로 Relevanssi의 numeric 문서 ID·순위가 새 stable content/page ID와 같다고 주장할 수 없습니다. 현재 공개 여부와 source receipt 검사는 후속 조회의 책임입니다.

## 경계와 실패

Nori가 입력/토큰 형식·응답 수를 검증하며 각 토큰은 최대 320 UTF-8 바이트입니다. 따라서 성공한 32개 term 문자열의 합은 최대 10,240바이트입니다. 내부 분석 결과는 기존 Nori의 최대 12,000토큰 제한을 따릅니다. 별도 전역 상태나 DB·색인·WordPress bootstrap 의존성은 추가하지 않았습니다.

잘못된 검색어, mode, page 또는 32개 초과는 고정 메시지의 `DomainException`입니다. 전체 검색어 또는 마지막 단어 분석이 실패하면 원래 예외와 서버 상세를 연결하지 않는 `RuntimeException('Search query plan unavailable')`로 전체 계획을 거절합니다. 앞서 성공한 term의 부분 계획은 반환하지 않습니다.

## TDD 증거

- 신규 모듈 부재의 실제 RED: `artifacts/next-cms-cp205-native-query-plan-red.log`.
- 고정 WordPress 이미지의 PHP 240 assertions GREEN: `artifacts/next-cms-cp205-native-query-plan-green.log`.
- 실제 `CmsSearch::search()`를 synthetic `WP_Query` 경계까지 호출해 검색 문자열·limit·조회 offset을 비교했습니다. 실제 WordPress, Relevanssi 색인 또는 원격 Nori를 실행했다는 증거는 아닙니다.
- Unicode 공백/길이, 마지막 단어 stopword 보완, 중복/32개 경계, 숫자 토큰, results/suggest 1..1000, malformed/error+tokens/후반 분석 실패와 generic 예외를 검증했습니다.

실제 검색 endpoint 연결, 현재 visibility fence, SQL/index 생성·쓰기 및 원격 Nori corpus 검증은 이번 범위에 포함되지 않습니다.
