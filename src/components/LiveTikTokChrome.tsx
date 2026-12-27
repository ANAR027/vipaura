import React from 'react';

/**
 * Exact TikTok LIVE pause screen shown when host receives a phone call
 * or puts the app into the background.
 */
export const LivePausedOverlay: React.FC = () => {
  return (
    <div
      className="absolute inset-0 z-[15] bg-black flex flex-col items-center justify-center px-8 text-center select-none pointer-events-none"
      aria-live="polite"
    >
      {/* Layered soft dark spheres + minimalist coffee cup & saucer matching TikTok LIVE */}
      <div className="relative w-44 h-36 flex items-center justify-center mb-3">
        <svg
          viewBox="0 0 220 170"
          className="w-full h-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="vaPauseCloud" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#1e1e1e" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#050505" stopOpacity="0.15" />
            </radialGradient>
            <linearGradient id="vaPauseCup" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#5c5c5c" />
              <stop offset="55%" stopColor="#3a3a3a" />
              <stop offset="100%" stopColor="#262626" />
            </linearGradient>
            <linearGradient id="vaPauseSaucer" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#4f4f4f" />
              <stop offset="100%" stopColor="#1f1f1f" />
            </linearGradient>
          </defs>

          {/* Soft translucent background spheres */}
          <circle cx="88" cy="68" r="38" fill="url(#vaPauseCloud)" opacity="0.72" />
          <circle cx="130" cy="72" r="34" fill="url(#vaPauseCloud)" opacity="0.65" />
          <circle cx="64" cy="98" r="24" fill="url(#vaPauseCloud)" opacity="0.58" />
          <circle cx="156" cy="98" r="20" fill="url(#vaPauseCloud)" opacity="0.55" />

          {/* Saucer base */}
          <path
            d="M52 122 C52 117 66 115 110 115 C154 115 168 117 168 122 C164 128 140 131 110 131 C80 131 56 128 52 122 Z"
            fill="url(#vaPauseSaucer)"
          />
          {/* Subtle top sheen on saucer */}
          <ellipse cx="110" cy="117" rx="46" ry="3.5" fill="#636363" opacity="0.32" />

          {/* Cup handle */}
          <path
            d="M133 78 H144 C153 78 158 84 158 92 C158 100 153 106 144 106 H132"
            fill="none"
            stroke="#464646"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M133 78 H144 C153 78 158 84 158 92 C158 100 153 106 144 106 H132"
            fill="none"
            stroke="#0d0d0d"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.65"
          />

          {/* Coffee cup body */}
          <path
            d="M78 72 C78 69 80 67 83 67 H132 C135 67 137 69 137 72 V96 C137 110 126 118 107.5 118 C89 118 78 110 78 96 V72 Z"
            fill="url(#vaPauseCup)"
          />
          {/* Rim highlight */}
          <ellipse cx="107.5" cy="70" rx="28" ry="3" fill="#737373" opacity="0.35" />
          {/* Soft dark reflection on left edge */}
          <path
            d="M84 74 V95 C84 105 91 112 103 114"
            fill="none"
            stroke="#0e0e0e"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity="0.28"
          />
        </svg>
      </div>

      <h2 className="text-[21px] font-bold tracking-tight text-white leading-snug">
        CANLI yayıma fasilə verildi
      </h2>
      <p className="mt-2.5 text-[14.5px] font-normal text-white/75 leading-relaxed">
        Yaradıcı tezliklə geri qayıdacaq.
      </p>
    </div>
  );
};

/**
 * Yellow speech bubble with upward curved arrow (leftmost TikTok LIVE button)
 */
export const TikTokBubbleArrowIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
    <path
      d="M5 12.8C5 8.1 9.03 4.5 14 4.5C18.97 4.5 23 8.1 23 12.8C23 17.5 18.97 21.1 14 21.1C12.75 21.1 11.55 20.88 10.45 20.47L5.6 22.8C5.15 23.02 4.68 22.58 4.86 22.12L6.25 18.55C5.45 16.95 5 14.95 5 12.8Z"
      fill="#FFB800"
    />
    <path
      d="M9.6 15.9C10.5 13.4 12.6 11.8 15.7 11.6L14.4 9.9C14.18 9.61 14.39 9.2 14.75 9.2H18.9C19.34 9.2 19.7 9.56 19.7 10V14.15C19.7 14.51 19.29 14.72 19 14.5L17.4 13.28C14.7 13.55 12.4 14.62 10.55 16.65C10.12 17.12 9.38 16.52 9.6 15.9Z"
      fill="#FFFFFF"
    />
  </svg>
);

/**
 * Dual-tone pink & cyan overlapping co-host/guest silhouettes icon
 */
