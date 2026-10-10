# CP99 stage 배포 계획 생성

MVP #73. `scripts/deploy/next-cms-stage-plan.py`는 확인된 Portainer endpoint3/stack38 `weact-new`의 정규화된 snapshot과 현재 Git hash, 불변 stage readonly tag로 배포 계획을 메모리에서 만든다. 아직 네트워크 적용 기능은 없다. 현재 hash 불일치·다른 저장소·다른 compose·알 수 없는 overlay·열린 쓰기 gate·중복/잘못된 환경 변수는 거절한다.

원래 stack Environment를 보존하고 내부 nginx source 및 공개 HTTPS Origin 두 값만 고정한다. 기존 AutoUpdate도 새 불변 tag에 연결해 메모리에서 보존한다. webhook과 자격 증명은 출력하지 않는다. CLI stdin은2MiB/엄격 UTF8/중복 JSON key 검사를 적용하며 stdout은 안전한 요약만 제공한다. payload나 Environment를 파일에 저장하지 않는다.

설치된 Portainer spec의 실제 method는 `POST /api/stacks/38/git?endpointId=3`이다. cookbook의 PUT 예시와 구분했다. 적용 직전에 Root가 원격 snapshot을 다시 읽고 hash·기존 Environment·Git ref·overlay를 비교해야 한다. HTTP200만으로 실행 컨테이너·HTTPS 라우팅이 완료됐다고 판단하지 않는다.

TDD missing module RED→11건 GREEN, compose7건 포함18건 회귀 PASS. 이 체크포인트는 계획 생성기 구현이며 실제 stage 배포·클라이언트 접속 수용 완료를 뜻하지 않는다.

## 실제 Portainer 적용에서 확인한 순서

CP100 적용 중 POST `/git`가 Git 설정을 저장하는 단계임을 확인했다. 그 뒤 fresh GET으로 Environment·AdditionalFiles·AutoUpdate가 계획과 일치하는지 확인하고 PUT `/git/redeploy`를 별도로 호출한다. 설치된 Compose 재배포는 비동기다. 반환된 200과 새 ConfigHash는 요청 접수 증거이며 실행 완료 증거가 아니다. Stack Status가 3인 동안 새 배포나 push를 중첩하지 않고, 완료 상태와 실제 Next/WordPress/nginx 컨테이너·쓰기 게이트·건강·HTTPS 응답을 확인한다. [공식 설정 저장 코드](https://github.com/portainer/portainer/blob/2.45.1/api/http/handler/stacks/stack_update_git.go), [비동기 재배포 코드](https://github.com/portainer/portainer/blob/2.45.1/api/http/handler/stacks/stack_update_git_redeploy.go).

첫 적용에서는 참조만 새 tag로 남고 기존 Environment/AdditionalFiles가 유지됐다. 이전 웹훅 배포가 읽어 둔 stack 전체를 완료 시 다시 저장해 새 설정을 덮어쓴 경합으로 추정된다. 발생 시각과 공식 코드가 이를 뒷받침하지만 직접 요청 로그가 없어 확정하지 않는다. 따라서 tag push가 시작한 이전 배포가 끝난 뒤 설정을 다시 저장하고 fresh GET 확인 후 재배포한다. [웹훅 배포 코드](https://github.com/portainer/portainer/blob/2.45.1/api/stacks/deployments/deploy.go).
