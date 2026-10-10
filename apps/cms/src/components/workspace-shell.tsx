'use client';

import './workspace.css';
import type { CmsResource, WorkspaceShellProps } from '@/contracts/cms';

function visibleResources(resources: CmsResource[]): CmsResource[] {
  return resources.filter((resource) => resource.operations.view);
}

function groupResources(resources: CmsResource[]): { group: string; items: CmsResource[] }[] {
  const order: string[] = [];
  const map = new Map<string, CmsResource[]>();
  for (const resource of visibleResources(resources)) {
    if (!map.has(resource.group)) {
      map.set(resource.group, []);
      order.push(resource.group);
    }
    map.get(resource.group)!.push(resource);
  }
  return order.map((group) => ({ group, items: map.get(group)! }));
}

export function WorkspaceShell({
  resources,
  selectedResourceId,
  onSelect,
  actorLabel,
  onLogout,
  logoutPending=false,
  logoutBlocked=false,
  logoutError=null,
  onCompositionStartCapture,
  onCompositionEndCapture,
  children,
}: WorkspaceShellProps & {logoutPending?:boolean;logoutBlocked?:boolean;logoutError?:string|null;onCompositionStartCapture?:()=>void;onCompositionEndCapture?:()=>void}) {
  const groups = groupResources(resources);
  return (
    <div className="weact-workspace">
      <aside className="weact-workspace__side">
        <div className="weact-workspace__brand">
          <img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81} />
        </div>
        <div className="weact-workspace__actor">
          <span>{actorLabel}</span>
          {onLogout ? (
            <button type="button" className="weact-workspace__logout" disabled={logoutPending || logoutBlocked} aria-describedby={logoutPending?'workspace-logout-status':undefined} title={logoutBlocked?'진행 중인 작업이 끝난 뒤 로그아웃할 수 있습니다.':undefined} onClick={onLogout}>
              {logoutPending?'로그아웃 중…':'로그아웃'}
            </button>
          ) : null}
        </div>
        {logoutPending && <p id="workspace-logout-status" role="status" aria-label="로그아웃 상태">로그아웃하는 중입니다…</p>}
        {logoutError && <p role="alert">{logoutError}</p>}
        <nav className="weact-workspace__nav" aria-label="업무 메뉴">
          {groups.map(({ group, items }) => (
            <div key={group}>
              <p className="weact-workspace__group-label">{group}</p>
              <ul className="weact-workspace__group-list">
                {items.map((item) => {
                  const selected = item.id === selectedResourceId;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="weact-workspace__nav-btn"
                        aria-current={selected ? 'page' : undefined}
                        disabled={logoutPending}
                        onClick={() => onSelect(item.id)}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <main id="main" className="weact-workspace__main" inert={logoutPending} onCompositionStartCapture={onCompositionStartCapture} onCompositionEndCapture={onCompositionEndCapture}>{children}</main>
    </div>
  );
}
