# CP301 개체관리의 개인 메뉴 권한

`DomainAnimalBridge::menuPermission`은 Next 개체관리 조회와 기존 `/weact/v1/manage/*` API의 공통 검사다. 기존 `weact_manage` 및 operator/admin 범위에 더해 개인 정책의 `resources.adopt.view`가 true여야 한다. 추가·수정·삭제는 각각 해당 flag도 true여야 한다. 클라이언트의 미설정은 거부한다. 개인 정책을 지정한 운영자도 해당 정책을 따른다. 개인 정책이 없는 기존 native 운영자는 기존 권한을 유지한다.

중복 정책/비활성 metadata, 잘못된 version·boolean·배열, 저장소 오류는 503으로 차단한다. 비활성 계정은 401, 권한 없음은 403이다. 캐시를 비우고 현재 계정을 재확인한다. Next 조회의 기존 응답 직전 fence가 정책 철회도 재검사한다.

기존 API의 GET/HEAD는 조회, 사진 업로드·처리·권리·갤러리는 수정이다. 동물 collection POST는 추가, URL에서 캡처한 uuid 대상 POST는 수정이다. query/JSON의 uuid는 작업을 바꾸지 않는다. 공개 동물 API는 이 관리 정책을 사용하지 않는다.

실제 RED: broad native capability를 가진 정책 없는 weact_client의 session이 성공하던 재현. 별도 native test를 먼저 작성해 실패한 뒤 수정했다. 최초 회귀는 오래된 WordPress metadata double이 `single=false`에도 scalar를 반환해 실패했다. doubles를 실제 rows 형태로 갱신했고 개인 조회 허용·기본 거부·조회 중 철회를 추가했다. Stage 계정·정책 및 데이터 변경은 없다.

권한 설정표의 adoption 메뉴 추가, 정책 저장/CAS/감사 기록은 후속 작업이다. 이 변경 자체는 정책 저장 기능이나 customer write gate를 활성화하지 않는다.
