# CP299 — 권한 변경 전후 확인 UI

`ClientPermissionChangeReview`는 CP291 현재 정책 receipt와 CP298 비밀번호 없는 proposal을 비교하는 독립 클라이언트 컴포넌트입니다. 기존 읽기 화면/서버 read contract의 `canEdit:false`는 변경하지 않습니다. 이 화면은 write grant를 만들거나 정책을 저장하지 않습니다.

## 연결 API

```ts
{
 currentPage: ClientPermissionsPage;
 targetId: number;
 proposal: ClientPermissionPatch;
 authorityEpoch: number;
 enabled?: boolean; // 기본 false. 상위의 현재 권한/작업 상태만 전달.
 onConfirm(patch, {actorId, version, targetId, authorityEpoch}): void | Promise<void>;
 onCancel?(): void;
}
```

서버 컴포넌트에서 직접 비직렬화 callback을 전달하지 않고, 클라이언트 부모에서 생성합니다. `ClientPermissionPatch`는 version/targetId/policyVersion/resources/accounts/mutationId 정확한 6개 필드뿐이며, 재인증 비밀번호는 이 컴포넌트의 props/리뷰/DOM에 넣지 않습니다. 추가 필드 또는 malformed input은 전체 review를 거부합니다. 원문에 불필요한 URL/nonce/역할/이메일/비밀번호를 전달하지 않습니다.

## 비교와 실제 동작

- 현재 raw stored 상태의 `allow`만 true, `deny`/`unset`/`na`는 false로 비교합니다. 네이티브 실행 권한을 추론하지 않습니다.
- 실제 boolean 변화만 메뉴·작업별 ‘변경 전/변경 후’로 표시합니다. 변경 전은 ‘허용/명시 거부/미설정·거부’ 원문 상태를 보존하고 변경 후는 허용 또는 명시 거부입니다.
- 별도의 계정 추가/삭제 위임 변화는 독립 행으로 표시합니다. 후원 권한이나 다른 리소스를 자동 추가하지 않습니다.
- 안내 페이지의 추가/삭제 N/A는 항상 false이며 변경하려는 제안은 전체 차단합니다. unchanged는 확인을 비활성화하고 callback을 호출하지 않습니다.
- Root 후속 native merge는 **논리값이 바뀐 필드만 patch**해야 합니다. unset false→proposal false 등 논리값이 같은 필드는 metadata의 존재 여부와 원문 값까지 그대로 유지합니다. 무심코 full-bool로 정상화하여 unset을 명시 거부로 쓰는 작업은 하지 않습니다. 별도의 touched enum/unset→deny 선택 기능은 이번 범위가 아닙니다.
- 비활성 대상은 전후 설정을 조회할 수 있지만 확인·취소 콜백을 모두 차단하고 안내합니다. 새 receipt로 비활성화된 동일 ID의 이전 callback도 거부합니다. 개발자 actor가 client target 자신으로 들어온 불가능한 DTO는 전체 거부합니다.
- ‘변경 내용 확인’은 현재 proposal의 비밀번호 없는 정규 복사와 scope proof를 부모 callback에 한 번 전달합니다. ‘확인했습니다’는 사용자 검토 완료이며 저장 완료가 아닙니다. 순차 재인증/감사/CAS/실제 저장은 Root 후속 네이티브 경로의 책임입니다.
- async callback 동안 loading/중복/취소를 차단합니다. callback 실패는 제안과 원래 UUID를 유지하고 고정 오류만 표시하며 명시 재확인을 허용합니다. 자동 호출/재시도/POST는 없습니다.

## stale/권한/접근성 경계

확인·취소 시 현재 actor ID/source version/target/authority epoch, 비활성 target 차단, 불가능한 개발자 자기 대상 거부, 원래 props receipt/proposal identity, 재검증된 fingerprint, enabled, IME, mounted/connected, inert/aria-disabled를 확인합니다. 변경된 props/권한은 pending/확인 상태를 초기화하며 이전 callback 완료/실패는 새로운 화면을 바꾸지 않습니다. 현재 검토 후 unrendered proposal 변경도 감지합니다.

컴포넌트가 이미 부모에 전달한 async callback의 외부 부수효과를 되돌리거나 abort할 수는 없습니다. 이후 저장 단계는 부모/서버가 동일한 현재 권한·nonce·재인증·버전·mutation receipt를 다시 검증해야 합니다. 조회 DTO의 schema나 `enabled`를 인증 증거로 사용하지 않습니다.

React 텍스트로 표/제목을 escape하고 250 scalar/1000 UTF8 byte 라벨을 보존합니다. semantic table/row headings, 키보드 포커스 스크롤 영역, native buttons, 44px 최소 터치 영역, 500px 이하 세로 버튼 배치 및 공식 녹색 `#146d63`을 사용합니다. 실제 OS IME/stage/mobile browser 검증은 이번 단위 증명에 포함하지 않습니다.

## 증명

Pinned Node 24.21.0/Vitest genuine missing-component RED 후 실제 제품을 구현했습니다. 테스트는 전후 diff/N/A/noop/비밀번호 추가필드/현재 scope/권한/inert/composition/unmount/late callback/실패 재확인/중복/취소/SSR/키보드/Unicode 경계를 확인합니다. `artifacts/next-cms-cp299-permission-change-review-*.log`에 원본 결과를 저장합니다. 고객 계정/역할/정책/DB/Stage/Plane/Git 변경은 없습니다.
