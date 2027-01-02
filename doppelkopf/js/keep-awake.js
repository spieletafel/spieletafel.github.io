// Bildschirm wachhalten über die Wake-Lock-API. Ohne Unterstützung bleibt der Schalter aus.
// Die Sperre fällt beim Wechsel in einen anderen Tab weg und wird beim Zurückkehren neu angefordert.

let sperre = null;
let gewuenscht = false;

export function sperreUnterstuetzt() {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator && window.isSecureContext;
}

export function sperreAktiv() {
  return sperre !== null;
}

export async function sperreSetzen(an) {
  gewuenscht = an;
  if (!an) {
    await freigeben();
    return false;
  }
  return anfordern();
}

async function anfordern() {
  if (!sperreUnterstuetzt() || !gewuenscht || sperre) return sperre !== null;
  try {
    sperre = await navigator.wakeLock.request('screen');
    sperre.addEventListener('release', () => {
      sperre = null;
    });
    return true;
  } catch {
    return false;
  }
}

async function freigeben() {
  if (!sperre) return;
  try {
    await sperre.release();
  } catch {
    // schon freigegeben
  }
  sperre = null;
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && gewuenscht) anfordern();
  });
}
