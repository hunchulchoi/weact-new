# CP97 소유 fixture의 일괄 상태 변경 경로 검증

Plane MVP개발 #42. 실제 일괄 UI가 호출하는 기존 개별 native 공개·비공개 CAS 경로를 전용 fixture 계정1개와 글4개(초안2/공개2)로 검증한다. `scripts/fixtures/next-cms-bulk-publication.php`의 setup/inspect/verify/cleanup과 opt-in Python 하네스를 추가했다. run UUIDv4·전용 journal·계정/글 marker·작성자·slug·본문·publicUUID·사용자 grant의 소유권을 확인한 대상만 생성/삭제한다. 미표시 계정이나 타인의 부분 작업은 복구 대상으로 취급하지 않는다.

실제 원격 stage CLI run `3df9e3ef-6cf5-40d1-bc2d-706421389a39`는25.613초 PASS. 초안2 공개+공개2 비공개, 각 counter+1/receipt actor와 version binding, 동일 payload 재전송0DML, 원래 버전의 새 mutation4건409, 계정 중단401/복구를 검증했다. 원본 worker와 공유 쓰기 gate는 닫은 상태이며 해당 CLI 프로세스에서만 fixture grant를 사용했다.

고객 도메인9개 테이블 전체 행 해시와 소유 UUID를 제외한 contents 전체 행 해시를 전후 비교해 동일했다. 정리 후 계정/글/리비전/읽기 모델/session/journal6종 잔여물0, transaction 종료를 확인했다. S3/DDL/고객 자료 쓰기0. proof는 ignored artifacts에0600으로 남겼다. 쿠키·본문·외부 요청을 proof에 남기지 않는다.

오프라인 protocol14건과 문법 검사 PASS. 신규 fixture 누락 및 타인 로그인 소유권에 실제 RED를 확인했다. 검증은 native CLI이며 실제 Next 인증 HTTP나 브라우저에서 여러 글을 선택한 통합 수용이 아니다. 같은 작업 디렉터리의 병렬 CP98 native 읽기 제한 코드도 로드됐지만 전용 demo read metadata가 없는 이 fixture의 기존 권한 경로를 사용했다. CP98 회귀는 별도 기록한다.
