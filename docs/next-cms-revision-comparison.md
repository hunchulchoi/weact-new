# CP117 수정 이력 비교

MVP #54 수정 이력, #56 본문 호환. 현재 권한으로 받은 저장된 문서와 선택한 수정 이력의 제목·본문 텍스트 차이를 비교한다. 이력 미리보기에서 현재 글과 비교 버튼으로 열고 닫는다. 추가 요청·저장·업로드·권한 부여를 하지 않는다.

parse5의 inert tree에서 script/style/iframe 등은 건너뛰고 텍스트만 추출한다. React가 모든 비교 문자열을 escape하며 Unicode scalar 기준 공통 접두/접미 구간을 O(n)으로 강조한다. HTML/사진/표 구조·서식의 동일성을 주장하지 않는다. 저장하지 않은 현재 입력도 비교하지 않는다.

원문 2MiB, 표시 500줄/128KiB, parser node/depth를 제한한다. 표시가 제한되면 안내하고 전체 원문 차이 여부를 보존한다. current owner/resource/version/title/html 또는 revision receipt가 바뀌면 같은 객체의 내부 변경까지 검사해 화면과 RAM 비교값을 비운다.

실제 missing module/receipt 변경 RED→GREEN 후 신규23개·관련81 tests PASS, 전체 타입 검사 PASS. 실제 고객 리비전 전수·브라우저/IME 수용 검수 완료를 뜻하지 않는다.

Root가 고정 index tree 48834fee44490370793bb14e70a1c726ff39f416로 격리하여 전체4814 PASS/1 skip, TypeScript 및 production Docker build PASS를 확인했다.