export const TikTokGuestsIcon: React.FC<{ className?: string }> = ({
  className = 'w-6 h-6',
}) => (
  <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
    {/* Back/left magenta person */}
    <circle cx="12.2" cy="11.2" r="4.1" fill="#FE2C55" />
    <path
      d="M4.8 23.6C4.8 19.4 8.05 16.6 12.2 16.6C16.35 16.6 19.6 19.4 19.6 23.6C19.6 24.4 18.95 25 18.15 25H6.25C5.45 25 4.8 24.4 4.8 23.6Z"
      fill="#FE2C55"
    />
    {/* Front/right cyan person */}
    <circle cx="20.2" cy="11.6" r="3.7" fill="#25F4EE" />
    <path
      d="M14.2 23.8C14.2 19.9 16.95 17.2 20.5 17.2C24.05 17.2 26.8 19.9 26.8 23.8C26.8 24.46 26.26 25 25.6 25H15.4C14.74 25 14.2 24.46 14.2 23.8Z"
      fill="#25F4EE"
    />
  </svg>
);

/**
 * Pink rose quick-gift icon matching TikTok LIVE rose button
 */
export const TikTokRoseIcon: React.FC<{ className?: string }> = ({
  className = 'w-6 h-6',
}) => (
  <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
    {/* Stem */}
    <path
      d="M17.2 18.4C16.4 21.6 14.4 24.4 11.4 26.6"
      stroke="#2E9D5B"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    {/* Leaves */}
    <path
      d="M15.8 21.5C12.2 21.5 9.8 19.7 9 17.5C12 17.1 14.5 18.3 15.8 21.5Z"
      fill="#3BC071"
    />
    <path
      d="M16.5 22.8C19.8 23.2 22.4 21.8 23.6 19.4C20.5 18.9 17.9 20.1 16.5 22.8Z"
      fill="#289452"
    />
    {/* Rose petals */}
    <path
      d="M18.6 7.4C21.8 7.4 24.5 9.8 24.5 13.1C24.5 16.8 21.6 19.7 17.8 19.7C14 19.7 11.4 16.9 11.4 13.4C11.4 9.8 14.6 7.4 18.6 7.4Z"
      fill="#F43F7E"
    />
    <path
      d="M19.8 8.3C22.4 9 24.1 11.5 23.5 14.2C22.8 17.1 20 18.6 17.2 17.8C14.7 17.1 13.5 14.6 14.4 12.1C15.1 10 17.5 7.7 19.8 8.3Z"
      fill="#FF5C93"
    />
    {/* Inner swirl */}
    <path
      d="M17.2 11.8C18.5 10.6 20.8 10.9 21.4 12.5C21.9 13.9 20.9 15.5 19.3 15.7C17.9 15.8 16.8 14.7 17 13.5C17.1 12.7 17.9 12.2 18.7 12.4"
      stroke="#FFD1E1"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Magenta wrapped gift box icon matching TikTok LIVE gift button
 */
export const TikTokGiftBoxIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
    {/* Bow loops */}
    <path
      d="M14 9.2C12.2 5.4 8.2 5.6 8.4 8.1C8.6 9.8 11.6 9.6 14 9.2Z"
      fill="#FF5E8A"
    />
    <path
      d="M14 9.2C15.8 5.4 19.8 5.6 19.6 8.1C19.4 9.8 16.4 9.6 14 9.2Z"
      fill="#FF5E8A"
    />
    {/* Box lid */}
    <rect x="4.5" y="9" width="19" height="4.8" rx="1.6" fill="#FF2D6D" />
    {/* Box body */}
    <path
      d="M6.2 14.8H21.8V21.5C21.8 22.88 20.68 24 19.3 24H8.7C7.32 24 6.2 22.88 6.2 21.5V14.8Z"
      fill="#FE2C55"
    />
    {/* Vertical ribbon */}
    <rect x="12.5" y="9" width="3" height="15" fill="#FFF0F5" />
    {/* Horizontal ribbon highlight */}
    <rect x="4.5" y="13.8" width="19" height="1.2" fill="#9D1235" opacity="0.35" />
  </svg>
);

/**
 * White curved forward share arrow icon matching TikTok LIVE share button
 */
export const TikTokShareIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
    <path
      d="M16.1 6.4L24.1 13.3C24.55 13.68 24.55 14.37 24.1 14.75L16.1 21.65C15.48 22.18 14.5 21.74 14.5 20.92V17.2C9.85 17.2 6.75 18.85 4.65 22.25C4.28 22.85 3.35 22.52 3.45 21.82C4.2 16.45 7.95 11.4 14.5 10.75V7.13C14.5 6.31 15.48 5.87 16.1 6.4Z"
      fill="#FFFFFF"
    />
  </svg>
);

/**
 * Minimalist waving hand circle icon used for "qoşuldu" (joined) rows
 */
export const TikTokWaveBadge: React.FC = () => (
  <div className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
    <span className="text-[13px] leading-none" role="img" aria-label="Salam">
      👋
    </span>
  </div>
);
