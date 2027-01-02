// Oberfläche: Eingabe, Darstellung und Speichern. Die Regeln stehen in game.js.
// Der Bildschirm wird bei jeder Änderung aus dem Zustand neu gezeichnet.
import {
  MODI,
  MAX_PLAYERS,
  ZIELE,
  STORAGE_KEY,
  MAX_NAME_LAENGE,
  SPIELARTEN,
  SOLO_ARTEN,
  STANDARD_SOLI,
  neuesSpiel,
  eintragen,
  korrigieren,
  loeschen,
  beenden,
  letzteAktionZurueck,
  beendet,
  stand,
  rangliste,
  auswerten,
  ladeZustand,
  pluralSpiele,
  nachSpielen,
  vorzeichen,
  vorschlagAussetzer,
  spielListe,
  bockInfo,
  bockFaktorNaechstes,
  bockStarten,
  BOCK_FAKTOR,
} from './game.js';
import { sperreUnterstuetzt, sperreSetzen, sperreAktiv } from './keep-awake.js';

const EINSTELLUNGEN_KEY = 'doppelkopf-zaehler:einstellungen';
const PARTEI = { re: 'Re', kontra: 'Kontra' };
const SCREENS = ['setup', 'game', 'ende'];
// Soli in einer Zeile: erst die vier Farben (wie ♡♤♧◇), dann Dame, Bube und Fleischlos (Asse)
const SOLO_REIHE = ['farbe-herz', 'farbe-pik', 'farbe-kreuz', 'farbe-karo', 'dame', 'bube', 'fleischlos'];
const SOLO_SYMBOL = {
  'farbe-herz': '♡',
  'farbe-pik': '♤',
  'farbe-kreuz': '♧',
  'farbe-karo': '◇',
  dame: 'D',
  bube: 'B',
  fleischlos: 'A',
};

// ---------- Escape und Hilfen ----------
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

// Ein Wert, der schon sicher ist (z. B. Markup aus html``). Alles andere wird escaped.
class Roh {
  constructor(t) {
    this.t = t;
  }
}
const roh = (t) => new Roh(t);

function teile(werte) {
  return werte.map((w) => {
    if (w instanceof Roh) return w.t;
    if (Array.isArray(w)) return w.map((x) => (x instanceof Roh ? x.t : esc(x ?? ''))).join('');
    return esc(w ?? '');
  });
}

// Tagged Template: escaped jeden Wert, außer er ist mit roh() markiert.
function html(strings, ...werte) {
  const t = teile(werte);
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < t.length) out += t[i];
  });
  return roh(out);
}

// Der einzige Weg, Markup einzusetzen.
function setHtml(el, r) {
  el.innerHTML = r.t;
}

const $ = (id) => document.getElementById(id);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// ---------- Zustand ----------
let zustand = null;
const setup = { anzahl: 4, variante: 'sechsAussetzen', ziel: '', namen: Array(MAX_PLAYERS).fill(''), soli: [...STANDARD_SOLI], bockrunden: true };
let einstellungen = { sperre: false };
let formEdit = null; // { modus, id|null, vorgabe }

function speichern() {
  try {
    if (zustand) localStorage.setItem(STORAGE_KEY, JSON.stringify(zustand));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Speicher voll oder gesperrt: die App läuft weiter, der Stand bleibt nur im Arbeitsspeicher
  }
}

function laden() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return null;
    const z = ladeZustand(text);
    if (!z) localStorage.removeItem(STORAGE_KEY); // beschädigt: verwerfen
    return z;
  } catch {
    return null;
  }
}

function ladeEinstellungen() {
  try {
    const t = JSON.parse(localStorage.getItem(EINSTELLUNGEN_KEY) || '{}');
    return { sperre: Boolean(t.sperre) };
  } catch {
    return { sperre: false };
  }
}

function speichernEinstellungen() {
  try {
    localStorage.setItem(EINSTELLUNGEN_KEY, JSON.stringify(einstellungen));
  } catch {
    // ohne Speicher gilt die Einstellung nur für diese Sitzung
  }
}

function modusSetup() {
  if (setup.anzahl === 4) return 'vier';
  if (setup.anzahl === 5) return 'fuenf';
  return setup.variante;
}

// ---------- Bildschirme ----------
function zeige(name, fokus = true) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  if (fokus) {
    const h = document.querySelector(`#${name} h1`);
    if (h) h.focus({ preventScroll: false });
  }
  window.scrollTo(0, 0);
}

// ---------- Toast ----------
let toastTimer = null;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.hidden = true;
  }, 2400);
}

// ---------- Bestätigung ----------
function fragen({ titel, text, ok = 'OK' }) {
  return new Promise((resolve) => {
    const d = $('dialog');
    $('dialog-title').textContent = titel;
    $('dialog-text').textContent = text;
    $('dialog-ok').textContent = ok;
    d.returnValue = '';
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.showModal();
  });
}

