# CP266 개체 사진 캡션 조회·표시

## 실제 조회 연결

기존 `animal_media.caption`을 native 사진 목록에서 읽는 Root의 변경과 별도로,
Next `DomainAnimalPhoto`의 optional `caption?: string | null`을 연결한다.
과거 source가 필드를 보내지 않으면 absent 그대로 보존한다. 현재 source의 null과
문자열도 원래 값 그대로 반환하며 null을 빈 문자열이나 ALT로 채우지 않는다.
기존 개체 UUID·이미지 UUID·버전·원래 ALT·순서·변형 manifest·처리/권리 상태는
변형하지 않는다. 캡션 편집·업로드·재처리·순서 변경 권한/API를 추가하지 않는다.

캡션은 wellformed Unicode, 최대 4000 Unicode scalar/16000 UTF-8 바이트이다.
기존 native/ALT 정책과 동일하게 TAB/LF/CR은 허용하고 나머지 ASCII C0 및 DEL을
거절한다. C1이나 Unicode 정규화 규칙을 새로 추가하지 않는다. 값은 trim,
줄바꿈 정규화, NFC 변환을 거치지 않는다. HTML처럼 보이는 문자열도 일반 텍스트로
React가 escape해서 표시하며 링크·이미지·iframe 권한으로 해석하지 않는다.

## 화면과 현재 자료 확인

목록과 크게 보기에서 `사진 N 설명`으로 이름 붙인 group에 원문을 표시한다.
`white-space: pre-wrap`, `overflow-wrap: anywhere`로 행과 공백을 보존하고 좁은
화면에서도 긴 문자열이 넘치지 않게 한다. null/absent/빈 문자열에는 설명 없음 등의
가짜 안내를 만들지 않는다. 실제 caption이 있는 처리 중/실패 사진도 일반 텍스트
설명을 표시하며 그 때문에 바이트 요청이나 저장을 만들지 않는다.

기존 부모 owner/version 교체, 조회 generation, 401/403/409 경계가 목록·모달의
캡션도 폐기한다. 현재 사진 바이트 반환 전 두 번째 metadata 조회에서 처음 승인한
사진의 caption **필드 존재 여부와 값**을 비교한다. 같은 이미지 ID·버전·SHA여도
캡션이 바뀌거나 absent/null이 달라지면 409로 거절한다. native는 기존 사진 행과
owner/연결/권한의 현재성 검사에 실제 caption을 포함한다. Next receipt는 별도 권한
lease가 아니며 임의 HTML/URL에서 캡션 또는 이미지 grant를 만들지 않는다.

## 응답 상한

40개 × 4000 scalar의 정상 캡션은 기존 512KiB 목록 상한을 넘을 수 있고 native JSON의
Unicode surrogate escaping은 전송 크기를 더 늘린다. source/browser 사진 목록
상한을 공통 `MAX_ANIMAL_PHOTO_RESPONSE_BYTES = 4MiB`로 사용한다. 목록당 40개,
개별 텍스트·manifest의 기존 엄격한 제한과 source 5초/client 15초 경계는 유지한다.
이미지 바이너리 20MiB 상한, 변형 이름·현재 owner/SHA 검증도 바꾸지 않는다.
4MiB 초과 응답은 잘라서 보여주지 않고 전체 거절한다.

## 검증과 범위

신규 테스트의 변경 전 44개 중 20개가 caption 거절/표시 부재/정상 목록 상한/최종
caption drift 처리 누락으로 실패하고 기존 absent·잘못된 값 거절 등 24개가 통과했다.
최종 결과는 `artifacts/next-cms-cp266-animal-photo-caption-{red,green,related,typescript}.log`
에 보관한다. 신규 48개와 기존 사진·목록/thumbnail·권한·재시도 10개 suite 301개가
통과했고 전체 `tsc --noEmit --incremental false` exit 0이다. 기존 oversize 입력의
이전 512KiB 하드코딩 실패는 `...-old-cap-red.log`에 별도로 보존하고, 새 공통
상한만 사용하도록 테스트 입력을 조정했다. 원래 거절/no-blob/1-fetch assertions는
그대로 유지했다. 합성 source callback/jsdom 응답과 동작 검증이며 실제 고객 캡션 수정,
운영 서버/DB/S3 변경, native OS 모달·IME 검증으로 주장하지 않는다.
