import './public-image-placeholder.css';

export type PublicImagePlaceholderProps = {
  title?: string;
  subtitle?: string;
  variant?: 'card_320' | 'card_640';
  className?: string;
  species?: 'dog' | 'cat' | 'rabbit' | string;
};

export function PublicImagePlaceholder({
  title = '사진을 준비하고 있어요',
  subtitle = 'WE ACT FOR EVERY LIFE',
  variant = 'card_320',
  className = '',
  species = 'dog',
}: PublicImagePlaceholderProps) {
  return (
    <div
      className={`weact-image-placeholder weact-image-placeholder--${variant} ${className}`}
      role="img"
      aria-label={title}
    >
      <div className="weact-image-placeholder__graphic" aria-hidden="true">
        <svg
          className="weact-image-placeholder__icon"
          viewBox="0 0 80 80"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Subtle halo border */}
          <circle cx="40" cy="40" r="36" fill="#f0f7f4" stroke="#b9d6cb" strokeWidth="1.5" strokeDasharray="3 3" />
          <circle cx="40" cy="40" r="28" fill="#ffffff" fillOpacity="0.88" />

          {/* Rescue animal silhouette (WEACT character) */}
          {species === 'cat' ? (
            <path
              d="M26 31 22 20l9 5 9-2 9 2 9-5-4 11c1.2 2.4 1.8 4.8 1.8 7 0 8-6.8 14-16.8 14S22 44 22 38c0-2.2.6-4.6 1.8-7h2.2Z"
              fill="#086872"
            />
          ) : species === 'rabbit' ? (
            <path
              d="M32 30c0-6-1.5-12 2-12s4.5 5 4.5 11c0 1-.2 1.8-.2 2.5 1-.4 2-.5 2.7-.5 1 0 2 .2 2.7.5 0-.7-.2-1.5-.2-2.5 0-6 1-11 4.5-11s2 6 2 12c0 2-.4 3.7-1 5.2 3 2.1 4.2 4.7 4.2 7.3 0 4.6-6 8.5-15.4 8.5S22 46.6 22 42c0-2.6 1.2-5.2 4.2-7.3-.6-1.5-1-3.2-1-5.2h6.8Z"
              fill="#086872"
            />
          ) : (
            <>
              {/* Dog companion silhouette with gentle snout */}
              <path
                d="M28.4 34.2c-1.8-3.2-4.5-4.5-6.3-4.1-.7.2-1.1.9-1 1.6.7 2.6 2.8 4.5 4.8 5.8-.3 1.3-.5 2.6-.5 3.9 0 6.3 5.2 11 11.9 11s11.9-4.7 11.9-11c0-1.3-.2-2.6-.5-3.9 2-1.3 4.1-3.2 4.8-5.8.1-.7-.3-1.4-1-1.6-1.8-.4-4.5.9-6.3 4.1-1.8-.9-3.9-1.5-6.1-1.5s-4.3.6-6.1 1.5Z"
                fill="#086872"
              />
              <circle cx="33.5" cy="42.5" r="1.5" fill="#ffffff" />
              <circle cx="44.5" cy="42.5" r="1.5" fill="#ffffff" />
              <path
                d="M36.5 46h5c.7 0 1.2.7.9 1.4-.7 1.5-1.9 2.4-3.4 2.4s-2.7-.9-3.4-2.4c-.3-.7.2-1.4.9-1.4Z"
                fill="#ffffff"
              />
            </>
          )}

          {/* Floating heart mark of care and love */}
          <path
            d="M40 23.5c-1.5-2.2-4.2-2.6-5.8-1-1.6 1.6-1.4 4.3.5 6.2l5.3 5.3 5.3-5.3c1.9-1.9 2.1-4.6.5-6.2-1.6-1.6-4.3-1.2-5.8 1Z"
            fill="#146d63"
          />
        </svg>
      </div>
      <p className="weact-image-placeholder__title">{title}</p>
      {subtitle && <p className="weact-image-placeholder__sub">{subtitle}</p>}
      <span className="sr-only">친구 사진을 불러올 수 없습니다.</span>
    </div>
  );
}
