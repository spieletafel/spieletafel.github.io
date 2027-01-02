// Spiellogik für Doppelkopf. Ohne DOM, damit die Tests ohne Browser laufen.
// Grundlage: Turnier-Spielregeln des Deutschen Doppelkopf-Verbands (TSR, Stand 21.02.2026),
// Normalspiel und Soli. Fundstellen stehen in docs/regeln.md.
//
// Ein Spiel wird aus seinen Eingaben berechnet. Der Stand entsteht aus der Ereignisliste.

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 6;
export const AUGEN_GESAMT = 240; // TSR 2.2.1: 48 Karten, 60 Augen je Farbe (Standard; je Modus siehe MODI)
export const MAX_NAME_LAENGE = 20;
export const STORAGE_KEY = 'doppelkopf-zaehler:v1';
export const ZIELE = [null, 24, 30]; // Spiele je Runde; null = ohne Ziel

// Spielmodi. `aussetzen` Spieler setzen je Spiel aus, `re` ist die Größe der Re-Partei.
// `solo`: in diesem Modus gibt es Soli. Für „drei Re-Damen“ regelt der DDV-Text nichts dazu.
export const MODI = {
  // `augen`: Augen je Spiel. 240 bei 48 Karten (TSR 2.2.1). Sechs Spieler mit drei Re-Damen: 360 bei 72 Karten.
  // `maxDoppelkopf`, `maxFuchs`: höchstens so viele Doppelköpfe und Füchse je Spiel, beide Parteien zusammen.
  // 240 Augen: 4 und 2 (Vorgabe). 360 Augen: die 240-Werte im Verhältnis 360:240, also 6 und 3 (Annahme).
  vier: { spieler: 4, aussetzen: 0, re: 2, augen: 240, maxDoppelkopf: 4, maxFuchs: 2, solo: true, name: 'Vier Spieler' },
  fuenf: { spieler: 5, aussetzen: 1, re: 2, augen: 240, maxDoppelkopf: 4, maxFuchs: 2, solo: true, name: 'Fünf Spieler, der Geber setzt aus' },
  sechsAussetzen: { spieler: 6, aussetzen: 2, re: 2, augen: 240, maxDoppelkopf: 4, maxFuchs: 2, solo: true, name: 'Sechs Spieler, zwei setzen aus' },
  sechsReDamen: { spieler: 6, aussetzen: 0, re: 3, augen: 360, maxDoppelkopf: 6, maxFuchs: 3, solo: false, name: 'Sechs Spieler, drei Re-Damen' },
};

// Spielarten. `normal` ist das Normalspiel; die anderen sind Soli (TSR 2.3.3).
// Alle sieben Soli gibt es laut TSR, deshalb sind sie standardmäßig eingeschaltet.
export const SPIELARTEN = {
  normal: { name: 'Normalspiel', fundstelle: 'TSR 2.3.4' },
  'farbe-kreuz': { name: 'Farbsolo Kreuz', fundstelle: 'TSR 2.3.3, 2.3.5' },
  'farbe-pik': { name: 'Farbsolo Pik', fundstelle: 'TSR 2.3.3, 2.3.5' },
  'farbe-herz': { name: 'Farbsolo Herz', fundstelle: 'TSR 2.3.3, 2.3.5' },
  'farbe-karo': { name: 'Farbsolo Karo', fundstelle: 'TSR 2.3.3, 2.3.5' },
  dame: { name: 'Damensolo', fundstelle: 'TSR 2.3.3, 2.3.6' },
  bube: { name: 'Bubensolo', fundstelle: 'TSR 2.3.3, 2.3.6' },
  fleischlos: { name: 'Fleischloser (Asse-Solo)', fundstelle: 'TSR 2.3.3, 2.3.7' },
};
export const SOLO_ARTEN = Object.keys(SPIELARTEN).filter((k) => k !== 'normal');
export const STANDARD_SOLI = SOLO_ARTEN;

