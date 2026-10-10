# Native 권한 저장 연결 — CP326

Plane #48. Plugin loader에 권한 변경 Input→재인증→fixture CAS writer→REST adapter 순서로 의존성을 등록하고 adapter의 register()를 호출한다. register는 기존 bridge enabled 조건만 검사하며 실제 POST는 native 현재 권한·nonce·fixture gate·소유권·명시적 재인증·정책 버전/CAS를 확인한다.

Stage의 fixture 쓰기 gate와 marker, 계정 데이터는 변경하지 않는다. Public API 및 원본 CMS 계정 서비스 WIP는 활성화하지 않는다. Source canEdit=false 및 로컬 검토 UI는 유지한다.

TDD 연결 RED: `artifacts/next-cms-cp326-loader-red.log`; loader/native adapter/writer/Input/재인증 통합 GREEN: `artifacts/next-cms-cp326-loader-green.log`. 이 검증은 실제 외부 계정 저장 수용 검수가 아니다.