// ---------- Startseite ----------
function renderSetup() {
  const m = modusSetup();
  setHtml(
    $('count-options'),
    html`${[4, 5, 6].map(
      (n) => html`<input type="radio" name="anzahl" id="anzahl-${n}" value="${n}" ${setup.anzahl === n ? roh('checked') : ''}><label for="anzahl-${n}">${n}</label>`,
    )}`,
  );
  const hinweise = {
    4: 'Alle spielen, zwei gegen zwei.',
    5: 'Der Geber setzt aus und bekommt keine Punkte.',
    6: 'Zwei setzen aus, oder alle spielen drei gegen drei. Wähle unten die Variante.',
  };
  $('count-hint').textContent = hinweise[setup.anzahl];
  $('variante-field').hidden = setup.anzahl !== 6;
  setHtml(
    $('variante-options'),
    html`${['sechsAussetzen', 'sechsReDamen'].map(
      (k) => html`<input type="radio" name="variante" id="variante-${k}" value="${k}" ${setup.variante === k ? roh('checked') : ''}><label for="variante-${k}">${k === 'sechsAussetzen' ? 'Zwei setzen aus' : 'Drei Re-Damen'}</label>`,
    )}`,
  );
  $('variante-hint').textContent =
    setup.variante === 'sechsAussetzen'
      ? 'Je Spiel setzen zwei Spieler aus. Diese bekommen keine Punkte.'
      : 'Alle sechs spielen drei gegen drei. Die Verteilung der Karten ist nicht festgelegt, siehe docs/regeln.md.';
  setHtml(
    $('ziel-options'),
    html`${ZIELE.map((z) => {
      const wert = z === null ? '' : String(z);
      const name = z === null ? 'ohne-ziel' : `ziel-${z}`;
      const label = z === null ? 'Ohne Ziel' : `${z} Spiele`;
      return html`<input type="radio" name="ziel" id="${name}" value="${wert}" ${String(setup.ziel) === wert ? roh('checked') : ''}><label for="${name}">${label}</label>`;
    })}`,
  );
  $('ziel-hint').textContent =
    'Eine Turnierrunde hat am Vierertisch 24 Spiele, am Fünfer-Tisch 30 (DDV-Turnierregeln 8.5.1 und 10.1.5). Für sechs Spieler ist keine Zahl festgelegt.';
  const sreDamen = setup.anzahl === 6 && setup.variante === 'sechsReDamen';
  setHtml(
    $('solo-options'),
    html`${SOLO_REIHE.map((k) => soloKnopf('solo', k, setup.soli.includes(k), sreDamen))}`,
  );
  $('bock-an').checked = setup.bockrunden;
  $('solo-hint').textContent = sreDamen
    ? 'In dieser Variante gibt es keine Soli. Dafür fehlt die Regel im DDV-Text, siehe docs/regeln.md.'
    : 'Standard sind alle sieben Soli der Turnierregeln (TSR 2.3.3). Abgewählte Soli lassen sich beim Eintragen nicht wählen. Ohne Auswahl gibt es nur Normalspiele.';
  $('player-count').textContent = `${setup.anzahl} Spieler`;
  const n = MODI[m].spieler;
  setHtml(
    $('player-list'),
    html`${Array.from({ length: n }, (_, i) => html`<li><span class="seat" style="--sitz: var(--sitz-${i + 1})" aria-hidden="true">${i + 1}</span><label class="sr-only" for="name-${i}">Name von Sitz ${i + 1}</label><input type="text" id="name-${i}" data-name="${i}" maxlength="${MAX_NAME_LAENGE}" placeholder="Spieler ${i + 1}" value="${setup.namen[i]}" autocomplete="off"></li>`)}`,
  );
  $('keep-awake').checked = einstellungen.sperre;
  $('keep-awake').disabled = !sperreUnterstuetzt();
  $('keep-hint').textContent = sperreUnterstuetzt()
    ? 'Der Bildschirm bleibt wach, solange die App offen ist. Das ist bei einer langen Runde praktisch.'
    : 'Dieser Browser kann die Bildschirmsperre nicht verhindern.';
  renderResume();
}

function renderResume() {
  const box = $('resume');
  if (!zustand) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const s = stand(zustand);
  $('resume-title').textContent = `${MODI[zustand.modus].name}: ${pluralSpiele(s.spiele.length)} bisher`;
  $('resume-players').textContent = zustand.spieler.join(', ');
}

function startSpiel() {
  const n = MODI[modusSetup()].spieler;
  const namen = setup.namen.slice(0, n);
  const ziel = setup.ziel === '' ? null : Number(setup.ziel);
  try {
    zustand = neuesSpiel({ modus: modusSetup(), spieler: namen, ziel, soli: setup.soli, bockrunden: setup.bockrunden });
  } catch (e) {
    toast(e.message);
    return;
  }
  speichern();
  renderGame();
  zeige('game');
}

// ---------- Spielansicht ----------
function snapshots(spiele, n) {
  const acc = Array(n).fill(0);
  return spiele.map((sp) => {
    sp.ergebnis.delta.forEach((d, i) => {
      acc[i] += d;
    });
    return [...acc];
  });
}

function postenZeile(p, solo = false) {
  const wert = p.wert > 0 ? `+${p.wert}` : `${p.wert}`;
  const seite = solo ? (p.seite === 're' ? 'Solospieler' : 'Gegner') : PARTEI[p.seite];
  const label = p.seite === 'sonder' ? `Sonderpunkte ${PARTEI[p.partei]}` : seite;
  return html`<li>${label}: ${p.text} <span class="posten-zahl">${wert.replace('-', '\u2212')}</span></li>`;
}

