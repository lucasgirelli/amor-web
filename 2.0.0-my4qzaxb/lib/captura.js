// Captura rápida com datas em português (1.29.0; base da 2.0.0, que foi desfeita). Função pura, testada em
// scripts/teste-captura.mjs. Ideia tirada do dayGLANCE e do Compass (campo rápido que entende datas e #tags).
//   "pagar boleto sexta #financas !"  ->  { title: 'pagar boleto', due: <próxima sexta>, prio: 'alta', category: 'financas' }
// Entende, além do formato do arquivo (📅 2026-11-20, ⏫, 🔽, ⭐, 📌, #tag):
//   hoje · amanhã · depois de amanhã · segunda…domingo (também seg, ter, qua, qui, sex, sáb, dom, "que vem")
//   semana que vem / próxima semana (segunda) · fim de semana (sábado) · em N dias / daqui a N dias
//   dia 15 (o próximo dia 15) · 20/12 · 20/12/27 · ! (prioridade alta) · #categoria com ou sem acento (#estágio)
// Para não comer palavras do título ("pagar a conta de hoje do mercado"), as datas por extenso só contam no
// começo ou no fim da frase; datas com barra (20/12) contam em qualquer lugar.
import { parseTaskText, CATEGORIES } from './organizador.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const CATS = new Map(CATEGORIES.map((c) => [fold(c.id), c.id]));
for (const c of CATEGORIES) CATS.set(fold(c.label), c.id); // #Estágio, #Saúde, #Finanças

// Dia da semana (0 = domingo) pelo nome, já sem acento.
const WEEKDAY = new Map([
  ['domingo', 0], ['dom', 0], ['segunda', 1], ['seg', 1], ['terca', 2], ['ter', 2], ['quarta', 3], ['qua', 3],
  ['quinta', 4], ['qui', 4], ['sexta', 5], ['sex', 5], ['sabado', 6], ['sab', 6],
]);
const nextWeekday = (base, wd) => { let diff = (wd - base.getDay() + 7) % 7; if (diff === 0) diff = 7; return plus(base, diff); };

const PRE = '(?:(?:para|pra|at[eé]|na|no|nesta|neste|nessa|nesse|esta|este|essa|esse|daqui a|daqui)\\s+)?';
const WD = '(segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|seg|ter|qua|qui|sex|s[áa]b|dom)(?:-feira)?';

// Frases de data por extenso: [regex do miolo, função (match, base) -> Date | null, rótulo].
const PHRASES = [
  [`depois de amanh[ãa]`, (_m, b) => plus(b, 2)],
  [`amanh[ãa]`, (_m, b) => plus(b, 1)],
  [`hoje`, (_m, b) => b],
  [`(?:a\\s+)?(?:semana que vem|pr[óo]xima semana)`, (_m, b) => nextWeekday(b, 1)],
  [`(?:o\\s+)?fim de semana`, (_m, b) => (b.getDay() === 6 || b.getDay() === 0 ? b : nextWeekday(b, 6))],
  [`(?:em\\s+)?(\\d{1,3})\\s+dias?`, (m, b) => (Number(m[1]) > 0 ? plus(b, Number(m[1])) : null)],
  [`(?:a\\s+|o\\s+)?(?:pr[óo]xim[ao]\\s+)?${WD}(?:\\s+que\\s+vem)?`, (m, b) => nextWeekday(b, WEEKDAY.get(fold(m[1])))],
  [`dia\\s+(\\d{1,2})`, (m, b) => {
    const day = Number(m[1]);
    if (day < 1 || day > 31) return null;
    for (let k = 0; k < 13; k++) { // o próximo mês (a partir deste) que tem esse dia, sem passar de hoje
      const d = new Date(b.getFullYear(), b.getMonth() + k, day);
      if (d.getDate() === day && d >= b) return d;
    }
    return null;
  }],
];

// Data com barra em qualquer lugar: 20/12, 20/12/27, 20/12/2027 (sem ano e já passou = ano que vem).
const SLASH = /(^|\s)(?:(?:para|pra|at[eé]|em|dia|no dia)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?=\s|$)/iu;
function slashDate(m, base) {
  const day = Number(m[2]);
  const month = Number(m[3]) - 1;
  let year = m[4] ? Number(m[4].length === 2 ? `20${m[4]}` : m[4]) : base.getFullYear();
  let d = new Date(year, month, day);
  if (d.getMonth() !== month || d.getDate() !== day) return null;
  if (!m[4] && d < base) { year += 1; d = new Date(year, month, day); if (d.getMonth() !== month) return null; }
  return d;
}

// text -> { title, due, prio, star, pin, category, tags, found: [{ kind, text }] }
export function parseQuick(text, today = new Date()) {
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const p = parseTaskText(String(text || ''));
  const found = [];
  let s = ` ${p.title} `;
  let prio = p.prio;
  let due = p.due;

  // #categoria com acento ou pelo nome (a primeira que for categoria; as outras tags ficam como estão).
  let category = p.category;
  const tags = [];
  for (const tag of p.tags) {
    const c = CATS.get(fold(tag));
    if (c && !category) { category = c; found.push({ kind: 'category', text: `#${tag}` }); } else if (!(c && c === category)) tags.push(tag);
  }
  if (p.category) found.push({ kind: 'category', text: `#${p.category}` });

  // "!" sozinho (1 a 3) = prioridade alta.
  s = s.replace(/\s!{1,3}(?=\s)/g, () => { if (prio === 'media') { prio = 'alta'; found.push({ kind: 'prio', text: '!' }); } return ' '; });

  if (!due) {
    const m = SLASH.exec(s);
    if (m) {
      const d = slashDate(m, base);
      if (d) { due = iso(d); found.push({ kind: 'due', text: m[0].trim() }); s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; }
    }
  }
  if (!due) {
    for (const [core, fn] of PHRASES) {
      const end = new RegExp(`\\s${PRE}${core}\\s*$`, 'iu');
      const start = new RegExp(`^\\s*${PRE}${core}(?=\\s)`, 'iu');
      for (const re of [end, start]) {
        const m = re.exec(s);
        if (!m) continue;
        const d = fn(m, base);
        if (!d) continue;
        // "conta de hoje", "aula do dia 15": a data faz parte do título.
        if (re === end && /\s(?:de|do|da|dos|das)\s*$/iu.test(s.slice(0, m.index + 1))) continue;
        const rest = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
        if (!rest.trim()) continue; // a frase é só a data ("sexta"): fica como título
        due = iso(d);
        found.push({ kind: 'due', text: m[0].trim() });
        s = rest;
        break;
      }
      if (due) break;
    }
  }

  const title = s.replace(/\s+/g, ' ').trim();
  return { title, due, prio, star: p.star, pin: p.pin, category, tags, found };
}

// Colar lista sem o Claude (1.29.0): uma tarefa por linha, tirando marcadores ("-", "•", "1.", "[ ]") e lendo
// data, "!" e #categoria de cada linha como no campo rápido. Linhas vazias, curtas ou só títulos ("Casa:") saem.
export function splitLines(text, today = new Date()) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•·–—]|\d{1,2}[.)]|\[[ xX]?\])\s*/u, '').replace(/^\[[ xX]?\]\s*/, '').trim();
    if (line.length < 3 || /:\s*$/.test(line)) continue;
    const p = parseQuick(line, today);
    if (!p.title || p.title.length < 2) continue;
    out.push({ title: p.title, due: p.due, prio: p.prio, category: p.category, subtasks: [] });
    if (out.length >= 30) break;
  }
  return out;
}
