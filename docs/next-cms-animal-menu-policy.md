# CP301 개체관리의 개인 메뉴 권한

`DomainAnimalBridge::menuPermission`은 Next 개체관리 조회와 기존 `/weact/v1/manage/*` API의 공통 검사다. 기존 `weact_manage` 및 operator/admin 범위에 더해 개인 정책의 `resources.adopt.view`가 true여야 한다. 추가·수정·삭제는 각각 해당 flag도 true여야 한다. 클라이언트의 미설정은 거부한다. 개인 정책을 지정한 운영자도 해당 정책을 따른다. 개인 정책이 없는 기존 native 운영자는 기존 권한을 유지한다.

중복 정책/비활성 metadata, 잘못된 version·boolean·배열, 저장소 오류는 503으로 차단한다. 비활성 계정은 401, 권한 없음은 403이다. 캐시를 비우고 현재 계정을 재확인한다. Next 조회의 기존 응답 직전 fence가 정책 철회도 재검사한다.

기존 API의 GET/HEAD는 조회, 사진 업로드·처리·권리·갤러리는 수정이다. 동물 collection POST는 추가, URL에서 캡처한 uuid 대상 POST는 수정이다. query/JSON의 uuid는 작업을 바꾸지 않는다. 공개 동물 API는 이 관리 정책을 사용하지 않는다.

실제 RED: broad native capability를 가진 정책 없는 weact_client의 session이 성공하던 재현. 별도 native test를 먼저 작성해 실패한 뒤 수정했다. 최초 회귀는 오래된 WordPress metadata double이 `single=false`에도 scalar를 반환해 실패했다. doubles를 실제 rows 형태로 갱신했고 개인 조회 허용·기본 거부·조회 중 철회를 추가했다. Stage 계정·정책 및 데이터 변경은 없다.

권한 설정표의 adoption 메뉴 추가, 정책 저장/CAS/감사 기록은 후속 작업이다. 이 변경 자체는 정책 저장 기능이나 customer write gate를 활성화하지 않는다.

## CP315 전체 정책 트리 검증

개체 메뉴의 검사도 CMS 개인 정책 검사와 같은 순수 값 범위를 사용한다. native metadata가 반환한 정책은 직렬화 길이를 계산하기 전에 검사한다. 객체·closure·PHP 배열 참조·재귀 구조·잘못된 UTF-8 key/value·유한하지 않은 float는 503이다. 객체의 `__serialize`/`__sleep`를 길이 검사 때문에 실행하지 않는다. 정상 null/boolean/integer/유한 float/UTF-8 문자열과 배열인 추가 metadata는 읽어 검증할 뿐 변경하지 않는다.

최대 깊이는 root=0에서 16, 전체 값 노드는 10,000, 각 배열은 1,000항목이다. 기존 top-level 16항목, resources 100항목, 직렬화 결과 65,536바이트 제한도 유지한다. resources는 필수 배열이며 각 resource key는 문자열, 값은 배열이다. 모든 resource의 `view/create/edit/delete/publish`가 존재하면 boolean이어야 한다. optional accounts는 배열이며 `create/delete`가 존재하면 boolean이어야 한다. 다른 메뉴의 손상된 flag도 전체 정책 오류로 거부한다. publish를 검증한다고 개체 API에 publish 작업을 추가하지는 않는다.

미설정 client의 403과 개인 정책이 없는 native operator/admin의 기존 capability 동작, 명시된 정책 우선, disabled 계정 401은 유지한다. 검사 전 WordPress가 metadata를 디코딩하는 단계 자체를 바꾸거나 DB 전송량을 제한하는 작업은 아니다. 이 변경은 정책 저장·권한 상승·쓰기 gate 활성화가 아니다.

검증: pinned WordPress 이미지의 offline PHP에서 객체 정책의 `__serialize` 호출을 실제 RED로 재현한 후 110 assertions GREEN. 메뉴·개체 목록·이력·사진·HEAD·대시보드·이름/상태 writer·상태 detail의 9개 native harness가 PASS다. 추가 Python 관련 회귀에서 기존 이력 Repository harness의 마지막 익명 검사 하나가 실패했다. 그 harness는 현재 요청을 요구하는 `RestApi::managePermission`을 인자 없이 호출하여 403을 받지만 401을 기대한다. 해당 소유 밖 파일은 변경하지 않았으며 실패 로그를 보존했다. 실제 Stage·고객 계정·DB·S3 검증이나 변경은 하지 않았다.

## CP319 익명 요청 오류 우선순위

CP315 확대 회귀에서 history repository의 기존 요청 없는 익명 호출이 401 대신 403을 받는 CP301 회귀를 발견했다. 별도 6-case test를 RED로 먼저 확인한 뒤 기존 managePermission의 익명 검사를 먼저 적용했다. 익명은 401, 로그인 상태에서 잘못된 요청 객체는 403이다. 권한을 검사하지 않고 데이터 callback을 실행하지 않는다.
