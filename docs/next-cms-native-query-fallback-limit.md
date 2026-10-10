# CP218 검색어 마지막 단어 fallback 제한

유효한 120자 한글 검색어는 360 UTF-8 bytes까지 될 수 있다. Nori가 마지막 단어를 분석하지 못하면 이전 QueryPlan은 해당 단어 전체를 fallback term으로 반환했다. 기존 Nori token과 Next public-search-value/header suggestion은 term당 320 bytes만 허용하므로, 유효한 검색어가 잘못된 응답으로 처리될 수 있었다.

fallback를 소문자로 변환한 뒤 320 bytes 이하일 때만 추가한다. 길이 초과 fallback는 분할하거나 잘라서 다른 검색어로 바꾸지 않는다. 기존 분석 결과는 유지하며 결과가 없으면 기존 정상 빈 응답을 반환한다. 검색어 자체 120자/480 bytes, 32 terms, 마지막 단어의 문자/숫자·2자 조건, 분석 오류의 전체 실패, 페이지/모드 계약은 유지한다. 등록된 CmsSearch도 같은 QueryPlan을 사용하므로 공통으로 적용된다.

320/321-byte 경계, 120자 한글/한자, ASCII, 긴 마지막 단어와 다른 정상 term, 정상 Nori 분석 결과 보존 및 실제 CmsSearch의 정상 빈 응답을 테스트했다. 실제 baseline RED 후 관련 Python 6 tests GREEN. 증거 artifacts/next-cms-cp218-fallback-{red,green}.log. Synthetic analyzer를 사용한 오프라인 검증이며 실제 긴 검색어의 stage Nori 응답을 가정하지 않는다. 이전 동작과의 의도적인 경계 수정이다.