function renderGame() {
  if (!zustand) return;
  const s = stand(zustand);
  const ende = beendet(zustand);
  const n = s.spiele.length;
  const rang = rangliste(zustand);
  const platzVon = new Map(rang.map((r) => [r.index, r.platz]));
  const m = MODI[zustand.modus];

  $('round-eyebrow').textContent = ende
    ? 'Beendet'
    : zustand.ziel
      ? `${Math.min(n, zustand.ziel)} von ${zustand.ziel} Spielen`
      : n === 0
        ? 'Noch kein Spiel'
        : `${pluralSpiele(n)} bisher`;
  $('game-title').textContent = m.name;
  $('sperre-pill').hidden = !sperreAktiv();
  const bi = bockInfo(zustand);
  $('bock-pill').hidden = !bi || ende;
  $('btn-bock').hidden = !zustand.bockrunden || ende || bi !== null || n === 0;
  if (bi) $('bock-pill').textContent = `Bockrunde: doppelte Punkte bis einschließlich Spiel ${bi.bisNr}`;

  setHtml(
    $('standings'),
    html`${zustand.spieler.map((name, i) => {
      const spitze = n > 0 && platzVon.get(i) === 1 && s.punkte[i] !== Math.min(...s.punkte);
      return html`<div class="standing${spitze ? ' spitze' : ''}" style="--sitz: var(--sitz-${i + 1})"><span class="name">${name}</span><div class="punkte">${vorzeichen(s.punkte[i])}</div><div class="meta">${pluralSpiele(s.gespielt[i])} mitgespielt</div></div>`;
    })}`,
  );

  $('btn-beenden').hidden = ende;
  $('btn-endstand').hidden = !ende;
  $('btn-eintragen').disabled = ende;
  const banner = $('end-banner');
  banner.hidden = !ende;
  banner.textContent = zustand.ziel && n >= zustand.ziel
    ? `Das Ziel von ${zustand.ziel} Spielen ist erreicht. Du kannst noch korrigieren oder zurücknehmen.`
    : 'Das Spiel ist beendet. Du kannst noch korrigieren oder zurücknehmen.';
  $('eintragen-hint').textContent = ende ? '' : 'Jedes Spiel wird mit allen Angaben eingetragen, auch die Aussetzer.';

  $('history-count').textContent = pluralSpiele(n);
  const snaps = snapshots(s.spiele, zustand.spieler.length);
  const liste = s.spiele
    .map((sp, idx) => ({ sp, nach: snaps[idx] }))
    .reverse();
  setHtml(
    $('history'),
    html`${liste.map(({ sp, nach }) => {
      const e = sp.ergebnis;
      const sieger = !e.sieger
        ? 'Niemand gewinnt.'
        : e.solo
          ? (e.sieger === 're' ? 'Der Solospieler gewinnt.' : 'Die drei Gegner gewinnen.')
          : `${PARTEI[e.sieger]} gewinnt.`;
      const namen = zustand.spieler;
      const aussetzt = e.aussetzer.map((i) => namen[i]).join(', ');
      const zwischen = namen.map((nm, i) => `${nm} ${vorzeichen(nach[i])}`).join(' · ');
      const post = e.posten.map((p) => postenZeile(p, e.solo));
      return html`<li class="step"><div class="step-head"><span class="step-title">Spiel ${sp.nr}${e.solo ? ` · ${SPIELARTEN[e.art].name}` : ''}${sp.bock === BOCK_FAKTOR ? ' · Bockrunde' : ''}${sp.korrigiert ? ' · korrigiert' : ''}</span><div class="step-actions"><button type="button" class="ghost chip" data-aktion="korrigieren" data-id="${sp.id}" aria-label="Spiel ${sp.nr} korrigieren">Korrigieren</button><button type="button" class="ghost chip" data-aktion="loeschen" data-id="${sp.id}" aria-label="Spiel ${sp.nr} löschen"><svg class="i" aria-hidden="true"><use href="#i-trash"/></svg> Löschen</button></div></div><p class="small">Augen ${e.solo ? 'Solospieler' : 'Re'} ${e.augen.re}, ${e.solo ? 'Gegner' : 'Kontra'} ${e.augen.kontra}. ${sieger}</p>${aussetzt ? html`<p class="small muted">Setzt aus: ${aussetzt}</p>` : ''}${e.solo ? html`<p class="small muted">Solo: ${namen[e.re[0]]} allein gegen die drei anderen. Der Solospieler zählt dreifach (TSR 7.2.4).</p>` : ''}<ol>${post}</ol><p class="zwischen">${e.solo ? `Punkte Solospieler ${vorzeichen(e.delta[e.re[0]])}.` : `Punkte Re-Partei ${vorzeichen(e.vRe)}.`} Zwischenstand: ${zwischen}</p></li>`;
    })}`,
  );
  if (n === 0) setHtml($('history'), html`<li class="muted">Noch keine Rechenschritte.</li>`);
}

// ---------- Eintragen und Korrigieren ----------
function feldAugen(wert, gesamt) {
  return html`<div class="feld" data-feld="augen"><label for="f-augen">Augen der Re-Partei</label><div class="stepper"><button type="button" data-step="-1" aria-label="Ein Auge weniger"><svg class="i" aria-hidden="true"><use href="#i-minus"/></svg></button><input id="f-augen" type="number" inputmode="numeric" min="0" max="${gesamt}" step="1" value="${wert}"><button type="button" data-step="1" aria-label="Ein Auge mehr"><svg class="i" aria-hidden="true"><use href="#i-plus"/></svg></button></div><p class="hint small muted">Kontra: <span id="kontra-augen">–</span> Augen, zusammen ${gesamt}.</p></div>`;
}

// Ein Solo als kompakter Knopf mit Symbol. Der ausgeschriebene Name steht im Text für Screenreader.
// `name` ist "solo" (Checkbox, Startseite) oder "art" (Radio, Eintragen).
function soloKnopf(name, k, gewaehlt, gesperrt = false) {
  const id = `${name}-${k}`;
  const typ = name === 'art' ? 'radio' : 'checkbox';
  return html`<input type="${typ}" name="${name}" id="${id}" value="${k}" ${gewaehlt ? roh('checked') : ''} ${gesperrt ? roh('disabled') : ''}><label for="${id}" title="${SPIELARTEN[k].name}"><span aria-hidden="true">${SOLO_SYMBOL[k]}</span><span class="sr-only">${SPIELARTEN[k].name}</span></label>`;
}

