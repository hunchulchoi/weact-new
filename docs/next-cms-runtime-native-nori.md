# CP211 기존 CMS 검색의 native Nori transport 연결

기존 `CmsSearch::analyzer()`의 기본 설정 경로가 CP198 `NativeNoriTransport`를 사용하도록 연결했습니다. `/weact/v1/search`의 검색어 준비뿐 아니라 같은 기본 analyzer를 사용하는 기존 CMS 색인 분석에도 적용됩니다. 등록된 Relevanssi 조회·색인 의미와 권한 gate는 변경하지 않았습니다. 실제 stage 색인을 재작성하거나 독립 index/alias를 활성화한 작업은 아닙니다.

## 설정과 의존성

- `CmsSearch.php`가 transport를 순수 `require_once`합니다. plugin bootstrap이나 등록 추가는 없습니다.
- 서버가 신뢰하는 `WEACT_SEARCH_ENDPOINT`를 기존 `Nori`와 새 transport에 전달합니다. 요청 검색어가 endpoint·credentials·HTTP operation을 선택하지 않습니다.
- canonical HTTPS root origin을 사용합니다. 기존 정상 설정의 단일 root trailing `/`는 transport용 origin에서만 제거합니다. path·query·fragment·userinfo·여러 trailing slash는 새로 허용하지 않습니다. transport의 기존 canonical host/port 검증을 그대로 사용하며 기본 포트 `:443`을 명시한 origin은 허용하지 않습니다.
- 내부 HTTP는 `wp_get_environment_type() === 'staging'`과 `WEACT_ALLOW_STAGE_HTTP === '1'`이 모두 성립할 때만 정확한 `http://opensearch-nori:9200`을 허용합니다. 다른 HTTP host/port/path 또는 그 주소의 trailing `/`도 거절합니다. 이 조건은 사용자 입력을 통한 bypass가 아닙니다.
- 기존 생성자에 직접 전달한 `Nori` 인스턴스는 그대로 사용합니다. 해당 trusted seam은 자동으로 다른 transport로 바꾸지 않습니다. `Nori` 자체의 legacy WordPress HTTP 기본 transport는 호환을 위해 유지했습니다.

## 기본 경로의 보장

기본 경로는 WordPress `wp_remote_post` 대신 native cURL을 사용합니다. 고정 POST `/_analyze`, 정확한 Nori tokenizer/filter/text만 전송합니다. TLS peer/host 검증, redirects 0, 명시된 protocol, 3초 monotonic/socket 제한, 2MiB streamed response, UTF-8/JSON/duplicate keys/error+tokens 검증과 generic failure는 기존 CP198 transport 계약입니다. 기본 경로에는 임의 OpenSearch operation, credential 선택 또는 새 메모 계층이 없습니다. 기존 Nori 메모가 그대로 작동합니다.

신뢰된 analyzer 구성 실패, 응답 오류 또는 마지막 단어의 후반 분석 실패는 부분 Relevanssi 조회를 실행하지 않습니다. native REST의 기존 한국어 오류, 응답 필드, 헤더, morphology 결과의 순서·중복 제거·fallback, ranking/fuzzy/hooks/current-public fence는 변경하지 않았습니다. 사용자에게 analyzer 주소·socket 오류·raw 응답을 보여주지 않습니다.

## TDD와 범위

- 기본 검색 호출이 기존 `wp_remote_post`를 사용한다는 실제 RED를 기록했습니다: `artifacts/next-cms-cp211-runtime-native-nori-red.log`.
- 새 테스트는 실제 `CmsSearch()` 기본 생성 경로를 호출합니다. namespace cURL shim은 실제 `CurlHandle`과 `curl_setopt_array`를 사용하고 exec만 synthetic으로 처리합니다. fixed URL/body/options/WRITEFUNCTION/close를 확인하므로 injected Nori seam만 검증한 증거와 구분됩니다.
- 기존 public scope/highlight/REST harness도 함께 실행합니다. HTTPS root slash, 정확한 stage HTTP 조건, 정상·비정상 응답, 중복 JSON/error+tokens/초과 body, callback 예외, handle 정리, Nori 메모, 빈 terms/후반 fallback 실패와 기존 injected constructor를 검증합니다.
- 고정 이미지에서 모든 호출은 `--network none`으로 수행합니다. 실제 stage API의 cURL 동작·원격 Nori 결과·고객 corpus나 기존 Relevanssi 순위 검증은 Root의 후속 qualification 범위입니다.

관련 로그는 `artifacts/next-cms-cp211-runtime-native-nori-*.log`에 있습니다. DB/S3/색인/alias/schema/고객 자료/권한 gate/기존 Nori 파일 변경은 없습니다.
