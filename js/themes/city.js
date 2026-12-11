// Theme "city services": police, fire brigade, ambulance, road works, bin lorry, tow service.
// All art is plain SVG markup; see dev/ART-GUIDE.md for the boxes and style rules.

const O = '#27303F'; // the one outline colour
const J = 'stroke-linejoin="round" stroke-linecap="round"';
const st = (w = 3) => `stroke="${O}" stroke-width="${w}" ${J}`;

const GLASS = '#BDE4F7';
const TYRE = '#262A33';
const LAMP = '#FFF3B8';
const TAIL = '#FF5A5F';
const STEEL = '#E1E6EC';
const STEEL2 = '#98A2AF';
const DECK = '#586070';
const AMBER = '#FFC533';
const SBLUE = '#35B4FF'; // siren blue
const SRED = '#FF4747'; // siren red
const CROSS = '#E8323C';
const TRIM = '#86CDF2'; // light-blue trim of the white type
const PALEY = '#FFE27A'; // reflective stripes
const SAND = '#EBD2A0';

const C = {
  police: { main: '#2167DB', light: '#5591F2', dark: '#173F8F' },
  fire: { main: '#D31F2D', light: '#EE5460', dark: '#9E1320' },
  medic: { main: '#FFFFFF', light: '#FFFFFF', dark: '#DDE6EE' },
  roadwork: { main: '#FF8A00', light: '#FFB04A', dark: '#D96B00' },
  garbage: { main: '#2DAA4B', light: '#5ECB79', dark: '#1D7C33' },
  tow: { main: '#A44DDA', light: '#CA96F2', dark: '#7534B0' },
};

// ---------- vehicle helpers (top view, front at the top) ----------

const SEDAN = 'M50 10C70 10 85 14 86.5 34L88 172C88 186 76 190 50 190C24 190 12 186 12 172L13.5 34C15 14 30 10 50 10Z';
const BOX2 = 'M28 10H72C82 10 88 17 88 28V174C88 184 82 190 72 190H28C18 190 12 184 12 174V28C12 17 18 10 28 10Z';
const VAN3 = 'M30 10H70C82 10 88 18 88 30V276C88 285 83 290 74 290H26C17 290 12 285 12 276V30C12 18 18 10 30 10Z';
const BOX3 = 'M26 10H74C83 10 88 15 88 24V278C88 286 83 290 76 290H24C17 290 12 286 12 278V24C12 15 17 10 26 10Z';
const CAB = 'M32 10H68C78 10 84 17 84 28V94H16V28C16 17 22 10 32 10Z';

const wheels = (ys, h = 30) =>
  ys.map((y) => `<rect x="4.5" y="${y}" width="13" height="${h}" rx="5" fill="${TYRE}"/><rect x="82.5" y="${y}" width="13" height="${h}" rx="5" fill="${TYRE}"/>`).join('');

const mirrors = (y, fill, x = 10.5) =>
  `<ellipse cx="${x}" cy="${y}" rx="5" ry="4" fill="${fill}" ${st(3)}/><ellipse cx="${100 - x}" cy="${y}" rx="5" ry="4" fill="${fill}" ${st(3)}/>`;

