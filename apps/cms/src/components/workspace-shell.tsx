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
  children,
}: WorkspaceShellProps) {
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
            <button type="button" className="weact-workspace__logout" onClick={onLogout}>
              로그아웃
            </button>
          ) : null}
        </div>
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
      <main id="main" className="weact-workspace__main">{children}</main>
    </div>
  );
}
