# CP245 사진 업로드 응답 중단 후 복구

## 실제 제품 문제와 변경

Plane MVP #59의 실패·재시도·입력 보존 요구를 확인했다. 기존 `PendingMediaUploads`는 `fetch` 또는 `response.json()`이 끝나지 않으면 영구히 **업로드 중…** 상태로 남고 다음 사진과 편집 작업의 busy 상태가 해제되지 않았다.

실제 업로드 요청을 새 `requestPendingMediaUpload` 클라이언트 helper에 연결했다. 고정 `/api/cms/media-upload`만 호출하며 요청 파일·Content-Type·소유 문서·원본 version·mutationId와 기존 서버 게이트를 유지한다.

- 요청 시작부터 헤더·본문·JSON 읽기까지 전체 65초 제한을 적용한다. 기존 native source의 60초 업로드 예산과 bootstrap/응답 여유를 포함하며 본문에 별도 새 시간을 주지 않는다.
- 결과를 확인하지 못하면 파일과 요청 번호를 보존하고 **서버에서 완료됐을 수 있습니다. 같은 사진으로 다시 시도해 주세요.**라고 안내한다. 재시도는 동일 mutationId/원본 version/File을 사용한다. 자동으로 새 요청 번호를 만들거나 완료 여부를 추정하지 않는다.
- 대기 중 다음 사진은 계속 처리하고 이전 요청의 늦은 성공·본문이 현재 결과를 덮어쓰지 않도록 한다.
- 성공·취소·소유 변경·권한 철회 시 기존 queue 상태 정책을 유지한다. 사용자 취소는 실제 작업이 settle될 때까지 기존 busy 계약을 유지하되 무한 대기는 65초 경계로 끝난다.

## 응답과 정리

응답은 JSON MIME 및 최대 64KiB 실제 읽은 본문으로 제한하고 UTF-8을 엄격하게 디코딩한다. malformed/초과 Content-Length, 비압축 응답의 실제 길이 불일치를 거절한다. gzip/br 등 압축 응답은 Fetch의 투명 해제 후 본문 길이가 wire Content-Length와 다를 수 있으므로 같은 길이를 요구하지 않고 해제된 본문 64KiB 제한을 적용한다.

원격 오류 문자열을 화면에 노출하지 않는다. 기존 알려진 오류코드 한국어 안내를 보존한다. reader 취소의 반환 promise가 끝나지 않아도 복구를 기다리게 하지 않는다. timer와 incoming abort listener를 정리하고 늦게 반환된 body도 비차단 취소한다.

Abort는 이미 완료된 서버 변경을 되돌린다는 뜻이 아니다. 같은 요청 replay로 서버 결과를 확인하는 기존 계약을 사용하며 신규 저장/삭제 API를 추가하지 않는다.

## TDD 증거

- 실제 기존 제품 RED: 10개 중 7개 실패. 무응답 fetch/본문, 느린 헤더 뒤 중단, MIME/본문 크기 검사 부재를 재현했다.
- 압축 정책 추가 RED: gzip/br 정상 decoded 본문 2개 실패 후 수정했다.
- 최종 신규 15개 통과: 동일 파일·요청·version 재시도, 늦은 성공 무시, 다음 queue 진행, 200/503 stalled stream와 never-settling cancel, 전체 deadline, 소유 변경·권한 철회, 성공 후 timer 정리, MIME/UTF-8/64KiB 및 압축 길이 정책.
- 기존 업로드·목록 제거·리비전 busy·갤러리 workspace 회귀와 전체 TypeScript 검사 결과는 `artifacts/next-cms-cp245-upload-recovery-{related,typescript}.log`에 기록한다. RED/GREEN 및 압축 RED 로그도 같은 접두어로 남긴다.

이 증거는 합성 로컬 HTTP/DOM 행동 검증이다. 실제 고객 업로드/서버 장애/OS 한국어 IME나 저장소 고아 객체 정리 완료를 주장하지 않는다. 서버·DB·S3·게이트·사진 ID 계약은 변경하지 않았다.