// Spielart-Auswahl. Nur in Modi mit Soli. Ein Solo, das inzwischen ausgeschaltet ist, bleibt sichtbar,
// wenn es gerade korrigiert wird.
function artFeld(m, soli, aktuell) {
  if (!m.solo) return '';
  const solos = SOLO_REIHE.filter((k) => soli.includes(k) || k === aktuell);
  if (solos.length === 0) return '';
  return html`<fieldset class="feld" data-feld="art"><legend>Spielart</legend><div class="segments"><input type="radio" name="art" id="art-normal" value="normal" ${aktuell === 'normal' ? roh('checked') : ''}><label for="art-normal">Normalspiel</label></div><div class="segments solo-row">${solos.map((k) => soloKnopf('art', k, aktuell === k))}</div></fieldset>`;
}

// Absage-Knöpfe: Wert, sichtbare Kurzform, Name für Screenreader
const ABSAGE_KNOEPFE = [
  ['90', '90', 'keine 90'],
  ['60', '60', 'keine 60'],
  ['30', '30', 'keine 30'],
  ['schwarz', '0', 'schwarz (keine 0)'],
];

// Zahl als Knopfreihe, z. B. Doppelköpfe 0 bis 4 oder Füchse 0 bis 2. Kein Eingabefeld.
// Die Kurzform (40+, ◇A) steht vorn. Ein Knopf ist immer gewählt, die 0 setzt zurück.
function zahlKnoepfe(name, kurz, lang, wert, max, zusatz = '') {
  return html`<div class="zaehler" role="group" aria-label="${lang}"><span class="zaehler-name" aria-hidden="true">${kurz}</span>${Array.from({ length: max + 1 }, (_, n) => html`<input type="radio" name="${name}" id="${name}-${n}" value="${n}" ${n === wert ? roh('checked') : ''}><label for="${name}-${n}" title="${lang}: ${n}"><span class="sr-only">${lang}: </span>${n}</label>`)}${zusatz}</div>`;
}

// Eine Partei in einer Spalte. Kopf: Name und Ansage. Darunter die Absage-Knöpfe ohne eigene Beschriftung,
// dann Doppelköpfe, Füchse und Karlchen. Beim Solo sind die Sonderpunkte ausgeblendet (aktualisiereSperren).
function spalte(p, titel, v, modus) {
  const m = MODI[modus];
  const sonder = v.sonder[p];
  const ansage = v.ansagen[p];
  const absage = v.absagen[p] ?? '';
  return html`<div class="spalte" data-spalte="${p}">
    <div class="spalte-kopf"><h3 id="titel-${p}">${titel}</h3><div class="segments kompakt"><input type="checkbox" id="ansage-${p}" name="ansage-${p}" ${ansage ? roh('checked') : ''}><label for="ansage-${p}">Ansage</label></div></div>
    <div class="segments kompakt" role="group" aria-label="Absage ${titel}">${ABSAGE_KNOEPFE.map(([wert, kurz, lang]) => html`<input type="checkbox" id="absage-${p}-${wert}" name="absage-${p}" value="${wert}" ${absage === wert ? roh('checked') : ''} ${ansage ? '' : roh('disabled')}><label for="absage-${p}-${wert}" title="${lang}"><span aria-hidden="true">${kurz}</span><span class="sr-only">${lang}</span></label>`)}</div>
    <div class="sonder-teil">
      ${zahlKnoepfe(`dk-${p}`, '40+', `Doppelkopf ${titel}`, sonder.doppelkopf, m.maxDoppelkopf)}
      ${zahlKnoepfe(`fuchs-${p}`, '◇A', `Fuchs gefangen ${titel}`, sonder.fuchs, m.maxFuchs, html`<input type="checkbox" id="karlchen-${p}" name="karlchen" value="${p}" ${v.karlchen === p ? roh('checked') : ''}><label for="karlchen-${p}" title="Karlchen ${titel}"><span class="sr-only">Karlchen ${titel}</span><span aria-hidden="true">♧B</span></label>`)}
    </div>
  </div>`;
}

function baueFormular(modus, vorgabe, namen, rundenNr, soli = STANDARD_SOLI) {
  const m = MODI[modus];
  const v = vorgabe ?? {
    art: 'normal',
    aussetzer: vorschlagAussetzer(modus, rundenNr),
    re: [],
    augenRe: '',
    ansagen: { re: false, kontra: false },
    absagen: { re: '', kontra: '' },
    sonder: { re: { doppelkopf: 0, fuchs: 0 }, kontra: { doppelkopf: 0, fuchs: 0 } },
    karlchen: null,
  };
  const felder = html`
    ${artFeld(m, soli, v.art)}
    ${m.aussetzen > 0 ? html`<fieldset class="feld" data-feld="spieler"><legend>Setzt aus (genau ${m.aussetzen})</legend><div class="checks">${namen.map((nm, i) => html`<label><input type="checkbox" name="aussetzer" value="${i}" ${v.aussetzer.includes(i) ? roh('checked') : ''}><span>${nm}</span></label>`)}</div></fieldset>` : ''}
    <fieldset class="feld" data-feld="spieler"><legend id="re-legend">Re-Partei (genau ${m.re} Spieler)</legend><div class="checks">${namen.map((nm, i) => html`<label><input type="checkbox" name="re" value="${i}" ${v.re.includes(i) ? roh('checked') : ''}><span>${nm}</span></label>`)}</div><p id="re-hint" class="hint small muted">Die übrigen Mitspielenden bilden die Kontra-Partei.</p></fieldset>
    ${feldAugen(v.augenRe, m.augen)}
    <fieldset class="feld" data-feld="absagen"><legend>Ansagen, Absagen und Sonderpunkte</legend>
      <div class="duo">${spalte('re', 'Re', v, modus)}${spalte('kontra', 'Kontra', v, modus)}</div>
      <p class="hint small muted">Eine Absage braucht die eigene Ansage vorher (DDV 6.3.2). Die 0 steht für schwarz, also keinen Stich. Doppelkopf ist ein Stich mit 40 oder mehr Augen. ◇A ist der Fuchs.</p>
    </fieldset>`;
  return felder;
}

