# 사진 코어 구현

Media::ingest는 인증 역할/개체 접근을 확인하고 실제 MIME·decode·20MiB/40MP/작업 메모리
상한을 검증한다. staging을 읽어 hash snapshot을 고정하고 UUID 원본을 private에 저장한다.
actor+owner+retry key별 upload session, asset와 job을 원자 저장한다. staging은 바로 정리한다.
처리 lease/attempt fence 뒤 카드320/640 crop, 상세960/1600 비율 유지 WebP를 만들고
manifest와 ready를 확정한다. 3회 제한과 retry_wait를 저장하며 호출자가 재처리를 요청한다.
다른 원본을 같은 retry key로 제출하면409다. ImageProcessor는 EXIF 방향을 적용하고
재인코딩으로 메타데이터를 없앤다. Imagick codec이 없으면 GD를 쓰며 메모리 예산을 검증한다.

갤러리는 트랜잭션으로 순서·alt를 저장하고 개체 version을 증가시킨다. 공개 시 연결된 사진은
ready+authorized/self_created+4개 파생이 필요하다. 사진이 없는 개체는 안전한 빈 사진
대체 화면을 허용한다(합성155개 중16개 사진 없음 시나리오).
공개 gateway는 현재 개체 게시/보호/삭제 상태, 소유 연결, 개체 revision, asset version,
파생 종류와 rights를 확인한다. 원본 경로는 없고 private 원점 익명 조회도 불가하다.
HTML/JSON/이미지는 현재 no-store, CDN 캐시/철회는 후속 검증 전 단계다.

## 실행 검증

`WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p test_integration.py -v`:
실제 stage DB/MinIO2 suites GREEN. `test_domain.py`:8 suites GREEN,
`test_public_http.py`:13 tests GREEN. stage 버킷 익명403, private namespace로 저장한다.
관리자 화면/업로드 REST는 CP10에서 연결했다. [관리자 구현](admin-implementation.md).
자동 worker scheduler/GC, 운영 CDN/provider 정책은 아직 미완료다.
과거 로컬 환경과 현재 stage 검증은 고객 운영 검수 완료를 의미하지 않는다.

## 구현 근거

- [AWS SigV4 공식 예제](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html)
- [WordPress HTTP 요청](https://developer.wordpress.org/reference/functions/wp_remote_request/)
- [PHP GD 디코드](https://www.php.net/manual/en/function.imagecreatefromstring.php)

공개 gallery는 detail_width/detail_height/detail_srcset을 실제 파생 이미지 치수로 제공한다. 동일 width descriptor는 제거한다. 상세 canonical/OG는 현재 공개 갤러리의 detail URL만 사용하며 hidden404에서는 개체·사진 메타를 출력하지 않는다. Open Graph 기본/이미지 속성은 https://ogp.me/ 기준이다.
