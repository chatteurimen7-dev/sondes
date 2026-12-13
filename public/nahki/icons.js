// NAHKI — illustrations de l'interface (SVG dessinés pour NAHKI, style uni et chaleureux).
// Chaque pictogramme est toujours accompagné d'un mot et d'une consigne orale.
const S = (body, vb = '0 0 64 64') => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
const P = '#6b1d6e', P2 = '#a64ca6', G = '#2e9e5b', O = '#e8912d', R = '#d64545', SK = '#f2c9a5', HAIR = '#3b2418', W = '#fff';

export const ICON = {
  home: S(`<path d="M8 30 32 10l24 20" fill="none" stroke="${P}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 27v27h34V27" fill="#f6e7f6" stroke="${P}" stroke-width="4.5" stroke-linejoin="round"/><rect x="27" y="38" width="10" height="16" rx="2" fill="${P}"/>`),
  speaker: S(`<path d="M10 25h10l14-11v36L20 39H10z" fill="${P}"/><path d="M42 23c4 5 4 13 0 18M48 17c8 9 8 21 0 30" fill="none" stroke="${P2}" stroke-width="5" stroke-linecap="round"/>`),
  ear: S(`<path d="M20 26c0-10 7-17 15-17s15 7 15 16c0 7-4 10-7 13s-3 7-5 11c-2 5-7 7-11 5" fill="#fbe3cf" stroke="${P}" stroke-width="4.5" stroke-linecap="round"/><path d="M29 27c0-4 3-7 6-7s6 3 6 6c0 3-3 4-4 6" fill="none" stroke="${P}" stroke-width="4" stroke-linecap="round"/><path d="M8 22c-3 5-3 12 0 17M13 25c-2 3-2 8 0 11" fill="none" stroke="${P2}" stroke-width="3.5" stroke-linecap="round"/>`),
  mic: S(`<rect x="22" y="6" width="20" height="32" rx="10" fill="${P}"/><path d="M14 30c0 10 8 18 18 18s18-8 18-18" fill="none" stroke="${P}" stroke-width="5" stroke-linecap="round"/><path d="M32 48v9M22 58h20" stroke="${P}" stroke-width="5" stroke-linecap="round"/>`),
  hand: S(`<path d="M26 34V12a4 4 0 0 1 8 0v18l2-1a4 4 0 0 1 6 2l1-1a4 4 0 0 1 6 3v12c0 9-6 15-14 15h-3c-6 0-9-3-12-8l-6-10a4 4 0 0 1 6-5z" fill="#fbe3cf" stroke="${P}" stroke-width="4" stroke-linejoin="round"/><circle cx="30" cy="9" r="7" fill="none" stroke="${P2}" stroke-width="3" opacity=".6"/>`),
  pencil: S(`<path d="M12 52l4-14L42 12l10 10-26 26z" fill="#ffd36b" stroke="${P}" stroke-width="4" stroke-linejoin="round"/><path d="M36 18l10 10" stroke="${P}" stroke-width="4"/><path d="M12 52l4-14 10 10z" fill="#f3c9a0" stroke="${P}" stroke-width="3.5" stroke-linejoin="round"/>`),
  review: S(`<rect x="8" y="14" width="30" height="36" rx="5" fill="#f6e7f6" stroke="${P}" stroke-width="4" transform="rotate(-8 23 32)"/><rect x="26" y="14" width="30" height="36" rx="5" fill="${W}" stroke="${P}" stroke-width="4" transform="rotate(8 41 32)"/><path d="M34 32l5 5 9-11" fill="none" stroke="${G}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`),
  sparkle: S(`<rect x="10" y="16" width="36" height="36" rx="6" fill="${W}" stroke="${P}" stroke-width="4"/><circle cx="22" cy="28" r="4" fill="${O}"/><path d="M14 46l10-10 7 7 5-5 8 8" fill="none" stroke="${G}" stroke-width="4" stroke-linejoin="round"/><path d="M50 4l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="${O}"/>`),
  chat: S(`<path d="M6 14a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H20l-9 7v-7a6 6 0 0 1-5-6z" fill="#f6e7f6" stroke="${P}" stroke-width="4" stroke-linejoin="round"/><path d="M58 32a6 6 0 0 0-6-6H34a6 6 0 0 0-6 6v10a6 6 0 0 0 6 6h12l8 6v-6a6 6 0 0 0 4-6z" fill="#dff3e7" stroke="${G}" stroke-width="4" stroke-linejoin="round"/>`),
  speak: S(`<circle cx="24" cy="24" r="14" fill="#fbe3cf" stroke="${P}" stroke-width="4"/><path d="M14 52c0-8 5-13 10-13s10 5 10 13" fill="#f6e7f6" stroke="${P}" stroke-width="4"/><path d="M44 18c4 4 4 12 0 16M51 12c7 8 7 20 0 28" fill="none" stroke="${G}" stroke-width="4.5" stroke-linecap="round"/>`),
  note: S(`<path d="M24 46V12l28-6v34" fill="none" stroke="${P}" stroke-width="5" stroke-linejoin="round"/><ellipse cx="17" cy="46" rx="8" ry="6" fill="${P2}"/><ellipse cx="45" cy="40" rx="8" ry="6" fill="${P2}"/>`),
  letters: S(`<rect x="6" y="10" width="52" height="44" rx="8" fill="${W}" stroke="${P}" stroke-width="4"/><text x="32" y="44" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="800" font-size="28" fill="${P}">Aa</text>`),
  trophy: S(`<path d="M20 8h24v14c0 8-5 14-12 14s-12-6-12-14z" fill="#ffd36b" stroke="${P}" stroke-width="4" stroke-linejoin="round"/><path d="M20 14h-8c0 8 4 12 9 13M44 14h8c0 8-4 12-9 13" fill="none" stroke="${P}" stroke-width="4"/><path d="M32 36v10M22 56h20l-3-10H25z" fill="${P2}" stroke="${P}" stroke-width="4" stroke-linejoin="round"/>`),
  check: S(`<circle cx="32" cy="32" r="27" fill="${G}"/><path d="M19 33l9 9 18-20" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`),
  cross: S(`<circle cx="32" cy="32" r="27" fill="${R}"/><path d="M22 22l20 20M42 22 22 42" stroke="${W}" stroke-width="7" stroke-linecap="round"/>`),
  arrow: S(`<path d="M10 32h40M34 14l18 18-18 18" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`),
  play: S(`<path d="M20 10l34 22-34 22z" fill="currentColor"/>`),
  thumbUp: S(`<path d="M8 28h10v28H8z" fill="currentColor"/><path d="M22 54V28l10-18c4 0 7 3 6 8l-2 8h14c4 0 6 4 5 7l-5 17c-1 3-3 4-6 4z" fill="currentColor"/>`),
  thumbDown: S(`<g transform="rotate(180 32 32)"><path d="M8 28h10v28H8z" fill="currentColor"/><path d="M22 54V28l10-18c4 0 7 3 6 8l-2 8h14c4 0 6 4 5 7l-5 17c-1 3-3 4-6 4z" fill="currentColor"/></g>`),
  headphones: S(`<path d="M10 40v-8a22 22 0 0 1 44 0v8" fill="none" stroke="${P}" stroke-width="5"/><rect x="6" y="36" width="12" height="20" rx="5" fill="${P2}"/><rect x="46" y="36" width="12" height="20" rx="5" fill="${P2}"/>`),
  eye: S(`<path d="M6 32c8-13 17-19 26-19s18 6 26 19c-8 13-17 19-26 19S14 45 6 32z" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><circle cx="32" cy="32" r="8" fill="currentColor"/>`),
  again: S(`<path d="M50 30a18 18 0 1 1-6-13" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M46 6v13H33" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`),
  turtle: S(`<ellipse cx="30" cy="36" rx="18" ry="12" fill="#9fd3a9" stroke="${G}" stroke-width="4"/><circle cx="52" cy="34" r="6" fill="#bfe5c6" stroke="${G}" stroke-width="3.5"/><path d="M18 46l-3 6M40 46l3 6" stroke="${G}" stroke-width="4" stroke-linecap="round"/><path d="M22 32h16M30 26v20" stroke="${G}" stroke-width="2.5" opacity=".6"/>`),
  star: S(`<path d="M32 6l8 16 18 3-13 12 3 18-16-9-16 9 3-18L6 25l18-3z" fill="#ffd36b" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/>`),
  imen: S(`<circle cx="32" cy="22" r="12" fill="${SK}"/><path d="M14 58c0-12 8-20 18-20s18 8 18 20z" fill="${P2}"/><path d="M20 22c0-9 5-14 12-14s12 5 12 14c-3-5-7-7-12-7s-9 2-12 7z" fill="${HAIR}"/>`),
};

