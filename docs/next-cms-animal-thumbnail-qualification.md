# CP103 원격 DB 사진 목록 qualification

MVP #42. 원격 stage DB에 전용 UUID/계정으로 합성 draft 개체 2개와 카드 metadata 1개를 만들고 CP101 native batch 경로를 검증하는 도구다. 임의 고객 assets를 가져오지 않는다. metadata에만 시험 키와 digest를 넣으며 실제 WebP bytes나 S3 객체를 만들지 않는다.

Root 실제 run `7e2d3c8f-4b61-45a7-8ef4-6ac92a3d8b15`은 21.844초 PASS였다. 전용 계정 2개·세션 2개, fixtureCreationWrites=4(개체2/asset1/link1), fixtureVariantWrites=1. 준비/권리 상태를 바꿨다가 복원하는 fixtureAssetStateWrites=4는 시험 데이터만 대상으로 한다.

native batch 10회에서 card-only, 사진 없는 개체, 입력 순서, 미확인 처리 상태/거절된 권리의 null, stale409, 없는 개체404, 제어 계정403, 비활성/익명401, 잘못된 입력400을 확인했다. batch 자체 productionDml=0이며 시험 상태도 전후 동일했다. 고객 도메인 9개 테이블 전체 행 해시는 보존됐고 cleanup의 개체/사진/계정/세션/옵션/참조 6영역 모두 0이다. write gate는 실행 후 disabled로 복원한다.

proof는 `artifacts/next-cms-cp103-animal-thumbnails-7e2d3c8f-4b61-45a7-8ef4-6ac92a3d8b15-proof.json`, 출력 실패 전에 0600 proof를 만들고 finally에서 정확한 소유 자료만 정리한다. 고객 참조나 무표식 계정/asset이 있으면 정리를 거절한다. 실패하면 proof를 확인하고 해당 run의 소유 정리만 재실행한다.

TDD missing fixture/protocol RED→오프라인10 PASS/실제 stage 기본 skip. network-none PHP 소유권·seal/run 연결·외부 계정/asset 거절 검증을 포함한다. Root 실제 stage 실행은 별도 명시적 opt-in이다.

`nativeCLIOnly=true`, `httpValidated=false`, `syntheticMetadataOnly=true`, `s3Validated=false`, S3 read/write=0, DDL=0이다. 이 결과는 실제 고객 사진 WebP 표시·원격 HTTPS 인증 수용 증거가 아니다.
