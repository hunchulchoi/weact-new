# CP268 개체 사진 source의 압축 응답 처리

## 실제 제품 변경

Node fetch가 지원하는 HTTP 압축을 해제한 `Response.body`의 길이를, 압축 wire의
`Content-Length`와 같다고 검사하던 문제를 수정한다. 기존 고정 native 사진 목록과
바이너리 요청의 origin/path/session/권한/이미지 identity는 변경하지 않는다.

`Content-Encoding`이 없거나 `identity`이면 기존 Content-Length와 decoded 본문의
정확한 길이 일치, 읽는 도중 선언 길이 초과 거절을 그대로 유지한다. `gzip`, `br`,
`deflate`는 fetch가 이미 해제한 본문을 사용한다. 헤더 token의 대소문자와 가장자리
공백만 허용하며 그 외 압축 형식·빈 token·여러 형식은 전체 거절한다.
raw 압축 본문을 다시 inflate하거나 외부 URL/변형 종류를 새로 허용하지 않는다.

## 독립 상한과 바이너리 증거

- 선언 wire Content-Length는 canonical nonnegative decimal이며 JSON 4MiB,
  WebP 20MiB 상한을 넘을 수 없다. 알려진 압축 형식에서도 malformed/과대 선언을
  먼저 거절한다. fetch가 해제했으므로 별도의 raw wire 바이트를 다시 받지 않는다.
- 실제 읽은 decoded JSON은 4MiB, WebP는 20MiB를 넘을 수 없다. 압축 wire가
  작아도 decoded 상한을 넘으면 즉시 거절하며 무선언 길이도 같은 상한을 적용한다.
- 비압축 WebP 선언 크기 최소 12바이트 검사를 유지한다. 압축 선언 크기는
  decoded 이미지 크기가 아니므로 이 최소값을 적용하지 않으며 실제 decoded
  바이너리 최소 12바이트 검사와 approved manifest의 정확한 byteSize를 유지한다.
- 기존 바이너리 실제 SHA-256, RIFF/WebP 구조, 실제 이미지 metadata의 변형 크기,
  asset/owner/version/현재 manifest 재조회와 caption 존재 여부/값 비교를 유지한다.
  압축 때문에 임의 바이트를 사진으로 인정하지 않는다.
- decoded JSON UTF-8 fatal, decoded 중복 키, exact DTO·캡션/ALT·40개 목록 상한도
  그대로 적용한다. 원문 caption·순서·기존 ID를 변형하지 않는다.

## 요청 경계와 최신 권한

각 기존 `AnimalPhotoSource.request`의 fetch+stream+validation 전체 5초 경계를
유지한다. 헤더가 늦게 와도 본문에서 타이머를 새로 시작하지 않는다. abort를 무시한
fetch가 제한 뒤 응답하면 그 본문을 nonblocking cancel하고 늦은 receipt는 사용하지
않는다. pending reader/cancel이 끝나기를 기다리지 않으며 원래 session 만료와
native 401/403/404/409 실패 및 마지막 metadata 권한 검사를 유지한다.

바이너리 읽기는 기존처럼 목록 승인→바이트→최종 목록의 순차 요청이다. 각 요청의
5초 제한을 전체 세 요청 합계 5초로 바꾼 작업으로 주장하지 않는다. stage의 실제
압축 발생을 확인한 작업도 아니며, fetch의 이미 해제된 본문/압축 헤더 계약을 합성
응답으로 검증했다. source/browser API·DB/S3/gate 활성화는 변경하지 않는다.

## TDD

새 테스트의 초기 RED를 보존했다. 기존 helper가 기본 lowercase Content-Length와
테스트 uppercase Content-Length를 합쳐 중복 선언을 만드는 오류를 수정한 뒤,
Root CP266 immutable tree의 실제 source로 정상 단일 헤더 fixture RED를 다시
확보했다. 이 기준 48개 중 19개 실패/29개 통과이며 현재 소스를 finally 복원했다.
archive/index에는 변경하지 않았다.

`artifacts/next-cms-cp268-animal-photo-compression-{red,normalized-red,green,related,typescript}.log`
에 증거를 보관한다. 최종 신규 49개, 기존 사진 source/value/HTTP/UI/caption/상태
갱신 관련 8개 suite 219개가 통과했고 전체 `tsc --noEmit --incremental false`
exit 0이다. JSON/바이너리 각 known encoding, 선언·decoded 독립 상한,
비압축 정확 길이, 과대 최대 caption JSON, SHA/크기/구조/크기 변경, 최종 caption 및
권한 철회, expiry, stalled/late body 정리를 검증한다. 실제 고객 또는 실제 원격
HTTP·native 저장·S3 수정 증거를 주장하지 않는다.
