// Interface icons, drawn on a 24 x 24 grid. Stroke/fill follow the text colour unless they carry their own.
const svg = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const line = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
const STAR = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';

export const ICON = {
  home: svg(`<path d="M3.5 11.5 12 4l8.5 7.5" ${line}/><path d="M6 10.5V20h4.2v-5h3.6v5H18v-9.5" ${line}/>`),
  gear: svg(`<circle cx="12" cy="12" r="3.2" ${line}/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" ${line}/>`),
  restart: svg(`<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5" ${line}/><path d="M19.8 3.5v4.2h-4.2" ${line}/>`),
  undo: svg(`<path d="M8.5 5 4 9.5 8.5 14" ${line}/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3" ${line}/>`),
  hint: svg(`<path d="M12 3a6.5 6.5 0 0 0-3.8 11.8c.7.5 1 1.2 1 2v.7h5.6v-.7c0-.8.3-1.5 1-2A6.5 6.5 0 0 0 12 3z" fill="#ffd84d" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M9.8 20.5h4.4" ${line}/>`),
  whistle: svg(`<path d="M3 8.5h10.5a5.5 5.5 0 1 1-5.3 7H6.5L3 12.5z" fill="#ff8a5c" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="13.5" cy="14" r="1.8" fill="currentColor"/><path d="M17 3.5l-.8 2.3M20.5 5.5l-1.8 1.7" ${line}/>`),
  slot: svg(`<rect x="3.5" y="3.5" width="13" height="17" rx="3.5" fill="#5aa9ff" stroke="currentColor" stroke-width="2.2"/><path d="M8 16V8h2.8a2.5 2.5 0 0 1 0 5H8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M19.5 8.5v6M16.5 11.5h6" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`),
  coin: svg('<circle cx="12" cy="12" r="9.5" fill="#ffc93c" stroke="#b97a00" stroke-width="2"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#b97a00" stroke-width="1.8" opacity=".7"/>'),
  star: svg(`<path d="${STAR}" fill="#ffd23f" stroke="#b97a00" stroke-width="1.6" stroke-linejoin="round"/>`),
  starOff: svg(`<path d="${STAR}" fill="#0002" stroke="#0003" stroke-width="1.6" stroke-linejoin="round"/>`),
  play: svg('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>'),
  next: svg(`<path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" ${line}/>`),
  grid: svg('<g fill="currentColor"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></g>'),
  gift: svg('<rect x="3.5" y="10" width="17" height="10.5" rx="2" fill="#ff6b8b" stroke="currentColor" stroke-width="2"/><rect x="2.5" y="6.5" width="19" height="4.5" rx="1.5" fill="#ff8fa8" stroke="currentColor" stroke-width="2"/><path d="M12 6.5v14" stroke="#ffe066" stroke-width="3"/><path d="M12 6.5c-1.5-4-6-3.5-5 0zM12 6.5c1.5-4 6-3.5 5 0z" fill="#ffe066" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  sound: svg(`<path d="M4 9.5v5h3.5l5 4v-13l-5 4z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" ${line}/>`),
  music: svg(`<path d="M9 18V5.5l10-2V16" ${line}/><circle cx="6.5" cy="18" r="2.8" fill="currentColor"/><circle cx="16.5" cy="16" r="2.8" fill="currentColor"/>`),
  vibrate: svg(`<rect x="8" y="3.5" width="8" height="17" rx="2.5" ${line}/><path d="M4.5 8.5v7M19.5 8.5v7M1.8 10.5v3M22.2 10.5v3" ${line}/>`),
  globe: svg(`<circle cx="12" cy="12" r="8.8" ${line}/><path d="M3.5 12h17M12 3.2c-3.5 3-3.5 14.6 0 17.600M12 3.2c3.5 3 3.5 14.6 0 17.600" ${line}/>`),
  close: svg(`<path d="M6 6l12 12M18 6L6 18" ${line}/>`),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.6"/>'),
  install: svg(`<path d="M12 3.5v11M7 10l5 5 5-5M4.5 20h15" ${line}/>`),
  trash: svg(`<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" ${line}/>`),
  plus: svg(`<path d="M12 5v14M5 12h14" ${line}/>`),
};
