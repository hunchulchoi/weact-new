import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceShell } from '@/components/workspace-shell';
import type { CmsResource, Operations } from '@/contracts/cms';

const ops = (partial: Partial<Operations> = {}): Operations => ({
  view: true, create: false, edit: false, delete: false, ...partial,
});

function resource(id: string, label: string, group: string, type: CmsResource['type'], operations = ops()): CmsResource {
  return { id, label, group, type, placement: label, publicUrl: `/?view=${id}`, operations };
}

const resources: CmsResource[] = [
  resource('home', '홈', '공개 메뉴', 'page'),
  resource('about', '위액트 소개', '공개 메뉴', 'page', ops({ edit: true })),
  resource('stories.rescue', '구조 소식', '소식 분류', 'stories', ops({ create: true, edit: true })),
  resource('stories.press', '언론 보도', '소식 분류', 'stories', ops({ view: false })),
  resource('animals', '개체 관리', '개체 관리', 'animals', ops({ view: true, edit: true })),
];

describe('WorkspaceShell', () => {
  it('groups sidebar into public menus, story categories, and animals', () => {
    render(
      <WorkspaceShell resources={resources} selectedResourceId="home" onSelect={vi.fn()} actorLabel="관리자1">
        <div>panel</div>
      </WorkspaceShell>,
    );
    const nav = screen.getByRole('navigation', { name: '업무 메뉴' });
    const groups = [...nav.querySelectorAll('.weact-workspace__group-label')].map((node) => node.textContent);
    expect(groups).toEqual(['공개 메뉴', '소식 분류', '개체 관리']);
    expect(within(nav).getByRole('button', { name: '홈' })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: '구조 소식' })).toBeTruthy();
    expect(within(nav).getByRole('button', { name: '개체 관리' })).toBeTruthy();
    expect(within(nav).queryByRole('button', { name: '언론 보도' })).toBeNull();
  });

  it('renders brand logo and actor, selects resource, optional logout', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onLogout = vi.fn();
    render(
      <WorkspaceShell
        resources={resources}
        selectedResourceId="about"
        onSelect={onSelect}
        actorLabel="관리자2"
        onLogout={onLogout}
      >
        <div>panel</div>
      </WorkspaceShell>,
    );
    const logo = screen.getByRole('img', { name: 'WEACT' });
    expect(logo.getAttribute('src')).toBe('/brand/weact-logo.svg');
    expect(screen.getByText('관리자2')).toBeTruthy();
    expect(screen.getByRole('button', { name: '위액트 소개' }).getAttribute('aria-current')).toBe('page');
    await user.click(screen.getByRole('button', { name: '구조 소식' }));
    expect(onSelect).toHaveBeenCalledWith('stories.rescue');
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    expect(onLogout).toHaveBeenCalledOnce();
  });
});
