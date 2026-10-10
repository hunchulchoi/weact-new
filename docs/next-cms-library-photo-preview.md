# CP278 기존 사진 라이브러리 상세 미리보기

## 실제 사용자 기능

사진 라이브러리는 기존 `card_320` 썸네일만 보여주었다. 현재 페이지에서 **사진 N 크게 보기**를 명시적으로 선택하면, 같은 검증된 asset의 기존 `detail_960` 파생 사진을 대화상자에서 확인할 수 있다. 원래 ALT와 캡션, 상세 파생 크기를 표시하며 캡션의 줄바꿈을 보존한다. 임의 사진 URL을 받지 않고 기존 owner-bound URL builder로 `/api/cms/media?...variant=detail_960`만 만든다.

미리보기는 읽기 동작이다. 편집이 비활성인 라이브러리에서도 현재 서버가 허용한 사진을 확인할 수 있다. 이를 본문 삽입·대표 사진 선택·갤러리 선택 권한으로 바꾸지 않는다. 선택 순서, 원래 metadata, 본문과 미저장 입력을 변경하지 않으며 추가 metadata 요청이나 삽입 callback도 실행하지 않는다.

## 로딩과 복구

- 대화상자를 연 시점부터 이미지 로딩과 `HTMLImageElement.decode()`에 전체 5초 제한을 적용한다. load 이벤트가 늦게 와도 시간을 다시 주지 않는다.
- decode 후 자연 크기가 현재 상세 파생 metadata와 정확히 일치해야 표시한다. metadata는 너비 1..960, 높이 1..16384, 최대 4천만 화소로 제한한다.
- 이미지 오류·decode 실패·크기 불일치·시간 초과는 한국어 일반 오류와 명시 재시도를 제공한다. 재시도는 동일 identity를 사용하고 metadata를 재조회하거나 새로운 grant를 만들지 않는다.
- 닫기·owner 교체·현재 결과/page/requery 변경·enabled 변경 시 이전 미리보기를 폐기한다. 상태가 다시 복구되어도 옛 미리보기는 자동으로 재등장하지 않는다. 해제 시 타이머·decode 대기를 취소하고 옛 image의 `src`를 제거한다. 브라우저 이미지 요청 취소는 최선 노력이며 원격 서버 작업 종료를 보증하지 않는다.

## 접근성과 현재 범위

한국어 대화상자 제목·상태·오류·닫기/재시도 버튼을 사용한다. 열면 닫기 버튼에 포커스가 가고, 명시 닫기 뒤 현재 페이지의 원래 미리보기 버튼으로 돌아간다. Enter/Escape와 native modal 동작을 유지하며 inert/aria-disabled 또는 IME 조합 중에는 새 열기·닫기·재시도를 실행하지 않는다. 현재 요소가 사라지거나 scope가 달라졌으면 이전 버튼으로 포커스를 강제로 옮기지 않는다. 44px 버튼, 줄바꿈 가능한 캡션, 500px 이하 배치와 제한된 dialog 크기를 기존 WEACT 녹색 스타일로 제공한다.

`DocumentMedia` 자체에는 actor 또는 documentVersion prop이 없다. 기존 `AuthenticatedWorkspace`의 `resource:id:version` key와 actor/resources scope 변경 시 document 제거를 사용한다. 이 모듈의 자체 fence는 현재 owner·page·result object·item identity·enabled의 변경을 감지한다. 독립적인 actor 인증이나 원자적 본문 version grant가 있다고 주장하지 않는다. 실제 사진 조회의 현재 사용자/권리/manifest/ref 검사는 기존 BFF/native 경계가 계속 담당한다.

기존 native/source MIME·본문·SHA·파생 권한 정책, API, 저장소 identity, gate는 변경하지 않는다. 원본 파일 또는 외부 URL 미리보기, 사진 편집·삭제 기능은 추가하지 않는다.

## TDD 증거

실제 기존 컴포넌트에서 신규 17개 중 16개가 실패했고 foreign identity 거절 1개는 기존 동작으로 통과했다. 제품 구현 뒤 enabled 복구에 따른 옛 dialog 재등장도 추가 RED로 재현하고 표시 범위 epoch와 상태 폐기로 수정했다. 현재 owner 상세 주소, 읽기·선택 분리, 정확한 ALT/캡션·선택 순서, 키보드, deadline, decode·dimensions, 실패 재시도, 페이지와 scope 변경, late response, inert/IME, StrictMode를 합성 React/jsdom으로 검사한다.

최종 신규 21개와 관련 5개 테스트 묶음 67개가 통과했다. 기존 라이브러리 테스트의 assertion이나 timeout은 변경하지 않았다. StrictMode의 포커스 이동에서 생기는 jsdom 내부 타이머를 제품 요청 타이머로 오인하지 않도록, 새 테스트는 명시 5초 deadline의 handle과 clear 호출을 확인한다.

합성 이미지 load/decode 결과와 fetch DTO를 사용한다. 실제 고객 사진·브라우저 native modal/이미지 디코더·OS IME·stage HTTP 성능 또는 서버 권한 실기 검수가 완료됐다는 증거로 대체하지 않는다.

로그: `artifacts/next-cms-cp278-library-photo-preview-{red,reenable-red,green,related,typescript}.log`.
