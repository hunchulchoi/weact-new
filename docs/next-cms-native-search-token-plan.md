# CP196 WP-free Nori 토큰 계획

## 공개 API와 결과

```php
$planner = new Weact\NativeSearchTokenPlan($trustedNori);
$plan = $planner->prepare($trustedNativeDocument);
```

생성자는 기존 final `Nori` 인스턴스만 받습니다. 분석 URL·HTTP 응답·SQL·원본 native 행·메타데이터를 직접 받는 API는 없습니다. 입력은 `NativeContentsSearchSource` 또는 `NativePagesSearchSource`가 반환한 문서 하나입니다. 기존 source/PDO/CmsSearch/Nori 파일을 수정하거나 WordPress bootstrap에 등록하지 않습니다.

결과의 정확한 필드는 다음과 같습니다.

| 필드 | 의미 |
| --- | --- |
| `document` | 검증한 원본 source DTO 전체. 식별자·URL·label·텍스트·게시일 미상 null·projectionVersion·sourceIdentity·digest를 그대로 보존 |
| `sourceDigest` | `document.digest`와 같은 소문자 SHA256 |
| `snapshotDigest` | `document.snapshotDigest`와 같은 원본 receipt digest |
| `titleTokens` | 제목의 분석 토큰을 한 칸 공백으로 연결 |
| `summaryTokens` | 요약의 분석 토큰을 한 칸 공백으로 연결 |
| `bodyTokens` | 본문 다음에 기존 label을 붙여 분석한 토큰을 한 칸 공백으로 연결 |
| `planDigest` | 앞선 여섯 필드를 고정 순서로 JSON 직렬화한 SHA256 |

digest는 기존 source와 같이 `JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR`를 사용합니다. 토큰 순서와 반복 횟수를 보존합니다. 중복 제거·추가 stemming·대소문자 변경을 별도로 수행하지 않습니다.

## 입력 경계

기존 content/page DTO의 정확한 필드 순서와 문자열/정수/null 형식을 검사합니다. 소문자 UUID와 stable `content:UUID` 또는 `page:slug`, 고정 `/?content=UUID` 또는 `/?view=slug`, 기존 kind/category/label, 양의 JS-safe 정수 projectionVersion·원본 idx, 알려진 원본 board, 유효 UTC 날짜, SHA256 형식을 검사합니다. 추가 raw HTML·native ID·임의 URL·native CAS `version` 필드는 거절합니다.

원문 전체 digest를 다시 계산해 일치시킵니다. digest는 서명이나 비밀키가 있는 MAC이 아닙니다. 문서를 조작한 호출자가 digest를 다시 계산할 수도 있으므로 입력의 신뢰·현재 공개 권한을 증명하지 않습니다. 이 모듈의 호출자는 신뢰할 수 있는 source에서 문서를 받아야 합니다.

유효 UTF8, 제목1200bytes·요약64KiB·본문1MiB 및 세 텍스트 합계256KiB 경계를 유지합니다. source에서 합친 콘텐츠 텍스트의 비정규 공백과 ASCII control을 거절합니다. 페이지 요약/본문은 표·블록의 LF/TAB/CR 공백을 허용하고 원본 `document` 안에 보존합니다. 다른 ASCII control/DEL은 거절합니다. 날짜 미상은 null로 남기며 현재 시각이나 가짜 작성일로 대체하지 않습니다.

source가 이미 투영한 plain text를 HTML로 다시 해석하거나 entity decode·strip_tags·shortcode 삭제하지 않습니다. 사용자가 문자 그대로 쓴 `<tag>`, URL, `&amp;`, `[gallery]` 등의 plain 문자열도 원문과 분석 입력에 보존합니다. 이 결과는 HTML renderer나 네트워크 fetch 입력이 아닙니다.

## 기존 검색과 같은 분석 순서

기존 `CmsSearch::documentTokens`와 같이 제목 → 요약 → 본문+label 순서로 분석합니다. 분석용 문자열에만 `/\s+/u`를 한 칸 공백으로 합치고 trim합니다. UTF8 경계를 보존하는 `mb_strcut`으로 최대24000bytes씩 나눕니다. 다음 청크가 남았을 때 마지막 공백이 byte offset12000을 **초과**하면 그 공백에서 나누고 다음 단어를 다음 청크로 넘깁니다. offset12000 자체는 나누지 않습니다. 분석 필드당256KiB 한도를 적용합니다.

