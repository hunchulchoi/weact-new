# CP365 임시 HTTP helper의 PHP upstream 검사

현재 nginx 설정에는 일반 PHP와 검색 PHP 경로가 같은 `wordpress:9000` upstream을 사용한다. 임시 fixture helper가 upstream 등장 횟수를 하나로 제한해 기존 테스트 두 개가 실패했다.

하나 이상의 upstream이 있으며 모든 값이 검토된 `wordpress:9000`일 때만 허용하도록 수정했다. 비어 있는 설정, 다른 호스트 및 동적 upstream은 리소스 생성 전에 거절한다.

기존 실제 실패 로그: `artifacts/next-cms-cp365-http-stack-red.log`. 새 회귀를 포함한 17개 mock 테스트가 통과했다. 실제 Docker 리소스와 DB/파일은 변경하지 않았다. 이 helper의 로컬 stack 전제는 새 Stage 계획과 다르므로 Stage 배포 실행 준비 완료로 해석하지 않는다.
