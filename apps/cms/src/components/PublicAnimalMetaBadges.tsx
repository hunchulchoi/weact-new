import './public-animal-meta-badges.css';

export type PublicAnimalMetaBadgesProps = {
  species: string;
  sex: 'male' | 'female' | 'unknown' | string;
  weightKg: number | null;
  className?: string;
};

function speciesLabel(species: string): string {
  if (species === 'dog') return '개';
  if (species === 'cat') return '고양이';
  if (species === 'rabbit') return '토끼';
  if (species === 'goat') return '염소';
  if (species === 'unknown') return '종류 확인 중';
  return species;
}

function sexLabel(sex: string): string {
  if (sex === 'female') return '여아';
  if (sex === 'male') return '남아';
  return '성별 확인 중';
}

function weightLabel(weightKg: number | null): string {
  if (weightKg === null) return '몸무게 미상';
  return weightKg + ' kg';
}

function speciesTone(species: string): string {
  if (species === 'dog') return 'dog';
  if (species === 'cat') return 'cat';
  if (species === 'rabbit') return 'rabbit';
  return 'other';
}

function sexTone(sex: string): string {
  if (sex === 'female') return 'female';
  if (sex === 'male') return 'male';
  return 'unknown';
}

function SpeciesIcon({species}: {species: string}) {
  if (species === 'cat') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 10.5 3 5l5 2.5L12 4l4 3.5L21 5l-2 5.5c.4 1.2.6 2.4.6 3.5 0 4-3.4 7-9.6 7S0 18 0 14c0-1.1.2-2.3.6-3.5L5 10.5Z" fill="currentColor" transform="translate(1.5 1)" />
        <circle cx="9" cy="13" r="1.1" fill="#fff" />
        <circle cx="15" cy="13" r="1.1" fill="#fff" />
      </svg>
    );
  }
  if (species === 'rabbit') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 10c0-3.5-.8-7 1.2-7s2.6 3 2.6 6.5c0 .5 0 1-.1 1.4.4-.2.9-.3 1.3-.3.4 0 .9.1 1.3.3-.1-.4-.1-.9-.1-1.4 0-3.5.6-6.5 2.6-6.5S19 6.5 19 10c0 1.1-.2 2.1-.5 3C20.3 14.2 21 15.7 21 17.2 21 19.9 17.5 22 12 22S3 19.9 3 17.2c0-1.5.7-3 2.5-4.2-.3-.9-.5-1.9-.5-3Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.2 9.2c-.9-2.4.4-4.5 1.8-4.2.9.2 1.5 1.5 1.7 3.1.5-.5 1.2-.8 2.3-.8s1.8.3 2.3.8c.2-1.6.8-2.9 1.7-3.1 1.4-.3 2.7 1.8 1.8 4.2-.3.8-.8 1.5-1.3 2 1.4 1.1 2.3 2.6 2.3 4.4 0 2.8-2.9 5.1-6.8 5.1S5 18.4 5 15.6c0-1.8.9-3.3 2.3-4.4-.5-.5-1-1.2-1.1-2Z" fill="currentColor" />
      <circle cx="9.4" cy="13.2" r="1" fill="#fff" />
      <circle cx="14.6" cy="13.2" r="1" fill="#fff" />
    </svg>
  );
}

function SexIcon({sex}: {sex: string}) {
  if (sex === 'male') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10" cy="14" r="5.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M13.8 10.2 19 5M14.5 5H19v4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (sex === 'female') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="9.5" r="5.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M12 14.7v6.3M9.2 18.2h5.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 8v5M12 16.5h.01" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function WeightIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 8h10l2.2 11.2A1.6 1.6 0 0 1 17.6 21H6.4a1.6 1.6 0 0 1-1.6-1.8L7 8Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M9.5 8a2.5 2.5 0 0 1 5 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M10 14h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Compact colored badges for species / sex / weight on public animal cards. */
export function PublicAnimalMetaBadges({species, sex, weightKg, className}: PublicAnimalMetaBadgesProps) {
  const root = ['weact-animal-badges', className].filter(Boolean).join(' ');
  return (
    <ul className={root} aria-label="동물 기본 정보">
      <li className={'weact-animal-badges__item weact-animal-badges__item--' + speciesTone(species)}>
        <span className="weact-animal-badges__icon"><SpeciesIcon species={species} /></span>
        <span>{speciesLabel(species)}</span>
      </li>
      <li className={'weact-animal-badges__item weact-animal-badges__item--' + sexTone(sex)}>
        <span className="weact-animal-badges__icon"><SexIcon sex={sex} /></span>
        <span>{sexLabel(sex)}</span>
      </li>
      <li className="weact-animal-badges__item weact-animal-badges__item--weight">
        <span className="weact-animal-badges__icon"><WeightIcon /></span>
        <span>{weightLabel(weightKg)}</span>
      </li>
    </ul>
  );
}
