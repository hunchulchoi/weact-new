# CP255 개체 상태 입력

`DomainAnimalStateInput`은 상태 전용 다섯 필드만 받는다. 이름 저장 계약과 분리되며 actor, owner, role, grant는 JSON에서 받지 않는다. 네 의미 축과 각 축에 맞는 값만 허용한다. 문법 검증은 쓰기 권한을 부여하지 않는다.

사유는 원본 Unicode scalar 500개 및 UTF-8 2000바이트 이하를 먼저 검증한 뒤 PHP ASCII 공백을 양 끝에서 제거한다. 내부 줄바꿈·탭과 NBSP는 유지한다. 잘못된 UTF-8, 제어문자, 빈 사유, 중복 키와 escaped key alias, 잘못된 UUID4 및 안전 정수 범위 밖 버전은 거절한다. JSON은 escaped emoji 최대 길이를 포함하도록 8192바이트로 제한한다.

후속 fixture writer는 현재 native 권한과 잠긴 행을 다시 확인하고 `Animal::transition`과 `Repository::save`를 사용한다. 첫 쓰기 범위는 입양·신청 상태이며 연쇄 전환 후 실제 이벤트가 없으면 422로 거절한다. 같은 성공 receipt 재전송은 먼저 원자 replay를 확인한다. 이 입력 모듈 자체는 endpoint나 고객 쓰기를 활성화하지 않는다.
