// Cronômetro do AMOR: Pomodoro (1.15.0) e cronômetro livre (1.14.0), compartilhados pela aba Cronômetro e
// pela pílula. Estado no localStorage (sobrevive a fechar o app); nada vai para o cofre.
// Pomodoro: foco → pausa curta → foco … e pausa longa a cada N focos. Rodando = endAt (ms); pausado = leftMs.
// O fim de cada etapa é avisado pelo main (notificação do Windows), porque coberto o Chromium segura os timers;
// a aba e a pílula chamam check() para avançar a etapa.
const KEY = 'amor.cronometro';
const listeners = new Set();

export const PHASES = {
  foco: { label: 'Foco', short: 'Foco' },
  curta: { label: 'Pausa curta', short: 'Pausa' },
  longa: { label: 'Pausa longa', short: 'Pausa longa' },
};
export const DEFAULT_CFG = { foco: 25, curta: 5, longa: 15, cada: 4, auto: false };

const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const num = (v, lo, hi, def) => (Number.isFinite(v) && v >= lo && v <= hi ? v : def);

function cleanCfg(c = {}) {
  return {
    foco: num(c.foco, 1, 180, DEFAULT_CFG.foco),
    curta: num(c.curta, 1, 60, DEFAULT_CFG.curta),
    longa: num(c.longa, 1, 120, DEFAULT_CFG.longa),
    cada: num(c.cada, 2, 12, DEFAULT_CFG.cada),
    auto: c.auto === true,
  };
}

function fresh() {
  return {
    mode: 'pomodoro',
    livre: { startedAt: null, accMs: 0, laps: [] },
    pomo: { phase: 'foco', endAt: null, leftMs: null, cycle: 0, waiting: false, day: todayKey(), count: 0, cfg: { ...DEFAULT_CFG } },
  };
}

function load() {
  const st = fresh();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s || typeof s !== 'object') return st;
    // 1.14.0 guardava só o cronômetro livre na raiz
    const l = s.livre || s;
    st.livre = {
      startedAt: Number.isFinite(l.startedAt) ? l.startedAt : null,
      accMs: Number.isFinite(l.accMs) ? Math.max(0, l.accMs) : 0,
      laps: Array.isArray(l.laps) ? l.laps.filter(Number.isFinite).slice(0, 200) : [],
    };
    if (s.mode === 'livre' || s.mode === 'pomodoro') st.mode = s.mode;
    else if (st.livre.accMs || st.livre.startedAt) st.mode = 'livre';
    const p = s.pomo;
    if (p && typeof p === 'object') {
      st.pomo = {
        phase: PHASES[p.phase] ? p.phase : 'foco',
        endAt: Number.isFinite(p.endAt) ? p.endAt : null,
        leftMs: Number.isFinite(p.leftMs) ? p.leftMs : null,
        cycle: num(p.cycle, 0, 1000, 0),
        waiting: p.waiting === true,
        day: typeof p.day === 'string' ? p.day : todayKey(),
        count: num(p.count, 0, 1000, 0),
        cfg: cleanCfg(p.cfg),
      };
    }
  } catch { /* estado corrompido: começa do zero */ }
  return st;
}

let state = load();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sem espaço: segue só na memória */ }
  for (const cb of listeners) { try { cb(); } catch (err) { console.error('[cronometro]', err); } }
}

export function subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); }
export const mode = () => state.mode;
export function setMode(m) { if ((m === 'pomodoro' || m === 'livre') && m !== state.mode) { state.mode = m; save(); } }

// Cronômetro livre ----------------------------------------------------------------------------
const L = () => state.livre;
export const isRunning = () => L().startedAt != null;
export const elapsed = (now = Date.now()) => L().accMs + (isRunning() ? Math.max(0, now - L().startedAt) : 0);
export const laps = () => L().laps.slice();
export function start() { if (!isRunning()) { L().startedAt = Date.now(); save(); } }
export function pause() { if (isRunning()) { L().accMs = elapsed(); L().startedAt = null; save(); } }
export function toggle() { if (isRunning()) pause(); else start(); }
export function reset() { state.livre = { startedAt: null, accMs: 0, laps: [] }; save(); }
export function lap() { if (isRunning()) { L().laps.push(elapsed()); save(); } }

