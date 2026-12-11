// Theme "ninjas": six little ninja clans (fire, water, leaf, lightning, snow, shadow) and their karts.
// All art is plain SVG markup; see dev/ART-GUIDE.md for the boxes and style rules.
// Friendly ninjas only: headbands, scrolls and kites, no weapons.

const O = '#2B2740'; // the one outline colour
const J = 'stroke-linejoin="round" stroke-linecap="round"';
const st = (w = 3) => `stroke="${O}" stroke-width="${w}" ${J}`;

const GLASS = '#CFEAF7';
const TYRE = '#25222F';
const STEEL = '#E3E7EE';
const TAIL = '#FF5A5F';
const PAPER = '#FFF4DC';
const WOOD = '#9A6A45';
const BLUSH = '#FF7B7B';
const BAND = '#3A3560'; // the dark headband most clans wear
const KITE = '#6B4EE6';

// main/light/dark: the suit and the kart. band: headband and belt. em: the clan sign on a white disc.
// chest: the clan sign on the suit.
const C = {
  fire: { main: '#E5383B', light: '#F47C78', dark: '#B3212E', band: BAND, em: '#E5383B', chest: '#FFFFFF', skin: '#F7CDA6' },
  water: { main: '#2B8AF0', light: '#74B6F8', dark: '#1A64C2', band: BAND, em: '#2B8AF0', chest: '#FFFFFF', skin: '#D39A68' },
  leaf: { main: '#35B454', light: '#77D48A', dark: '#1F8539', band: BAND, em: '#35B454', chest: '#FFFFFF', skin: '#F2C196' },
  bolt: { main: '#FFC928', light: '#FFE07A', dark: '#E29B00', band: BAND, em: '#F5A300', chest: BAND, skin: '#B8794C' },
  snow: { main: '#FFFFFF', light: '#DCEBF7', dark: '#C3D5E6', band: '#4FB3E8', em: '#4FB3E8', chest: '#4FB3E8', skin: '#F7CDA6' },
  shadow: { main: '#474A63', light: '#665E9E', dark: '#33354A', band: '#9B7BF5', em: '#7C5CE0', chest: '#C9B6FF', skin: '#E0A874' },
};

// ---------- small shared shapes ----------

const dots = (pts, r, fill, extra = '') =>
  `<path d="${pts.map(([x, y]) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`).join('')}" fill="${fill}"${extra}/>`;

// Two friendly eyes with a glint, and a blush under each.
const eyes = (x1, x2, y, r) =>
  dots([[x1, y], [x2, y]], r, O) + dots([[x1 - r * 0.32, y - r * 0.36], [x2 - r * 0.32, y - r * 0.36]], r * 0.34, '#fff');
const blush = (x1, x2, y, r) => dots([[x1, y], [x2, y]], r, BLUSH, ' opacity=".5"');

