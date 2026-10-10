# CP149 공개 동물 상세 plain source

## 기존 공개 권한과 모듈

`PublicAnimalDetailSource.detail(UUID)`는 기존 익명 `GET /wp-json/weact/v1/animals/{UUID}`만 읽는다. 네이티브 RestApi의 `Policy::isPublic` 및 `Repository::publicAnimal(...,true)`가 공개 권한의 정본이다. 관리자 API, native 변경, source 우회, 새 route/component, DB/고객 데이터 쓰기를 추가하지 않는다.

입력은 소문자 UUID 문자열 하나다. 임의 URL·query·쿠키·nonce를 받지 않는다. 허용된 고정 source origin에서 익명 GET 두 번을 같은 전체 5초 제한으로 수행한다. `credentials:omit`, `cache:no-store`, `redirect:error`, AbortController signal을 지정한다. 무응답 fetch/reader나 정리 중 무시된 abort/cancel이 호출자를 계속 붙잡지 않으며 늦은 body와 reader는 한 번씩 정리한다.

## 실제 원본 shape와 검증 재사용

상세 기본값은 CP143 목록과 동일한 공개 projection 22필드 및 can_apply/can_foster/age_months/videos/gallery다. 신청 boolean이 true일 때만 해당 외부 URL 필드가 존재한다. 상세는 `related_contents`를 반드시 추가하고 `source_reference`는 원본 참조가 유효할 때만 추가한다. source_reference는 null key가 아니라 키 자체가 없는 형태도 지원한다.

기본 공개 검증은 동결된 CP143 `publicAnimalsValue`에 원본 기본 행을 넘기는 순수 one-row 검증 wrapper로 재사용한다. 이 wrapper의 임시 total/offset은 실제 수집 결과나 새 도메인 정본을 생성한 것이 아니다. 원래 반환할 plain 기본 필드와 exact key/nullable/상태·미디어 구조 검증만 재사용하며 CP143 파일은 수정하지 않는다.

상세 원문 참조는 `Contents::sourceReference`와 같은 https/lowercase weactkorea.org/no credentials/no explicit port/no fragment 구조이며 `{url,observed_at}` exact 키를 검증한다. 네이티브 observed_at은 `is_string` 또는 null만 보장하고 datetime을 파싱하지 않는다. 따라서 bounded opaque text로 확인 후 비교·제거하며 실제 날짜를 발명하지 않는다.

`Contents::related`는 공개 `story`만 최대 6개, 원래 게시일/id 정렬로 반환한다. 각 행은 `{public_id,kind,title,summary,body_text,published_at,relation}` 및 선택적 source_reference다. relation은 rescue/update/adoption_review, ID는 소문자 UUID이고 중복 ID는 거부한다. 제목 1200 bytes, 요약 65535 bytes, 비교용 본문 1MiB를 넘으면 실패한다. 원래 `published_at` UTC SQL datetime(선택적 microseconds) 또는 null을 보존하며 null을 생성/수집 시각으로 바꾸지 않는다. 원본에 없는 문서 버전이나 분류를 추정하지 않는다.

기존 `Contents::projection` 자체는 원문 참조가 없는 글에서 source_published_at이 없으면 created_at을 published_at으로 선택한다. 이 모듈은 그 기존 출력도 그대로 보존하므로 전체 레거시 날짜 정책을 개선하거나 알 수 없는 모든 원문 게시일을 복원한 단계가 아니다.

## 화면용 DTO

`PublicAnimalDetail`은 CP143의 plain `PublicAnimal`에 healthText/personalityText/careNotes/rescueBackground, rescueDate/location/project 및 relatedContents를 추가한다. nullable 설명·구조 사실은 null을 그대로 유지한다. 문자열은 plain text이며 React 등 소비자가 이스케이프해야 한다. HTML 렌더링 권한을 부여하지 않는다.

관련 글 DTO는 `{publicId,title,summary,publishedAt,relation,url}`이며 url은 현재 검증된 UUID로 만든 기존 `/?content=UUID`다. 동물 url은 `/?animal=UUID`다. 원본 사진·영상·외부 신청 주소/권한·원문 source URL·related body_text·actor·비밀 데이터는 화면 DTO에서 제외한다. 별도 사진 grant를 이 결과가 제공한다고 주장하지 않는다.

## 현재 receipt와 운영상 경계

strict UTF8, 중첩 decoded duplicate keys, canonical 정수 lexeme/체중 소수 검증을 CP143 JSON parser로 재사용한다. 출력 DTO가 아니라 검증된 **원본 전체 응답**을 두 번 비교한다. 원문 참조·외부 신청 주소·미디어·관련 본문처럼 화면에서 제거한 값이 변경되어도 409로 실패한다. 네이티브 공개 권한이 재조회에서 사라지면 404이며 출력은 반환하지 않는다.

응답 bound는 20MiB+64KiB이며 declared/actual 크기에 적용한다. 기존 네이티브 related 본문은 LONGTEXT여서 가능한 모든 원본 payload를 허용한다는 계약이 아니다. gallery 최대 40은 현재 관리 저장 계약에 맞춘 운영 bound이고 publicGallery SELECT 자체에는 LIMIT이 없다. 부분 반환/본문 축약/새 빈 결과를 생성하지 않는다.

기존 원본은 owner version/게시·삭제 상태를 공개하지 않는다. 두 원본 receipt가 같다는 것은 읽기 사이 변경 감지이며 네이티브 mutation CAS 또는 이후 영구 공개 보장이 아니다. 기존 일반 get의 SQL 오류 구분도 수정하지 않는다. 400/네이티브422는 안전한 400, 401/403/404는404, 409는409, 기타 실패는503이다. 원본 오류·SQL·비밀은 노출하지 않는다.

## 테스트 증거 범위

오프라인 테스트는 실제 신규 source/value의 exact native shape·nullable 사실·관련 소식·날짜·중복 ID·private extras·고정 URL·전체 원본 변경·미디어 제거·UTF8/JSON·5초 전체 deadline·무시된 취소/늦은 결과·바이트 경계를 검증한다. 실제 stage HTTP acceptance, 공개 상세 UI 연결, 사진 전달 및 전체 WordPress 독립화는 이 단계에서 수행하거나 완료했다고 주장하지 않는다.
