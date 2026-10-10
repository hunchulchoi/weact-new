# CP133 선택한 본문 사진 교체

MVP #58/#59. 현재 선택한 standalone/gallery 사진을 현재 글의 기존 사진 라이브러리에서 고른 사진으로 교체한다. node position/reference와 canonical attrs·현재 owner/version/editability·busy/IME/inert fence를 확인하고 identity만 원자 교체한다. ALT·캡션·주변본문·gallery순서·대표사진은 유지한다.

현재 제목/버전/선택이 바뀌면 picker를 닫거나 key로 새 scope를 만들며, 조회401/403·오래된 callback은 기존 ownedlibrary 권한 검사로 차단한다. URL/HTML 직접 입력·새codec/sanitizer/nativeAPI/DB/쓰기gate는 추가하지 않는다.

Actual missingfeature RED 후 빠른 caption입력+사진교체가 같은 Undo로 묶이는 실제결함 RED를 발견했다. closeHistory로 교체단계를 분리했고 Undo는 직전 caption변경을 보존한다. 신규27+관련115=142 tests/전체TypeScript PASS. 실제 OSIME/고객workflow/browser/stage 수용완료와 구분한다.

Root index111a85ecf88d8ec1892ccc3f193acdc8816313a9 격리: 전체5155 PASS/1 skip, TypeScript 및 production Docker build PASS.
