// Theme "cute animals": little animals ride in matching animal-cars.
// All art is plain SVG markup; the helpers below keep the family consistent.

const O = '#5B3F52'; // the one outline colour
const GLASS = '#DDF3FA';
const CREAM = '#FFF1D6';
const S = `stroke="${O}" stroke-linejoin="round" stroke-linecap="round"`;
// draws s and its left/right mirror image (box width w)
const mir = (s, w = 100) => `${s}<g transform="matrix(-1 0 0 1 ${w} 0)">${s}</g>`;

const K = {
  cat: { c: '#FF7DB5', light: '#FFA1CA', dark: '#EE4F92', blush: '#F2569A', belly: '#FFD6E7' },
  bunny: { c: '#B287F5', light: '#C8A9F8', dark: '#8F5FE0', blush: '#FF9CCB', belly: '#ECDFFD' },
  chick: { c: '#FFD034', light: '#FFDD6D', dark: '#F7A90F', blush: '#FF9A5C', belly: '#FFF1B5' },
  frog: { c: '#62C95B', light: '#8ED889', dark: '#3DA648', blush: '#F9A3B8', belly: '#D6F3C9' },
  fox: { c: '#FF8C2B', light: '#FFAC66', dark: '#E0671A', blush: '#FF9A8A', belly: CREAM },
  penguin: { c: '#3E9FF2', light: '#74BAF6', dark: '#1F78D1', blush: '#FFA6C0', belly: '#FFFFFF' },
};

/* ------------------------------------------------------------------ vehicles (top view, front = top) */

const wheel = (y) => `<rect x="5" y="${y}" width="14" height="30" rx="6" fill="${O}"/>`;
const shell = (h, fill) => `<rect x="12" y="16" width="76" height="${h - 38}" rx="27" fill="${fill}" ${S} stroke-width="5"/>`;
const cabin = (h, k) =>
  `<rect x="23" y="94" width="54" height="${h - 154}" rx="15" fill="${k.light}"/>` +
  `<path d="M23 69Q50 58 77 69L73 88Q50 82 27 88Z" fill="${GLASS}" ${S} stroke-width="3"/>` +
  `<path d="M33 71L31 80" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` +
  `<rect x="29" y="${h - 56}" width="42" height="12" rx="6" fill="#BFE4EF" ${S} stroke-width="3"/>`;
const lights = (cx = 31, cy = 26, rot = -24) =>
  mir(`<ellipse cx="${cx}" cy="${cy}" rx="7" ry="4.5" transform="rotate(${rot} ${cx} ${cy})" fill="#FFF8D6" ${S} stroke-width="3"/>`);
const skylight = (y) => `<circle cx="50" cy="${y}" r="10" fill="${GLASS}" ${S} stroke-width="3"/>`;
const wMouth = (y = 49.5) => `<path d="M44.5 ${y}q2.75 3.5 5.5 0q2.75 3.5 5.5 0" fill="none" ${S} stroke-width="2.5"/>`;
const vEyes = (x = 38, y = 44) => mir(`<circle cx="${x}" cy="${y}" r="3.8" fill="${O}"/>`);
const vBlush = (col, x = 27, y = 52) => mir(`<ellipse cx="${x}" cy="${y}" rx="5.5" ry="3.5" fill="${col}"/>`);

// o: { under, patch, lights, face, treat, over, spots, rearWheels }
const vehicle = (h, k, o) =>
  mir(wheel(46) + (o.rearWheels === false ? '' : wheel(h - 84))) +
  (o.under || '') +
  shell(h, k.c) +
  (o.patch ? o.patch + shell(h, 'none') : '') +
  cabin(h, k) +
  (o.lights === undefined ? lights() : o.lights) +
  o.face +
  (o.spots || '') +
  (h === 200
    ? skylight(117)
    : skylight(112) + skylight(222) +
      `<path d="M28 148H72M28 188H72" fill="none" stroke="${k.dark}" stroke-width="4" stroke-linecap="round"/>` + o.treat) +
  (o.over || '');