function oeffneDialog({ id = null, vorgabe = null, titel = 'Spiel eintragen' } = {}) {
  if (!zustand) return;
  const modus = zustand.modus;
  const rundenNr = stand(zustand).spiele.length;
  formEdit = { modus, id, vorgabe };
  $('spiel-dialog-title').textContent = titel;
  const namen = zustand.spieler;
  const vorg = vorgabe ? vorgabeAusEingabe(vorgabe) : null;
  setHtml($('spiel-felder'), baueFormular(modus, vorg, namen, rundenNr, zustand.soli));
  $('btn-speichern').textContent = id ? 'Korrektur speichern' : 'Eintragen';
  aktualisiereSperren();
  aktualisiereVorschau();
  const d = $('spiel-dialog');
  const form = $('spiel-form');
  oben(d, form);
  d.showModal();
  // Fokus ins erste Feld, ohne zu scrollen. Der Dialog beginnt immer oben.
  $('spiel-felder').querySelector('input:not(:disabled)')?.focus({ preventScroll: true });
  oben(d, form);
}

// Setzt Scrollbereiche auf den Anfang, sonst bleibt die Position vom letzten Öffnen erhalten.
function oben(...els) {
  for (const el of els) el.scrollTop = 0;
}

// Eingabe aus dem Spiel in die Form-Vorgabe umwandeln (für Korrekturen)
function vorgabeAusEingabe(e) {
  return {
    art: e.art,
    aussetzer: e.aussetzer,
    re: e.re,
    augenRe: e.augenRe,
    ansagen: e.ansagen,
    absagen: { re: e.absagen.re === null ? '' : String(e.absagen.re), kontra: e.absagen.kontra === null ? '' : String(e.absagen.kontra) },
    sonder: e.sonder,
    karlchen: e.karlchen,
  };
}

function leseFormular() {
  const f = $('spiel-felder');
  const q = (sel) => [...f.querySelectorAll(sel)];
  const zahl = (id) => {
    const el = f.querySelector(id);
    if (!el || el.value.trim() === '') return null;
    return Number(el.value);
  };
  const augen = zahl('#f-augen');
  const wahl = (name) => Number(f.querySelector(`input[name="${name}"]:checked`)?.value ?? 0);
  const art = f.querySelector('input[name="art"]:checked')?.value || 'normal';
  const solo = art !== 'normal';
  const ohneSonder = { doppelkopf: 0, fuchs: 0 };
  return {
    art,
    aussetzer: q('input[name="aussetzer"]:checked').map((i) => Number(i.value)),
    re: q('input[name="re"]:checked').map((i) => Number(i.value)),
    augenRe: augen,
    ansagen: {
      re: Boolean(f.querySelector('input[name="ansage-re"]')?.checked),
      kontra: Boolean(f.querySelector('input[name="ansage-kontra"]')?.checked),
    },
    absagen: {
      re: f.querySelector('input[name="absage-re"]:checked')?.value || null,
      kontra: f.querySelector('input[name="absage-kontra"]:checked')?.value || null,
    },
    sonder: solo
      ? { re: { ...ohneSonder }, kontra: { ...ohneSonder } }
      : {
        re: { doppelkopf: wahl('dk-re'), fuchs: wahl('fuchs-re') },
        kontra: { doppelkopf: wahl('dk-kontra'), fuchs: wahl('fuchs-kontra') },
      },
    karlchen: solo ? null : f.querySelector('input[name="karlchen"]:checked')?.value || null,
  };
}

// Sperrt Absagen ohne eigene Ansage und die jeweils andere Seite bei Aussetzern
function aktualisiereSperren() {
  const f = $('spiel-felder');
  for (const p of ['re', 'kontra']) {
    const ansage = f.querySelector(`input[name="ansage-${p}"]`);
    for (const cb of f.querySelectorAll(`input[name="absage-${p}"]`)) {
      cb.disabled = !ansage.checked;
      if (!ansage.checked) cb.checked = false;
    }
  }
  const aussetzer = [...f.querySelectorAll('input[name="aussetzer"]')];
  const re = [...f.querySelectorAll('input[name="re"]')];
  const solo = (f.querySelector('input[name="art"]:checked')?.value || 'normal') !== 'normal';
  const m = MODI[zustand.modus];
  f.querySelector('#re-legend').textContent = solo ? 'Solospieler (genau 1 Spieler)' : `Re-Partei (genau ${m.re} Spieler)`;
  f.querySelector('#re-hint').textContent = solo
    ? 'Der Solospieler spielt allein gegen die drei anderen.'
    : 'Die übrigen Mitspielenden bilden die Kontra-Partei.';
  f.querySelector('label[for="f-augen"]').textContent = solo ? 'Augen des Solospielers' : 'Augen der Re-Partei';
  // Beim Solo heißt „Re“ der Solospieler, „Kontra“ die drei Gegner (TSR 2.4.7, 6.2.2)
  f.querySelector('#titel-re').textContent = solo ? 'Solospieler' : 'Re';
  f.querySelector('#titel-kontra').textContent = solo ? 'Gegner' : 'Kontra';
  for (const el of f.querySelectorAll('.sonder-teil')) el.hidden = solo;
  for (const cb of re) {
    const gesetzt = aussetzer.some((a) => a.checked && a.value === cb.value);
    cb.disabled = gesetzt;
    if (gesetzt) cb.checked = false;
  }
  for (const cb of aussetzer) {
    const gesetzt = re.some((r) => r.checked && r.value === cb.value);
    cb.disabled = gesetzt;
    if (gesetzt) cb.checked = false;
  }
}