// Absagen (TSR 6.3.1). `ziel` ist die Augenzahl, die die absagende Partei braucht.
// `gegen` ist die Schwelle für den Zusatzpunkt „erreicht gegen Absage“ (TSR 7.2.2 e/f).
export const ABSAGEN = {
  90: { name: 'keine 90', ziel: 151, gegen: 120 },
  60: { name: 'keine 60', ziel: 181, gegen: 90 },
  30: { name: 'keine 30', ziel: 211, gegen: 60 },
  schwarz: { name: 'schwarz', ziel: null, gegen: 30 },
};

const ABSAGE_STUFEN = ['90', '60', '30', 'schwarz'];

// Alle Stufen, die in einer Absage stecken. Wer „keine 60“ sagt, hat „keine 90“ mit abgesagt:
// Übersprungene Stufen werden in die Abrechnung einbezogen (TSR 6.4.3).
export const absageStufen = (absage) =>
  absage === null ? [] : ABSAGE_STUFEN.slice(0, ABSAGE_STUFEN.indexOf(String(absage)) + 1);

const PARTEIEN = ['re', 'kontra'];
const PARTEI_NAME = { re: 'Re', kontra: 'Kontra' };
const MINUS = '\u2212';

export const gegenpartei = (p) => (p === 're' ? 'kontra' : 're');

// Gewinnschwelle der Re-Partei: die Hälfte plus 1 Auge. Nur Kontra angesagt: die Hälfte (TSR 7.1.1 Nr. 1, 7.1.2 Nr. 2, 4).
// Bei 240 Augen ergibt das 121 und 120, wie im DDV-Text.
export const gewinnschwelle = (gesamt, nurKontra) => (nurKontra ? gesamt / 2 : gesamt / 2 + 1);

// „Keine Stiche“ wird nicht mehr abgefragt, sondern aus den Augen abgeleitet:
// 0 Augen der Re-Partei heißt Re ohne Stich, alle Augen heißt Kontra ohne Stich.
export const stichlosAus = (augenRe, gesamt) => (augenRe === 0 ? 're' : augenRe === gesamt ? 'kontra' : null);

export function pluralSpiele(n) {
  return n === 1 ? '1 Spiel' : `${n} Spiele`;
}

// Negieren ohne -0 (sonst zeigt die Anzeige „-0“)
const negiere = (n) => (n === 0 ? 0 : -n);

// Dativ: „Nach 1 Spiel“, „Nach 3 Spielen“
export function nachSpielen(n) {
  return n === 1 ? 'Nach 1 Spiel' : `Nach ${n} Spielen`;
}

export function vorzeichen(n) {
  if (n === 0) return '0';
  return n > 0 ? `+${n}` : `${MINUS}${Math.abs(n)}`;
}

