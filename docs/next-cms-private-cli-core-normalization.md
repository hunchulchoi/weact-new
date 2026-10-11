# 시험 계정 CLI의 WordPress 서버 변수 정규화

## 실제 오류

Stage CP418의 실제 시험 실행 CP420에서 setup과 cleanup Exec는 종료 코드 1과 `SOURCE_UNAVAILABLE`을 반환했다. 실행 중인 복제 컨테이너의 core·고정 CLI·MU guard 파일을 읽어 확인했다. WordPress `wp_fix_server_vars()`는 MU 플러그인보다 먼저 실행하며 CLI에서도 빈 `REQUEST_URI`를 추가한다. 이전 guard와 CLI는 이 키가 존재한다는 이유만으로 부팅을 거부했다.

별도의 Stage 읽기 전용 트랜잭션에서 해당 run의 작업 기록·계정·사용자 표식·글 표식은 각각 0건이었다. 두 Exec가 모두 종료한 사실과 전체 복제 리소스의 소유권·파일·설정·네트워크를 다시 확인한 뒤 복제 컨테이너·네트워크·복사 컨테이너·소유 볼륨을 삭제했다. 원래 Stage 볼륨은 보존했고 새 조회에서도 소유 리소스 5개가 모두 404였다. 이 확인은 고객 데이터 전체의 보존이나 부팅 전 모든 DB 쓰기 부재를 증명하지 않는다.

## 변경

고정 CLI 진입 시에는 기존처럼 `REQUEST_URI`, `REQUEST_METHOD`, `QUERY_STRING`이 없어야 한다. WordPress 부팅 후에만 빈 문자열 `REQUEST_URI`를 허용한다. MU guard도 정확한 고정 CLI 경로·argv·operation·run·환경을 확인한 상태에서 이 빈 문자열을 허용한다. 메서드·쿼리 키의 존재, 비어 있지 않은 URI, null·bool·숫자 URI는 거부한다. 반환하는 실행 문맥은 동일하므로 부팅 전후의 run·operation·환경 일치 검사도 유지한다.

HTTP 경로, SQL 읽기 제한, 물리 DB 연결 확인, 읽기 전용 부팅 트랜잭션과 롤백, 실제 fixture 단계의 권한 정책은 바꾸지 않았다.

## 검증

실제 pinned WordPress core 함수가 빈 URI를 만드는 순서와 값을 DB 없이 실행해 확인한다. 그 부팅 상태를 기존 PHP 포트 및 실제 고정 main에 반영한 RED를 먼저 기록했다. 빈 URI의 제한된 허용, 원시 진입의 빈 URI 거부, 비정상 타입과 HTTP 형태 거부, 늦은 URI 변경의 롤백을 함께 검사한다.

증거: `artifacts/next-cms-cp428-provision-{red,green,final-green,related-green}.log`, 실제 원인·읽기 전용 조회 `next-cms-cp426-failure-read.json`, 정리 `next-cms-cp427-recovery.json` 및 `next-cms-cp427-census.json`. 실제 초안 저장·공개 HTTPS·브라우저 승인 검증은 수정 배포 후 별도로 수행한다.
