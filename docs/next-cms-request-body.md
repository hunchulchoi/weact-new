# CP91 공통 CMS 요청 본문 제한

Plane MVP개발 #20/#44. `/api/cms/save`, create, restore, trash/untrash, visibility의 공통 BFF 요청 본문을 다룬다. 기존 온라인 인증→Origin/쓰기 scope→메서드/경로/content-type 순서를 보존한다. 원천 서버가 객체별 인가와 저장 CAS를 수행하는 계약은 바뀌지 않는다.

본문 전체를 5초 이내에 읽고 실제 bytes 3MiB를 넘으면 거절한다. Content-Length가 있으면 canonical 비음수 정수·한도·실제 크기를 확인한다. 비어 있는 본문, 읽기 오류, 요청 취소, 잘못된 UTF-8/BOM, 중첩된 객체의 동일 decoded JSON key를 INVALID_REQUEST400으로 처리한다. mutation별 schema/version 검증은 기존 원천 어댑터가 계속 수행한다.

reader가 abort/cancel을 따르지 않아도 caller는 독립 deadline으로 종료한다. cancellation과 lock release는 성공 응답이나 고정 오류를 덮어쓰거나 응답을 무한히 기다리게 하지 않는다. underlying 작업을 강제로 끝낸다는 보장은 아니며, 이 제한은 인증·원천 요청 및 synchronous JSON 처리 전체의 end-to-end 제한이 아니다. CP88 원천 I/O 5초와 본문 읽기 5초는 별개다.

TDD: 기존 공통 handler에서 중복 key와 멈춘 본문이 실패하는 RED를 확인했다. 새46건과 관련 mutation/create/restore/trash/visibility 회귀152건이 통과했고 TypeScript가 통과했다. 실제 고객 DB/저장소 쓰기와 gate 변경은 없다. 정확한 체크포인트 tree의 전체 Next3,733 PASS/1 skip, TypeScript와 production build가 통과했다. 증거는 artifacts/next-cms-cp91-exact-{full,typescript,build}.log다.
