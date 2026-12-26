// 1.26.0 (do IRON 0.20.7, M34) · Filtro de período da aba Tarefas: Tudo · Hoje · Ontem · Semana. Funções puras:
// datas dos períodos, quais cartões entram e o resumo do período (feitas, compromissos, em andamento, em espera).
// Ontem = dia útil anterior (pula sábado, domingo e feriado nacional): serve para contar o que fez no estágio.
import { toISO, fromISO, addDays, WEEKDAYS_SHORT } from './dates.js';
import { isNationalHoliday } from './feriados.js';

export const PERIODS = [['tudo', 'Tudo'], ['hoje', 'Hoje'], ['ontem', 'Ontem'], ['semana', 'Semana']];
export const isPeriod = (v) => PERIODS.some(([id]) => id === v);

const pad = (n) => String(n).padStart(2, '0');

export const isWorkday = (d) => d.getDay() !== 0 && d.getDay() !== 6 && !isNationalHoliday(toISO(d));

export function previousWorkday(fromDate) {
  let d = addDays(fromDate, -1);
  for (let i = 0; i < 15 && !isWorkday(d); i++) d = addDays(d, -1);
  return d;
}

export const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));

// { period, from, to, weekOffset } (ISO, inclusivo); 'tudo' = null (sem filtro).
export function periodRange(period, todayDate, weekOffset = 0) {
  const ti = toISO(todayDate);
  if (period === 'hoje') return { period, from: ti, to: ti, weekOffset: 0 };
  if (period === 'ontem') { const p = toISO(previousWorkday(todayDate)); return { period, from: p, to: p, weekOffset: 0 }; }
  if (period === 'semana') {
    const m = addDays(mondayOf(todayDate), 7 * (Number(weekOffset) || 0));
    return { period, from: toISO(m), to: toISO(addDays(m, 6)), weekOffset: Number(weekOffset) || 0 };
  }
  return null;
}

export const dayShort = (iso) => { const d = fromISO(iso); return d ? `${WEEKDAYS_SHORT[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : iso; };
const ddmm = (iso) => { const d = fromISO(iso); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : iso; };

export function periodLabel(range) {
  if (!range) return 'Tudo';
  if (range.period === 'hoje') return `Hoje · ${dayShort(range.from)}`;
  if (range.period === 'ontem') return `Ontem (dia útil anterior) · ${dayShort(range.from)}`;
  const o = range.weekOffset;
  const rel = o === 0 ? 'esta semana' : o === -1 ? 'semana passada' : o === 1 ? 'próxima semana' : o < 0 ? `${-o} semanas atrás` : `daqui a ${o} semanas`;
  return `Semana ${ddmm(range.from)} a ${ddmm(range.to)} · ${rel}`;
}

export const inRange = (iso, range) => !!iso && !!range && iso >= range.from && iso <= range.to;

// Em andamento: aberta e em Fazendo, ou aberta com prazo vencido.
export const isOngoing = (t, todayIso) => !t.done && (t.column === 'fazendo' || (!!t.due && t.due < todayIso));

// Entra no quadro filtrado: prazo no período (do cartão ou de subtarefa aberta), concluída no período, ★ de um dia
// do período e, sempre, o que está em andamento.
export function cardInPeriod(t, range, todayIso) {
  if (!range) return true;
  const hit = (iso) => inRange(iso, range);
  if (t.done) return hit(t.doneDate);
  if (hit(t.due) || hit(t.star)) return true;
  if ((t.subtasks || []).some((s) => !s.done && hit(s.due))) return true;
  return isOngoing(t, todayIso);
}

export function periodSummary({ tasks, appts = [], todayAppts = [] }, range, todayIso) {
  const open = tasks.filter((t) => !t.done);
  return {
    done: tasks.filter((t) => t.done && inRange(t.doneDate, range)),
    appts,
    ongoing: open.filter((t) => isOngoing(t, todayIso)),
    waiting: open.filter((t) => t.column === 'em-espera'),
    todayAppts,
    stars: open.filter((t) => t.star === todayIso),
  };
}

const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

// Resumo em texto (para copiar e colar numa conversa ou no Teams).
export function summaryText(data, range, todayIso) {
  const time = (o) => (o.allDay ? 'dia todo' : hhmm(o.start));
  const lines = [`**${periodLabel(range)}**`, ''];
  lines.push('Feito:', ...(data.done.length ? data.done.map((t) => `- ${t.title}`) : ['- (nada concluído)']), '');
  const ap = data.appts.filter((o) => !o.skip);
  if (ap.length) lines.push('Compromissos:', ...ap.map((o) => `- ${range.from !== range.to ? `${dayShort(o.date)} ` : ''}${time(o)} ${o.ev.titulo}${o.went ? ' (fui)' : o.tentative ? ' (a confirmar)' : ''}`), '');
  lines.push('Em andamento:', ...(data.ongoing.length ? data.ongoing.map((t) => `- ${t.title}${t.due && t.due < todayIso ? ` (atrasada, era ${dayShort(t.due)})` : ''}`) : ['- (nada)']), '');
  if (range.period === 'ontem') {
    const hoje = [...data.stars.map((t) => `- Prioridade: ${t.title}`), ...data.todayAppts.filter((o) => !o.skip).map((o) => `- ${time(o)} ${o.ev.titulo}`)];
    lines.push('Hoje:', ...(hoje.length ? hoje : ['- (nada marcado)']), '');
  }
  if (data.waiting.length) lines.push('Em espera:', ...data.waiting.map((t) => `- ${t.title}`), '');
  return lines.join('\n').trim();
}