// Eingabe prüfen und auf Standardwerte bringen. Wirft RangeError mit deutscher Meldung.
export function pruefeSpiel(eingabe, modus) {
  const m = MODI[modus];
  if (!m) throw new RangeError('Unbekannter Spielmodus.');
  const s = normalisiereEingabe(eingabe);
  const n = m.spieler;
  const solo = s.art !== 'normal';

  if (!SPIELARTEN[s.art]) throw new RangeError('Unbekannte Spielart.');
  if (solo && !m.solo) throw new RangeError('In diesem Modus gibt es keine Soli.');

  const istIndex = (i) => Number.isInteger(i) && i >= 0 && i < n;
  if (!s.aussetzer.every(istIndex) || !s.re.every(istIndex)) {
    throw new RangeError('Ein Spieler ist ungültig gewählt.');
  }
  if (new Set([...s.aussetzer, ...s.re]).size !== s.aussetzer.length + s.re.length) {
    throw new RangeError('Ein Spieler kann nicht zugleich aussetzen und mitspielen.');
  }
  if (s.aussetzer.length !== m.aussetzen) {
    throw new RangeError(
      m.aussetzen === 0
        ? 'Bei diesem Modus setzt niemand aus.'
        : m.aussetzen === 1
          ? 'Wähle genau 1 Spieler, der aussetzt.'
          : `Wähle genau ${m.aussetzen} Spieler, die aussetzen.`,
    );
  }
  if (solo) {
    if (s.re.length !== 1) throw new RangeError('Beim Solo spielt genau 1 Spieler allein (Solospieler).');
    if (s.karlchen !== null || PARTEIEN.some((p) => s.sonder[p].doppelkopf > 0 || s.sonder[p].fuchs > 0)) {
      throw new RangeError('Beim Solo gibt es keine Sonderpunkte (TSR 7.2.4).');
    }
  } else if (s.re.length !== m.re) {
    throw new RangeError(`Wähle genau ${m.re} Spieler für die Re-Partei.`);
  }
  const gesamt = m.augen;
  if (!Number.isInteger(s.augenRe) || s.augenRe < 0 || s.augenRe > gesamt) {
    throw new RangeError(`Die Augen der Re-Partei liegen zwischen 0 und ${gesamt}.`);
  }
  s.stichlos = stichlosAus(s.augenRe, gesamt);
  for (const p of PARTEIEN) {
    const a = s.absagen[p];
    if (a !== null && !ABSAGEN[a]) throw new RangeError('Unbekannte Absage.');
    if (a !== null && !s.ansagen[p]) {
      throw new RangeError(
        `Eine Absage ist nur zulässig, wenn die eigene Partei vorher angesagt hat (TSR 6.3.2). ${PARTEI_NAME[p]} hat nicht angesagt.`,
      );
    }
  }
  for (const p of PARTEIEN) {
    const so = s.sonder[p];
    if (!Number.isInteger(so.doppelkopf) || so.doppelkopf < 0 || so.doppelkopf > m.maxDoppelkopf) {
      throw new RangeError(`Doppelköpfe: 0 bis ${m.maxDoppelkopf} sind möglich.`);
    }
    if (!Number.isInteger(so.fuchs) || so.fuchs < 0 || so.fuchs > m.maxFuchs) {
      throw new RangeError(`Füchse: 0 bis ${m.maxFuchs} sind möglich.`);
    }
    if (s.stichlos === p && (so.doppelkopf > 0 || so.fuchs > 0)) {
      throw new RangeError(`${PARTEI_NAME[p]} hat keinen Stich und kann deshalb keine Sonderpunkte aus Stichen haben.`);
    }
  }
  const dkGesamt = PARTEIEN.reduce((a, p) => a + s.sonder[p].doppelkopf, 0);
  if (dkGesamt > m.maxDoppelkopf) {
    throw new RangeError(`Es gibt höchstens ${m.maxDoppelkopf} Doppelköpfe in einem Spiel.`);
  }
  const fuchsGesamt = PARTEIEN.reduce((a, p) => a + s.sonder[p].fuchs, 0);
  if (fuchsGesamt > m.maxFuchs) {
    throw new RangeError(`Es gibt höchstens ${m.maxFuchs} Füchse in einem Spiel.`);
  }
  if (s.karlchen !== null && !PARTEIEN.includes(s.karlchen)) {
    throw new RangeError('Unbekannte Angabe zum Karlchen.');
  }
  if (s.karlchen !== null && s.karlchen === s.stichlos) {
    throw new RangeError('Die Partei ohne Stich kann den letzten Stich nicht mit dem Karlchen gemacht haben.');
  }
  return s;
}