// treats for the roof rack of the long vehicles, centred on (50, 168)
const TREAT = {
  fish:
    `<path d="M50 181L40 198L50 193L60 198Z" fill="#CFE6EE" ${S} stroke-width="3"/>` +
    `<ellipse cx="50" cy="162" rx="11.5" ry="21" fill="#F1F8FA" ${S} stroke-width="3"/>` +
    `<path d="M41.5 153Q50 158 58.5 153" fill="none" ${S} stroke-width="2.5"/>` +
    `<circle cx="45.5" cy="148" r="1.9" fill="${O}"/><circle cx="54.5" cy="148" r="1.9" fill="${O}"/>`,
  carrot:
    `<path d="M50 147Q41 141 43 131Q50 133 50 140Q50 133 57 131Q59 141 50 147Z" fill="#5DBB63" ${S} stroke-width="3"/>` +
    `<path d="M40 153Q40 144 50 144Q60 144 60 153Q58 181 51.5 199Q50 202 48.5 199Q42 181 40 153Z" fill="#FF9838" ${S} stroke-width="3"/>` +
    `<path d="M44 160H50M51 171H56M46 182H50" fill="none" stroke="#D96C1B" stroke-width="2.5" stroke-linecap="round"/>`,
  egg:
    `<circle cx="50" cy="168" r="22" fill="#DDAE6E" ${S} stroke-width="3"/>` +
    `<circle cx="50" cy="168" r="14.5" fill="#B98347"/>` +
    `<ellipse cx="50" cy="168" rx="11" ry="13.5" fill="#FFFDF5" ${S} stroke-width="3"/>` +
    `<path d="M41 169l3.5-3 3.5 3 3.5-3 3.5 3 3.5-3" fill="none" ${S} stroke-width="2"/>`,
  lily:
    `<path d="M50 168L61 149A22 22 0 1 1 39 149Z" fill="#3DA648" ${S} stroke-width="3"/>` +
    `<g fill="#fff" ${S} stroke-width="2.5"><ellipse cx="50" cy="170" rx="5" ry="13"/>` +
    `<ellipse cx="50" cy="170" rx="5" ry="13" transform="rotate(60 50 170)"/>` +
    `<ellipse cx="50" cy="170" rx="5" ry="13" transform="rotate(120 50 170)"/></g>` +
    `<circle cx="50" cy="170" r="4.5" fill="#FFD034" ${S} stroke-width="2"/>`,
  mushroom:
    `<path d="M44 166L43 191Q50 197 57 191L56 166Z" fill="${CREAM}" ${S} stroke-width="3"/>` +
    `<path d="M31 168Q30 141 50 141Q70 141 69 168Q50 175 31 168Z" fill="#E4553B" ${S} stroke-width="3"/>` +
    `<circle cx="42" cy="156" r="3.5" fill="#fff"/><circle cx="56" cy="151" r="3" fill="#fff"/><circle cx="59" cy="163" r="2.5" fill="#fff"/>`,
  popsicle:
    `<rect x="46" y="178" width="8" height="22" rx="3.5" fill="#EBC28A" ${S} stroke-width="3"/>` +
    `<rect x="37" y="136" width="26" height="48" rx="12" fill="#FFFFFF" ${S} stroke-width="3"/>` +
    `<path d="M38.5 162H61.5V172A11.5 10.5 0 0 1 38.5 172Z" fill="#BDEBFA"/>` +
    `<path d="M43.5 146V155" fill="none" stroke="#D9F4FC" stroke-width="3" stroke-linecap="round"/>`,
};

