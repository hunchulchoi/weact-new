import {afterEach, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen, fireEvent} from '@testing-library/react';
import {PublicHomeAnimalCarousel} from '@/components/PublicHomeAnimalCarousel';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mockItems = [
  {
    publicId: '2b93c131-1908-4b93-9f44-1492c8498bf5',
    name: '알',
    species: 'dog',
    sex: 'male' as const,
    neuterStatus: 'neutered' as const,
    breedLabel: null,
    sizeLabel: null,
    birthDate: '2020-01-01',
    birthPrecision: 'year' as const,
    ageMonths: 72,
    weightKg: 8,
    adoptionStatus: 'available' as const,
    applicationStatus: 'open' as const,
    isHallOfFame: false,
    url: '/public/animals/2b93c131-1908-4b93-9f44-1492c8498bf5',
  },
  {
    publicId: 'd7abde46-857f-5760-ba61-7913f097410d',
    name: '가영',
    species: 'dog',
    sex: 'female' as const,
    neuterStatus: 'neutered' as const,
    breedLabel: null,
    sizeLabel: null,
    birthDate: '2021-03-01',
    birthPrecision: 'month' as const,
    ageMonths: 58,
    weightKg: 12,
    adoptionStatus: 'available' as const,
    applicationStatus: 'open' as const,
    isHallOfFame: false,
    url: '/public/animals/d7abde46-857f-5760-ba61-7913f097410d',
  },
];

describe('PublicHomeAnimalCarousel', () => {
  it('renders animal cards with photo links, names, species/sex and waiting badge', () => {
    render(<PublicHomeAnimalCarousel items={mockItems} />);

    expect(screen.getByRole('region', {name: '가족을 기다리는 동물 목록'})).toBeTruthy();
    expect(screen.getByRole('link', {name: '알'})).toBeTruthy();
    expect(screen.getByRole('link', {name: '가영'})).toBeTruthy();
    expect(screen.getByRole('link', {name: '알 자세히 보기'})).toBeTruthy();
    expect(screen.getByRole('link', {name: '가영 자세히 보기'})).toBeTruthy();
    expect(screen.getAllByText('가족을 기다려요').length).toBe(2);
    expect(screen.getAllByLabelText('동물 기본 정보').length).toBe(2);
    expect(screen.getAllByText('개').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('남아')).toBeTruthy();
    expect(screen.getByText('여아')).toBeTruthy();
    expect(screen.getByText('8 kg')).toBeTruthy();
    expect(screen.getByText('12 kg')).toBeTruthy();
  });

  it('handles pause and resume on hover and focus', () => {
    const {container} = render(<PublicHomeAnimalCarousel items={mockItems} />);
    const carousel = container.querySelector('.weact-home__carousel')!;

    fireEvent.pointerEnter(carousel);
    fireEvent.pointerLeave(carousel);
    fireEvent.focus(carousel);
    fireEvent.blur(carousel);
  });
});