function normalisiereEingabe(e = {}) {
  const absage = (x) => {
    if (x === null || x === undefined || x === '') return null;
    if (x === 'schwarz') return 'schwarz';
    const zahl = Number(x);
    return Number.isFinite(zahl) ? zahl : x;
  };
  const sonder = (x = {}) => ({
    doppelkopf: Number(x.doppelkopf ?? 0),
    fuchs: Number(x.fuchs ?? 0),
  });
  return {
    art: e.art ?? 'normal', // ältere Einträge ohne Spielart sind Normalspiele
    aussetzer: [...(e.aussetzer ?? [])].map(Number),
    re: [...(e.re ?? [])].map(Number),
    augenRe: Number(e.augenRe),
    ansagen: { re: Boolean(e.ansagen?.re), kontra: Boolean(e.ansagen?.kontra) },
    absagen: { re: absage(e.absagen?.re), kontra: absage(e.absagen?.kontra) },
    sonder: { re: sonder(e.sonder?.re), kontra: sonder(e.sonder?.kontra) },
    karlchen: e.karlchen ?? null,
  };
}

// Sieger nach TSR 7.1. Liefert 're', 'kontra' oder null (niemand, TSR 7.1.3).
export function ermittleSieger(augen, { ansagen, absagen, stichlos }) {
  const gewinner = [];
  for (const p of PARTEIEN) {
    const q = gegenpartei(p);
    const eigene = absagen[p];
    const gegen = absagen[q];
    if (eigene !== null) {
      // Gewinnregeln 5 und 6 (eigene Absage)
      const gewonnen = eigene === 'schwarz' ? stichlos === q : augen[p] >= ABSAGEN[eigene].ziel;
      if (gewonnen) gewinner.push(p);
    } else if (gegen !== null) {
      // Gewinnregeln 7 und 8 (Absage der Gegenpartei); nur ohne eigene Absage
      const gewonnen = gegen === 'schwarz' ? stichlos !== p : augen[p] >= gegen;
      if (gewonnen) gewinner.push(p);
    }
  }
  if (gewinner.length > 1) {
    throw new RangeError('Die Angaben widersprechen sich: Beide Parteien hätten gewonnen.');
  }
  if (gewinner.length === 1) return gewinner[0];
  if (absagen.re !== null || absagen.kontra !== null) return null; // TSR 7.1.3
  // Ohne Absage: Gewinnregeln 1 bis 4. Nur Kontra angesagt verschiebt die Schwelle.
  const nurKontra = ansagen.kontra && !ansagen.re;
  return augen.re >= gewinnschwelle(augen.re + augen.kontra, nurKontra) ? 're' : 'kontra';
}