const catVeh = (h) => {
  const k = K.cat;
  const tail = `M50 ${h - 30}V${h - 19}Q50 ${h - 10} 59 ${h - 10}Q71 ${h - 10} 71 ${h - 21}`;
  return vehicle(h, k, {
    under: mir(`<path d="M12 48L9.5 6.5L46 17.5Z" fill="${k.c}" ${S} stroke-width="5"/><path d="M13.6 12.5L14 26L26 15.5Z" fill="${k.dark}"/>`),
    face: vEyes() + vBlush(k.blush) + wMouth() +
      mir(`<path d="M21 42.5L15.5 41M21 46.5L15.5 47" fill="none" ${S} stroke-width="2"/>`),
    treat: TREAT.fish,
    over: `<path d="${tail}" fill="none" ${S} stroke-width="13"/>` +
      `<path d="${tail}" fill="none" stroke="${k.c}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  });
};

const bunnyVeh = (h) => {
  const k = K.bunny;
  const cy = h === 200 ? 60 : 66, ry = h === 200 ? 40 : 48;
  return vehicle(h, k, {
    lights: lights(39, 23.5, -12),
    face: vEyes(40, 44) + vBlush(k.blush, 34.5, 52) + wMouth(),
    treat: TREAT.carrot,
    over:
      mir(`<ellipse cx="18.5" cy="${cy}" rx="9" ry="${ry}" transform="rotate(3 18.5 ${cy})" fill="${k.c}" ${S} stroke-width="4"/>` +
        `<ellipse cx="18.5" cy="${cy + 3}" rx="4" ry="${ry - 10}" transform="rotate(3 18.5 ${cy})" fill="#FFD3E8"/>`) +
      `<circle cx="50" cy="${h - 15}" r="9.5" fill="#fff" ${S} stroke-width="4"/>` +
      `<path d="M46 ${h - 17}q2-3 5-1" fill="none" stroke="#D9CDE6" stroke-width="2" stroke-linecap="round"/>`,
  });
};

const chickVeh = (h) => {
  const k = K.chick;
  return vehicle(h, k, {
    under:
      `<ellipse cx="38.5" cy="16.5" rx="5.5" ry="9" transform="rotate(-32 38.5 16.5)" fill="${k.dark}" ${S} stroke-width="4"/>` +
      `<ellipse cx="61.5" cy="16.5" rx="5.5" ry="9" transform="rotate(32 61.5 16.5)" fill="${k.dark}" ${S} stroke-width="4"/>` +
      `<ellipse cx="50" cy="14" rx="5.8" ry="9" fill="${k.dark}" ${S} stroke-width="4"/>` +
      `<path d="M35 ${h - 26}L38.5 ${h - 7.5}L45 ${h - 14}L50 ${h - 5.5}L55 ${h - 14}L61.5 ${h - 7.5}L65 ${h - 26}Z" fill="${k.dark}" ${S} stroke-width="4"/>`,
    face: vEyes(36, 43) + vBlush(k.blush, 26.5, 51) +
      `<path d="M43 48.5L50 45L57 48.5L50 55Z" fill="#FF8C2B" ${S} stroke-width="2.5"/>`,
    treat: TREAT.egg,
    over: mir(`<path d="M16 98C8 102 4.8 115 7 127Q8.5 134 14 130C20 124 23.5 113 22.5 105Q21.5 98 16 98Z" fill="${k.dark}" ${S} stroke-width="4"/>` +
      `<path d="M12.5 112Q13 120 16.5 122" fill="none" ${S} stroke-width="2.5"/>`),
  });
};

const frogVeh = (h) => {
  const k = K.frog;
  const spots = h === 200
    ? `<circle cx="32" cy="104" r="4.5" fill="${k.dark}"/><circle cx="68" cy="130" r="5" fill="${k.dark}"/><circle cx="33" cy="133" r="3" fill="${k.dark}"/>`
    : `<circle cx="31" cy="128" r="4" fill="${k.dark}"/><circle cx="69" cy="206" r="4.5" fill="${k.dark}"/><circle cx="31" cy="212" r="3" fill="${k.dark}"/>`;
  return vehicle(h, k, {
    rearWheels: false,
    under: mir(
      `<path d="M20 ${h - 36}L9 ${h - 14}L17.5 ${h - 18}L21.5 ${h - 8}L27 ${h - 19}L34 ${h - 13}L34 ${h - 36}Z" fill="${k.dark}" ${S} stroke-width="4"/>` +
      `<ellipse cx="15.5" cy="${h - 66}" rx="8.5" ry="21" fill="${k.dark}" ${S} stroke-width="4"/>`),
    lights: '',
    face: vBlush(k.blush, 29, 50) +
      `<path d="M37 46Q50 58 63 46" fill="none" ${S} stroke-width="3"/>` +
      `<circle cx="46.5" cy="38" r="1.7" fill="${O}"/><circle cx="53.5" cy="38" r="1.7" fill="${O}"/>`,
    spots,
    treat: TREAT.lily,
    over: mir(
      `<circle cx="23" cy="23" r="15" fill="${k.c}" ${S} stroke-width="4"/>` +
      `<circle cx="23" cy="22.5" r="9.5" fill="#fff" ${S} stroke-width="2.5"/>` +
      `<circle cx="24" cy="21.5" r="5" fill="${O}"/>`),
  });
};

const foxVeh = (h) => {
  const k = K.fox;
  return vehicle(h, k, {
    under: mir(`<path d="M12 50L8.5 6L48 17Z" fill="${k.c}" ${S} stroke-width="5"/><path d="M8.5 6L9.6 19.5L21 9.5Z" fill="${O}"/>`),
    patch: mir(`<path d="M12 37Q34 37 46 55Q40 66 22 68L12 68Z" fill="${CREAM}"/>`),
    face: vEyes(37, 41.5) + vBlush(k.blush, 26, 54) +
      `<ellipse cx="50" cy="51.5" rx="4.6" ry="3.3" fill="${O}"/>` + wMouth(55.5),
    treat: TREAT.mushroom,
    over:
      `<path d="M50 ${h - 46}C58 ${h - 46} 65 ${h - 38} 63 ${h - 26}C61.5 ${h - 16} 56 ${h - 9} 50 ${h - 5}C44 ${h - 9} 38.5 ${h - 16} 37 ${h - 26}C35 ${h - 38} 42 ${h - 46} 50 ${h - 46}Z" fill="${k.c}" ${S} stroke-width="4"/>` +
      `<path d="M63 ${h - 26}C61.5 ${h - 16} 56 ${h - 9} 50 ${h - 5}C44 ${h - 9} 38.5 ${h - 16} 37 ${h - 26}L43.5 ${h - 22}L50 ${h - 27}L56.5 ${h - 22}Z" fill="#fff" ${S} stroke-width="3"/>`,
  });
};

const penguinVeh = (h) => {
  const k = K.penguin;
  return vehicle(h, k, {
    under: mir(`<ellipse cx="37" cy="${h - 16}" rx="9.5" ry="8.5" fill="#FF9A3C" ${S} stroke-width="4"/>`),
    over: mir(`<path d="M17 92C8.5 96 4.8 112 7 130Q8.5 139 13.5 135C20 127 23.5 113 22.5 102Q22 93 17 92Z" fill="${k.dark}" ${S} stroke-width="4"/>`),
    patch: `<path d="M50 31Q40 21 27 27Q15 35 16 51Q17 62 23 68L77 68Q83 62 84 51Q85 35 73 27Q60 21 50 31Z" fill="#fff"/>`,
    face: vEyes(37, 43) + vBlush(k.blush, 27, 52) +
      `<path d="M43.5 48Q50 44.5 56.5 48Q50 58 43.5 48Z" fill="#FF9A3C" ${S} stroke-width="2.5"/>`,
    treat: TREAT.popsicle,
  });
};

/* ------------------------------------------------------------------ figures (front view, 60 x 80) */

const pEyes = (y, x = 21) => [x, 60 - x].map((cx) =>
  `<circle cx="${cx}" cy="${y}" r="3" fill="${O}"/><circle cx="${cx + 0.9}" cy="${y - 1}" r="1.1" fill="#fff"/>`).join('');
const pBlush = (y, col, x = 14.5) => mir(`<ellipse cx="${x}" cy="${y}" rx="4" ry="2.6" fill="${col}"/>`, 60);
const pMouth = (y) => `<path d="M26.6 ${y}q1.7 2.3 3.4 0q1.7 2.3 3.4 0" fill="none" ${S} stroke-width="1.8"/>`;
const pBody = (k, o = {}) =>
  mir(`<ellipse cx="14.5" cy="57" rx="4.5" ry="7.5" transform="rotate(24 14.5 57)" fill="${o.arm || k.c}" ${S} stroke-width="3"/>`, 60) +
  `<path d="M16 61Q16 45 30 45Q44 45 44 61Q44 74 30 74Q16 74 16 61Z" fill="${k.c}" ${S} stroke-width="3"/>` +
  `<ellipse cx="30" cy="62" rx="${o.bellyR || 8.5}" ry="${o.bellyR || 8.5}" fill="${k.belly}"/>` +
  mir(`<ellipse cx="23" cy="73" rx="6" ry="3.6" fill="${o.feet || k.c}" ${S} stroke-width="3"/>`, 60);
const pHead = (k, cy = 28, ry = 19) => `<ellipse cx="30" cy="${cy}" rx="22" ry="${ry}" fill="${k.c}" ${S} stroke-width="3"/>`;

const catPerson = (() => {
  const k = K.cat;
  const tail = 'M42 68Q55.5 70 54.5 58Q54 52 49.5 54';
  return `<path d="${tail}" fill="none" ${S} stroke-width="8.5"/>` +
    `<path d="${tail}" fill="none" stroke="${k.c}" stroke-width="3.5" stroke-linecap="round"/>` +
    mir(`<path d="M10.5 22L11.5 5.5L27 11.5Z" fill="${k.c}" ${S} stroke-width="3"/><path d="M14 16.5L14.5 10L21 12.5Z" fill="${k.dark}"/>`, 60) +
    pBody(k) + pHead(k) + pEyes(30) +
    `<path d="M28.3 33h3.4l-1.7 1.9z" fill="${k.dark}" stroke="${k.dark}" stroke-width="1" stroke-linejoin="round"/>` +
    pMouth(35.6) + pBlush(36.5, k.blush);
})();

const bunnyPerson = (() => {
  const k = K.bunny;
  return mir(`<ellipse cx="21" cy="17" rx="6.5" ry="12.5" transform="rotate(-7 21 17)" fill="${k.c}" ${S} stroke-width="3"/>` +
    `<ellipse cx="21" cy="18" rx="3" ry="8.5" transform="rotate(-7 21 17)" fill="#FBD5EA"/>`, 60) +
    `<circle cx="45.5" cy="66" r="5.5" fill="#fff" ${S} stroke-width="3"/>` +
    pBody(k) + pHead(k, 35, 16.5) + pEyes(36) +
    `<ellipse cx="30" cy="39" rx="1.8" ry="1.3" fill="#F58CC0"/>` +
    pMouth(40.8) +
    `<rect x="28.2" y="43" width="3.6" height="3.4" rx="1" fill="#fff" ${S} stroke-width="1.4"/>` +
    pBlush(42, k.blush);
})();

const chickPerson = (() => {
  const k = K.chick;
  return `<ellipse cx="24.5" cy="9.5" rx="3.2" ry="5.5" transform="rotate(-30 24.5 9.5)" fill="${k.dark}" ${S} stroke-width="3"/>` +
    `<ellipse cx="35.5" cy="9.5" rx="3.2" ry="5.5" transform="rotate(30 35.5 9.5)" fill="${k.dark}" ${S} stroke-width="3"/>` +
    `<ellipse cx="30" cy="8" rx="3.4" ry="6" fill="${k.dark}" ${S} stroke-width="3"/>` +
    pBody(k, { arm: k.dark, feet: '#FF8C2B' }) + pHead(k) + pEyes(30) +
    `<path d="M25.5 34.5L30 32L34.5 34.5L30 39Z" fill="#FF8C2B" ${S} stroke-width="2"/>` +
    pBlush(36.5, k.blush);
})();

const frogPerson = (() => {
  const k = K.frog;
  return mir(`<circle cx="17.5" cy="15" r="9" fill="${k.c}" ${S} stroke-width="3"/>`, 60) +
    pBody(k) + pHead(k, 32, 16) +
    mir(`<circle cx="17.5" cy="15" r="7.5" fill="${k.c}"/><circle cx="17.5" cy="15" r="5.6" fill="#fff" ${S} stroke-width="1.5"/>`, 60) +
    [17.5, 42.5].map((x) => `<circle cx="${x + 0.6}" cy="15.5" r="3.1" fill="${O}"/><circle cx="${x + 1.5}" cy="14.4" r="1.1" fill="#fff"/>`).join('') +
    `<path d="M21.5 35Q30 42.5 38.5 35" fill="none" ${S} stroke-width="2"/>` +
    `<circle cx="27.6" cy="30.5" r="1" fill="${O}"/><circle cx="32.4" cy="30.5" r="1" fill="${O}"/>` +
    pBlush(37, k.blush, 14);
})();

const foxPerson = (() => {
  const k = K.fox;
  const head = 'M30 9.5C43 9.5 51 18 51.5 28L55 37.5Q45 47.5 30 47.5Q15 47.5 5 37.5L8.5 28C9 18 17 9.5 30 9.5Z';
  return `<path d="M40 71C50 74 58.5 68 58 57C57.5 51 56 46 53.5 43C50.5 47 47.5 51 46.5 56C45.5 61 43 66 40 71Z" fill="${k.c}" ${S} stroke-width="3"/>` +
    `<path d="M58 57C57.5 51 56 46 53.5 43C50.5 47 47.5 51 46.5 56L50 54.5L52.3 58L55 55Z" fill="#fff" ${S} stroke-width="2"/>` +
    mir(`<path d="M9 23L10.5 3.5L28 11.5Z" fill="${k.c}" ${S} stroke-width="3"/><path d="M10.5 3.5L9.9 12L17.6 7Z" fill="${O}"/>`, 60) +
    pBody(k) +
    `<path d="${head}" fill="${k.c}"/>` +
    `<path d="M30 35Q22 30 5 37.5Q15 47.5 30 47.5Q45 47.5 55 37.5Q38 30 30 35Z" fill="${CREAM}"/>` +
    `<path d="${head}" fill="none" ${S} stroke-width="3"/>` +
    pEyes(29) +
    `<ellipse cx="30" cy="36" rx="2.7" ry="2" fill="${O}"/>` +
    pMouth(39.2) + pBlush(39.5, k.blush, 14.5);
})();

const penguinPerson = (() => {
  const k = K.penguin;
  return pBody(k, { arm: k.dark, feet: '#FF9A3C', bellyR: 10.5 }) + pHead(k) +
    `<path d="M30 21Q23 14.5 15.5 20Q9.5 29 15 39Q22 45 30 45Q38 45 45 39Q50.5 29 44.5 20Q37 14.5 30 21Z" fill="#fff"/>` +
    pEyes(30) +
    `<path d="M25.8 33.6Q30 31.4 34.2 33.6Q30 40 25.8 33.6Z" fill="#FF9A3C" ${S} stroke-width="2"/>` +
    pBlush(37, k.blush, 16);
})();

/* ------------------------------------------------------------------ lift, icon, hero */

const balloon = (x, y, r, fill) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${S} stroke-width="4"/>` +
  `<path d="M${x - r * 0.55} ${y - r * 0.2}Q${x - r * 0.5} ${y - r * 0.55} ${x - r * 0.15} ${y - r * 0.6}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`;

const lift =
  balloon(60, 33, 24, '#FF8E9E') + balloon(36, 75, 24, '#7FDCD8') + balloon(84, 75, 24, '#FFE08A') +
  `<circle cx="60" cy="60" r="23" fill="#FFFFFF" ${S} stroke-width="4"/>` +
  `<path d="M60 48L63.06 55.79L71.41 56.29L64.95 61.61L67.05 69.71L60 65.2L52.95 69.71L55.05 61.61L48.59 56.29L56.94 55.79Z" fill="#FFC53D" ${S} stroke-width="2.5"/>`;

const icon = (() => {
  const k = K.cat;
  return mir(`<path d="M15 48L16 11L47 26Z" fill="${k.c}" ${S} stroke-width="5"/><path d="M22 36L22.5 21L36 27.5Z" fill="${k.dark}"/>`) +
    `<ellipse cx="50" cy="57" rx="40" ry="33" fill="${k.c}" ${S} stroke-width="5"/>` +
    [34, 66].map((x) => `<circle cx="${x}" cy="56" r="5.8" fill="${O}"/><circle cx="${x + 1.8}" cy="54" r="2.1" fill="#fff"/>`).join('') +
    mir(`<ellipse cx="22.5" cy="68" rx="7.5" ry="4.8" fill="${k.blush}"/>` +
      `<path d="M13 57L4 54.5M13.5 63L4 64.5" fill="none" ${S} stroke-width="2.5"/>`) +
    `<path d="M47 62.5h6l-3 3.4z" fill="${k.dark}" stroke="${k.dark}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M43 68.5q3.5 4.6 7 0q3.5 4.6 7 0" fill="none" ${S} stroke-width="3"/>`;
})();

// side view car, facing right, local box about 0..112 x 0..74 (wheels touch y = 73)
const sideCar = (k, back, front = '') =>
  back +
  `<path d="M8 52Q8 36 24 33Q32 13 56 13Q80 13 90 33Q110 36 110 51Q110 62 100 62H18Q8 62 8 52Z" fill="${k.c}" ${S} stroke-width="3.5"/>` +
  `<path d="M36 33Q41 19 55 19V33Z" fill="${GLASS}" ${S} stroke-width="2.5"/>` +
  `<path d="M60 19Q75 19 83 33H60Z" fill="${GLASS}" ${S} stroke-width="2.5"/>` +
  front +
  [31, 87].map((x) => `<circle cx="${x}" cy="62" r="11" fill="${O}"/><circle cx="${x}" cy="62" r="4.5" fill="${CREAM}"/>`).join('') +
  `<circle cx="97" cy="43" r="3" fill="${O}"/><ellipse cx="91.5" cy="50" rx="4.5" ry="2.8" fill="${k.blush}"/>` +
  `<path d="M100 49q3 2.6 6 -.4" fill="none" ${S} stroke-width="2"/>`;

const place = (x, y, s, art) => `<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`;

const hero = (() => {
  const catTail = 'M10 48Q-3 48 -1 34Q1 26 7 30';
  const catCar = sideCar(K.cat,
    `<path d="${catTail}" fill="none" ${S} stroke-width="10"/><path d="${catTail}" fill="none" stroke="${K.cat.c}" stroke-width="4.5" stroke-linecap="round"/>` +
    `<path d="M60 18L66 1.5L76 18Z" fill="${K.cat.c}" ${S} stroke-width="3.5"/><path d="M75 21L83 6.5L89 28Z" fill="${K.cat.c}" ${S} stroke-width="3.5"/>`);
  const foxCar = sideCar(K.fox,
    `<path d="M10 50C0 52 -9 42 -8 30C-7.5 23 -6 18 -4 14C2 18 8 24 10 32C11 38 11 44 10 50Z" fill="${K.fox.c}" ${S} stroke-width="3.5"/>` +
    `<path d="M-8 30C-7.5 23 -6 18 -4 14C2 18 8 24 10 32L5 30L1.5 33.5L-3 29.5Z" fill="#fff" ${S} stroke-width="2.5"/>` +
    `<path d="M59 18L64 0.5L76 18Z" fill="${K.fox.c}" ${S} stroke-width="3.5"/><path d="M75 21L84 5.5L89 28Z" fill="${K.fox.c}" ${S} stroke-width="3.5"/>`,
    `<path d="M108 52Q107.5 60 100 60H87Q92 50 107.6 47.5Z" fill="${CREAM}"/>`);
  const bunnyCar = sideCar(K.bunny,
    `<circle cx="8" cy="46" r="8" fill="#fff" ${S} stroke-width="3.5"/>` +
    `<ellipse cx="62" cy="2" rx="6" ry="16" transform="rotate(-32 62 16)" fill="${K.bunny.c}" ${S} stroke-width="3.5"/>` +
    `<ellipse cx="75" cy="4" rx="6" ry="16" transform="rotate(-32 75 18)" fill="${K.bunny.c}" ${S} stroke-width="3.5"/>`);
  const arc = (r, col) => `<path d="M${200 - r} 172A${r} ${r} 0 0 1 ${200 + r} 172" fill="none" stroke="${col}" stroke-width="10.5"/>`;
  const cloud = (x, y, s) => place(x, y, s,
    `<path d="M14 34a11 11 0 0 1 3-21a17 17 0 0 1 32-4a13 13 0 0 1 17 11a8 8 0 0 1-2 14Z" fill="#fff" stroke="#C5DCE8" stroke-width="2.5" stroke-linejoin="round"/>`);
  const flowers = [[146, 160], [252, 156], [44, 236], [204, 233], [366, 234]];
  return arc(150, '#FF9EC4') + arc(140, '#FFC08A') + arc(130, '#FFE58A') + arc(120, '#A9E5A2') + arc(110, '#9AD4F5') + arc(100, '#C9B0F7') +
    cloud(6, 22, 1.1) + cloud(304, 6, 1.2) +
    `<path d="M0 176Q55 146 110 158Q200 112 290 156Q345 140 400 166V240H0Z" fill="#C2E8BA"/>` +
    [[134, 112, 1], [264, 104, 0.8], [150, 88, 0.6]].map(([x, y, s]) =>
      place(x, y, s, `<path d="M0 -7Q0 0 7 0Q0 0 0 7Q0 0 -7 0Q0 0 0 -7Z" fill="#FFD25E"/>`)).join('') +
    place(166, 99, 0.6, bunnyCar) +
    `<path d="M0 198Q200 172 400 196V240H0Z" fill="#A6DC9E"/>` +
    `<path d="M0 210Q200 188 400 208V231Q200 213 0 235Z" fill="#F8EEDB"/>` +
    `<g fill="#fff">${flowers.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2"/>`).join('')}</g>` +
    `<g fill="#FFD034">${flowers.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4"/>`).join('')}</g>` +
    place(12, 139.5, 1.1, catCar) + place(270, 139.5, 1.1, foxCar) +
    place(138, 164, 0.74, frogPerson) + place(177, 165.5, 0.74, chickPerson) + place(216, 164, 0.74, penguinPerson);
})();

/* ------------------------------------------------------------------ theme */

export default {
  id: 'animals',
  name: { nl: 'Diertjes', hu: 'Állatkák' },
  palette: {
    bg: '#E4F3FA',
    bg2: '#FBF1E6',
    ground: '#CFE6CD',
    road: '#EFE4D2',
    roadLine: '#FFFFFF',
    lot: '#D8D5E1',
    lotLine: '#F4F2F8',
    walk: '#F5EEE3',
    walkLine: '#E3D8C8',
    slot: '#FFFAF0',
    slotLine: '#B9A892',
    ui: '#1A9A94',
    uiDark: '#12716D',
    uiText: '#FFFFFF',
    panel: '#FFF9F1',
    text: '#5B3F52',
    outline: O,
  },
  types: [
    { id: 'cat', name: { nl: 'Poes', hu: 'Cica' }, color: K.cat.c, car: catVeh(200), truck: catVeh(300), person: catPerson },
    { id: 'bunny', name: { nl: 'Konijn', hu: 'Nyuszi' }, color: K.bunny.c, car: bunnyVeh(200), truck: bunnyVeh(300), person: bunnyPerson },
    { id: 'chick', name: { nl: 'Kuiken', hu: 'Csibe' }, color: K.chick.c, car: chickVeh(200), truck: chickVeh(300), person: chickPerson },
    { id: 'frog', name: { nl: 'Kikker', hu: 'Béka' }, color: K.frog.c, car: frogVeh(200), truck: frogVeh(300), person: frogPerson },
    { id: 'fox', name: { nl: 'Vos', hu: 'Róka' }, color: K.fox.c, car: foxVeh(200), truck: foxVeh(300), person: foxPerson },
    { id: 'penguin', name: { nl: 'Pinguïn', hu: 'Pingvin' }, color: K.penguin.c, car: penguinVeh(200), truck: penguinVeh(300), person: penguinPerson },
  ],
  lift,
  icon,
  hero,
};
