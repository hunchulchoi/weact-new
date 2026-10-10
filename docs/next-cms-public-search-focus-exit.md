# CP216 헤더 자동완성 포커스 이탈

기존 헤더 자동완성은 검색 폼 밖으로 이동해도 debounce와 진행 중 요청을 유지하고 제안창을 열어 두었다. 검색 폼의 blur capture에서 다음 포커스가 폼 내부인지 확인하고, 외부 또는 null이면 기존 clear 경로로 요청·debounce·제안·선택·상태를 폐기한다. 검색어는 유지하며 검색 버튼이나 내부 링크로 이동하는 경우 요청을 취소하지 않는다. 기존 Escape, IME, latest-response generation, 5초 deadline와 body cleanup을 재사용한다. 새 API나 저장 기능은 없다.

실제 기존 컴포넌트에서 신규 4개 중 3개 실패/1개 통과 RED 이후, 신규와 기존 헤더/결과 UI 3 suite 115개를 통과했다. 로그는 artifacts/next-cms-cp216-focus-{red,green}.log. 합성 DOM 포커스 및 네트워크 제어 테스트이며 실제 OS IME 합격이나 실제 원격 공개철회 검증을 주장하지 않는다.
