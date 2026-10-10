# CP198 독립 Nori HTTP transport

## 사용 API

```php
$transport = new Weact\NativeNoriTransport($trustedHttpsOrigin);
$nori = new Weact\Nori($trustedHttpsOrigin, $transport);
// Nori의 기존 memo와 분석 정책을 사용합니다.
```

신규 final class의 생성자는 `string $trustedOrigin`, `?callable $trustedWire = null`, `bool $allowStageInternalHttp = false`를 받습니다. 분석 API는 `__invoke(array $body): array` 하나입니다. URL·header·operation을 웹 요청이나 문서에서 선택하는 API가 아닙니다. 기존 Nori/source/PDO/token plan 파일은 변경하지 않습니다.

Nori 인스턴스가 만드는 정확한 tokenizer/filter/text 요청만 허용합니다. tokenizer는 `nori_tokenizer`+discard, filter는 lowercase/POS/readingform의 기존 순서이며 추가 index·operation·URL·header·사용자 사전 필드는 거절합니다. text는 유효 UTF8·최대32768bytes이며 LF/TAB/CR 외 ASCII control/DEL을 거절합니다. 원문 plain literal 텍스트는 HTML이나 URL로 실행하지 않습니다.

고정 `POST <origin>/_analyze`만 보냅니다. 인증 설정은 기존 Nori 코드에 없으므로 새로운 Basic/auth header 기능을 추가하지 않았습니다. transport는 memo하지 않으며 기존 Nori 인스턴스만 요청 결과를 memo합니다.

## endpoint 정책

기본은 canonical ASCII HTTPS root origin입니다. 소문자 hostname·선택적1..65535 port, canonical IPv4/IPv6를 허용하며 path·root slash·query·fragment·userinfo·비정규 port·default443 명시는 거절합니다. IDN은 사전에 punycode로 설정해야 합니다. 이는 신뢰할 수 있는 서버 설정의 root origin을 검사하는 경계이며 일반 사용자에게 endpoint 선택 권한을 주지 않습니다.

stage에서 Root가 확인한 HTTP 서비스만 다음과 같이 명시적으로 허용할 수 있습니다.

```php
$origin = 'http://opensearch-nori:9200';
$transport = new Weact\NativeNoriTransport($origin, null, true);
$nori = new Weact\Nori($origin, $transport);
```

flag 생략 또는 false이면 이 주소도 거절합니다. true여도 다른 HTTP 주소·port·slash·path·query·credentials는 거절합니다. 환경 변수를 읽어 우회하거나 staging을 추측하지 않습니다. HTTP 서비스의 network isolation/접근 권한은 이 constructor 밖에서 Root가 보장해야 합니다.

## native cURL와 응답 경계

고정 PHP 이미지에서 native cURL extension 존재를 확인했습니다. 기본 adapter는 native `curl_init`/`curl_setopt_array`/`curl_exec`를 사용하고 성공·오류 모두 `finally`에서 handle을 닫습니다. POST와 JSON Content-Type/Accept만 설정합니다. redirects는0, 선택한 origin scheme의 protocol만 허용하며 HTTPS peer verification=true·host verification=2를 유지합니다. 총 timeout과 연결 timeout은 남은3초 이내로 설정합니다. identity encoding을 요청하고 자동 content decoding을 사용하지 않습니다.

callback 전체의 기한을 `hrtime` monotonic3초로 잡습니다. 각 body/header callback·wire 반환 후·JSON 해석 후에도 기한을 검사합니다. body는 callback에서 누적2MiB 이하로 제한하며 초과/기한 후 callback은0을 반환해 cURL 전송을 중단합니다. header callback은 누적16KiB 이하입니다. 초과한 synthetic wire가 callback 거절을 무시해도 최종 refused 검사가 성공을 거절합니다.

최종 status가 정수200이고 MIME이 application/json(선택적 UTF8 charset)이어야 합니다. UTF8·JSON depth32·실제 object/array 형태·전체 decoded duplicate keys를 검사합니다. escaped key 중복도 거절하며 문자열 값 안의 escaped quote를 새 key로 오인하지 않습니다. `error` 필드는 null이어도 거절하고 tokens는 실제 JSON array·최대12000개여야 합니다. 각 token은 기존 Nori와 같은 문자열/UTF8/320byte/control/공백 경계를 적용합니다. 정상 빈 tokens는 허용하며 1글자 제외 정책은 기존 Nori가 수행합니다. 기존 annotation 필드는 그대로 반환하며 부분 토큰이나 잘린 응답을 만들지 않습니다.

2MiB는 raw wire 운영 한도입니다. JSON의 decoded PHP 메모리 크기가2MiB와 같다고 주장하지 않습니다. object와 associative decode 결과를 동시에 유지하지 않도록 첫 형태 확인 결과는 다음 decode 전에 해제합니다. 모든 실패는 원래 URL·body·header·socket·TLS·exception을 포함하지 않는 일반 `Search analyzer unavailable`입니다.

configuration을 serialize하는 호출은 거절하고 JSON/debug 출력에도 private 설정을 제공하지 않습니다. 이 객체는 이미 설정에 접근할 수 있는 신뢰할 수 있는 PHP 코드나 reflection을 격리하는 sandbox가 아닙니다. 외부 코드는 endpoint·응답·설정·원문을 로그에 출력하지 않아야 합니다.

## synthetic seam과 검증 증거

private trusted wire seam은 `(fixedUrl, curlOptions) -> {status, contentType}`입니다. raw bytes는 options의 WRITEFUNCTION으로만 전달합니다. seam은 trusted test/서버 코드용이며 웹 요청이 URL·options·callback을 주입할 수 없습니다. 동기 seam 자체는 실행 중 강제로 중단할 수 없습니다. 대신3초가 지난 chunk와 반환은 성공하지 않으며 실제 default cURL은 socket timeout을 강제합니다. HTTP deadline을 늘리거나 늦은 성공을 정상 결과로 인정하지 않습니다.

실제 모듈 부재 RED와 tokens의 빈 객체/배열 혼동 RED 이후 synthetic 검증을 실행했습니다. cURL options, stage exact origin, malformed request/response, UTF8/escaped duplicate keys/depth, wire2MiB/header16KiB, stream 거절 후 잔여 chunk, 늦은 chunk/이미 읽은 body의 늦은 반환, config 출력 차단을 검사합니다. MIME charset 경계의 CR/LF/비정상 공백 거절도 RED→GREEN으로 추가했습니다. default adapter 검증은 native CurlHandle과 실제 option 설치를 사용하고 exec만 namespace test shim으로 합성합니다. handle 종료·init/option설치/exec/errno/info 실패를 검사하지만 실제 HTTP socket을 열지 않습니다.

기존 Nori와 연결해 1글자 제외와 Nori memo만 유지됨을 검사합니다. DB/index/alias/WordPress 설정·source 문서·고객 자료를 변경하지 않습니다. 실제 원격 Nori 응답·TLS·HTTP 자격·network isolation·고객 corpus 분석 성공은 Root 후속 검증 범위이며 이번 synthetic 증거로 주장하지 않습니다.

최종 pinned PHP 모델 검증602개 assertion, 관련 Python 회귀7개 테스트, 기존 Nori 직접 회귀 및 제품/테스트 PHP 문법 검사가 통과했습니다. 실행은 network-none/읽기 전용 repository mount입니다. 실제 HTTP socket·원격 서비스·DB/S3/index 접근은 수행하지 않았습니다.

증거: `artifacts/next-cms-cp198-native-nori-{red,shape-red,mime-red,green,assertions,related,nori,lint}.log`.