// Body: fill, then decorations, then the outline on top so decorations end cleanly at the edge.
const shell = (d, fill, inner = '') => `<path d="${d}" fill="${fill}"/>${inner}<path d="${d}" fill="none" ${st(5)}/>`;
const shellRect = (x, y, w, h, rx, fill, inner = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>${inner}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" ${st(5)}/>`;

const heads = (y, x = 28, rx = 9, ry = 5.5) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${LAMP}" ${st(3)}/><ellipse cx="${100 - x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${LAMP}" ${st(3)}/>`;
const tails = (y, x = 19, w = 16) =>
  `<rect x="${x}" y="${y}" width="${w}" height="8" rx="3" fill="${TAIL}" ${st(3)}/><rect x="${100 - x - w}" y="${y}" width="${w}" height="8" rx="3" fill="${TAIL}" ${st(3)}/>`;
const band = (y, h, fill) => `<rect x="12" y="${y}" width="76" height="${h}" fill="${fill}"/>`;

const glass = (d, shine = '') =>
  `<path d="${d}" fill="${GLASS}" ${st(3)}/>${shine ? `<path d="${shine}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` : ''}`;

// Light bar across the roof: two lamps on a base.
const bar = (y, left, right, base = '#EEF2F7', x = 20) => {
  const w = 100 - 2 * x;
  const lw = w / 2 - 6;
  return `<rect x="${x}" y="${y}" width="${w}" height="16" rx="7" fill="${base}" ${st(3)}/>` +
    `<rect x="${x + 4}" y="${y + 3.5}" width="${lw}" height="9" rx="3.5" fill="${left}"/>` +
    `<rect x="${50 + 2}" y="${y + 3.5}" width="${lw}" height="9" rx="3.5" fill="${right}"/>`;
};

// Round beacon with a little shine.
const beacon = (cx, cy, fill, r = 6.5) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${st(3)}/><circle cx="${cx - r * 0.3}" cy="${cy - r * 0.3}" r="${r * 0.28}" fill="#fff"/>`;

// Amber beacon on a dark base (work vehicles).
const workLight = (cy) =>
  `<rect x="33" y="${cy - 9}" width="34" height="18" rx="8" fill="#4A5160" ${st(3)}/><circle cx="50" cy="${cy}" r="6.5" fill="${AMBER}"/><circle cx="48" cy="${cy - 2}" r="2" fill="#fff"/>`;

const cross = (cx, cy, len, arm, fill = CROSS) => {
  const a = arm / 2, l = len / 2, s = l - a;
  return `<path d="M${cx - a} ${cy - l}h${arm}v${s}h${s}v${arm}h${-s}v${s}h${-arm}v${-s}h${-s}v${-arm}h${s}z" fill="${fill}" stroke="${fill}" stroke-width="3" stroke-linejoin="round"/>`;
};

// Silver ladder lying on a roof: rails at x1/x2 from y1 to y2, rungs every `step`.
const ladder = (x1, x2, y1, y2, step) => {
  let d = `M${x1} ${y1}V${y2}M${x2} ${y1}V${y2}`;
  for (let y = y1 + step * 0.6; y < y2 - 3; y += step) d += `M${x1} ${y}H${x2}`;
  return `<path d="${d}" fill="none" stroke="${O}" stroke-width="10" ${J}/><path d="${d}" fill="none" stroke="${STEEL}" stroke-width="4.5" ${J}/>`;
};

const dots = (pts, r, fill) =>
  `<path d="${pts.map(([x, y]) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`).join('')}" fill="${fill}"/>`;

const cone = (x, y) =>
  `<rect x="${x - 9.5}" y="${y - 9.5}" width="19" height="19" rx="4" fill="${C.roadwork.main}" ${st(2.5)}/><circle cx="${x}" cy="${y}" r="6" fill="#fff"/><circle cx="${x}" cy="${y}" r="3" fill="${C.roadwork.main}"/>`;

// ---------- figure helper (front view, 60×80) ----------

const person = ({ suit, legs = suit, skin, back = '', held = '', front = '', hair = '', hat = '' }) => `${back}
<path d="M19 59h9.5v13a2 2 0 0 1-2 2H21a2 2 0 0 1-2-2zM31.5 59H41v13a2 2 0 0 1-2 2h-5.5a2 2 0 0 1-2-2z" fill="${legs}" ${st(3)}/>
<path d="M14.5 77q0-6 6-6h6q3 0 3 3v3zM45.5 77q0-6-6-6h-6q-3 0-3 3v3z" fill="${O}"/>
<rect x="9.500" y="42" width="10" height="20" rx="5" fill="${suit}" ${st(3)} transform="rotate(9 14.500 44)"/>
<rect x="40.500" y="42" width="10" height="20" rx="5" fill="${suit}" ${st(3)} transform="rotate(-9 45.500 44)"/>
${held}<circle cx="11" cy="62.500" r="4" fill="${skin}" ${st(2)}/><circle cx="49" cy="62.500" r="4" fill="${skin}" ${st(2)}/>
<rect x="16" y="40" width="28" height="25" rx="9" fill="${suit}" ${st(3)}/>${front}
<circle cx="30" cy="25" r="15" fill="${skin}" ${st(3)}/>${hair}
<path d="M22.500 27.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM33.500 27.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0z" fill="${O}"/>
<path d="M25.500 32.500q4.500 4 9 0" fill="none" ${st(2)}/>
<path d="M17.900 32a2.600 2.600 0 1 0 5.200 0a2.600 2.600 0 1 0-5.200 0zM36.900 32a2.600 2.600 0 1 0 5.200 0a2.600 2.600 0 1 0-5.200 0z" fill="#FF7B7B" opacity=".5"/>
${hat}`;

const stripeLegs = (fill) => `<path d="M20.500 67.500h6.500M33 67.500h6.500" fill="none" stroke="${fill}" stroke-width="3.500"/>`;

const people = {
  police: person({
    suit: C.police.main,
    skin: '#F7CDA6',
    front: `<path d="M18 58.500h24" fill="none" stroke="${C.police.dark}" stroke-width="4"/><rect x="27" y="56" width="6" height="5" rx="1" fill="${AMBER}"/>
<path d="M37 44.500l3.500 1.500v3q0 3-3.500 4.500q-3.500-1.500-3.500-4.500v-3z" fill="${AMBER}" ${st(1.5)}/>`,
    hat: `<path d="M14 17.500C10 9 19 4.500 30 4.500S50 9 46 17.500Z" fill="${C.police.main}" ${st(3)}/>
<path d="M14 17.500h32v3q-16 5-32 0z" fill="${C.police.dark}" ${st(3)}/>
<circle cx="30" cy="11.500" r="3.200" fill="${AMBER}" ${st(1.5)}/>`,
  }),
  fire: person({
    suit: C.fire.main,
    skin: '#D39A68',
    front: `<path d="M17.500 56.500h25" fill="none" stroke="${PALEY}" stroke-width="4"/><path d="M30 42v12" fill="none" ${st(2)}/>${stripeLegs(PALEY)}`,
    hat: `<path d="M12.500 21C11 0 49 0 47.500 21Z" fill="${C.fire.main}" ${st(3)}/>
<rect x="9.500" y="18.500" width="41" height="5.500" rx="2.750" fill="${C.fire.light}" ${st(3)}/>
<path d="M30 7.500l5 2v4q0 3.500-5 5.500q-5-2-5-5.500v-4z" fill="${PALEY}" ${st(2)}/>`,
  }),
  medic: person({
    suit: '#FFFFFF',
    skin: '#F7CDA6',
    back: `<circle cx="15" cy="31" r="6.500" fill="#8A5A3C" ${st(3)}/><circle cx="45" cy="31" r="6.500" fill="#8A5A3C" ${st(3)}/>`,
    front: `<path d="M24 41.500l6 6l6-6" fill="${TRIM}" ${st(2)}/>${cross(30, 55.500, 12, 4.500)}`,
    hair: `<path d="M16.500 20Q30 8 43.500 20Q37 21.500 30 17Q23 21.500 16.500 20Z" fill="#8A5A3C"/>`,
    hat: `<path d="M16.500 16.500L19 6Q30 2.500 41 6L43.500 16.500Q30 12.500 16.500 16.500Z" fill="#fff" ${st(3)}/>${cross(30, 9.500, 7.500, 2.800)}`,
  }),
  roadwork: person({
    suit: C.roadwork.main,
    skin: '#B8794C',
    front: `<path d="M23 42v14M37 42v14" fill="none" stroke="#FFF6D8" stroke-width="3.500"/><path d="M17.500 57.500h25" fill="none" stroke="#FFF6D8" stroke-width="4"/>${stripeLegs('#FFF6D8')}`,
    hat: `<path d="M14.500 19.500C13.500 0 46.500 0 45.500 19.500Z" fill="${C.roadwork.main}" ${st(3)}/>
<rect x="26.500" y="4.500" width="7" height="13" rx="3.500" fill="${C.roadwork.light}" ${st(2)}/>
<rect x="10.500" y="17.500" width="39" height="5.500" rx="2.750" fill="${C.roadwork.main}" ${st(3)}/>`,
  }),
  garbage: person({
    suit: C.garbage.main,
    skin: '#F2C196',
    front: `<rect x="23.500" y="46.500" width="13" height="10" rx="3" fill="${C.garbage.light}" ${st(2)}/><path d="M23.500 50.500h13" fill="none" ${st(2)}/>${stripeLegs(PALEY)}`,
    hat: `<path d="M15 19.500C14 1 46 1 45 19.500Z" fill="${C.garbage.main}" ${st(3)}/>
<path d="M17 18.500h27q8 0 9 3.500q-1 3.500-10 3.500H22q-5 0-5-3.500z" fill="${C.garbage.dark}" ${st(3)}/>
<circle cx="30" cy="6" r="2.200" fill="${C.garbage.dark}"/>`,
  }),
  tow: person({
    suit: C.tow.main,
    skin: '#E0A874',
    held: `<path d="M49.500 62L52 44" fill="none" stroke="${O}" stroke-width="7.500" stroke-linecap="round"/><circle cx="52.500" cy="39.500" r="5.500" fill="${STEEL}" ${st(2.5)}/><path d="M49.500 62L52 44" fill="none" stroke="${STEEL}" stroke-width="3" stroke-linecap="round"/><path d="M50.700 33l4 .600l-.900 6l-4-.600z" fill="${O}"/>`,
    front: `<rect x="23.500" y="46.500" width="13" height="10" rx="3" fill="${C.tow.light}" ${st(2)}/><path d="M23.500 50.500h13" fill="none" ${st(2)}/>`,
    hat: `<path d="M15 19.500C14 1 46 1 45 19.500Z" fill="${C.tow.main}" ${st(3)}/>
<path d="M43 18.500H16q-8 0-9 3.500q1 3.500 10 3.500h21q5 0 5-3.500z" fill="${C.tow.dark}" ${st(3)}/>
<circle cx="30" cy="6" r="2.200" fill="${C.tow.dark}"/>`,
  }),
};

// ---------- vehicles ----------

const W2 = 'M21 68Q50 55 79 68L74 88Q50 81 26 88Z'; // sedan windscreen
const R2 = 'M27 150Q50 156 73 150L77 164Q50 171 23 164Z'; // sedan rear window

const vehicles = {
  police: {
    car: wheels([34, 138]) + mirrors(66, C.police.main) +
      shell(SEDAN, C.police.main, band(37, 10, '#fff') + band(171, 8, '#fff') +
        `<rect x="25" y="90" width="50" height="58" rx="9" fill="${C.police.light}"/>` + heads(18) + tails(181)) +
      glass(W2, 'M31 70Q40 65 49 64') + glass(R2) + bar(97, SRED, SBLUE),
    truck: wheels([38, 226], 34) + mirrors(48, C.police.main) +
      shell(VAN3, C.police.main, band(26, 8, '#fff') +
        `<rect x="23" y="72" width="54" height="204" rx="9" fill="${C.police.light}"/>` +
        band(150, 26, '#fff') +
        `<path d="M12 150h12.670v13H12zM37.330 150H50v13H37.330zM62.670 150h12.670v13H62.670zM24.670 163h12.670v13H24.670zM50 163h12.670v13H50zM75.330 163H88v13H75.330z" fill="${C.police.main}"/>` +
        `<path d="M12 150H88M12 176H88" fill="none" ${st(3)}/>` +
        band(268, 8, '#fff') + heads(17) + tails(280)) +
      glass('M19 44Q50 33 81 44L77 66Q50 60 23 66Z', 'M29 46Q39 41 49 40') + bar(78, SRED, SBLUE) +
      `<rect x="34" y="198" width="32" height="44" rx="8" fill="${C.police.main}" ${st(3)}/>` + beacon(50, 220, SBLUE, 7),
  },
  fire: {
    car: wheels([34, 138]) + mirrors(62, C.fire.main) +
      shell(BOX2, C.fire.main, band(38, 8, PALEY) + band(171, 7, PALEY) + heads(17) + tails(181)) +
      glass('M20 64Q50 53 80 64L75 84Q50 78 25 84Z', 'M30 66Q40 61 49 60') +
      glass('M26 153Q50 158 74 153L77 165Q50 170 23 165Z') +
      beacon(29, 98, SBLUE) + beacon(71, 98, SBLUE) + ladder(40, 60, 96, 146, 13),
    truck: wheels([38, 194, 234]) + mirrors(28, C.fire.main) +
      shell(BOX3, C.fire.main, band(78, 8, PALEY) + band(270, 7, PALEY) + heads(16) + tails(280)) +
      `<path d="M12 90H88" fill="none" ${st(3)}/>` +
      glass('M18 28Q50 19 82 28L80 50Q50 45 20 50Z', 'M28 30Q38 26 48 25') +
      beacon(24, 64, SBLUE) + beacon(76, 64, SBLUE) +
      `<circle cx="50" cy="250" r="18" fill="${STEEL2}" ${st(3)}/>` +
      ladder(37, 63, 60, 250, 17) +
      `<circle cx="50" cy="250" r="6" fill="${C.fire.dark}" ${st(3)}/>`,
  },
  medic: {
    car: wheels([34, 138]) + mirrors(66, '#fff') +
      shell(SEDAN, '#fff', band(37, 9, TRIM) + band(171, 7, CROSS) +
        `<rect x="12" y="94" width="8" height="70" fill="${TRIM}"/><rect x="80" y="94" width="8" height="70" fill="${TRIM}"/>` +
        heads(18) + tails(181)) +
      glass(W2, 'M31 70Q40 65 49 64') + glass(R2) + bar(91, SBLUE, SBLUE, '#DDE6EE') + cross(50, 129, 34, 12),
    truck: wheels([38, 228], 32) + mirrors(46, '#fff', 13) +
      shell(CAB, '#fff', band(30, 7, TRIM) + heads(17)) +
      glass('M22 44Q50 34 78 44L75 64Q50 58 25 64Z', 'M31 46Q40 41 49 40') +
      shellRect(10, 86, 80, 204, 10, '#fff',
        `<rect x="10" y="104" width="10" height="168" fill="${TRIM}"/><rect x="80" y="104" width="10" height="168" fill="${TRIM}"/>` +
        `<rect x="10" y="276" width="80" height="7" fill="${CROSS}"/>`) +
      bar(68, SBLUE, SBLUE, '#DDE6EE', 26) + cross(50, 186, 70, 22) +
      beacon(30, 108, SBLUE, 6) + beacon(70, 108, SBLUE, 6) + beacon(30, 264, SBLUE, 6) + beacon(70, 264, SBLUE, 6),
  },
  roadwork: {
    car: wheels([32, 140]) + mirrors(58, C.roadwork.main) +
      shell(BOX2, C.roadwork.main, heads(17) + tails(182)) +
      glass('M20 54Q50 43 80 54L76 72Q50 66 24 72Z', 'M30 56Q40 51 49 50') +
      workLight(89) +
      `<rect x="19" y="108" width="62" height="72" rx="6" fill="${DECK}" ${st(3)}/>` +
      cone(36, 127) + cone(64, 127) + cone(50, 159),
    truck: wheels([38, 192, 234]) + mirrors(42, C.roadwork.main, 13) +
      shell(CAB, C.roadwork.main, heads(17)) +
      glass('M22 38Q50 28 78 38L75 58Q50 52 25 58Z', 'M31 40Q40 35 49 34') +
      shellRect(10, 86, 80, 204, 9, C.roadwork.main,
        `<rect x="10" y="276" width="80" height="14" fill="${C.roadwork.dark}"/>`) +
      `<path d="M10 140H23M10 190H23M10 240H23M77 140H90M77 190H90M77 240H90" fill="none" ${st(3)}/>` +
      `<rect x="23" y="100" width="54" height="174" rx="10" fill="${SAND}" ${st(3)}/>` +
      `<ellipse cx="41" cy="128" rx="12" ry="9" fill="#F6E6C2"/><ellipse cx="59" cy="172" rx="13" ry="10" fill="#F6E6C2"/><ellipse cx="42" cy="218" rx="12" ry="9" fill="#F6E6C2"/><ellipse cx="58" cy="252" rx="10" ry="7" fill="#F6E6C2"/>` +
      dots([[63, 124], [36, 168], [64, 214], [38, 250], [52, 196], [50, 148]], 3, '#C9A768') +
      workLight(73),
  },
  garbage: {
    car: wheels([68, 142], 28) +
      shell('M34 14H66C80 14 86 22 86 36V174C86 184 80 190 70 190H30C20 190 14 184 14 174V36C14 22 20 14 34 14Z', C.garbage.main,
        heads(19, 41, 6, 4) + tails(181, 21)) +
      glass('M24 46Q50 35 76 46L75 68Q50 62 25 68Z', 'M32 48Q41 43 49 42') +
      workLight(82) +
      `<rect x="22" y="100" width="56" height="78" rx="12" fill="${C.garbage.light}" ${st(3)}/>` +
      `<circle cx="50" cy="127" r="13" fill="${C.garbage.main}" ${st(3)}/><path d="M44 127H56M35 155H65M35 166H65" fill="none" ${st(3)}/>` +
      [20, 80].map((x) => `<circle cx="${x}" cy="25" r="14" fill="#C6CDD6" ${st(3)}/><circle cx="${x}" cy="25" r="8" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="3 3.280"/><circle cx="${x}" cy="25" r="2.500" fill="${O}"/>`).join(''),
    truck: wheels([38, 172, 210]) + mirrors(40, C.garbage.main, 13) +
      `<path d="M15 226H85V276C85 286 79 292 70 292H30C21 292 15 286 15 276Z" fill="${C.garbage.dark}" ${st(5)}/>` +
      `<rect x="24" y="250" width="52" height="34" rx="8" fill="#39414E" ${st(3)}/>` +
      `<circle cx="38" cy="270" r="7.500" fill="#B3BCC7" ${st(2.5)}/><circle cx="60" cy="271" r="8" fill="#C79A6B" ${st(2.5)}/><circle cx="49" cy="261" r="6" fill="#8FD0F0" ${st(2.5)}/>` +
      shell(CAB, C.garbage.main, heads(16)) +
      glass('M22 28Q50 19 78 28L76 50Q50 45 24 50Z', 'M31 30Q40 26 49 25') +
      shellRect(10, 86, 80, 156, 9, C.garbage.main,
        `<rect x="30" y="98" width="40" height="132" rx="9" fill="${C.garbage.light}"/>`) +
      `<path d="M12 124H88M12 164H88M12 204H88" fill="none" ${st(3)}/>` +
      workLight(68),
  },
  tow: {
    car: wheels([34, 138]) + mirrors(66, C.tow.main) +
      shell(SEDAN, C.tow.main,
        `<rect x="25" y="90" width="50" height="58" rx="9" fill="${C.tow.light}"/>` + heads(18) + tails(181)) +
      glass(W2, 'M31 70Q40 65 49 64') + glass(R2) + bar(91, AMBER, AMBER, '#4A5160') +
      `<path d="M45.500 111V120H54.500V111A11 11 0 0 1 54 131.200V144A4 4 0 0 1 46 144V131.200A11 11 0 0 1 45.500 111Z" fill="#fff" ${st(3)}/>`,
    truck: wheels([38, 214], 34) + mirrors(46, C.tow.main, 13) +
      shell(CAB, C.tow.main, heads(17)) +
      glass('M22 42Q50 32 78 42L75 62Q50 56 25 62Z', 'M31 44Q40 39 49 38') +
      shellRect(12, 88, 76, 186, 9, C.tow.main, tails(264.5, 15, 14)) +
      `<rect x="23" y="100" width="54" height="162" rx="6" fill="${C.tow.dark}" ${st(3)}/>` +
      bar(67, AMBER, AMBER, '#4A5160', 26) +
      `<path d="M50 262V284a6.500 6.500 0 0 1-13 0" fill="none" stroke="${O}" stroke-width="9" ${J}/><path d="M50 262V284a6.500 6.500 0 0 1-13 0" fill="none" stroke="${STEEL}" stroke-width="3.500" ${J}/>` +
      `<circle cx="50" cy="134" r="17" fill="${C.tow.light}" ${st(3)}/>` +
      `<path d="M50 134V256" fill="none" stroke="${O}" stroke-width="18" ${J}/><path d="M50 134V256" fill="none" stroke="${STEEL}" stroke-width="12" ${J}/>` +
      `<circle cx="50" cy="134" r="5" fill="${O}"/><circle cx="50" cy="256" r="4" fill="${STEEL2}" ${st(2.5)}/>`,
  },
};

// ---------- lift: rescue helicopter from above ----------

const lift = `<circle cx="60" cy="58" r="52" fill="#fff" opacity=".3"/>
<path d="M32 42V80M88 42V80M32 52H42M78 52H88M32 70H42M78 70H88" fill="none" ${st(3.5)}/>
<path d="M54 78L57 111H63L66 78Z" fill="#FFD23F" ${st(3)}/>
<rect x="46" y="102" width="28" height="8" rx="4" fill="${CROSS}" ${st(3)}/>
<path d="M60 18C77 18 81 40 81 56C81 76 73 88 60 88C47 88 39 76 39 56C39 40 43 18 60 18Z" fill="#FFD23F" ${st(4)}/>
<path d="M60 23C72 23 75 34 75 42Q60 36 45 42C45 34 48 23 60 23Z" fill="${GLASS}" ${st(3)}/>
<path d="M42.500 72Q60 78 77.500 72" fill="none" stroke="${CROSS}" stroke-width="5"/>
<path d="M60 58L24 22M60 58L96 94M60 58L96 22M60 58L24 94" fill="none" stroke="${O}" stroke-width="5.500" stroke-linecap="round"/>
<circle cx="60" cy="58" r="7.500" fill="${STEEL}" ${st(3)}/>`;

// ---------- icon: a flashing beacon ----------

const RAYS = 'M50 7V17M22 15L29 24M78 15L71 24M7 38L18 42M93 38L82 42';
const icon = `<path d="${RAYS}" fill="none" stroke="${O}" stroke-width="11" stroke-linecap="round"/>
<path d="${RAYS}" fill="none" stroke="${AMBER}" stroke-width="5.500" stroke-linecap="round"/>
<path d="M28 72V52a22 22 0 0 1 44 0V72Z" fill="${SBLUE}" ${st(5)}/>
<path d="M37 52a13 13 0 0 1 9-12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<rect x="17" y="70" width="66" height="19" rx="8" fill="#4A5160" ${st(5)}/>
<circle cx="50" cy="79.500" r="4" fill="${AMBER}"/>`;

// ---------- hero: street scene, side view ----------

const sideWheel = (x, r = 10) => `<circle cx="${x}" cy="${-r}" r="${r}" fill="${TYRE}" ${st(2.5)}/><circle cx="${x}" cy="${-r}" r="${r * 0.42}" fill="${STEEL}"/>`;

const heroPolice = `<path d="M4 -8V-25Q4 -31 12 -32L26 -34Q35 -52 49 -52H70Q80 -52 88 -38L103 -34Q109 -32 109 -24V-8Z" fill="${C.police.main}" ${st(3)}/>
<path d="M29 -33H85V-13H29Z" fill="#fff"/>
<path d="M33 -37Q39 -47 49 -47H57V-37ZM62 -47H69Q76 -47 82 -37H62Z" fill="${GLASS}" ${st(2.5)}/>
<rect x="50" y="-59" width="10" height="7" rx="2" fill="${SRED}" ${st(2.5)}/><rect x="60" y="-59" width="10" height="7" rx="2" fill="${SBLUE}" ${st(2.5)}/>
<rect x="103" y="-30" width="6" height="7" rx="2" fill="${LAMP}" ${st(2)}/><rect x="3" y="-29" width="5" height="7" rx="2" fill="${TAIL}" ${st(2)}/>
<path d="M57 -32V-14" fill="none" ${st(2)}/>
${sideWheel(27)}${sideWheel(88)}`;

const LAD = 'M8 -72H132M8 -81H132M20 -72V-81M34 -72V-81M48 -72V-81M62 -72V-81M76 -72V-81M90 -72V-81M104 -72V-81M118 -72V-81';
const heroFire = `<path d="M118 -8V-66H146Q157 -66 161 -52L166 -36V-8Z" fill="${C.fire.main}" ${st(3)}/>
<rect x="4" y="-66" width="116" height="58" rx="4" fill="${C.fire.main}" ${st(3)}/>
<path d="M5.500 -27H164.500V-20H5.500Z" fill="${PALEY}"/>
<path d="M132 -58H147Q152 -57 155 -48L157 -40H132Z" fill="${GLASS}" ${st(2.5)}/>
<rect x="13" y="-57" width="29" height="22" rx="3" fill="#C9D1DA" ${st(2.5)}/><rect x="47" y="-57" width="29" height="22" rx="3" fill="#C9D1DA" ${st(2.5)}/><rect x="81" y="-57" width="29" height="22" rx="3" fill="#C9D1DA" ${st(2.5)}/>
<path d="${LAD}" fill="none" stroke="${O}" stroke-width="6.500" ${J}/><path d="${LAD}" fill="none" stroke="${STEEL}" stroke-width="2.500" ${J}/>
<rect x="138" y="-74" width="12" height="8" rx="3" fill="${SBLUE}" ${st(2.5)}/>
<rect x="161" y="-28" width="6" height="8" rx="2" fill="${LAMP}" ${st(2)}/>
${sideWheel(26, 11)}${sideWheel(52, 11)}${sideWheel(140, 11)}`;

const heroHeli = `<path d="M-13 -5L-46 -9V-3L-13 5Z" fill="#FFD23F" ${st(2.5)}/>
<circle cx="-46" cy="-7" r="5.500" fill="${CROSS}" ${st(2.5)}/>
<path d="M-34 -22H36M1 -22V-13M-11 20H17M-5 13V20M9 13V20" fill="none" ${st(3)}/>
<ellipse cx="2" cy="0" rx="20" ry="14" fill="#FFD23F" ${st(3)}/>
<path d="M7 -10Q20 -9 21 1H7Z" fill="${GLASS}" ${st(2.5)}/>
${cross(-6, 1, 10, 3.6)}`;

const heroPerson = (id, cx, feet = 234, s = 0.7) =>
  `<g transform="translate(${(cx - 30 * s).toFixed(1)} ${(feet - 76 * s).toFixed(1)}) scale(${s})">${people[id]}</g>`;

const hero = `<circle cx="346" cy="40" r="22" fill="#FFE38A"/>
<path d="M36 50a11 11 0 0 1 14-13a15 15 0 0 1 28 2a10 10 0 0 1 4 19H40a8 8 0 0 1-4-8zM214 34a9 9 0 0 1 12-10a12 12 0 0 1 23 2a8 8 0 0 1 3 15H218a7 7 0 0 1-4-7z" fill="#fff"/>
<path d="M4 164V98H36V72H72V106H98V60H140V100H172V82H216V112H242V66H284V94H320V78H358V102H396V164Z" fill="#B7CEE3"/>
<path d="M44 82h7v9h-7zM58 82h7v9h-7zM44 98h7v9h-7zM58 98h7v9h-7zM107 70h7v9h-7zM123 70h7v9h-7zM107 86h7v9h-7zM123 86h7v9h-7zM182 92h7v9h-7zM198 92h7v9h-7zM251 76h7v9h-7zM267 76h7v9h-7zM251 92h7v9h-7zM267 92h7v9h-7zM329 88h7v9h-7zM343 88h7v9h-7z" fill="#E4EFF8"/>
<path d="M4 164V124H42V136H86V112H122V130H178V142H232V118H272V134H332V122H374V138H396V164Z" fill="#9DBAD5"/>
<path d="M12 132h7v8h-7zM26 132h7v8h-7zM94 120h7v8h-7zM108 120h7v8h-7zM240 126h7v8h-7zM254 126h7v8h-7zM340 130h7v8h-7zM354 130h7v8h-7z" fill="#CFE0EF"/>
<rect x="4" y="158" width="392" height="80" rx="12" fill="#D9D0C2"/>
<rect x="4" y="166" width="392" height="46" fill="#757982"/>
<path d="M4 166H396M4 212H396" fill="none" stroke="#B9AE9C" stroke-width="2.500"/>
<path d="M14 206H388" fill="none" stroke="#F2F2E6" stroke-width="3" stroke-dasharray="16 13"/>
<g transform="translate(150 42)">${heroHeli}</g>
<g transform="translate(30 200)">${heroPolice}</g>
<g transform="translate(164 200)">${heroFire}</g>
${heroPerson('medic', 22)}${heroPerson('roadwork', 153)}${heroPerson('garbage', 347)}${heroPerson('tow', 376)}`;

export default {
  id: 'city',
  name: { nl: 'Hulpdiensten', hu: 'Segítők' },
  palette: {
    bg: '#CDE6F6',
    bg2: '#EAF5FC',
    ground: '#BFD2B6',
    road: '#737780',
    roadLine: '#F2F2E6',
    lot: '#8D9199',
    lotLine: '#B9BDC5',
    walk: '#DDD3C4',
    walkLine: '#C6BAA7',
    slot: '#A5AAB3',
    slotLine: '#F5F5EE',
    ui: '#FFC93C',
    uiDark: '#D9980A',
    uiText: '#27303F',
    panel: '#FFFDF6',
    text: '#27303F',
    outline: O,
  },
  types: [
    { id: 'police', name: { nl: 'Politie', hu: 'Rendőrség' }, color: C.police.main, car: vehicles.police.car, truck: vehicles.police.truck, person: people.police },
    { id: 'fire', name: { nl: 'Brandweer', hu: 'Tűzoltók' }, color: C.fire.main, car: vehicles.fire.car, truck: vehicles.fire.truck, person: people.fire },
    { id: 'medic', name: { nl: 'Ziekenwagen', hu: 'Mentők' }, color: C.medic.main, car: vehicles.medic.car, truck: vehicles.medic.truck, person: people.medic },
    { id: 'roadwork', name: { nl: 'Wegenwerken', hu: 'Útépítők' }, color: C.roadwork.main, car: vehicles.roadwork.car, truck: vehicles.roadwork.truck, person: people.roadwork },
    { id: 'garbage', name: { nl: 'Vuilniswagen', hu: 'Kukások' }, color: C.garbage.main, car: vehicles.garbage.car, truck: vehicles.garbage.truck, person: people.garbage },
    { id: 'tow', name: { nl: 'Takeldienst', hu: 'Autómentők' }, color: C.tow.main, car: vehicles.tow.car, truck: vehicles.tow.truck, person: people.tow },
  ],
  lift,
  icon,
  hero,
};
