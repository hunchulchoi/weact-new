# CP467 일반 콘텐츠 저장 전용 편집 UI

## 계약과 범위

`EditorDocument.editingScope?: 'save-only'`는 이미 검증된 문서 권한을 줄이는 UI 계약이다. 이 필드만으로 읽기·편집 권한을 만들지 않는다. 현재 문서의 `operations.view/edit`, `compatibility.editable`, owner/version과 Native 최종 권한 검사가 계속 필요하다. source가 일반 CMS 편집 범위를 확인한 상세·저장 응답에만 이 값을 붙인다. workspace의 일반 `writesEnabled`는 켜지 않는다.

이 범위에서는 `draft`와 `publish` 문서의 제목·본문을 수정하여 **저장**한다. 요청 intent는 `save`이며 `featuredMedia`는 null을 포함하여 키 자체를 보내지 않는다. 작성자, 원본 identity, 분류, 게시 상태, 생성일, 발행일, 공개 URL, 대표사진이 달라진 성공 응답은 거절하고 로컬 입력을 유지한다. Native가 author/status/slug/dates/classification 보존과 현재 canonical 본문·사진 연결을 최종 검증한다.

업로드 대기열·사진 라이브러리·새 사진/갤러리 삽입·사진 교체·대표사진 수정·새 링크 썸네일·현재 전역 쓰기 gate가 필요한 링크 정보 조회·게시/내림·공개 범위·휴지통·이력 복원은 연결하지 않는다. 기존 canonical 본문의 사진 ALT·설명·순서 등 본문 편집은 유지하며 asset identity를 새로 만들지 않는다. 미리보기와 수정 이력 조회는 기존 읽기 경로를 사용한다. 목록 create/delete/bulk 권한 축소는 source가 전달하며, Workspace bulk handler도 명시적 `bulkPublication:false`를 검사한다.

필드가 없는 기존 fixture/pilot/prototype의 UI 계약은 유지한다. 계정·개체·게시판 권한이나 전역 gate, Native/BFF API는 이 UI 변경에 포함되지 않는다.

## 현재 프레임과 복구

owner/actor/scope 전환은 기존 generation·editor operation epoch를 갱신한다. `save-only` 전환은 media receipts 및 이전 선택·업로드 결과를 무효화한다. 늦은 file input, 사진 선택 callback, 썸네일 callback과 featured 해제는 현재 ref의 범위를 다시 검사한다. IME/inert/busy 동안 저장을 시작하지 않는다.

503 재시도는 같은 입력과 mutationId를 유지한다. 409 비교·명시적 rebase는 최신 문서도 `save-only`이어야 하며 누락된 scope로 권한을 넓힐 수 없다. 별도 CP472가 기존 browser conflict decoder의 optional 필드 계약을 연결한다.

## 검증과 한계

최초 실제 컴포넌트 RED는 저장 전용 상세에 업로드 대기열이 표시되고, `임시 저장`·`게시`가 노출되는 두 결함이었다. 실제 Workspace/BlogEditor 합성 테스트에서 제목·표 본문 저장, 초안/공개 상태 유지, 제한된 기능 비노출, 현재 사진 ALT/설명, 이전 upload 이벤트, owner 전환, IME/inert/one-flight, 오류 입력/UUID 보존, 잘못된 성공 응답을 검증한다.

증거 로그:

- `artifacts/next-cms-cp467-content-save-only-red.log`
- `artifacts/next-cms-cp467-content-save-only-receipt-red.log`
- `artifacts/next-cms-cp467-content-save-only-green.log`
- `artifacts/next-cms-cp467-content-save-only-related.log`
- `artifacts/next-cms-cp467-content-save-only-typescript.log`

Node 24.21.0 / `--maxWorkers=1` 전용 27개 PASS, CP472 decoder 포함 관련 26 suites / 310개 PASS(29.98초), 전체 `tsc --noEmit --incremental false` exit 0, 소유 경로 `git diff --check` exit 0을 확인했다.

합성 편집기/HTTP doubles 검증이며 실제 고객 저장·Stage HTTP 수용·OS IME 검증이 아니다. UI는 권한 경계의 보조 수단이고 Native/source의 최신 권한·본문·CAS 검사를 대체하지 않는다. 이 작업에서 서버/DB/S3/Stage/Git/Plane 변경 및 gate 활성화는 하지 않았다.
