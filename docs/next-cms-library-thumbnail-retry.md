# CP285 저장된 사진 썸네일 실패 복구

## 실제 제품 변경

사진 라이브러리의 기존 `SavedPhoto`는 card_320 이미지 오류 후 오류 문구만 영구 표시했습니다. 이제 실패한 사진에 `사진 N 썸네일 다시 불러오기` 버튼을 표시합니다. 사용자가 눌렀을 때 해당 사진의 원래 owner-bound `/api/cms/media` card_320 주소로만 다시 시도합니다. URL에 cache-buster를 붙이거나 metadata를 다시 가져오지 않습니다. 브라우저가 같은 주소의 캐시를 재사용할 수 있어 네트워크 성공을 보장하지 않습니다.

로딩 안내와 중복 클릭 방지, 실패 후 재시도가 제공됩니다. 재시도 전체 load+decode 기한은 5초입니다. 로딩 이벤트가 늦게 와도 기한을 다시 시작하지 않습니다. decode가 취소를 무시해 늦게 끝나더라도 이전 작업은 현재 화면을 갱신하지 않습니다. native ImageProcessor의 card_320 생산 계약에 따라 실제 decode 크기가 1..320 정사각형인지 확인합니다. library DTO는 thumbnail의 정확한 크기를 제공하지 않으므로 detail_960 크기와 같은 것으로 추정하지 않습니다.

기존 처음 로딩은 lazy를 유지합니다. 화면 밖 최초 이미지가 아직 요청되지 않은 상황에 재시도 기한을 적용하지 않습니다. 최초 이미지 오류가 발생하면 명시 복구를 제공합니다. 자동 재시도나 파일 재처리·재업로드를 하지 않습니다.

## 현재 범위와 안전 경계

- ALT/caption/asset identity와 사진 선택 순서, 갤러리 삽입 대상은 수정하지 않습니다. 다른 카드나 큰 미리보기의 로딩 상태도 변경하지 않습니다.
- 현재 metadata result의 객체/항목/epoch와 연결된 노드를 확인합니다. owner/page/requery/닫기/enabled 변경은 진행 중 재시도와 이전 실패 상태를 폐기합니다. unmount와 retry 교체 시 timer를 정리하고 decode 대기를 abort하며 이전 image src를 제거합니다.
- 사용자 재시도는 현재 연결된 섹션, IME composition, inert/aria-disabled 상태를 검사합니다. read-only 사진 목록의 읽기 재시도는 편집 버튼 권한과 분리합니다. 최종 읽기 허가는 기존 BFF/native cookie 권한 검증이 담당합니다.
- 재시도 버튼에서 Enter로 시작한 뒤 성공하면 같은 사진의 큰 미리보기 버튼으로 focus를 돌립니다. 해당 버튼이 없는 경우 figure로 돌립니다. 사용자가 다른 곳으로 옮긴 focus는 가져오지 않습니다.
- 현재 DocumentMedia에는 actor/documentVersion prop이 없습니다. 기존 AuthenticatedWorkspace의 owner/version key와 actor 전환 시 문서 폐기를 사용하며 이 컴포넌트가 독립적인 actor/version 서버 증명을 만든다고 주장하지 않습니다.
- API/native source, MIME/SHA/byte 정책, 저장소, gate, schema 변경은 없습니다. 사용자 자료 수정/원격 stage 실행은 하지 않았습니다.

## TDD 증거

새 React behavioral 테스트는 기존 제품에서 17개 중 15개 실패/2개 통과한 RED를 확보했습니다. 누락된 재시도 기능이 원인이며 기존 assertions나 timeout은 바꾸지 않았습니다. 이후 같은 identity/캡션·선택 순서/키보드 focus/5초 전체 기한/늦은 decode/IME·inert/owner·page·enabled 교체/StrictMode cleanup/foreign identity 거절을 검증했습니다.

증거 로그는 `artifacts/next-cms-cp285-library-thumbnail-retry-{red,green,related,typescript}.log`입니다. jsdom의 synthetic load/decode/composition 이벤트 검증이며 실제 OS IME·브라우저 decoder·고객/stage 이미지 실패의 실기 검증은 아닙니다. 전체 테스트/체크포인트 커밋은 Root가 별도 진행합니다.

최종 결과는 신규 19개 GREEN, 기존 사진 목록/빈 페이지/선택 해제/모두 선택/큰 미리보기 포함 6개 suite 86개 GREEN입니다. 전체 TypeScript 검사 exit 0과 소유 변경의 `git diff --check` 통과를 확인했습니다. 실제 stage 검증은 하지 않았습니다.