// Personnages des dialogues.
const face = (skin, hair, top, extra = '') => S(`<circle cx="32" cy="32" r="31" fill="#f6eef7"/><path d="M12 64c0-13 9-21 20-21s20 8 20 21z" fill="${top}"/><circle cx="32" cy="27" r="13" fill="${skin}"/>${hair}<circle cx="27" cy="27" r="1.8" fill="#3b2418"/><circle cx="37" cy="27" r="1.8" fill="#3b2418"/><path d="M27 33c3 3 7 3 10 0" fill="none" stroke="#3b2418" stroke-width="2" stroke-linecap="round"/>${extra}`);
export const AVATAR = {
  F: face('#e9b98f', `<path d="M18 30c-2-12 5-19 14-19s16 7 14 19c-2-6-6-10-14-10s-12 4-14 10z" fill="#4a2a1a"/><path d="M18 30c0 8 1 14-2 20h8M46 30c0 8-1 14 2 20h-8" fill="#4a2a1a"/>`, '#2f8a8a'),
  M: face('#d9a37a', `<path d="M19 26c0-9 6-14 13-14s13 5 13 14c-3-4-7-6-13-6s-10 2-13 6z" fill="#2b1b12"/>`, '#3d5a99', `<path d="M24 36c2 4 14 4 16 0" fill="none" stroke="#2b1b12" stroke-width="3" opacity=".5"/>`),
  S: face('#e2ad85', `<path d="M15 34c-1-15 7-23 17-23s18 8 17 23c0 6-2 11-4 15H19c-2-4-4-9-4-15z" fill="#a64ca6"/><circle cx="32" cy="27" r="13" fill="#e2ad85"/><path d="M19 24c2-7 7-10 13-10s11 3 13 10c-4-3-8-4-13-4s-9 1-13 4z" fill="#a64ca6"/>`, '#6b1d6e'),
};