// Clan signs, drawn about 28 high around 0,0. c: the sign's colour, c2: its inner detail.
const SIGN = {
  fire: (c) => `<path d="M1 -15C2 -9 10 -6 10 3A10 10 0 0 1 -10 3C-10 -1 -8 -4 -6 -8C-5 -5 -4 -4 -2 -4C-3 -8 -1 -12 1 -15Z" fill="${c}"/>` +
    `<path d="M0 11A4.500 4.500 0 0 1 -4.500 6.500C-4.500 4 -2 3 0 -1C2 3 4.500 4 4.500 6.500A4.500 4.500 0 0 1 0 11Z" fill="#FFD23F"/>`,
  water: (c, c2) => `<path d="M0 -15C4 -8 11 -2 11 4A11 11 0 0 1 -11 4C-11 -2 -4 -8 0 -15Z" fill="${c}"/>` +
    `<path d="M-6 4.500a6 6 0 0 0 4.500 5.500" fill="none" stroke="${c2}" stroke-width="2.800" stroke-linecap="round"/>`,
  leaf: (c, c2) => `<path d="M0 -15C11 -9 12 4 0 15C-12 4 -11 -9 0 -15Z" fill="${c}"/>` +
    `<path d="M0 -8V11M0 -2L4.500 -6M0 4L-4.500 0" fill="none" stroke="${c2}" stroke-width="2.200" stroke-linecap="round"/>`,
  bolt: (c) => `<path d="M4 -15L-9 2H-1L-5 15L9 -3H1Z" fill="${c}" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`,
  snow: (c) => `<path d="M0 -13V13M-11.300 -6.500L11.300 6.500M-11.300 6.500L11.300 -6.500" fill="none" stroke="${c}" stroke-width="3.800" stroke-linecap="round"/>` +
    `<circle r="3.400" fill="${c}"/>`,
  shadow: (c) => `<path d="M3 -13A13 13 0 1 0 13 4A10.500 10.500 0 0 1 3 -13Z" fill="${c}"/><circle cx="8.500" cy="-7.500" r="2.400" fill="${c}"/>`,
};
const sign = (id, x, y, s, c, c2 = '#fff') => `<g transform="translate(${x} ${y}) scale(${s})">${SIGN[id](c, c2)}</g>`;
// The sign on a white disc: the badge every kart carries on its roof.
const badge = (id, x, y, r, w = 3) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" ${st(w)}/>${sign(id, x, y, r / 19, C[id].em)}`;

// ---------- figures (front view, 60×80) ----------

const ninja = (id) => {
  const k = C[id];
  return `<path d="M42 18L55 12L56.500 18.500L44 22ZM43 20.500L57 23L55 29.500L43.500 24.500Z" fill="${k.band}" ${st(2.5)}/>
<path d="M19 59h9.500v13a2 2 0 0 1-2 2H21a2 2 0 0 1-2-2zM31.500 59H41v13a2 2 0 0 1-2 2h-5.500a2 2 0 0 1-2-2z" fill="${k.main}" ${st(3)}/>
<path d="M14.500 77q0-6 6-6h6q3 0 3 3v3zM45.500 77q0-6-6-6h-6q-3 0-3 3v3z" fill="${O}"/>
<rect x="9.500" y="42" width="10" height="20" rx="5" fill="${k.main}" ${st(3)} transform="rotate(9 14.500 44)"/>
<rect x="40.500" y="42" width="10" height="20" rx="5" fill="${k.main}" ${st(3)} transform="rotate(-9 45.500 44)"/>
<circle cx="11" cy="62.500" r="4" fill="${k.skin}" ${st(2)}/><circle cx="49" cy="62.500" r="4" fill="${k.skin}" ${st(2)}/>
<rect x="16" y="40" width="28" height="25" rx="9" fill="${k.main}" ${st(3)}/>
${sign(id, 30, 48.500, 0.4, k.chest, k.main)}
<path d="M17.500 58.500h25" fill="none" stroke="${k.band}" stroke-width="4.500"/><rect x="26.500" y="55.500" width="7" height="6" rx="1.500" fill="${k.band}" ${st(1.5)}/>
<circle cx="30" cy="25" r="15" fill="${k.main}" ${st(3)}/>
<rect x="18" y="22.500" width="24" height="12" rx="6" fill="${k.skin}" ${st(2.5)}/>
${eyes(24.8, 35.2, 28.3, 2.4)}${blush(21.3, 38.7, 31.8, 1.9)}
<path d="M15.410 21.500A15 15 0 0 1 17.010 17.500Q30 14 42.990 17.500A15 15 0 0 1 44.590 21.500Q30 18 15.410 21.500Z" fill="${k.band}" ${st(2.5)}/>
<rect x="25.500" y="14.600" width="9" height="6" rx="1.800" fill="${STEEL}" ${st(2)}/>`;
};

// ---------- vehicle helpers (top view, front at the top) ----------

const SEDAN = 'M50 10C70 10 85 14 86.5 34L88 172C88 186 76 190 50 190C24 190 12 186 12 172L13.5 34C15 14 30 10 50 10Z';
const CAB = 'M32 10H68C78 10 84 17 84 28V94H16V28C16 17 22 10 32 10Z';