// Berechnet ein Spiel. Liefert Augen, Sieger, Punkte für die Re-Partei, Punkte je Spieler
// und den Rechenweg (posten) für die Anzeige.
// `bock`: Faktor für Bockrunden, 1 oder BOCK_FAKTOR. Er gilt für alle Punkte dieses Spiels.
export function auswerten(eingabe, modus, bock = 1) {
  const s = pruefeSpiel(eingabe, modus);
  const augen = { re: s.augenRe, kontra: MODI[modus].augen - s.augenRe };
  const sieger = ermittleSieger(augen, s);
  const solo = s.art !== 'normal';

  // Sonderpunkte (TSR 7.2.3). Nur beim Normalspiel. Die Gegenpartei gewonnen: 1 Punkt gegen die Kreuz-Damen.
  const sonder = { re: 0, kontra: 0 };
  const posten = [];
  if (!solo) {
    for (const p of PARTEIEN) {
      const so = s.sonder[p];
      if (so.doppelkopf > 0) {
        sonder[p] += so.doppelkopf;
        posten.push({ seite: 'sonder', partei: p, wert: so.doppelkopf, text: `Doppelkopf (${so.doppelkopf}×)` });
      }
      if (so.fuchs > 0) {
        sonder[p] += so.fuchs;
        posten.push({ seite: 'sonder', partei: p, wert: so.fuchs, text: `Fuchs gefangen (${so.fuchs}×)` });
      }
      if (s.karlchen === p) {
        sonder[p] += 1;
        posten.push({ seite: 'sonder', partei: p, wert: 1, text: 'Karlchen (Kreuz-Bube macht den letzten Stich)' });
      }
    }
    if (sieger === 'kontra') {
      sonder.kontra += 1;
      posten.push({ seite: 'sonder', partei: 'kontra', wert: 1, text: 'Gegen die Kreuz-Damen gewonnen' });
    }
  }
  const netto = sonder.re - sonder.kontra; // TSR 7.2.3: Sonderpunkte werden zuerst verrechnet

  // Erreicht gegen Absage (TSR 7.2.2 e/f): je abgesagter Stufe ein Punkt, auch für übersprungene (6.4.3)
  const erreicht = (p) =>
    absageStufen(s.absagen[gegenpartei(p)])
      .filter((stufe) => augen[p] >= ABSAGEN[stufe].gegen)
      .map((stufe) => ({
        seite: p,
        text: `${PARTEI_NAME[p]} erreicht ${ABSAGEN[stufe].gegen} Augen gegen „${ABSAGEN[stufe].name}“`,
        wert: 1,
      }));

  let vRe;
  if (sieger) {
    const l = gegenpartei(sieger);
    const punkte = [];
    punkte.push({ seite: sieger, text: 'Gewonnen (Grundwert)', wert: 1 });
    if (augen[l] < 90) punkte.push({ seite: sieger, text: `${PARTEI_NAME[l]} unter 90 gespielt`, wert: 1 });
    if (augen[l] < 60) punkte.push({ seite: sieger, text: `${PARTEI_NAME[l]} unter 60 gespielt`, wert: 1 });
    if (augen[l] < 30) punkte.push({ seite: sieger, text: `${PARTEI_NAME[l]} unter 30 gespielt`, wert: 1 });
    if (s.stichlos === l) punkte.push({ seite: sieger, text: `${PARTEI_NAME[l]} schwarz gespielt`, wert: 1 });
    for (const p of PARTEIEN) {
      if (s.ansagen[p]) punkte.push({ seite: sieger, text: `${PARTEI_NAME[p]} angesagt`, wert: 2 });
    }
    for (const p of PARTEIEN) {
      for (const stufe of absageStufen(s.absagen[p])) {
        punkte.push({ seite: sieger, text: `${PARTEI_NAME[p]} hat „${ABSAGEN[stufe].name}“ abgesagt`, wert: 1 });
      }
    }
    punkte.push(...erreicht(sieger));
    const summe = punkte.reduce((a, x) => a + x.wert, 0);
    const wertGewinner = summe + (sieger === 're' ? netto : -netto);
    vRe = sieger === 're' ? wertGewinner : negiere(wertGewinner);
    posten.unshift(...punkte);
  } else {
    // Niemand gewinnt (TSR 7.1.3): nur Punkte für das Erreichen und Sonderpunkte
    posten.unshift(...erreicht('re'), ...erreicht('kontra'));
    vRe = erreicht('re').length - erreicht('kontra').length + netto;
  }

  // Jeder Spieler: Plus für die Siegerpartei, Minus für die Verlierer, 0 beim Aussetzen (TSR 10.1.2).
  // Beim Solo zählt der Solospieler dreifach, jeder der drei Gegner einfach (TSR 7.2.4).
  // Die Summe ist damit immer 0.
  const kontraZahl = MODI[modus].spieler - MODI[modus].aussetzen - s.re.length;
  const faktor = kontraZahl / s.re.length;
  const delta = Array.from({ length: MODI[modus].spieler }, (_, i) => {
    if (s.aussetzer.includes(i)) return 0;
    return s.re.includes(i) ? vRe * faktor : negiere(vRe);
  });

  return {
    art: s.art, solo, augen, sieger, stichlos: s.stichlos,
    vRe: vRe * bock, faktor, delta: delta.map((d) => d * bock), bock,
    posten, sonder, aussetzer: s.aussetzer, re: s.re,
  };
}