function fehlerKategorie(msg) {
  if (/Augen/.test(msg)) return 'augen';
  if (/Absage|Ansage/.test(msg)) return 'absagen';
  if (/Sonder|Doppelk|Füchse|Fuchs|Karlchen/.test(msg)) return 'absagen';
  if (/Stich/.test(msg)) return 'sonder';
  return 'spieler';
}

function aktualisiereVorschau() {
  const f = $('spiel-felder');
  const eingabe = leseFormular();
  $('kontra-augen').textContent = eingabe.augenRe === null || Number.isNaN(eingabe.augenRe)
    ? '–'
    : String(MODI[zustand.modus].augen - eingabe.augenRe);
  for (const fs of f.querySelectorAll('[data-feld]')) fs.removeAttribute('aria-invalid');
  const vorschau = $('vorschau');
  const fehler = $('fehler');
  const speichern = $('btn-speichern');
  let grund = '';
  let ergebnis = null;
  if (eingabe.augenRe === null) {
    grund = 'Gib die Augen der Re-Partei ein.';
  } else {
    try {
      const bock = formEdit?.id
        ? (spielListe(zustand).find((x) => x.id === formEdit.id)?.bock ?? 1)
        : bockFaktorNaechstes(zustand);
      ergebnis = auswerten(eingabe, zustand.modus, bock);
    } catch (e) {
      grund = e.message;
    }
  }
  if (grund) {
    const kat = fehlerKategorie(grund);
    f.querySelector(`[data-feld="${kat}"]`)?.setAttribute('aria-invalid', 'true');
    fehler.textContent = `Eintragen nicht möglich: ${grund}`;
    fehler.hidden = false;
    vorschau.hidden = true;
    speichern.disabled = true;
    return;
  }
  fehler.hidden = true;
  fehler.textContent = '';
  speichern.disabled = false;
  vorschau.hidden = false;
  const namen = zustand.spieler;
  const solo = ergebnis.solo;
  const ohneSieger = ergebnis.sieger === null;
  // Punkte des Siegers: ein Spieler der Siegerpartei. Beim Solo ist das der Solospieler oder ein Gegner.
  const siegerIdx = ergebnis.sieger === 're'
    ? ergebnis.re[0]
    : namen.findIndex((_, i) => !ergebnis.re.includes(i) && !ergebnis.aussetzer.includes(i));
  const siegerPkt = ergebnis.delta[siegerIdx];
  const pktText = siegerPkt < 0 ? vorzeichen(siegerPkt) : String(siegerPkt);
  const sieg = ohneSieger
    ? 'Niemand gewinnt. Nur Punkte fürs Erreichen und Sonderpunkte zählen (DDV 7.1.3).'
    : solo
      ? (ergebnis.sieger === 're' ? `Der Solospieler gewinnt ${pktText} Pkt.` : `Die drei Gegner gewinnen ${pktText} Pkt.`)
      : `${PARTEI[ergebnis.sieger]} gewinnt ${pktText} Pkt.`;
  const re = ergebnis.re.map((i) => namen[i]).join(', ');
  const kontra = namen.filter((_, i) => !ergebnis.re.includes(i) && !ergebnis.aussetzer.includes(i)).join(', ');
  const aussetzt = ergebnis.aussetzer.map((i) => namen[i]).join(', ');
  const punkte = solo
    ? `Punkte Solospieler ${vorzeichen(ergebnis.delta[ergebnis.re[0]])}, jeder Gegner ${vorzeichen(-ergebnis.vRe)}, Aussetzende 0 (TSR 7.2.4).`
    : `Punkte je Spieler der Re-Partei ${vorzeichen(ergebnis.vRe)}, der Kontra-Partei ${vorzeichen(-ergebnis.vRe)}, Aussetzende 0.`;
  setHtml(
    vorschau,
    html`<p class="sieg">${sieg}</p><p class="small">Spielart: ${SPIELARTEN[ergebnis.art].name}</p>${ergebnis.bock === BOCK_FAKTOR ? html`<p class="small">Bockrunde: alle Punkte dieses Spiels zählen doppelt.</p>` : ''}${ergebnis.stichlos ? html`<p class="small">Keine Stiche: ${ergebnis.stichlos === 're' ? 'Re' : 'Kontra'} (aus den Augen abgeleitet)</p>` : ''}<p class="small">Augen ${solo ? 'Solospieler' : 'Re'} ${ergebnis.augen.re}, ${solo ? 'Gegner' : 'Kontra'} ${ergebnis.augen.kontra}</p><p class="small">${solo ? 'Solospieler' : 'Re'}: ${re}<br>${solo ? 'Gegner' : 'Kontra'}: ${kontra}${aussetzt ? html`<br>Setzt aus: ${aussetzt}` : ''}</p><p class="small">${punkte}</p><ul>${ergebnis.posten.map((p) => postenZeile(p, solo))}</ul>`,
  );
}