Nori의 기존 `nori_tokenizer`, discard decompound, lowercase/POS/readingform 설정과 2글자 미만 토큰 제외·요청 객체의 memo semantics를 그대로 사용합니다. 빈 요약은 분석 호출 없이 빈 문자열이 되며 빈 본문은 label을 분석합니다. 정상 빈 토큰 배열도 빈 토큰 문자열로 유지합니다.

세 출력 토큰 문자열의 **UTF8 bytes 합계는1MiB 이하**입니다. 각 필드 내부의 연결 공백도 예산에 포함합니다. JSON 이스케이프 이후 envelope 크기나 원본 문서 크기를 이1MiB와 같다고 주장하지 않습니다. 초과·잘못된 토큰·Nori 예외·뒤 필드 분석 실패가 발생하면 전체 계획을 일반 `Search token plan unavailable`로 거절하고 부분 계획을 반환하지 않습니다. 원래 오류·URL·자격증명은 exception에 붙이지 않습니다.

WP-free 실행에서 Nori는 호출자가 주입한 신뢰할 수 있는 transport를 사용해야 합니다. 기존 Nori 기본 transport는 WordPress HTTP 함수에 의존하며 이 모듈이 새 HTTP client나 deadline을 만들지는 않습니다.

기존 Nori 응답의 `error` 필드가 `tokens`와 함께 있을 때 이를 거절하는 최소 보강은 Root의 별도 CP197 범위입니다. CP196는 Nori가 던진 오류·잘못된 토큰으로 부분 계획이 반환되지 않는 경계를 검증하며, CP197 보강이 적용된 Nori의 error+tokens·잘못된 응답 형태·뒤 필드 error도 함께 회귀 검증했습니다. 이 모듈은 Nori 원래 응답 객체에 접근하거나 기존 Nori 코드를 변경하지 않습니다. 정상 빈 토큰과 error 응답의 구분은 Nori/신뢰할 수 있는 transport의 책임입니다.

## 실행 권한과 검증 범위

계획을 만든 후 실제 색인 쓰기·검색 결과 serving 전에는 별도의 현재 owner/공개 조건/원문 receipt 재검사가 필요합니다. digest나 분석 성공은 쓰기·공개 grant가 아닙니다. Relevanssi의 native 숫자 post ID와 새 `content:UUID`/`page:slug`는 서로 다른 식별자이며 직접 호환된다고 주장하지 않습니다. 페이지 fake UUID나 native CAS를 만들지 않습니다.

테스트는 고정 PHP 이미지, `--network none`, repository read-only mount에서 synthetic Nori transport를 사용합니다. 모듈 부재 RED와 페이지 줄바꿈 보존 RED 후 실제 구현 GREEN을 기록합니다. 실제 source가 반환한 두 DTO도 연결해 원문·null 게시일·sourceIdentity·분석 순서를 검사합니다. 기존 Nori와 source/PDO 회귀도 별도로 실행합니다.

최종 PHP 모델 검증은 616개 assertion, 관련 Python 회귀는8개 테스트가 통과했습니다. 정확한1MiB/1byte 초과, 반복 토큰 순서, UTF8 청크와 공백 경계, 페이지 표 줄바꿈 보존, 입력 변조·malformed DTO의 사전 거절, 분석 뒤 필드 실패·CP197 Nori error 응답의 전체 거절을 포함합니다. 제품/테스트 PHP 문법 검사도 통과했습니다.

원격 Nori·실제 고객 corpus·DB/index/alias 쓰기·WordPress 런타임·현재 serving 권한·원격 deadline 검증은 이 증거에 포함하지 않습니다. 실제 원격 분석은 Root의 후속 허용 범위에서 검증해야 합니다.

증거 파일: `artifacts/next-cms-cp196-native-token-plan-{red,multiline-red,green,assertions,related,nori,lint}.log`.