// Standardmäßig setzt nur der Geber aus (fünf Spieler) oder das Paar, das der Reihe nach wechselt.
export function vorschlagAussetzer(modus, rundenNr) {
  const m = MODI[modus];
  if (m.aussetzen === 0) return [];
  if (m.aussetzen === 1) return [rundenNr % m.spieler];
  const paare = m.spieler / m.aussetzen;
  const k = rundenNr % paare;
  return Array.from({ length: m.aussetzen }, (_, i) => k * m.aussetzen + i);
}

export const BOCK_FAKTOR = 2;

// Der Geber wechselt mit jedem Spiel: Spiel 1 gibt Platz 0, Spiel 2 Platz 1 und so weiter.
export function geberVon(modus, nr) {
  return (nr - 1) % MODI[modus].spieler;
}

// Bockrunde: Ab dem Spiel nach dem Auslöser zählen alle Punkte doppelt, bis jeder Mitspieler einmal
// gegeben hat. Das sind so viele Spiele wie Spieler, und das letzte davon zählt noch doppelt.
// Eine laufende Bockrunde wird nicht verschachtelt. Liefert für das nächste Spiel die Daten oder null.
export function bockInfo(state) {
  const liste = spielListe(state);
  const nr = liste.length + 1;
  const n = MODI[state.modus].spieler;
  for (const e of state.ereignisse) {
    if (e.typ !== 'bock') continue;
    const a = liste.find((x) => x.id === e.ausloeser);
    if (a && nr > a.nr && nr <= a.nr + n) {
      return { ausloeserNr: a.nr, bisNr: a.nr + n };
    }
  }
  return null;
}

// Faktor für das nächste Spiel.
export function bockFaktorNaechstes(state) {
  return bockInfo(state) ? BOCK_FAKTOR : 1;
}

// Ob die Bockrunde nach diesem Spiel angeboten werden soll: Nullspiel (keine Stiche) oder verlorenes Solo
// gelten als üblicher Auslöser (Hausregel, nicht in den TSR).
export function bockVorschlag(eingabe, modus) {
  const e = auswerten(eingabe, modus);
  return e.stichlos !== null || (e.solo && e.sieger === 'kontra');
}

// Startet eine Bockrunde nach dem zuletzt eingetragenen Spiel.
export function bockStarten(state) {
  if (!state.bockrunden) throw new RangeError('Bockrunden sind in dieser Runde ausgeschaltet.');
  if (beendet(state)) throw new RangeError('Das Spiel ist beendet.');
  const liste = spielListe(state);
  if (liste.length === 0) throw new RangeError('Vor der ersten Bockrunde muss ein Spiel eingetragen sein.');
  if (bockInfo(state)) throw new RangeError('Es läuft schon eine Bockrunde.');
  return hinzu(state, { typ: 'bock', ausloeser: liste[liste.length - 1].id });
}

// `soli`: die vom Spielleiter erlaubten Soli (Schlüssel aus SOLO_ARTEN). Standard: alle.
// `bockrunden`: ob Bockrunden angeboten werden. Standard: an.
export function neuesSpiel({ modus, spieler, ziel = null, soli = STANDARD_SOLI, bockrunden = true }) {
  const m = MODI[modus];
  if (!m) throw new RangeError('Unbekannter Spielmodus.');
  if (!Array.isArray(spieler) || spieler.length !== m.spieler) {
    throw new RangeError(`Für ${m.name} braucht es genau ${m.spieler} Namen.`);
  }
  if (!ZIELE.includes(ziel)) throw new RangeError('Unbekanntes Ziel.');
  const namen = spieler.map((n, i) => String(n ?? '').trim().slice(0, MAX_NAME_LAENGE) || `Spieler ${i + 1}`);
  return { version: 1, modus, spieler: namen, ziel, soli: leseSoli(soli), bockrunden: bockrunden !== false, ereignisse: [], naechsteId: 1 };
}

