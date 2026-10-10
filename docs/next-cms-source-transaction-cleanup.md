# CP263 검색 source 연결의 BEGIN 실패 정리

전체 corpus, native contents, 기존 contents source dry-run은 초기 확인에서
트랜잭션이 없을 때만 BEGIN을 시도한다. 이제 BEGIN 호출 직전 자기 시도를
기록한다. 드라이버가 트랜잭션을 연 뒤 false를 반환하거나 예외를 던져도,
finally에서 열린 상태를 확인하고 자기 트랜잭션을 rollback한다.

실패한 BEGIN은 정리 성공 여부와 무관하게 실패다. 정상 BEGIN 뒤 트랜잭션이
예기치 않게 닫힌 경우도 성공으로 바꾸지 않는다. rollback 오류·실패·열린
상태는 성공으로 표시하지 않는다. 전달받은 기존 트랜잭션은 BEGIN 이전에
거절하므로 rollback하지 않는다.

각 기존 합성 PDO 계약에 active-then-false, active-then-throw 오류를 먼저
추가해 RED를 확인한 뒤 구현했다. source 읽기 전에 rollback 1회와 닫힘을
확인한다. inactive-false는 rollback 0회, 기존 트랜잭션은 변경 0회다.
기존 index prepare/query의 동일한 정리 정책을 따른다.

검증은 network none PHP와 합성 PDO를 사용한다. 실제 stage DB 장애·연결
단절 시 정리 성공을 주장하지 않으며 고객·색인·DDL 쓰기를 추가하지 않는다.
