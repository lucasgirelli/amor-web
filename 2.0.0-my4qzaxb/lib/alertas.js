// 1.26.0 (do IRON 0.20.7, 0.17.3) · Alertas da Agenda, como no iPhone: Alerta + Segundo alerta por compromisso (padrão 30 min antes).
// 0.17.4 · Lembrete das 17h das tarefas com prazo hoje ainda abertas.
// Funções puras: o agendador (shell.js) chama a cada 30 s e a central de avisos (main) não deixa repetir.

export const TASKS_HOUR = 17;
const MAX_LATE_MS = 6 * 60 * 60 * 1000; // PC dormindo: alerta atrasado ainda sai se o compromisso não começou (até 6 h)

// Escolha do compromisso (config agendaAlertas) ou o padrão. Lista de minutos antes, sem repetidos.
export function alertsFor(path, overrides, padrao) {
  const own = overrides && Object.prototype.hasOwnProperty.call(overrides, path) ? overrides[path] : null;
  const list = Array.isArray(own) ? own : Array.isArray(padrao) ? padrao : [30];
  return [...new Set(list.filter((m) => Number.isInteger(m) && m >= 0))].slice(0, 2);
}

const startMsOf = (occ) => {
  const [y, m, d] = occ.date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, occ.start, 0, 0).getTime();
};

export function minutesLabel(min) {
  if (min <= 0) return 'agora';
  if (min < 60) return `em ${min} min`;
  if (min < 1440) { const hh = Math.floor(min / 60), mm = min % 60; return `em ${hh} h${mm ? ` ${mm} min` : ''}`; }
  const days = Math.round(min / 1440);
  return days === 1 ? 'amanhã' : `em ${days} dias`;
}

const localIso = (ms) => { const d = new Date(ms); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// occs = ocorrências (organizador.appointments). Devolve os alertas que já deviam ter saído e o compromisso ainda não começou.
export function dueAlerts(occs, now, { overrides = {}, padrao = [30] } = {}) {
  const out = [];
  for (const o of occs || []) {
    if (!o || o.allDay || o.skip || o.start == null) continue;
    const startMs = startMsOf(o);
    if (now >= startMs) continue;
    // Só o alerta vencido mais recente (os dois vencidos juntos, ex.: PC dormindo, viram um aviso só).
    const due = alertsFor(o.ev.path, overrides, padrao).filter((min) => {
      const at = startMs - min * 60000;
      return at <= now && now - at <= MAX_LATE_MS;
    });
    if (due.length) {
      const min = Math.min(...due);
      const at = startMs - min * 60000;
      const left = Math.max(0, Math.round((startMs - now) / 60000));
      out.push({
        key: `agenda:${o.key}:${min}`,
        title: `${o.ev.titulo} ${minutesLabel(left)}`,
        body: `${o.date === localIso(now) ? 'Hoje' : o.date.split('-').reverse().join('/')} às ${hhmm(o.start)}${o.ev.local ? ` · ${o.ev.local}` : ''}${o.tentative ? ' · a confirmar' : ''}`,
        at,
      });
    }
  }
  return out;
}

// Às 17h (até o fim do dia), se houver tarefa aberta com prazo hoje. Uma vez por dia (a chave tem a data).
export function tasksReminder(tasks, now, todayIso) {
  if (new Date(now).getHours() < TASKS_HOUR) return null;
  const open = (tasks || []).filter((t) => t && !t.done && t.due === todayIso);
  if (!open.length) return null;
  const name = (t) => String(t.title || '').replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').split(' — ')[0].trim();
  return {
    key: `tarefas:${todayIso}:17h`,
    title: open.length === 1 ? '1 tarefa com prazo hoje ainda aberta' : `${open.length} tarefas com prazo hoje ainda abertas`,
    body: open.slice(0, 4).map(name).join(' · ') + (open.length > 4 ? ' …' : ''),
  };
}
