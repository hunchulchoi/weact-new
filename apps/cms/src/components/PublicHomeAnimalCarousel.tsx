'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import {PublicAnimalPhoto} from './PublicAnimalPhoto';
import type {PublicAnimalsPage} from '@/contracts/public-animals';

type AnimalItem = PublicAnimalsPage['items'][number];
export type PublicHomeAnimalCarouselProps = {
  items: readonly AnimalItem[];
};

const AUTO_MS = 5200;

function speciesLabel(species: string): string {
  if (species === 'dog') return '개';
  if (species === 'cat') return '고양이';
  if (species === 'rabbit') return '토끼';
  return '동물';
}

function sexLabel(sex: string): string {
  if (sex === 'female') return '여아';
  if (sex === 'male') return '남아';
  return '성별 확인 중';
}

export function PublicHomeAnimalCarousel({items}: PublicHomeAnimalCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activePage, setActivePage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const isHovered = useRef(false);
  const isInView = useRef(true);

  const getStep = useCallback(() => {
    if (!trackRef.current) return 300;
    const card = trackRef.current.querySelector<HTMLElement>('.weact-home__animal');
    const width = card ? card.offsetWidth + 22 : 300;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    return width * (isMobile ? 1 : 2);
  }, []);

  const updateNav = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const step = getStep();
    const pages = Math.max(1, Math.ceil(max / step) + 1);
    const current = Math.min(pages - 1, Math.max(0, Math.round(el.scrollLeft / step)));

    setTotalPages(pages);
    setActivePage(current);
    setCanPrev(el.scrollLeft > 8);
    setCanNext(el.scrollLeft < max - 8);
  }, [getStep]);

  const slide = useCallback((direction: number) => {
    const el = trackRef.current;
    if (!el) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const step = getStep();
    let next = el.scrollLeft + direction * step;
    if (direction > 0 && el.scrollLeft >= max - 8) {
      next = 0;
    } else if (direction < 0 && el.scrollLeft <= 8) {
      next = max;
    } else {
      next = Math.min(max, Math.max(0, next));
    }
    el.scrollTo({left: next, behavior: 'smooth'});
  }, [getStep]);

  const goToPage = useCallback((pageIndex: number) => {
    const el = trackRef.current;
    if (!el) return;
    const step = getStep();
    el.scrollTo({left: pageIndex * step, behavior: 'smooth'});
  }, [getStep]);

  // Autoplay management
  const stopAuto = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
  }, []);

  const scheduleAuto = useCallback(() => {
    stopAuto();
    if (items.length <= 1) return;
    const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;
    if (isHovered.current || !isInView.current || (typeof document !== 'undefined' && document.hidden)) return;

    setIsRunning(true);
    timerRef.current = setTimeout(() => {
      const el = trackRef.current;
      if (!el) return;
      const max = Math.max(0, el.scrollWidth - el.clientWidth);
      const atEnd = el.scrollLeft >= max - 8;
      if (atEnd) {
        el.scrollTo({left: 0, behavior: 'smooth'});
      } else {
        slide(1);
      }
      scheduleAuto();
    }, AUTO_MS);
  }, [items.length, slide, stopAuto]);

  const restartAuto = useCallback(() => {
    scheduleAuto();
  }, [scheduleAuto]);

  useEffect(() => {
    updateNav();
    scheduleAuto();

    const handleResize = () => updateNav();
    window.addEventListener('resize', handleResize);

    const observer = typeof IntersectionObserver !== 'undefined' && containerRef.current
      ? new IntersectionObserver(
          entries => {
            isInView.current = entries.some(e => e.isIntersecting && e.intersectionRatio > 0.25);
            if (isInView.current) scheduleAuto();
            else stopAuto();
          },
          {threshold: [0, 0.25, 0.6]}
        )
      : null;

    if (containerRef.current && observer) {
      observer.observe(containerRef.current);
    }

    const handleVisibility = () => {
      if (document.hidden) stopAuto();
      else scheduleAuto();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stopAuto();
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [updateNav, scheduleAuto, stopAuto]);

  const handlePointerEnter = () => {
    isHovered.current = true;
    stopAuto();
  };

  const handlePointerLeave = () => {
    isHovered.current = false;
    restartAuto();
  };

  const handleFocus = () => {
    isHovered.current = true;
    stopAuto();
  };

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (containerRef.current && !containerRef.current.contains(e.relatedTarget)) {
      isHovered.current = false;
      restartAuto();
    }
  };

  return (
    <div
      ref={containerRef}
      className="weact-home__carousel"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <div
        ref={trackRef}
        className="weact-home__carousel-track"
        onScroll={() => updateNav()}
        tabIndex={0}
        role="region"
        aria-label="가족을 기다리는 동물 목록"
      >
        {items.map(animal => (
          <article className="weact-home__animal" key={animal.publicId}>
            <a
              className="weact-home__animal-photo"
              href={'/public/animals/' + animal.publicId}
              aria-label={animal.name + ' 자세히 보기'}
            >
              <PublicAnimalPhoto publicId={animal.publicId} variant="card_320" />
              <span>가족을 기다려요</span>
            </a>
            <h3>
              <a href={'/public/animals/' + animal.publicId}>{animal.name}</a>
            </h3>
            <p>
              {speciesLabel(animal.species)} · {sexLabel(animal.sex)}
            </p>
          </article>
        ))}
      </div>
      {totalPages > 1 && (
        <div className="weact-home__carousel-controls">
          <div className="weact-home__carousel-indicators" role="tablist" aria-label="친구 슬라이드">
            {Array.from({length: totalPages}).map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                className={'weact-home__carousel-dot' + (i === activePage ? ' is-active' : '')}
                aria-current={i === activePage ? 'true' : 'false'}
                aria-label={`${i + 1}번째 친구 묶음`}
                onClick={() => {
                  goToPage(i);
                  restartAuto();
                }}
              />
            ))}
          </div>
          <span
            className={'weact-home__carousel-progress' + (isRunning ? ' is-running' : '')}
            style={{'--home-auto-ms': `${AUTO_MS}ms`} as React.CSSProperties}
            aria-hidden="true"
          />
          <div className="weact-home__carousel-nav">
            <button
              type="button"
              className="weact-home__carousel-btn"
              disabled={!canPrev && activePage === 0}
              onClick={() => {
                slide(-1);
                restartAuto();
              }}
              aria-label="이전 친구들"
            >
              ←
            </button>
            <button
              type="button"
              className="weact-home__carousel-btn"
              disabled={!canNext && activePage === totalPages - 1}
              onClick={() => {
                slide(1);
                restartAuto();
              }}
              aria-label="다음 친구들"
            >
              →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