// Nur bekannte Soli, in fester Reihenfolge. Unbekannte Einträge fallen weg.
function leseSoli(liste) {
  if (!Array.isArray(liste)) return [...STANDARD_SOLI];
  return SOLO_ARTEN.filter((k) => liste.includes(k));
}

function hinzu(state, ereignis) {
  return {
    ...state,
    ereignisse: [...state.ereignisse, { ...ereignis, id: state.naechsteId }],
    naechsteId: state.naechsteId + 1,
  };
}

// Ein neues Solo ist nur erlaubt, wenn der Spielleiter es eingeschaltet hat.
// Ein bereits eingetragenes Solo bleibt korrigierbar, auch wenn es inzwischen ausgeschaltet ist.
function pruefeErlaubt(state, s, bisher = null) {
  if (s.art === 'normal') return;
  if (bisher && bisher.art === s.art) return;
  if (!(state.soli ?? STANDARD_SOLI).includes(s.art)) {
    throw new RangeError(`${SPIELARTEN[s.art].name} ist in dieser Runde ausgeschaltet.`);
  }
}

export function eintragen(state, eingabe) {
  if (beendet(state)) throw new RangeError('Das Spiel ist beendet. Du kannst nur noch korrigieren oder zurücknehmen.');
  const s = pruefeSpiel(eingabe, state.modus);
  pruefeErlaubt(state, s);
  return hinzu(state, { typ: 'spiel', eingabe: s, bock: bockFaktorNaechstes(state) });
}

export function korrigieren(state, id, eingabe) {
  const ziel = state.ereignisse.find((e) => e.id === id && e.typ === 'spiel');
  if (!ziel) throw new RangeError('Dieses Spiel gibt es nicht mehr.');
  const s = pruefeSpiel(eingabe, state.modus);
  const bisher = spielListe(state).find((x) => x.id === id)?.eingabe ?? null;
  pruefeErlaubt(state, s, bisher);
  return hinzu(state, { typ: 'korrektur', ziel: id, eingabe: s });
}

export function loeschen(state, id) {
  const ziel = state.ereignisse.find((e) => e.id === id && e.typ === 'spiel');
  if (!ziel) throw new RangeError('Dieses Spiel gibt es nicht mehr.');
  return hinzu(state, { typ: 'loeschung', ziel: id });
}

export function beenden(state) {
  if (beendet(state)) return state;
  return hinzu(state, { typ: 'beenden' });
}

// Entfernt das letzte Ereignis, auch eine Korrektur, Löschung oder das Beenden.
export function letzteAktionZurueck(state) {
  if (state.ereignisse.length === 0) return state;
  return { ...state, ereignisse: state.ereignisse.slice(0, -1) };
}

// Die Spiele in Reihenfolge, mit allen Korrekturen angewendet. Gelöschte Spiele fehlen.
export function spielListe(state) {
  const liste = [];
  const nach = new Map();
  for (const e of state.ereignisse) {
    if (e.typ === 'spiel') {
      const eintrag = { id: e.id, eingabe: e.eingabe, bock: e.bock ?? 1, korrigiert: false, geloescht: false };
      liste.push(eintrag);
      nach.set(e.id, eintrag);
    } else if (e.typ === 'korrektur') {
      const t = nach.get(e.ziel);
      if (t) {
        t.eingabe = e.eingabe;
        t.korrigiert = true;
      }
    } else if (e.typ === 'loeschung') {
      const t = nach.get(e.ziel);
      if (t) t.geloescht = true;
    }
  }
  const sichtbar = liste.filter((x) => !x.geloescht);
  sichtbar.forEach((x, i) => {
    x.nr = i + 1;
  });
  return sichtbar;
}

export function beendet(state) {
  if (state.ereignisse.some((e) => e.typ === 'beenden')) return true;
  return state.ziel !== null && spielListe(state).length >= state.ziel;
}

