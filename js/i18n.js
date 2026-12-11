// Game texts in Dutch and Hungarian. Elements with data-t="key" are filled in by applyTexts().
const TEXT = {
  nl: {
    title: 'Instappen!',
    level: 'Level {n}',
    easy: 'Makkelijk', normal: 'Gewoon', hard: 'Moeilijk',
    themes: 'Thema', levels: 'Levels', gift: 'Cadeautje', install: 'Installeren',
    win1: 'Goed gedaan!', win2: 'Super!', win3: 'Knap gedaan!', win4: 'Iedereen is weg!',
    next: 'Volgende', again: 'Opnieuw', home: 'Home', close: 'Sluiten',
    stuckTitle: 'Alles staat vol!',
    stuckText: 'Niemand kan instappen. Wat wil je doen?',
    hint: 'Tip', undo: 'Stap terug', whistle: 'Fluitje', slot: 'Extra plek', lift: 'Optillen',
    hintInfo: 'Laat zien welke auto je kunt nemen.',
    undoInfo: 'Zet je laatste auto terug.',
    whistleInfo: 'Roept de juiste passagiers naar voren.',
    slotInfo: 'Maakt een plek erbij.',
    liftInfo: 'Tilt een auto uit het midden.',
    settings: 'Instellingen', sound: 'Geluidjes', music: 'Muziek', vibrate: 'Trillen', language: 'Taal',
    reset: 'Helemaal opnieuw beginnen',
    resetAsk: 'Alles wissen? Je sterren, munten en levels zijn dan weg.',
    resetYes: 'Ja, wissen', no: 'Nee',
    giftTitle: 'Cadeautje van vandaag!',
    giftLater: 'Morgen ligt er weer een cadeautje klaar.',
    giftDay: 'Dag {n} op rij',
    hardLevel: 'Grote puzzel!',
    tut1: 'Tik op een auto die weg kan rijden.',
    tut2: 'Iedereen stapt in de auto van zijn eigen kleur.',
    tut3: 'Staat er iets voor? Dan kan de auto niet weg.',
    tutMystery: 'Verrassing! Je ziet pas van wie de auto is als hij vrij staat.',
    tutSleep: 'Zzz! Deze slaapt nog. Het cijfer telt af bij elke auto die wegrijdt.',
    tutRope: 'Deze twee zitten aan elkaar vast. Ze rijden samen weg en hebben twee plekken nodig.',
    tutKey: 'De slagboom is dicht. Hij gaat open als de auto met de sleutel wegrijdt.',
    toastTwo: 'Samen hebben ze twee vrije plekken nodig.',
    toastFull: 'Er is geen plek vrij.',
    turn: 'Draai de tablet rechtop.',
    toastLift: 'Tik op de auto die je wilt optillen.',
    toastDeadEnd: 'Zo lukt het niet meer. Ga een stap terug!',
    toastWait: 'Wacht even tot er een plek vrij is.',
    toastCoins: 'Niet genoeg munten.',
    toastNothing: 'Dat kan nu niet.',
    newBest: 'Nieuw record!',
    chooseTheme: 'Kies een thema',
  },
  hu: {
    title: 'Beszállás!',
    level: '{n}. pálya',
    easy: 'Könnyű', normal: 'Közepes', hard: 'Nehéz',
    themes: 'Téma', levels: 'Pályák', gift: 'Ajándék', install: 'Telepítés',
    win1: 'Szép munka!', win2: 'Szuper!', win3: 'Ügyes vagy!', win4: 'Mindenki elindult!',
    next: 'Tovább', again: 'Újra', home: 'Főoldal', close: 'Bezárás',
    stuckTitle: 'Minden hely foglalt!',
    stuckText: 'Senki sem tud beszállni. Mit szeretnél?',
    hint: 'Tipp', undo: 'Visszalépés', whistle: 'Síp', slot: 'Plusz hely', lift: 'Felemelés',
    hintInfo: 'Megmutatja, melyik autót érdemes választani.',
    undoInfo: 'Visszateszi az utolsó autót.',
    whistleInfo: 'Előre hívja a megfelelő utasokat.',
    slotInfo: 'Lesz egy hellyel több.',
    liftInfo: 'Kiemel egy autót középről.',
    settings: 'Beállítások', sound: 'Hangok', music: 'Zene', vibrate: 'Rezgés', language: 'Nyelv',
    reset: 'Teljes újrakezdés',
    resetAsk: 'Mindent törölsz? A csillagok, az érmék és a pályák elvesznek.',
    resetYes: 'Igen, törlöm', no: 'Mégse',
    giftTitle: 'Mai ajándék!',
    giftLater: 'Holnap újabb ajándék vár.',
    giftDay: '{n}. nap egymás után',
    hardLevel: 'Nagy feladvány!',
    tut1: 'Koppints egy autóra, amelyik ki tud hajtani.',
    tut2: 'Mindenki a saját színű autójába száll be.',
    tut3: 'Áll előtte valami? Akkor nem tud elindulni.',
    tutMystery: 'Meglepetés! Csak akkor látod, kié az autó, ha szabad előtte az út.',
    tutSleep: 'Zzz! Ez még alszik. A szám eggyel csökken, valahányszor elindul egy autó.',
    tutRope: 'Ez a kettő össze van kötve. Együtt indulnak el, és két szabad hely kell nekik.',
    tutKey: 'A sorompó zárva van. Akkor nyílik ki, ha a kulcsos autó elindul.',
    toastTwo: 'Kettejüknek két szabad hely kell.',
    toastFull: 'Nincs szabad hely.',
    turn: 'Fordítsd állóra a tabletet.',
    toastLift: 'Koppints az autóra, amelyiket fel szeretnéd emelni.',
    toastDeadEnd: 'Így már nem megy. Lépj vissza egyet!',
    toastWait: 'Várj, amíg felszabadul egy hely.',
    toastCoins: 'Nincs elég érméd.',
    toastNothing: 'Ez most nem megy.',
    newBest: 'Új rekord!',
    chooseTheme: 'Válassz témát',
  },
};

export const LANGS = ['nl', 'hu'];
let lang = 'nl';

export function setLang(l) {
  lang = LANGS.includes(l) ? l : 'nl';
  document.documentElement.lang = lang;
  applyTexts();
}
export const getLang = () => lang;
export const guessLang = () => ((navigator.language || 'nl').toLowerCase().startsWith('hu') ? 'hu' : 'nl');

export function t(key, vars) {
  let s = TEXT[lang][key] ?? TEXT.nl[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

export function applyTexts(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of root.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel));
}