function eintragenAusFormular(ev) {
  ev.preventDefault();
  if (!zustand) return;
  const eingabe = leseFormular();
  try {
    if (formEdit?.id) {
      zustand = korrigieren(zustand, formEdit.id, eingabe);
      toast('Korrektur gespeichert');
    } else {
      zustand = eintragen(zustand, eingabe);
      toast('Spiel eingetragen');
    }
  } catch (e) {
    $('fehler').textContent = `Eintragen nicht möglich: ${e.message}`;
    $('fehler').hidden = false;
    return;
  }
  speichern();
  $('spiel-dialog').close();
  renderGame();
}

// Manuell über den Knopf unter „Spiel eintragen“. Ab dem nächsten Spiel zählen alle Punkte doppelt,
// bis jeder Mitspieler einmal gegeben hat. Rückgängig über „Letzte Aktion“.
function bockStartenKlick() {
  if (!zustand) return;
  try {
    zustand = bockStarten(zustand);
  } catch (e) {
    toast(e.message);
    return;
  }
  const bi = bockInfo(zustand);
  speichern();
  renderGame();
  toast(`Bockrunde gestartet, bis einschließlich Spiel ${bi.bisNr}`);
}

// ---------- Endstand ----------
function renderEnde() {
  if (!zustand) return;
  const rang = rangliste(zustand);
  const n = stand(zustand).spiele.length;
  $('ranking-mode').textContent = zustand.ziel ? `Ziel: ${zustand.ziel} Spiele` : 'Ohne Ziel';
  const sieger = rang.filter((r) => r.platz === 1);
  const info = n === 0
    ? 'Noch kein Spiel gespielt.'
    : sieger.length > 1
      ? `Geteilter Sieg: ${sieger.map((r) => r.name).join(' und ')}. ${nachSpielen(n)}.`
      : `Sieger: ${sieger[0].name}. ${nachSpielen(n)}.`;
  $('end-info').textContent = info;
  setHtml(
    $('ranking-body'),
    html`${rang.map((r) => html`<tr><td>${r.platz}</td><td><span class="dot" style="--sitz: var(--sitz-${r.index + 1})" aria-hidden="true"></span>${r.name}</td><td class="num">${vorzeichen(r.punkte)}</td><td class="num">${r.gespielt}</td></tr>`)}`,
  );
}

// ---------- Ereignisse ----------
async function undoKlick() {
  if (!zustand || zustand.ereignisse.length === 0) return;
  const letzte = zustand.ereignisse[zustand.ereignisse.length - 1];
  const text = {
    spiel: 'Das letzte Spiel wird entfernt.',
    korrektur: 'Die letzte Korrektur wird rückgängig gemacht.',
    loeschung: 'Das Löschen wird rückgängig gemacht.',
    beenden: 'Das Beenden wird rückgängig gemacht.',
  }[letzte.typ];
  if (!(await fragen({ titel: 'Letzte Aktion zurücknehmen?', text: `${text} Bist du sicher?`, ok: 'Zurücknehmen' }))) return;
  zustand = letzteAktionZurueck(zustand);
  speichern();
  renderGame();
  toast('Zurückgenommen');
}

async function beendenKlick() {
  if (!(await fragen({ titel: 'Spiel beenden?', text: 'Danach können keine Spiele mehr eingetragen werden. Korrigieren und Zurücknehmen bleiben möglich. Bist du sicher?', ok: 'Beenden' }))) return;
  zustand = beenden(zustand);
  speichern();
  renderGame();
}

// Die Startseite übernimmt Spielerzahl, Variante, Ziel und Namen des letzten Spiels.
function vorlageAusSpiel(z) {
  setup.anzahl = z.spieler.length;
  setup.variante = z.modus === 'sechsReDamen' ? 'sechsReDamen' : 'sechsAussetzen';
  setup.ziel = z.ziel === null ? '' : String(z.ziel);
  setup.namen = [...z.spieler, ...Array(MAX_PLAYERS).fill('')].slice(0, MAX_PLAYERS);
  setup.soli = [...(z.soli ?? STANDARD_SOLI)];
  setup.bockrunden = z.bockrunden !== false;
}

async function neuesSpielKlick() {
  if (zustand && zustand.ereignisse.length > 0 && !beendet(zustand)) {
    if (!(await fragen({ titel: 'Neues Spiel beginnen?', text: 'Das laufende Spiel wird verworfen. Bist du sicher?', ok: 'Verwerfen' }))) return;
  }
  if (zustand) vorlageAusSpiel(zustand);
  zustand = null;
  speichern();
  renderSetup();
  zeige('setup');
}

async function loeschenKlick(id) {
  if (!(await fragen({ titel: 'Spiel löschen?', text: 'Das Spiel fällt aus der Wertung. Mit „Letzte Aktion“ lässt sich das zurücknehmen. Bist du sicher?', ok: 'Löschen' }))) return;
  zustand = loeschen(zustand, id);
  speichern();
  renderGame();
  toast('Spiel gelöscht');
}

function rueckspiel() {
  zustand = neuesSpiel({ modus: zustand.modus, spieler: zustand.spieler, ziel: zustand.ziel, soli: zustand.soli, bockrunden: zustand.bockrunden });
  speichern();
  renderGame();
  zeige('game');
}

// ---------- Stepper (Halten und Tasten) ----------
function bindeStepper(container) {
  let timer = null;
  let intervall = null;
  const schritt = (b) => {
    const input = b.parentElement.querySelector('input[type="number"]');
    const d = Number(b.dataset.step);
    const min = Number(input.min);
    const max = Number(input.max);
    const alt = input.value === '' ? min : Number(input.value);
    const neu = clamp(alt + d, min, max);
    if (neu !== alt || input.value === '') {
      input.value = String(neu);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  const stop = () => {
    clearTimeout(timer);
    clearInterval(intervall);
    timer = null;
    intervall = null;
  };
  container.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button[data-step]');
    if (!b) return;
    e.preventDefault();
    schritt(b);
    stop();
    timer = setTimeout(() => {
      intervall = setInterval(() => schritt(b), 90);
    }, 400);
  });
  for (const ende of ['pointerup', 'pointerleave', 'pointercancel']) {
    container.addEventListener(ende, stop);
  }
  container.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-step]');
    if (b && e.detail === 0) schritt(b); // Tastatur: nur der Klick zählt
  });
}