const wheels = (ys, h = 30) =>
  ys.map((y) => `<rect x="4.500" y="${y}" width="13" height="${h}" rx="5" fill="${TYRE}"/><rect x="82.500" y="${y}" width="13" height="${h}" rx="5" fill="${TYRE}"/>`).join('');
const mirrors = (y, fill, x = 10.5) =>
  `<ellipse cx="${x}" cy="${y}" rx="5" ry="4" fill="${fill}" ${st(3)}/><ellipse cx="${100 - x}" cy="${y}" rx="5" ry="4" fill="${fill}" ${st(3)}/>`;
// Body: fill, then decorations, then the outline on top so decorations end cleanly at the edge.
const shell = (d, fill, inner = '') => `<path d="${d}" fill="${fill}"/>${inner}<path d="${d}" fill="none" ${st(5)}/>`;
const shellRect = (x, y, w, h, rx, fill, inner = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>${inner}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" ${st(5)}/>`;
const tails = (y, x = 19, w = 12) =>
  `<rect x="${x}" y="${y}" width="${w}" height="8" rx="3" fill="${TAIL}" ${st(3)}/><rect x="${100 - x - w}" y="${y}" width="${w}" height="8" rx="3" fill="${TAIL}" ${st(3)}/>`;
const glass = (d, shine = '') =>
  `<path d="${d}" fill="${GLASS}" ${st(3)}/>${shine ? `<path d="${shine}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` : ''}`;

// The masked face on the bonnet: headband with its metal plate, and the eyes looking out of the hood.
const mask = (k, bandD, x, y, w, h, ex, er) =>
  `<path d="${bandD}" fill="${k.band}" ${st(3)}/>` +
  `<rect x="41" y="${y - 18}" width="18" height="15" rx="3.500" fill="${STEEL}" ${st(3)}/>` +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${k.skin}" ${st(3)}/>` +
  eyes(50 - ex, 50 + ex, y + h / 2, er) + blush(x + 7.5, x + w - 7.5, y + h / 2 + 3.5, 3.2);

// The headband's knot and loose ends, lying on the boot.
const knot = (k, y) =>
  `<path d="M47 ${y}L37 ${y + 25}L45 ${y + 28.5}L52 ${y + 4}ZM53 ${y}L63 ${y + 25}L55 ${y + 28.5}L48 ${y + 4}Z" fill="${k.band}" ${st(3)}/>` +
  `<circle cx="50" cy="${y}" r="6" fill="${k.band}" ${st(3)}/>`;

// Short one: a kart with the clan badge on its roof and the headband tied at the back.
const kart = (id) => {
  const k = C[id];
  return wheels([34, 138]) + mirrors(67, k.main) +
    shell(SEDAN, k.main,
      mask(k, 'M13.900 31.500L15.900 25L18.600 20.500H81.400L84.100 25L86.100 31.500Z', 21, 36, 58, 19, 13, 4) +
      `<rect x="25" y="92" width="50" height="56" rx="9" fill="${k.light}"/>` + tails(176)) +
    glass('M21 69Q50 57 79 69L74 87Q50 81 26 87Z', 'M31 71Q40 66 49 65') +
    badge(id, 50, 120, 19) + knot(k, 157);
};

// Long one: the clan's wagon, carrying the secret scroll.
const wagon = (id) => {
  const k = C[id];
  return wheels([38, 196, 238]) + mirrors(47, k.main, 13) +
    shell(CAB, k.main, mask(k, 'M16.300 31V26.500L18.500 20.500H81.500L83.700 26.500V31Z', 23, 35.500, 54, 18, 12, 3.8)) +
    glass('M22 63Q50 53 78 63L75 80Q50 74 25 80Z', 'M31 65Q40 60 49 59') +
    shellRect(10, 88, 80, 202, 10, k.main,
      `<rect x="21" y="99" width="58" height="172" rx="9" fill="${k.light}"/>` + tails(277, 17, 13)) +
    `<rect x="44.500" y="104" width="11" height="162" rx="4" fill="${WOOD}" ${st(3)}/>` +
    `<rect x="32" y="116" width="36" height="138" rx="9" fill="${PAPER}" ${st(3)}/>` +
    `<path d="M32 135H68M32 235H68" fill="none" stroke="${O}" stroke-width="10"/><path d="M33.500 135H66.500M33.500 235H66.500" fill="none" stroke="${k.band === BAND ? k.dark : k.band}" stroke-width="5"/>` +
    badge(id, 50, 185, 20);
};

// ---------- lift: a ninja kite from above ----------

const lift = `<circle cx="60" cy="54" r="52" fill="#fff" opacity=".3"/>
<path d="M60 98Q51 105 60 111Q68 115 61 119" fill="none" ${st(3)}/>
<path d="M56.500 101L47 99L49 108ZM62 110L72 108.500L69 117.500Z" fill="${C.fire.main}" ${st(2.5)}/>
<path d="M60 6L104 50L60 100L16 50Z" fill="${KITE}"/>
<path d="M28.500 62.500H91.500L60 100Z" fill="#4A32B8"/>
<path d="M41 25H79L88 34H32Z" fill="${C.fire.main}" ${st(3)}/>
<path d="M60 6L104 50L60 100L16 50Z" fill="none" ${st(4.5)}/>
<rect x="52" y="22" width="16" height="14" rx="3.500" fill="${STEEL}" ${st(3)}/>
<rect x="33" y="40" width="54" height="19" rx="9.500" fill="#F7CDA6" ${st(3)}/>
${eyes(48, 72, 49.5, 4)}${blush(40.5, 79.5, 53, 3)}`;

// ---------- icon: a ninja's head ----------

const icon = `<path d="M76 37L94 22L98 33L80 44ZM78 41L98 41L96 53L79 49Z" fill="${C.fire.main}" ${st(4)}/>
<circle cx="48" cy="54" r="34" fill="${C.shadow.main}" ${st(5)}/>
<rect x="21" y="47" width="54" height="26" rx="13" fill="#F7CDA6" ${st(4)}/>
${eyes(37, 59, 60, 5)}${blush(28.5, 67.5, 66, 4)}
<path d="M15.800 43A34 34 0 0 1 25 29Q48 21 71 29A34 34 0 0 1 80.200 43Q48 32 15.800 43Z" fill="${C.fire.main}" ${st(4)}/>
<rect x="38" y="24.500" width="20" height="14" rx="4" fill="${STEEL}" ${st(3.5)}/>`;

// ---------- floor: small things on the lot, drawn for a cell of 100 around 0,0 ----------

const petal5 = (r, d, fill) =>
  [0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="${-d}" rx="${r * 0.78}" ry="${r}" transform="rotate(${a})" fill="${fill}"/>`).join('');
const floor = [
  `<g opacity=".85">${petal5(8.5, 9.5, '#FFB3D1')}<circle r="4.500" fill="#FFF3C4"/></g>`, // cherry blossom
  '<g fill="#FFB3D1" opacity=".8"><ellipse cx="-14" cy="-8" rx="8" ry="4.500" transform="rotate(-30 -14 -8)"/><ellipse cx="10" cy="-14" rx="7" ry="4" transform="rotate(40 10 -14)"/><ellipse cx="6" cy="12" rx="8" ry="4.500" transform="rotate(15 6 12)"/><ellipse cx="-12" cy="14" rx="6" ry="3.500" transform="rotate(-60 -12 14)"/></g>', // loose petals
  '<g fill="none" stroke="#fff" stroke-width="3" opacity=".3"><circle r="8"/><circle r="16"/><circle r="24"/></g>', // rings raked in the sand
  '<path d="M-22 4C-24 -10 -10 -20 4 -18C18 -17 26 -6 22 6C18 17 4 21 -8 18C-16 16 -21 11 -22 4Z" fill="#fff" opacity=".2"/><path d="M-14 -4C-10 -10 -2 -12 4 -11" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".35"/>', // stepping stone
  '<g fill="#6FBF73" opacity=".75"><path d="M-20 10C-14 -2 -2 -6 8 -4C2 6 -8 12 -20 10Z"/><path d="M-2 14C0 2 10 -8 22 -10C20 2 12 12 -2 14Z"/><path d="M-12 -8C-8 -16 0 -20 8 -18C4 -10 -4 -6 -12 -8Z"/></g>', // bamboo leaves
  '<path d="M-26-6c4-14 22-16 32-8 12-4 22 6 16 16-4 10-20 12-30 8-12 4-22-4-18-16z" fill="#cfe6ff" opacity=".4"/><path d="M-12-4c4-4 10-5 15-3" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>', // puddle
];

// ---------- hero: the dojo garden at dusk, side view ----------

const sideWheel = (x, r = 10) => `<circle cx="${x}" cy="${-r}" r="${r}" fill="${TYRE}" ${st(2.5)}/><circle cx="${x}" cy="${-r}" r="${r * 0.42}" fill="${STEEL}"/>`;

// A kart from the side, driving to the right, with the clan's banner on the back.
const heroKart = (id) => {
  const k = C[id];
  return `<path d="M13 -30V-82" fill="none" ${st(3)}/>
<path d="M14.500 -81H34V-50L24.250 -56L14.500 -50Z" fill="#fff" ${st(2.5)}/>${sign(id, 24.25, -67.5, 0.55, k.em)}
<path d="M4 -8V-25Q4 -31 12 -32L26 -34Q35 -52 49 -52H70Q80 -52 88 -38L103 -34Q109 -32 109 -24V-8Z" fill="${k.main}" ${st(3)}/>
<path d="M5.500 -18H107.500V-12H5.500Z" fill="${k.dark}"/>
<path d="M33 -37Q39 -47 49 -47H57V-37ZM62 -47H69Q76 -47 82 -37H62Z" fill="${GLASS}" ${st(2.5)}/>
<rect x="83" y="-32" width="20" height="11" rx="5.500" fill="${k.skin}" ${st(2)}/>
<circle cx="96.500" cy="-26.500" r="2.300" fill="${O}"/><circle cx="90" cy="-24.500" r="1.800" fill="${BLUSH}" opacity=".5"/>
${badge(id, 57, -25, 8.5, 2.5)}
${sideWheel(27)}${sideWheel(88)}`;
};

const heroNinja = (id, cx, feet = 234, s = 0.7) =>
  `<g transform="translate(${(cx - 30 * s).toFixed(1)} ${(feet - 76 * s).toFixed(1)}) scale(${s})">${ninja(id)}</g>`;

// One floor of the pagoda: a roof with turned-up corners over a wall.
const tier = (cx, y, half, wallW, wallH) =>
  `<rect x="${cx - wallW / 2}" y="${y}" width="${wallW}" height="${wallH}" fill="#E9E3FA"/>` +
  `<path d="M${cx - half} ${y + 1}q9 -2 12 -11h${2 * half - 24}q3 9 12 11z" fill="#7566C4"/>`;

const hero = `<circle cx="322" cy="52" r="38" fill="#FFF1C4"/>
<path d="M16 46a9 9 0 0 1 11-11a12 12 0 0 1 23 2a8 8 0 0 1 3 15H20a7 7 0 0 1-4-6zM246 74a7 7 0 0 1 9-8a10 10 0 0 1 19 1a7 7 0 0 1 2 13H250a6 6 0 0 1-4-6z" fill="#fff" opacity=".9"/>
<path d="M118 164L196 62Q206 52 216 62L294 164Z" fill="#B4ACE2"/>
<path d="M180.700 82L196 62Q206 52 216 62L231.300 82L223 77L214.500 87L206 77L197.500 87L189 77Z" fill="#fff"/>
<path d="M4 164V146Q50 124 104 146Q160 126 214 148Q276 124 330 146Q366 134 396 144V164Z" fill="#9C92D4"/>
<path d="M86 78V58" fill="none" stroke="#7566C4" stroke-width="3" stroke-linecap="round"/>
${tier(86, 86, 25, 26, 18)}${tier(86, 112, 31, 34, 20)}${tier(86, 138, 37, 42, 26)}
<rect x="80" y="150" width="12" height="14" rx="2" fill="#7566C4"/>
<path d="M330 164V116H337V164ZM357 164V116H364V164Z" fill="#EE5A3C"/>
<path d="M318 105Q347 111 376 105L373.500 114Q347 119 320.500 114Z" fill="#EE5A3C"/><rect x="324" y="122" width="46" height="6" rx="1.500" fill="#EE5A3C"/>
<path d="M254 166V140" fill="none" stroke="#8A5A3C" stroke-width="6" stroke-linecap="round"/>
<circle cx="243" cy="128" r="15" fill="#FFB3D1"/><circle cx="262" cy="119" r="17" fill="#FFC4DC"/><circle cx="272" cy="134" r="13" fill="#FFB3D1"/><circle cx="252" cy="139" r="11" fill="#FFC4DC"/>
${dots([[250, 122], [266, 128], [258, 112], [240, 132]], 2.2, '#fff')}
<rect x="4" y="158" width="392" height="80" rx="12" fill="#C7DAB5"/>
<rect x="4" y="166" width="392" height="46" fill="#8A869B"/>
<path d="M4 166H396M4 212H396" fill="none" stroke="#B9B4CC" stroke-width="2.500"/>
<path d="M14 206H388" fill="none" stroke="#EDEAF5" stroke-width="3" stroke-dasharray="16 13"/>
<g fill="#FFB3D1"><ellipse cx="150" cy="100" rx="4" ry="2.300" transform="rotate(-30 150 100)"/><ellipse cx="226" cy="150" rx="4" ry="2.300" transform="rotate(25 226 150)"/><ellipse cx="290" cy="108" rx="4" ry="2.300" transform="rotate(50 290 108)"/><ellipse cx="136" cy="222" rx="4" ry="2.300" transform="rotate(20 136 222)"/><ellipse cx="268" cy="226" rx="4" ry="2.300" transform="rotate(-35 268 226)"/><ellipse cx="24" cy="226" rx="4" ry="2.300" transform="rotate(40 24 226)"/></g>
<g transform="rotate(-10 322 52)">${heroNinja('shadow', 322, 74, 0.56)}</g>
<g transform="translate(20 200)">${heroKart('fire')}</g>
<g transform="translate(272 200)">${heroKart('water')}</g>
${heroNinja('leaf', 158)}${heroNinja('bolt', 200)}${heroNinja('snow', 242)}`;

const TYPES = [
  ['fire', 'Vuur', 'Tűz'],
  ['water', 'Water', 'Víz'],
  ['leaf', 'Blad', 'Levél'],
  ['bolt', 'Bliksem', 'Villám'],
  ['snow', 'Sneeuw', 'Hó'],
  ['shadow', 'Schaduw', 'Árnyék'],
];

export default {
  id: 'ninja',
  name: { nl: "Ninja's", hu: 'Nindzsák' },
  palette: {
    bg: '#D5D0F2',
    bg2: '#FBE4EA',
    ground: '#BCD3AB',
    road: '#8A869B',
    roadLine: '#EDEAF5',
    lot: '#A5A1B7',
    lotLine: '#C6C3D4',
    walk: '#EBDCC3',
    walkLine: '#D6C4A6',
    slot: '#B8B4C8',
    slotLine: '#F5F3FA',
    ui: '#6B4EE6',
    uiDark: '#4A32B8',
    uiText: '#FFFFFF',
    panel: '#FBF8FF',
    text: '#2B2740',
    outline: O,
  },
  types: TYPES.map(([id, nl, hu]) => ({ id, name: { nl, hu }, color: C[id].main, car: kart(id), truck: wagon(id), person: ninja(id) })),
  lift,
  icon,
  floor,
  hero,
};
