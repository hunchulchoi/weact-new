# CP219 고정 검색 플러그인 빌드 캐시

> 보관용 구현 기록입니다. Root WordPress Dockerfile과 Relevanssi installer는
> 제거됐으며 아래 빌드 순서는 현재 배포에 사용되지 않습니다. 현재 검색
> 경로는 [Next native runtime](./next-cms-public-search-next-runtime.md)을 따릅니다.

기존 Dockerfile은 테마·플러그인·DB·전체 scripts를 복사한 다음 고정 Relevanssi ZIP을 다운로드하고 검증했다. 이 순서에서는 관련 없는 CMS 소스 수정도 공식 ZIP 다운로드·설치 레이어를 무효화한다. 실제 반복 배포에서 소스 빌드를 기다리는 동안 이 불필요한 네트워크 의존을 확인했다. 전체 stage 배포 지연의 유일 원인이라고 단정하지 않는다.

고정 installer 파일 하나만 먼저 복사하고 기존 HTTPS 다운로드·동일 SHA 검증·동일 /opt 설치를 완료한 뒤 나머지 소스를 복사한다. vendor 버전·검증기·목적지·entrypoint·환경·권한은 유지한다. 전체 scripts 복사는 이후 그대로 실행하므로 관리 스크립트가 누락되지 않는다. installer 또는 기반 이미지가 변경되면 설치 레이어도 다시 빌드한다.

새 레이어 순서 테스트의 실제 RED 이후 기존 installer 안전 검사·배포 환경 계약 포함 Python 7개가 통과했다. 증거 artifacts/next-cms-cp219-build-cache-{red,green}.log. 실제 이미지 설치 파일 대사와 캐시 재사용 여부는 추가 빌드 근거로 기록한다. Env·원격 DB/S3/index·authority 변경은 없다.