// ---------- Einstellungen und Dienst ----------
async function sperreUmschalten(an) {
  einstellungen.sperre = an;
  speichernEinstellungen();
  await sperreSetzen(an);
  renderGame();
}

// ---------- Ereignisse verbinden ----------
function verbinde() {
  // Startseite
  $('setup-form').addEventListener('submit', (e) => {
    e.preventDefault();
    startSpiel();
  });
  $('count-options').addEventListener('change', (e) => {
    if (e.target.name === 'anzahl') {
      setup.anzahl = Number(e.target.value);
      renderSetup();
    }
  });
  $('variante-options').addEventListener('change', (e) => {
    if (e.target.name === 'variante') {
      setup.variante = e.target.value;
      renderSetup();
    }
  });
  $('ziel-options').addEventListener('change', (e) => {
    if (e.target.name === 'ziel') setup.ziel = e.target.value;
  });
  $('player-list').addEventListener('input', (e) => {
    const i = Number(e.target.dataset.name);
    if (!Number.isNaN(i)) setup.namen[i] = e.target.value;
  });
  $('solo-options').addEventListener('change', (e) => {
    if (e.target.name === 'solo') {
      const an = new Set([...$('solo-options').querySelectorAll('input:checked')].map((i) => i.value));
      setup.soli = SOLO_ARTEN.filter((k) => an.has(k));
    }
  });
  $('bock-an').addEventListener('change', (e) => {
    setup.bockrunden = e.target.checked;
  });
  $('keep-awake').addEventListener('change', (e) => sperreUmschalten(e.target.checked));
  $('btn-info').addEventListener('click', () => $('info-dialog').showModal());
  $('info-schliessen').addEventListener('click', () => $('info-dialog').close());
  $('btn-resume').addEventListener('click', () => {
    renderGame();
    zeige('game');
  });
  $('btn-discard').addEventListener('click', async () => {
    if (!(await fragen({ titel: 'Laufendes Spiel verwerfen?', text: 'Der Stand geht verloren. Bist du sicher?', ok: 'Verwerfen' }))) return;
    zustand = null;
    speichern();
    renderSetup();
  });

  // Spielansicht
  $('btn-undo').addEventListener('click', undoKlick);
  $('btn-beenden').addEventListener('click', beendenKlick);
  $('btn-new').addEventListener('click', neuesSpielKlick);
  $('btn-eintragen').addEventListener('click', () => oeffneDialog());
  $('btn-bock').addEventListener('click', bockStartenKlick);
  $('btn-endstand').addEventListener('click', () => {
    renderEnde();
    zeige('ende');
  });
  $('history').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-aktion]');
    if (!b) return;
    const id = Number(b.dataset.id);
    if (b.dataset.aktion === 'loeschen') {
      loeschenKlick(id);
    } else {
      const sp = stand(zustand).spiele.find((x) => x.id === id);
      if (sp) oeffneDialog({ id, vorgabe: sp.eingabe, titel: `Spiel ${sp.nr} korrigieren` });
    }
  });

  // Eintragen-Dialog
  const form = $('spiel-form');
  form.addEventListener('submit', eintragenAusFormular);
  form.addEventListener('input', () => {
    aktualisiereSperren();
    aktualisiereVorschau();
  });
  form.addEventListener('change', (e) => {
    // Beim Solo gibt es nur einen Solospieler. Die zuletzt angeklickte Person gewinnt.
    // Wechselt man auf ein Solo, bleibt die erste gewählte Person übrig.
    // Absagen je Partei und Karlchen: nur eine Wahl, auch über beide Parteien hinweg
    if (e.target.checked && (e.target.name === 'karlchen' || e.target.name.startsWith('absage-'))) {
      form.querySelectorAll(`input[name="${e.target.name}"]`).forEach((cb) => {
        if (cb !== e.target) cb.checked = false;
      });
    }
    const solo = (form.querySelector('input[name="art"]:checked')?.value || 'normal') !== 'normal';
    if (solo && (e.target.name === 're' && e.target.checked || e.target.name === 'art')) {
      const gewaehlt = [...form.querySelectorAll('input[name="re"]:checked')];
      const behalten = e.target.name === 're' ? e.target : gewaehlt[0];
      gewaehlt.forEach((cb) => {
        if (cb !== behalten) cb.checked = false;
      });
    }
    aktualisiereSperren();
    aktualisiereVorschau();
  });
  $('btn-abbrechen').addEventListener('click', () => $('spiel-dialog').close());
  bindeStepper($('spiel-felder'));

  // Endstand
  $('btn-rueckspiel').addEventListener('click', rueckspiel);
  $('btn-neu').addEventListener('click', neuesSpielKlick);
  $('btn-zurueck').addEventListener('click', () => {
    renderGame();
    zeige('game');
  });
}

// ---------- Start ----------
function start() {
  einstellungen = ladeEinstellungen();
  zustand = laden();
  if (zustand) vorlageAusSpiel(zustand);
  verbinde();
  renderSetup();
  // Wer ein Spiel hat, sieht auf der Startseite den Hinweis „Zurück zum laufenden Spiel“.
  if (einstellungen.sperre) sperreSetzen(true).then(() => renderGame());
  zeige('setup', false);
}

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

start();