// Stand je Spieler: Punkte, Anzahl der gespielten Spiele, und je Spiel die Auswertung.
export function stand(state) {
  const spiele = spielListe(state).map((sp) => ({ ...sp, ergebnis: auswerten(sp.eingabe, state.modus, sp.bock) }));
  const punkte = state.spieler.map(() => 0);
  const gespielt = state.spieler.map(() => 0);
  for (const sp of spiele) {
    sp.ergebnis.delta.forEach((d, i) => {
      punkte[i] += d;
    });
    state.spieler.forEach((_, i) => {
      if (!sp.ergebnis.aussetzer.includes(i)) gespielt[i] += 1;
    });
  }
  return { spiele, punkte, gespielt };
}

// Rangliste: höchste Punkte zuerst. Gleiche Stände teilen sich einen Platz.
export function rangliste(state) {
  const { punkte, gespielt } = stand(state);
  const eintraege = state.spieler.map((name, index) => ({
    index,
    name,
    punkte: punkte[index],
    gespielt: gespielt[index],
  }));
  eintraege.sort((a, b) => b.punkte - a.punkte || a.index - b.index);
  for (const e of eintraege) {
    e.platz = 1 + eintraege.filter((x) => x.punkte > e.punkte).length;
  }
  return eintraege;
}

// Prüft einen gespeicherten Stand. Fehlende Felder bekommen einen Standardwert,
// beschädigte Ereignisse werden verworfen. Ganz unbrauchbare Daten ergeben null.
export function normalisiereZustand(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const m = MODI[raw.modus];
  if (!m || !Array.isArray(raw.spieler) || raw.spieler.length !== m.spieler) return null;
  const ereignisse = [];
  for (const e of Array.isArray(raw.ereignisse) ? raw.ereignisse : []) {
    if (!e || typeof e !== 'object' || !Number.isInteger(e.id)) continue;
    try {
      if (e.typ === 'spiel') {
        ereignisse.push({
          id: e.id, typ: 'spiel', eingabe: pruefeSpiel(e.eingabe, raw.modus), bock: e.bock === BOCK_FAKTOR ? BOCK_FAKTOR : 1,
        });
      } else if (e.typ === 'korrektur') {
        ereignisse.push({ id: e.id, typ: 'korrektur', ziel: e.ziel, eingabe: pruefeSpiel(e.eingabe, raw.modus) });
      } else if (e.typ === 'loeschung') {
        ereignisse.push({ id: e.id, typ: 'loeschung', ziel: e.ziel });
      } else if (e.typ === 'bock' && Number.isInteger(e.ausloeser)) {
        ereignisse.push({ id: e.id, typ: 'bock', ausloeser: e.ausloeser });
      } else if (e.typ === 'beenden') {
        ereignisse.push({ id: e.id, typ: 'beenden' });
      }
    } catch {
      // ungültiges Ereignis verwerfen
    }
  }
  const hoechste = ereignisse.reduce((a, e) => Math.max(a, e.id), 0);
  return {
    version: 1,
    modus: raw.modus,
    spieler: raw.spieler.map((n, i) => String(n ?? '').slice(0, MAX_NAME_LAENGE) || `Spieler ${i + 1}`),
    ziel: ZIELE.includes(raw.ziel) ? raw.ziel : null, // älterer Stand ohne Ziel: ohne Ziel
    soli: leseSoli(raw.soli), // älterer Stand ohne Soli-Liste: alle Soli an
    bockrunden: raw.bockrunden !== false, // älterer Stand ohne Schalter: an
    ereignisse,
    naechsteId: Math.max(Number(raw.naechsteId) || 1, hoechste + 1),
  };
}

export function ladeZustand(text) {
  try {
    return normalisiereZustand(JSON.parse(text));
  } catch {
    return null;
  }
}
