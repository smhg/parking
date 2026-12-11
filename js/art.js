// Turns a theme's SVG markup into <symbol>s once, so every vehicle and person on screen is a cheap <use>.
const NS = 'http://www.w3.org/2000/svg';
let current = null;

const MYSTERY = (len) => {
  const h = len * 100;
  const cy = h / 2;
  return `<rect x="12" y="10" width="76" height="${h - 20}" rx="22" fill="#8d93a6" stroke="var(--outline)" stroke-width="5"/>
<rect x="20" y="${h * 0.16}" width="60" height="${h * 0.14}" rx="10" fill="#c9cede" stroke="var(--outline)" stroke-width="4"/>
<rect x="22" y="${h - 34}" width="56" height="14" rx="7" fill="#737a90"/>
<circle cx="28" cy="20" r="6" fill="#fff6c2" stroke="var(--outline)" stroke-width="3"/>
<circle cx="72" cy="20" r="6" fill="#fff6c2" stroke="var(--outline)" stroke-width="3"/>
<circle cx="50" cy="${cy}" r="29" fill="#ffffff" stroke="var(--outline)" stroke-width="4"/>`;
};

export function installTheme(theme) {
  current = theme;
  let host = document.getElementById('art-defs');
  if (!host) {
    host = document.createElementNS(NS, 'svg');
    host.id = 'art-defs';
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    document.body.prepend(host);
  }
  let s = '';
  theme.types.forEach((t, i) => {
    s += `<symbol id="veh-${i}-2" viewBox="0 0 100 200">${t.car}</symbol>`;
    s += `<symbol id="veh-${i}-3" viewBox="0 0 100 300">${t.truck}</symbol>`;
    s += `<symbol id="per-${i}" viewBox="0 0 60 80">${t.person}</symbol>`;
  });
  s += `<symbol id="veh-m-2" viewBox="0 0 100 200">${MYSTERY(2)}</symbol>`;
  s += `<symbol id="veh-m-3" viewBox="0 0 100 300">${MYSTERY(3)}</symbol>`;
  s += `<symbol id="art-lift" viewBox="0 0 120 120">${theme.lift || ''}</symbol>`;
  host.innerHTML = s;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(theme.palette || {})) root.setProperty('--' + k, v);
}

export const theme = () => current;

// type: index into theme.types, or 'm' for a mystery vehicle. Art always points up (front at the top).
export const vehicleSvg = (type, len) =>
  `<svg viewBox="0 0 100 ${len * 100}" preserveAspectRatio="none"><use href="#veh-${type}-${len}"/></svg>`;
export const personSvg = (type) => `<svg viewBox="0 0 60 80"><use href="#per-${type}"/></svg>`;
export const liftSvg = () => `<svg viewBox="0 0 120 120"><use href="#art-lift"/></svg>`;
