'use client';

import './workspace.css';
import type { CmsResource } from '@/contracts/cms';
import type { ReactNode } from 'react';

export type WorkspacePanelProps = {
  resource: CmsResource;
  onCreate?: () => void;
  children: ReactNode;
};

export function WorkspacePanel({ resource, onCreate, children }: WorkspacePanelProps) {
  const canCreate = Boolean(onCreate) && resource.operations.create;
  return (
    <section className="weact-panel" aria-labelledby="workspace-panel-title">
      <header className="weact-panel__head">
        <div>
          <h1 id="workspace-panel-title" className="weact-panel__title">{resource.label}</h1>
          <p className="weact-panel__meta">{resource.placement}</p>
          {resource.publicUrl ? (
            <p className="weact-panel__meta">
              <a className="weact-panel__link" href={resource.publicUrl} target="_blank" rel="noreferrer">
                공개 위치 보기
              </a>
            </p>
          ) : null}
        </div>
        {canCreate ? (
          <button type="button" className="weact-workspace__btn weact-workspace__btn--primary" onClick={onCreate}>
            새 글 작성
          </button>
        ) : null}
      </header>
      {children}
    </section>
  );
}
