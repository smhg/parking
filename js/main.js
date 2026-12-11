// Screens, menus and saving; the level itself is played by game.js + board.js.
import { save, persist, wipe, PRICES, BOOSTERS, today, yesterday } from './store.js';
import { t, setLang, getLang, guessLang, applyTexts, LANGS } from './i18n.js';
import { ICON } from './icons.js';
import { installTheme, liftSvg } from './art.js';
import { audio } from './audio.js';
import { BoardView, deviceCap } from './board.js';
import { Game } from './game.js';
import { makeLevel, DIFFS, LADDER } from './core/generator.js';
import { solve } from './core/solver.js';
import city from './themes/city.js';
import animals from './themes/animals.js';
import ninja from './themes/ninja.js';

const THEMES = { city, animals, ninja };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let current = null; // { diff, n, level }
let panelKind = null;

// ---------- small helpers ----------
function fillIcons(root = document) {
  for (const el of $$('[data-icon]', root)) el.innerHTML = ICON[el.dataset.icon] || '';
}
function updateCoins() {
  for (const el of $$('[data-coins]')) el.textContent = save.coins;
}
function buzz(pattern) {
  if (save.vibrate && navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) { try { navigator.vibrate(pattern); } catch (e) { /* not allowed: fine */ } }
}
let toastTimer;
function toast(key, ms = 2600) {
  const el = $('#toast');
  el.textContent = t(key);
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
const nextLevel = (diff) => save.progress[diff].done + 1;

function applyTheme(id) {
  if (!THEMES[id]) id = 'city';
  save.theme = id;
  const th = THEMES[id];
  installTheme(th);
  $('#hero').innerHTML = th.hero || '';
  $('#theme-icon').innerHTML = `<svg viewBox="0 0 100 100">${th.icon || ''}</svg>`;
  $('meta[name="theme-color"]').content = th.palette.bg;
  audio.setTheme?.(id);
  audio.music(id);
  renderBoosters();
}

function show(name) {
  $('#home').hidden = name !== 'home';
  $('#game').hidden = name !== 'game';
  if (name === 'home') renderHome();
}

// ---------- home ----------
function renderHome() {
  $('#diffs').innerHTML = DIFFS.map((d, i) => `
    <button class="diff${d === save.diff ? ' on' : ''}" data-diff="${d}" role="radio" aria-checked="${d === save.diff}">
      <span class="dots">${'<i></i>'.repeat(i + 1)}</span>
      <span class="dname">${t(d)}</span>
      <small>${nextLevel(d)}</small>
    </button>`).join('');
  $('#play-label').textContent = t('level', { n: nextLevel(save.diff) });
  $('#btn-gift').classList.toggle('ready', save.daily.day !== today());
  updateCoins();
}

// ---------- playing ----------
const view = new BoardView($('#stage'), {
  onVehicle: (id) => game.tap(id),
  onLockedBay: () => useBooster('slot'),
  onRelayout: () => game.resync(),
});

const game = new Game(view, {
  take(kind) {
    if (save.boosters[kind] > 0) save.boosters[kind]--;
    else if (save.coins >= PRICES[kind]) { save.coins -= PRICES[kind]; audio.sfx('buy'); }
    else { toast('toastCoins'); audio.sfx('full'); return false; }
    persist();
    updateCoins();
    return true;
  },
  has: (kind) => save.boosters[kind] > 0 || save.coins >= PRICES[kind],
  onWin: (result) => showWin(result),
  onStuck: () => showStuck(),
  onToast: (key) => toast(key),
  onMove: () => renderBoosters(),
  buzz,
});

// ?cap=7 pretends to be a device that can show lots up to ladder step 7 (for testing)
const capParam = new URLSearchParams(location.search).get('cap');
const lotCap = deviceCap(LADDER, capParam === null ? undefined : Number(capParam));

function startLevel(diff, n) {
  const level = makeLevel(diff, n, lotCap);
  current = { diff, n, level };
  save.diff = diff;
  persist();
  closePanel();
  show('game');
  $('#lvl-label').textContent = t('level', { n });
  $('#lvl-hard').hidden = !level.hard;
  const firstTime = save.progress[diff].done < n;
  const tutorial = n <= 2 && firstTime;
  game.start(level, {
    autoHintMs: tutorial ? 1400 : diff === 'easy' ? 12000 : 0,
    fingerHints: tutorial || diff === 'easy',
  });
  renderBoosters();
  updateCoins();
  // one explanation per level: the first three levels, then each new thing the first time it turns up
  const news = [
    ['mystery', 'tutMystery', level.vehicles.some((v) => v.mystery)],
    ['sleep', 'tutSleep', level.vehicles.some((v) => v.sleep)],
    ['rope', 'tutRope', level.vehicles.some((v) => v.link !== -1)],
    ['key', 'tutKey', level.barriers.length > 0],
  ].find(([seen, , here]) => here && !save.seen[seen]);
  const tip = n <= 3 && !save.seen['tut' + n] ? 'tut' + n : news ? news[1] : level.hard ? 'hardLevel' : null;
  clearTimeout(toastTimer);
  $('#toast').hidden = true;
  if (tip) {
    toast(tip, tip === 'hardLevel' ? 2200 : news && tip === news[1] ? 6500 : 5200);
    if (tip.startsWith('tut')) { save.seen[news && tip === news[1] ? news[0] : tip] = true; persist(); }
  }
}

function renderBoosters() {
  const bar = $('#boosters');
  if (!bar) return;
  if (!bar.children.length) {
    bar.innerHTML = BOOSTERS.map((k) => `<button class="boost" data-k="${k}" aria-label="${t(k)}"><span class="bico"></span><span class="badge"></span></button>`).join('');
  }
  for (const b of $$('.boost', bar)) {
    const k = b.dataset.k;
    b.setAttribute('aria-label', t(k));
    $('.bico', b).innerHTML = k === 'lift' ? liftSvg() : ICON[k];
    const n = save.boosters[k];
    $('.badge', b).innerHTML = n > 0 ? String(n) : `${ICON.coin}${PRICES[k]}`;
    $('.badge', b).classList.toggle('price', n <= 0);
    b.classList.toggle('off', !game.s || !game.canUse(k));
    b.classList.toggle('armed', k === 'lift' && !!game.liftArmed);
  }
}

function useBooster(kind) {
  audio.sfx('tap');
  const ok = game.use(kind);
  if (!ok && kind === 'slot' && game.s && !game.canUse('slot')) toast('toastNothing');
  if (!ok && kind === 'undo' && game.s && !game.canUse('undo')) toast('toastNothing');
  renderBoosters();
  return ok;
}

// ---------- panels ----------
function openPanel(kind, html, { sticky = false } = {}) {
  panelKind = kind;
  const ov = $('#overlay');
  ov.dataset.sticky = sticky ? '1' : '';
  $('#panel').className = 'panel panel-' + kind;
  $('#panel').innerHTML = (sticky ? '' : `<button class="rbtn x" data-act="close" aria-label="${t('close')}">${ICON.close}</button>`) + html;
  fillIcons($('#panel'));
  ov.hidden = false;
}
function closePanel() {
  panelKind = null;
  $('#overlay').hidden = true;
  $('#panel').innerHTML = '';
}

function showWin(result) {
  const { diff, n, level } = current;
  const prog = save.progress[diff];
  const first = prog.done < n;
  const before = prog.stars[n] || 0;
  if (first) prog.done = n;
  if (result.stars > before) prog.stars[n] = result.stars;
  const coins = first ? 10 + 5 * result.stars + (level.hard ? 10 : 0) : result.stars > before ? 5 : 2;
  save.coins += coins;
  persist();
  audio.sfx('win');
  buzz([20, 60, 20, 60, 40]);
  confetti();
  openPanel('win', `
    <h2>${t('win' + (1 + Math.floor(Math.random() * 4)))}</h2>
    <div class="stars">${[0, 1, 2].map((i) => `<span class="star" data-i="${i}">${ICON.starOff}</span>`).join('')}</div>
    <div class="reward"><span class="ico">${ICON.coin}</span><b>+${coins}</b></div>
    <div class="prow">
      <button class="pbtn alt" data-act="home" aria-label="${t('home')}">${ICON.home}</button>
      <button class="pbtn alt" data-act="again" aria-label="${t('again')}">${ICON.restart}</button>
      <button class="pbtn main" data-act="next"><span>${t('next')}</span>${ICON.next}</button>
    </div>`, { sticky: true });
  const token = current;
  (async () => {
    await sleep(350);
    for (let i = 0; i < result.stars; i++) {
      if (panelKind !== 'win' || token !== current) return;
      const el = $(`.star[data-i="${i}"]`);
      el.innerHTML = ICON.star;
      el.classList.add('on');
      audio.sfx('star', { step: i });
      await sleep(330);
    }
    if (panelKind === 'win') { audio.sfx('coin'); updateCoins(); }
  })();
}

function showStuck() {
  const choice = (k) => {
    const n = save.boosters[k];
    const off = !game.canUse(k);
    return `<button class="choice${off ? ' off' : ''}" data-k="${k}">
      <span class="cico">${ICON[k]}</span><span class="ctext"><b>${t(k)}</b><small>${t(k + 'Info')}</small></span>
      <span class="badge${n > 0 ? '' : ' price'}">${n > 0 ? n : ICON.coin + PRICES[k]}</span></button>`;
  };
  openPanel('stuck', `
    <h2>${t('stuckTitle')}</h2>
    <p>${t('stuckText')}</p>
    <div class="choices">
      ${choice('undo')}${choice('whistle')}${choice('slot')}
      <button class="choice" data-act="again"><span class="cico">${ICON.restart}</span><span class="ctext"><b>${t('again')}</b></span></button>
    </div>`, { sticky: true });
}

function showSettings() {
  const toggle = (key, icon) => `<button class="toggle${save[key] ? ' on' : ''}" data-toggle="${key}"><span class="ico">${ICON[icon]}</span><span>${t(key === 'sfx' ? 'sound' : key)}</span><span class="knob"></span></button>`;
  openPanel('settings', `
    <h2>${t('settings')}</h2>
    ${toggle('sfx', 'sound')}${toggle('music', 'music')}${toggle('vibrate', 'vibrate')}
    <div class="langs"><span class="ico">${ICON.globe}</span>
      ${LANGS.map((l) => `<button class="lang${l === getLang() ? ' on' : ''}" data-lang="${l}">${l === 'nl' ? 'Nederlands' : 'Magyar'}</button>`).join('')}
    </div>
    <button class="linkbtn" data-act="reset">${ICON.trash}<span>${t('reset')}</span></button>`);
}

function showThemes() {
  openPanel('themes', `
    <h2>${t('chooseTheme')}</h2>
    <div class="theme-cards">${Object.values(THEMES).map((th) => `
      <button class="theme-card${th.id === save.theme ? ' on' : ''}" data-theme="${th.id}" style="--c1:${th.palette.bg};--c2:${th.palette.bg2}">
        <svg viewBox="0 0 100 100">${th.icon || ''}</svg><span>${th.name[getLang()] || th.name.nl}</span>
      </button>`).join('')}
    </div>`);
}

function showLevels(diff = save.diff) {
  const prog = save.progress[diff];
  const count = Math.max(20, Math.ceil((prog.done + 6) / 5) * 5);
  let cells = '';
  for (let n = 1; n <= count; n++) {
    const open = n <= prog.done + 1;
    const st = prog.stars[n] || 0;
    cells += `<button class="lv${open ? '' : ' locked'}${n === prog.done + 1 ? ' now' : ''}" data-level="${n}" ${open ? '' : 'disabled'}>
      <b>${open ? n : ICON.lock}</b><span class="ministars">${open && st ? ICON.star.repeat(st) : ''}</span></button>`;
  }
  openPanel('levels', `
    <h2>${t('levels')}</h2>
    <div class="tabs">${DIFFS.map((d) => `<button class="tab${d === diff ? ' on' : ''}" data-tab="${d}">${t(d)}</button>`).join('')}</div>
    <div class="lvgrid" data-diff="${diff}">${cells}</div>`);
  const now = $('.lv.now');
  if (now) now.scrollIntoView({ block: 'center' });
}

function showGift() {
  const ready = save.daily.day !== today();
  if (!ready) {
    openPanel('gift', `<h2>${t('gift')}</h2><div class="giftbox done">${ICON.gift}</div><p>${t('giftLater')}</p>`);
    return;
  }
  const streak = save.daily.day === yesterday() ? save.daily.streak + 1 : 1;
  const coins = 15 + 5 * Math.min(streak, 7);
  const bonus = streak % 3 === 0 ? BOOSTERS[Math.floor(Math.random() * BOOSTERS.length)] : null;
  save.daily = { day: today(), streak };
  save.coins += coins;
  if (bonus) save.boosters[bonus]++;
  persist();
  audio.sfx('gift');
  openPanel('gift', `
    <h2>${t('giftTitle')}</h2>
    <div class="giftbox open">${ICON.gift}</div>
    <div class="reward"><span class="ico">${ICON.coin}</span><b>+${coins}</b>${bonus ? `<span class="ico bonus">${bonus === 'lift' ? liftSvg() : ICON[bonus]}</span><b>+1</b>` : ''}</div>
    <p>${t('giftDay', { n: streak })}</p>`);
  renderHome();
}

function confetti() {
  const host = $('#confetti');
  const colors = THEMES[save.theme].types.map((ty) => ty.color).concat('#ffd23f', '#ffffff');
  for (let i = 0; i < 44; i++) {
    const p = document.createElement('i');
    const x = Math.random() * 100, drift = (Math.random() - 0.5) * 30, size = 8 + Math.random() * 10;
    p.style.cssText = `left:${x}%;width:${size}px;height:${size * (0.5 + Math.random() * 0.7)}px;background:${colors[i % colors.length]};border-radius:${Math.random() < 0.3 ? '50%' : '2px'}`;
    host.append(p);
    p.animate(
      [{ transform: 'translate(0,-10vh) rotate(0deg)', opacity: 1 }, { transform: `translate(${drift}vw,110vh) rotate(${(Math.random() - 0.5) * 1400}deg)`, opacity: 1 }],
      { duration: 1700 + Math.random() * 1500, delay: Math.random() * 500, easing: 'cubic-bezier(.2,.4,.6,1)', fill: 'backwards' },
    ).finished.then(() => p.remove(), () => p.remove());
  }
}

// ---------- events ----------
document.addEventListener('pointerdown', () => {
  audio.unlock();
}, { capture: true });

document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) {
    if (e.target.id === 'overlay' && !e.target.dataset.sticky) closePanel();
    return;
  }
  if (el.closest('.playfield')) return;
  const d = el.dataset;
  if (!el.classList.contains('boost')) audio.sfx('tap');
  if (d.diff) { save.diff = d.diff; persist(); renderHome(); }
  else if (el.id === 'btn-play') startLevel(save.diff, nextLevel(save.diff));
  else if (el.id === 'btn-home') { game.stop(); show('home'); }
  else if (el.id === 'btn-restart') startLevel(current.diff, current.n);
  else if (el.id === 'btn-install') installApp();
  else if (d.open === 'settings') showSettings();
  else if (d.open === 'themes') showThemes();
  else if (d.open === 'levels') showLevels();
  else if (d.open === 'gift') showGift();
  else if (el.classList.contains('boost')) useBooster(d.k);
  else if (el.classList.contains('choice') && d.k) { if (useBooster(d.k)) closePanel(); }
  else if (d.act === 'close') closePanel();
  else if (d.act === 'next') startLevel(current.diff, current.n + 1);
  else if (d.act === 'again') startLevel(current.diff, current.n);
  else if (d.act === 'home') { closePanel(); game.stop(); show('home'); }
  else if (d.toggle) {
    save[d.toggle] = !save[d.toggle];
    persist();
    audio.setSfx(save.sfx);
    audio.setMusic(save.music);
    if (d.toggle === 'vibrate') buzz(30);
    el.classList.toggle('on', save[d.toggle]);
  } else if (d.lang) {
    save.lang = d.lang;
    persist();
    setLang(d.lang);
    renderHome();
    renderBoosters();
    if (current) $('#lvl-label').textContent = t('level', { n: current.n });
    showSettings();
  } else if (d.act === 'reset') {
    openPanel('confirm', `<h2>${t('reset')}</h2><p>${t('resetAsk')}</p>
      <div class="prow"><button class="pbtn alt" data-act="reset-yes">${t('resetYes')}</button><button class="pbtn main" data-act="close">${t('no')}</button></div>`);
  } else if (d.act === 'reset-yes') {
    wipe();
    closePanel();
    game.stop();
    show('home');
  } else if (d.theme) {
    applyTheme(d.theme);
    persist();
    showThemes();
  } else if (d.tab) showLevels(d.tab);
  else if (d.level) startLevel(el.closest('.lvgrid').dataset.diff, Number(d.level));
});

document.addEventListener('contextmenu', (e) => e.preventDefault());

let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  $('#btn-install').hidden = false;
});
window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });
async function installApp() {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => {});
  installEvent = null;
  $('#btn-install').hidden = true;
}

// ---------- start ----------
if (!save.lang) save.lang = guessLang();
fillIcons();
setLang(save.lang);
audio.setSfx(save.sfx);
audio.setMusic(save.music);
applyTheme(save.theme);
show('home');

const local = ['localhost', '127.0.0.1'].includes(location.hostname) || location.protocol === 'file:';
if ('serviceWorker' in navigator && (!local || location.search.includes('sw'))) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (location.search.includes('debug')) {
  window.IN = { game, view, save, persist, makeLevel, solve, startLevel, showWin, showStuck, show, applyTheme, lotCap };
}