// Pomodoro ------------------------------------------------------------------------------------
const P = () => state.pomo;
function rollDay() { if (P().day !== todayKey()) { P().day = todayKey(); P().count = 0; } }
export const cfg = () => ({ ...P().cfg });
export const phase = () => P().phase;
export const phaseMs = (ph = P().phase) => P().cfg[ph] * 60000;
export const pomoRunning = () => P().endAt != null;
export const pomoWaiting = () => P().waiting;
export function remaining(now = Date.now()) {
  if (pomoRunning()) return Math.max(0, P().endAt - now);
  return P().leftMs != null ? P().leftMs : phaseMs();
}
export const pomoStarted = () => pomoRunning() || (P().leftMs != null && P().leftMs < phaseMs());
export const cycle = () => P().cycle;
export function todayCount() { rollDay(); return P().count; }
export const endAt = () => P().endAt;

export function pomoStart() {
  if (pomoRunning()) return;
  P().endAt = Date.now() + remaining();
  P().leftMs = null;
  P().waiting = false;
  save();
}
export function pomoPause() {
  if (!pomoRunning()) return;
  P().leftMs = remaining();
  P().endAt = null;
  save();
}
export function pomoToggle() { if (pomoRunning()) pomoPause(); else pomoStart(); }

function goTo(ph, { autoStart = false, waiting = false } = {}) {
  P().phase = ph;
  P().leftMs = null;
  P().endAt = autoStart ? Date.now() + phaseMs(ph) : null;
  P().waiting = waiting && !autoStart;
}

// Depois do foco: pausa longa quando o ciclo fecha (cycle = cada), senão curta. Depois da longa o ciclo recomeça.
function nextPhase() {
  if (P().phase !== 'foco') {
    if (P().phase === 'longa') P().cycle = 0;
    return 'foco';
  }
  return P().cycle >= P().cfg.cada ? 'longa' : 'curta';
}

// Próxima etapa, sem mudar nada (para o texto do aviso).
export function upcoming() {
  if (P().phase !== 'foco') return 'foco';
  return P().cycle + 1 >= P().cfg.cada ? 'longa' : 'curta';
}

// Fim de uma etapa (chamado pelo aviso do main ou quando a tela percebe que acabou). Devolve a etapa que terminou.
export function check(now = Date.now()) {
  if (!pomoRunning() || P().endAt - now > 400) return null;
  const ended = P().phase;
  if (ended === 'foco') { rollDay(); P().count++; P().cycle++; }
  goTo(nextPhase(), { autoStart: P().cfg.auto, waiting: true });
  save();
  return ended;
}

// Pular: vai para a próxima etapa sem contar o foco como feito.
export function pomoSkip() { goTo(nextPhase()); save(); }
export function pomoChoose(ph) { if (PHASES[ph] && ph !== P().phase) { goTo(ph); save(); } }
// Reiniciar: volta ao começo do ciclo (o total de hoje fica).
export function pomoReset() { P().cycle = 0; goTo('foco'); save(); }
export function setCfg(c) {
  P().cfg = cleanCfg({ ...P().cfg, ...c });
  if (!pomoRunning() && !pomoStarted()) P().leftMs = null;
  save();
}

// Só para o teste automático (CENTRAL_SNAPSHOT_CRONOMETRO): faz a etapa atual acabar em `ms`.
export function debugEndIn(ms) { if (pomoRunning()) { P().endAt = Date.now() + ms; save(); } }

// Formato -------------------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
// "12:34" até 1 hora, depois "1:02:34"; com décimos: "12:34,5".
export function fmt(ms, tenths = false) {
  ms = Math.max(0, Math.floor(ms));
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const base = h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  return tenths ? `${base},${Math.floor(ms / 100) % 10}` : base;
}
// Contagem regressiva arredonda para cima (25:00 no começo, 00:01 no último segundo).
export const fmtDown = (ms) => fmt(Math.ceil(Math.max(0, ms) / 1000) * 1000);
