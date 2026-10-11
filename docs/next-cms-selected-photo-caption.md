# 선택한 사진 설명 편집

## 실제 문제와 변경

MVP #43/#59의 기존 캡션 입력은 매 입력마다 저장된 선택 위치에 이전 사진 속성을 다시 적용했다. 실제 Tiptap 테스트에서 사진을 교체한 뒤 이전 입력 핸들러가 실행되면 attachment 4가 3으로 돌아가고 src·ALT까지 이전 값으로 덮이는 RED를 확인했다. 잘못된 입력은 안내 없이 버려져 원문을 보존하지 못했다.

`SelectedPhotoCaption`은 현재 사진 설명을 로컬 입력으로 보존하고 `사진 설명 적용`으로 명시적으로 반영한다. `사진 설명 편집 취소`는 현재 사진의 원래 설명으로 입력만 되돌린다. 설명을 비워 적용할 수 있다. 허용되지 않는 입력은 원문을 유지하면서 한국어 오류를 표시하고 입력의 `aria-invalid`·`aria-describedby`와 연결한다.

기존 `isCmsPhotoPlainText(value,4000)` 정책을 그대로 사용한다. 상한은 4,000 UTF-16 코드 단위이며 잘못된 Unicode·금지 제어문자·shortcode를 허용하지 않는다. 기존 LF/TAB과 일반 텍스트를 보존하고 사진의 attachment·UUID·asset version·SHA·src·ALT·순서를 변경하지 않는다. HTML처럼 보이는 설명은 기존 serializer가 텍스트로 escape한다.

## 현재 대상과 입력 보호

- 현재 `NodeSelection`의 위치·노드와 캡처한 노드가 같아야 한다. 문서의 현재 노드도 같은 객체여야 한다.
- resource·문서 ID·문서 version·화면 scope와 현재 사진 URL의 owner를 확인한다. 갤러리 사진은 기존 `galleryPhotoPosition`의 현재 갤러리 검증을 재사용한다.
- 적용 전에 현재 owner와 노드 attrs의 캡처값, mounted 상태, editable·busy·IME·inert·현재 권한 콜백을 다시 검사한다. 콜백 중 화면이 바뀌는 경우에도 재검사한다.
- 원래 속성은 현재 검증된 노드에서 읽고 caption만 바꾼다. 이전 DOM/선택/교체/변경된 attrs 이벤트는 본문을 수정할 수 없다.
- 동일 사진의 권한 철회나 진행 작업 중에는 로컬 입력을 보존하고 적용·취소를 차단한다. 이미 시작한 IME 조합은 로컬에서 끝낼 수 있고, 분리된 화면의 조합 잠금은 해제한다.
- owner·version·scope·현재 노드가 바뀌면 이전 편집 입력을 폐기한다. 로컬 입력은 적용 전까지 본문 저장 payload에 포함되지 않으며 화면에서도 적용이 필요함을 안내한다.

명시 적용은 하나의 문서 transaction을 만들고 history 경계를 전후로 분리한다. Undo 한 번으로 설명 적용만 되돌리며 후속 본문 수정과 섞이지 않는다. 기존 BlogEditor 저장·실패·사진 교체·갤러리·대표사진 경로는 그대로 사용한다.

## 검증 범위

신규 `selected-photo-caption.test.tsx`는 입력 유실과 이전 속성 덮어쓰기 두 actual RED를 먼저 기록했다. 실제 Tiptap과 React DOM으로 본문/갤러리 캡션 적용·취소·비우기, 정확한 metadata 보존, Undo/Redo, 잘못된 입력과 상한, 현재 선택/owner/attrs/권한/IME/inert, detached/old callback, 저장 중 차단과 저장 실패 입력 보존을 검증한다. 기존 사진 교체·갤러리 테스트에는 캡션 입력 뒤 명시 적용 클릭을 추가해 원래 관계·저장 assertion을 유지한다. 기존 사진 에디터 테스트는 잘못된 입력의 자동 폐기 대신 원문 보존·오류·본문 불변을 검증한다. 저장 중 캡션 적용은 차단하고, 기존 제목 입력의 dirty 보존 및 저장 완료 후 명시 캡션 적용·중복 방지를 함께 검증한다.

최종 전용 33개, 관련 23개 suite의 311개 테스트가 통과했다(`--maxWorkers=1`, 28.39초). 전체 TypeScript `--noEmit --incremental false`는 exit 0이다.

증거는 `artifacts/next-cms-selected-photo-caption-{red,green,related-initial,related,typescript}.log`에 남긴다. 합성 composition은 실제 OS IME 합격 증거가 아니다. 실제 고객 데이터·Stage·DB·S3·외부 요청·업로드·저장 API 정책·권한 gate는 변경하지 않았다.
