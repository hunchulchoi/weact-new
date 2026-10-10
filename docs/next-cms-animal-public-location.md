# CP128 개체 공개 위치

MVP #42. 개체관리의 inventory와 홈페이지 가족을 기다려요 목록을 구분해 목록·상세에 공개 위치를 표시한다. 기존 verified DTO의 publication/protection/adoption/application/isPublic/publicTab 일관성을 확인하고 가족을 기다려요/입양 준비 중/입양 완료/명예의 전당을 표시한다.

검증된 현재 공개 개체에만 고정 /?animal={UUID} 링크를 만든다. 초안/비공개/보관/사망은 관찰한 상태만 표시하며, 입양 접수 마감 자체를 비공개 사유로 추정하지 않는다. 불일치 자료는 링크 없이 확인필요로 표시한다. 권한·native정책·source·저장·API·cache를 추가하지 않는다.

실제 feature missing module/guidance RED 후 신규39+관련119=158 tests PASS/TypeScript PASS. 새 공개위치 열을 core열로 포함하는 의도된 grid계약을 갱신했다. 실제 viewport/HTTP/stage 검증 완료 주장은 별도 증거가 필요하다.

Root 고정 index03eb038126d029039d67b492325db43dd5018546 격리 검증: 전체5074 PASS/1 skip, TypeScript 및 production Docker build PASS. native 사진68 pinned assertions PASS.
