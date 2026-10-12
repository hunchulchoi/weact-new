import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import {PublicImagePlaceholder} from '@/components/PublicImagePlaceholder';

describe('PublicImagePlaceholder component', () => {
  it('renders default WEACT placeholder with title and brand subtitle', () => {
    const {container} = render(<PublicImagePlaceholder />);
    expect(screen.getByRole('img', {name: '사진을 준비하고 있어요'})).toBeTruthy();
    expect(screen.getByText('사진을 준비하고 있어요')).toBeTruthy();
    expect(screen.getByText('WE ACT FOR EVERY LIFE')).toBeTruthy();
    expect(container.querySelector('.weact-image-placeholder--card_320')).toBeTruthy();
    expect(container.querySelector('svg')).toBeTruthy();
  });

  it('supports card_640 variant and custom titles', () => {
    const {container} = render(
      <PublicImagePlaceholder
        variant="card_640"
        title="가족을 만날 준비 중이에요"
        subtitle="WE ACT"
      />
    );
    expect(screen.getByRole('img', {name: '가족을 만날 준비 중이에요'})).toBeTruthy();
    expect(screen.getByText('가족을 만날 준비 중이에요')).toBeTruthy();
    expect(screen.getByText('WE ACT')).toBeTruthy();
    expect(container.querySelector('.weact-image-placeholder--card_640')).toBeTruthy();
  });

  it('supports cat and rabbit species motifs', () => {
    const {rerender, container} = render(<PublicImagePlaceholder species="cat" />);
    expect(container.querySelector('svg path')).toBeTruthy();

    rerender(<PublicImagePlaceholder species="rabbit" />);
    expect(container.querySelector('svg path')).toBeTruthy();
  });

  it('includes accessible screen-reader text for compatibility', () => {
    render(<PublicImagePlaceholder />);
    expect(screen.getByText('친구 사진을 불러올 수 없습니다.')).toBeTruthy();
  });
});
