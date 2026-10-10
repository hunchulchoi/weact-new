# CP143 공개 입양 목록 소스

## 독립 모듈과 기존 권한

`PublicAnimalsSource.list()`는 기존 익명 `GET /wp-json/weact/v1/animals`만 조회한다. 기존 `Repository::publicList`의 `Policy::publicTabWhere`와 `Policy::publicProjection`이 공개 권한의 정본이다. 새 네이티브 API·관리자 API·DB 스키마·데이터 쓰기·신청 UI·공개 라우트 cutover는 추가하지 않는다.

탭은 `available`, `preparing`, `adopted`, `honorary`이며 이름·종류·성별·나이·체중 필터를 기존 네이티브 파라미터로 전달한다. 페이지당 24개, 페이지 1..41667, `offset=(page-1)*24`이며 네이티브 offset 상한 1000000 안에서 동작한다. 반환된 `ORDER BY a.name,a.id` 순서를 그대로 유지한다. JavaScript의 이름 정렬/검색 규칙으로 다시 정렬하거나 결과를 추측하지 않는다.

정규 입력은 정확히 `tab,page,q,species,sex,minAge,maxAge,minWeight,maxWeight`다. `q`는 네이티브 PHP `trim()`과 같은 경계 ASCII 공백을 제거한 뒤 120 Unicode scalar/480 UTF8 bytes이며 NBSP는 보존한다. 종류는 현재 네이티브 코드 문법을 허용하고 실존 여부는 서버가 판별한다. 나이는 정수 0..65535, 체중은 0..999.999와 최대 세 자리 소수, 각각 nullable이며 최소값은 최대값 이하다. 이는 정수 나이/저장 체중 정밀도를 사용하는 이번 모듈의 좁은 입력 계약이다. 원본 네이티브 API는 일부 더 넓은 숫자 표현도 허용한다.

## 원본과 화면용 DTO

원본은 `{items,total,offset,has_more}`다. 각 행은 공개 projection 22개 필드에 `can_apply`, `can_foster`, `age_months`, `videos`, `gallery`가 추가된다. 각 신청 boolean이 true인 경우에만 해당 신청 URL이 존재한다. 목록은 `publicAnimal(...,false)`를 사용하므로 상세 전용 `related_contents`와 `source_reference`는 허용하지 않는다. `version`, 내부 ID, 게시/삭제 상태, 업로드·actor·비밀 필드도 허용하지 않는다.

화면용 `PublicAnimal`은 현재 UUID, 이름·종류·성별·중성화·품종·체격·생일·생일 정확도·나이·체중과 입양/신청 상태·명예의 전당 여부만 포함한다. 상세 이동 주소는 검증된 UUID로 만든 `/?animal=UUID`다. 원본 신청 권한 boolean/외부 신청 URL·slug·장문 설명·사진·영상·원본 상태 변경 시각은 화면 DTO에서 제외한다. 사진이나 외부 링크를 이 응답으로 표시할 권한이 있다고 주장하지 않는다. 나이와 체중의 null은 그대로 유지하며 대체값을 만들지 않는다.

모든 원본 필드와 중첩 사진/영상의 정확한 공개 키 및 타입을 검증한 후 제거한다. 현재 `Media::setGallery`는 40장 이하, `Repository::videos`는 SQL LIMIT 3 및 `ExternalVideo` 최대 3개 검증을 사용한다. 반면 `Media::publicGallery` SELECT에는 자체 LIMIT이 없다. 따라서 이 모듈의 사진 40장 제한은 현재 저장 계약에 맞춘 운영상 조회 제한이며 과거 데이터 전체가 이를 만족한다는 주장이 아니다. 장문 설명은 원본 65535 bytes, 사진 ALT는 현재 저장 계약 500 scalar/2000 bytes를 경계로 사용한다. 외부 주소는 비교용 데이터일 뿐 추가 네트워크 요청이나 UI 링크로 사용하지 않는다.

## 조회와 변경 감지

고정된 허용 source origin에서 같은 조건으로 익명 GET을 두 번 실행한다. 쿠키·nonce·인증 헤더 없이 `credentials:omit`, `cache:no-store`, `redirect:error`, AbortController signal을 사용한다. 전체 요청·스트림에 5초 제한을 공유하며 중단을 무시하는 fetch/reader와 취소 정리도 호출자를 무한히 붙잡지 않는다. 열린 reader 또는 늦게 도착한 body는 한 번씩 취소한다.

응답은 strict UTF8, 모든 중첩 객체의 decoded duplicate JSON key 거부, 정수 필드의 canonical 정수 lexeme 및 저장 체중 소수 lexeme를 검증한다. 원본 전체 JSON receipt를 비교하므로 출력에서 제외한 설명·사진·영상·외부 URL·날짜의 변경도 409다. 총 개수·현재 offset·24개 페이지 cardinality·고유 UUID·`has_more`의 정합성을 확인한다. 실제 네이티브 응답이 비어 있을 때만 빈 목록을 반환한다.

네이티브 목록에는 owner version/게시 상태/삭제 상태가 없다. 따라서 원본 응답 비교는 네이티브 mutation CAS나 읽기 이후 영구적인 공개 권한 증거가 아니다. 원본 COUNT/일반 get의 SQL 오류 구분이 느슨한 기존 경로도 수정하지 않았다. 이 소스가 모든 내부 DB 실패와 실제 빈 결과를 구별한다고 주장하지 않는다.

## 실패 경계와 검증

응답 상한은 **20MiB+64KiB**다. Content-Length와 실제 스트림 양쪽에 적용하며 상한을 넘으면 503으로 실패한다. 축약·부분 행 반환은 없다. 이는 운영상 메모리/조회 제한이며 모든 가능한 네이티브 payload를 수용한다는 주장이 아니다.

네이티브 422(DomainException)와 400은 일반적인 INVALID_REQUEST 400으로, 401/403/404는 NOT_FOUND 404로, 409는 CONFLICT 409로 정리한다. 나머지 실패는 SOURCE_UNAVAILABLE 503이며 원본 오류·DB 정보는 노출하지 않는다.

새 오프라인 테스트는 실제 모듈에 대해 필터·원본 exact projection·nullable 값·4탭·원래 순서·private extras·원본 전체 변경·정수/UTF8/중복 키·바이트 상한·5초 무응답·무시된 취소·늦은 결과 정리를 검증한다. 실제 원격 stage/HTTP acceptance·새 공개 UI 구현·사진 전달 검증은 이 체크포인트에 포함하지 않는다.
