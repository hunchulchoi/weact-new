import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspacePanel } from '@/components/workspace-panel';
import type { CmsResource, Operations } from '@/contracts/cms';

const ops = (partial: Partial<Operations> = {}): Operations => ({
  view: true, create: false, edit: false, delete: false, ...partial,
});

const storyResource: CmsResource = {
  id: 'stories.rescue', label: '구조 소식', group: '소식 분류', type: 'stories',
  placement: '우리의 활동 · 구조 소식', publicUrl: '/?view=stories&tab=rescue',
  operations: ops({ create: true, edit: true }),
};

describe('WorkspacePanel', () => {
  it('shows resource label, placement, and public location', () => {
    render(
      <WorkspacePanel resource={storyResource} onCreate={vi.fn()}>
        <div>grid</div>
      </WorkspacePanel>,
    );
    expect(screen.getByRole('heading', { name: '구조 소식' })).toBeTruthy();
    expect(screen.getByText('우리의 활동 · 구조 소식')).toBeTruthy();
    const link = screen.getByRole('link', { name: '공개 위치 보기' });
    expect(link.getAttribute('href')).toBe('/?view=stories&tab=rescue');
  });

  it('hides create when readonly or onCreate missing', () => {
    const readonly: CmsResource = { ...storyResource, operations: ops({ view: true }) };
    const { rerender } = render(
      <WorkspacePanel resource={readonly} onCreate={vi.fn()}>
        <div>grid</div>
      </WorkspacePanel>,
    );
    expect(screen.queryByRole('button', { name: '새 글 작성' })).toBeNull();
    rerender(
      <WorkspacePanel resource={storyResource}>
        <div>grid</div>
      </WorkspacePanel>,
    );
    expect(screen.queryByRole('button', { name: '새 글 작성' })).toBeNull();
  });

  it('calls onCreate when create allowed', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    render(
      <WorkspacePanel resource={storyResource} onCreate={onCreate}>
        <div>grid</div>
      </WorkspacePanel>,
    );
    await user.click(screen.getByRole('button', { name: '새 글 작성' }));
    expect(onCreate).toHaveBeenCalledOnce();
  });
});