// Le guide NAHKI : une enseignante souriante ; les ondes bougent quand elle parle.
export const GUIDE = S(`
  <circle cx="60" cy="60" r="58" fill="#f6e7f6"/>
  <path d="M22 120c0-24 17-38 38-38s38 14 38 38z" fill="#6b1d6e"/>
  <path d="M50 82h20l-10 14z" fill="#fff" opacity=".9"/>
  <path d="M30 56c-3-27 12-40 30-40s33 13 30 40c-1 14-6 24-10 30H40c-4-6-9-16-10-30z" fill="#a64ca6"/>
  <circle cx="60" cy="54" r="22" fill="#e9b98f"/>
  <path d="M38 50c3-13 12-19 22-19s19 6 22 19c-6-6-13-9-22-9s-16 3-22 9z" fill="#a64ca6"/>
  <circle cx="52" cy="54" r="2.6" fill="#3b2418"/><circle cx="68" cy="54" r="2.6" fill="#3b2418"/>
  <path class="mouth-closed" d="M52 64c5 4 11 4 16 0" fill="none" stroke="#7a2a2a" stroke-width="3" stroke-linecap="round"/>
  <ellipse class="mouth-open" cx="60" cy="65" rx="6" ry="4.5" fill="#7a2a2a"/>
  <circle cx="46" cy="61" r="3.5" fill="#f2a08a" opacity=".5"/><circle cx="74" cy="61" r="3.5" fill="#f2a08a" opacity=".5"/>
  <g class="waves" fill="none" stroke="#2e9e5b" stroke-width="4" stroke-linecap="round"><path d="M96 46c5 5 5 15 0 20"/><path d="M104 38c9 9 9 27 0 36"/></g>`, '0 0 120 120');
