# CP197 Nori 오류 응답 거절

MVP #61의 기존 `Nori` 분석기 응답 검증을 보강했다. 성공 tokens 배열과 함께 `error` key가 있으면 값이 null이어도 전체 분석을 실패로 처리한다. 정상 성공 응답의 빈 tokens 배열은 그대로 빈 결과를 반환한다. trusted transport가 array 외의 응답을 반환해도 동일한 `Search analyzer unavailable` 오류로 거절한다.

분석 결과를 실패로 처리하기 전에 memo에 저장하지 않으며 응답 error 내용은 예외에 포함하지 않는다. 기존 tokenizer/filter, 2글자 이상 토큰 조건, 중복 보존, input/response/token 크기 및 request-local memo 계약은 유지한다. WordPress나 독립 token plan 모두 같은 검증기를 사용한다.

## TDD

기존 구현에 error+tokens 3개 사례를 추가해 실제 RED를 확보했다. 첫 guard 구현에 비array 3개 사례를 추가한 두 번째 RED로 형식 오류를 확인한 후, array 검증을 앞에 두어 generic 오류만 반환하도록 수정했다. 정상 빈 토큰과 기존 형태소/중복/memo 검사도 유지했다.

- `artifacts/next-cms-cp197-nori-error-red.log`
- `artifacts/next-cms-cp197-nori-shape-red.log`
- `artifacts/next-cms-cp197-nori-error-final-green.log`

관련 search core와 index Python 검증 15개가 통과했다. 합성 transport 검증이며 실제 원격 Nori 분석, 색인 갱신이나 alias 전환의 완료 증거는 아니다. DB·색인·DDL·S3 쓰기를 추가하지 않았다.
