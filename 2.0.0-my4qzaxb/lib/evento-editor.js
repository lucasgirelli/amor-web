// Editor de evento (uma nota em Organizador/Agenda/), usado pela Agenda e pela Rotina.
// eventEditor({ api, org, ev, date, startTime, repete, onDone }) -> <form>
//   ev: evento existente ou null (novo); onDone(dadosSalvos | null) depois de salvar, apagar ou cancelar.
import { h } from './dom.js';
import { CATEGORIES, isRoutine } from './organizador.js';
import { REPETE, REPETE_LABEL } from './recorrencia.js';

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

function field(label, control) {
  return h('label', { class: 'field' }, h('span', { text: label }), control);
}

function sw(label, checked) {
  const cb = h('input', { type: 'checkbox', checked: checked ? true : null });
  return { cb, el: h('label', { class: 'switch' }, cb, h('span', { class: 'track' }), h('span', { text: label })) };
}

export function eventEditor({ api, org, ev = null, date, startTime = null, repete = 'nao', onDone }) {
  const D = api.dates;
  const isNew = !ev;
  const base = ev || {
    titulo: '', data: date, inicio: startTime || '09:00', fim: null, dia_todo: false,
    repete, ate: null, pular_feriados: repete !== 'nao', categoria: null, local: null, obs: '',
  };
  const endDefault = base.fim || (base.inicio ? hhmm(Math.min((D.parseTime(base.inicio) ?? 540) + 60, 23 * 60 + 59)) : '10:00');

  const titulo = h('input', { class: 'input', type: 'text', value: base.titulo, placeholder: 'Ex.: Consulta, Prova de Compiladores' });
  const data = h('input', { class: 'input', type: 'date', value: base.data });
  const allDay = sw('Dia todo', base.dia_todo);
  const inicio = h('input', { class: 'input', type: 'time', value: base.inicio || '09:00' });
  const fim = h('input', { class: 'input', type: 'time', value: endDefault });
  const rep = h('select', { class: 'input' }, REPETE.map((r) => h('option', { value: r, selected: base.repete === r ? true : null, text: REPETE_LABEL[r] })));
  const ate = h('input', { class: 'input', type: 'date', value: base.repete !== 'nao' ? base.ate || '' : '' });
  // 1.21.0: evento de vários dias (não repete, mas vai até "Último dia").
  const ultimo = h('input', { class: 'input', type: 'date', value: base.repete === 'nao' ? base.ate || '' : '' });
  const pular = sw('Pular feriados', base.pular_feriados);
  const categoria = h('select', { class: 'input' }, [['', 'Sem categoria'], ...CATEGORIES.map((c) => [c.id, c.label])]
    .map(([v, label]) => h('option', { value: v, selected: (base.categoria || '') === v ? true : null, text: label })));
  const local = h('input', { class: 'input', type: 'text', value: base.local || '', placeholder: 'Opcional' });
  const obs = h('textarea', { class: 'input', rows: '3', placeholder: 'Observação (vira o corpo da nota)' });
  obs.value = base.obs || '';

  // 1.26.0 (do IRON 0.20.7): Alerta + Segundo alerta, como no iPhone. Guardado no AMOR (config agendaAlertas,
  // por caminho da nota), não na nota. "Padrão" = o das Configurações › Alertas.
  const ALERTS = [['pad', 'Padrão'], ['-1', 'Nenhum'], ['0', 'Na hora'], ['5', '5 min antes'], ['10', '10 min antes'], ['15', '15 min antes'], ['30', '30 min antes'], ['60', '1 h antes'], ['120', '2 h antes'], ['1440', '1 dia antes']];
  const alertSel = () => h('select', { class: 'input' }, ALERTS.map(([v, label]) => h('option', { value: v, text: label })));
  const alert1 = alertSel();
  const alert2 = alertSel();
  alert2.options[0].remove();
  let padrao = [30];
  let overrides = {};
  Promise.all([api.config.get('agendaAlertaPadrao').catch(() => [30]), api.config.get('agendaAlertas').catch(() => ({}))]).then(([p, o]) => {
    padrao = Array.isArray(p) ? p : [30];
    overrides = o && typeof o === 'object' ? o : {};
    const own = ev && Array.isArray(overrides[ev.path]) ? overrides[ev.path] : null;
    const lbl = (m) => (ALERTS.find(([v]) => v === String(m)) || [0, `${m} min antes`])[1].toLowerCase();
    alert1.options[0].text = `Padrão (${padrao.length ? padrao.map(lbl).join(' e ') : 'nenhum'})`;
    if (own) { alert1.value = own.length ? String(own[0]) : '-1'; alert2.value = own.length > 1 ? String(own[1]) : '-1'; } else alert2.value = '-1';
    alert2.disabled = alert1.value === 'pad' || alert1.value === '-1';
  });
  alert1.addEventListener('change', () => { alert2.disabled = alert1.value === 'pad' || alert1.value === '-1'; if (alert2.disabled) alert2.value = '-1'; });
  const saveAlerts = async (path) => {
    if (!path) return;
    const next = { ...overrides };
    if (alert1.value === 'pad') delete next[path];
    else next[path] = [...new Set([Number(alert1.value), Number(alert2.value)].filter((m) => m >= 0))];
    if (ev && ev.path !== path) delete next[ev.path];
    if (JSON.stringify(next) !== JSON.stringify(overrides)) await api.config.set('agendaAlertas', next);
  };
  const alertRow = h('div', { class: 'ev-row' }, field('Alerta', alert1), field('Segundo alerta', alert2));

  const timeRow = h('div', { class: 'ev-row' }, field('Início', inicio), field('Fim', fim));
  const repeatRow = h('div', { class: 'ev-row' }, field('Até (vazio = sem fim)', ate), h('div', { class: 'field ev-switch-cell' }, pular.el));
  const spanRow = h('div', { class: 'ev-row' }, field('Último dia (vazio = só um dia)', ultimo), h('span'));
  const where = h('p', { class: 'small muted ev-where' });
  const sync = () => {
    timeRow.hidden = allDay.cb.checked;
    alertRow.hidden = allDay.cb.checked;
    repeatRow.hidden = rep.value === 'nao';
    spanRow.hidden = rep.value !== 'nao';
    where.textContent = isRoutine({ repete: rep.value })
      ? 'Repete toda semana: aparece na aba Rotina, não no calendário.'
      : rep.value === 'nao' && ultimo.value && ultimo.value > data.value
        ? 'Aparece no calendário em todos os dias, da data até o último dia.'
        : 'Aparece no calendário da Agenda.';
  };
  allDay.cb.addEventListener('change', sync);
  rep.addEventListener('change', sync);
  ultimo.addEventListener('change', sync);
  data.addEventListener('change', sync);
  sync();

  const fail = (msg, el) => { api.ui.toast(msg, { type: 'error' }); if (el) el.focus(); };

  const save = async () => {
    const t = titulo.value.trim();
    if (!t) return fail('Escreva o título do evento.', titulo);
    if (!D.fromISO(data.value)) return fail('Escolha a data.', data);
    const dia_todo = allDay.cb.checked;
    if (!dia_todo) {
      const a = D.parseTime(inicio.value);
      const b = D.parseTime(fim.value);
      if (a === null) return fail('Escolha a hora de início.', inicio);
      if (b !== null && b <= a) return fail('O fim precisa ser depois do início.', fim);
    }
    const r = rep.value;
    if (r !== 'nao' && ate.value && ate.value < data.value) return fail('"Até" precisa ser depois da data.', ate);
    if (r === 'nao' && ultimo.value && ultimo.value < data.value) return fail('O último dia precisa ser depois da data.', ultimo);
    const next = {
      titulo: t,
      data: data.value,
      inicio: dia_todo ? null : inicio.value,
      fim: dia_todo || !fim.value ? null : fim.value,
      dia_todo,
      repete: r,
      ate: r !== 'nao' ? ate.value || null : ultimo.value && ultimo.value > data.value ? ultimo.value : null,
      pular_feriados: r !== 'nao' && pular.cb.checked,
      categoria: categoria.value || null,
      local: local.value.trim() || null,
      obs: obs.value.trim(),
    };
    try {
      const rel = await org.saveEvent(ev, next);
      await saveAlerts(typeof rel === 'string' ? rel : ev && ev.path).catch(() => {});
      api.ui.toast(isNew ? 'Evento criado.' : 'Evento salvo.', { type: 'ok' });
      onDone(next);
    } catch (err) {
      api.ui.toast(err.message, { type: 'error' });
      org.reload();
    }
  };

  const remove = async () => {
    const yes = await api.ui.confirm({
      title: 'Apagar este evento?',
      message: `"${ev.titulo}"${ev.repete !== 'nao' ? ' e todas as repetições' : ''}. A nota vai para a Lixeira do Windows.`,
      confirmLabel: 'Apagar', danger: true,
    });
    if (!yes) return;
    try {
      await org.deleteEvent(ev);
      api.ui.toast('Evento apagado.', { type: 'ok' });
      onDone(null);
    } catch (err) {
      api.ui.toast(err.message, { type: 'error' });
    }
  };

  const form = h('form', { class: 'card ev-editor', onSubmit: (e) => { e.preventDefault(); save(); } },
    h('h1', { class: 'display', text: isNew ? (isRoutine(base) ? 'Nova atividade da rotina' : 'Novo evento') : 'Editar evento' }),
    !isNew && ev.repete !== 'nao' ? h('p', { class: 'small muted', text: 'As mudanças valem para todas as repetições deste evento.' }) : null,
    field('Título', titulo),
    h('div', { class: 'ev-row' }, field(isRoutine(base) ? 'Começa em' : 'Data', data), h('div', { class: 'field ev-switch-cell' }, allDay.el)),
    spanRow,
    timeRow,
    alertRow,
    h('div', { class: 'ev-row' }, field('Repete', rep), field('Categoria', categoria)),
    repeatRow,
    where,
    field('Local', local),
    field('Observação', obs),
    h('footer', { class: 'ev-foot' },
      isNew ? h('span') : h('div', { class: 'ev-foot-left' },
        h('button', { class: 'btn btn-danger', type: 'button', text: 'Apagar', onClick: remove }),
        h('button', { class: 'btn btn-ghost', type: 'button', text: 'Abrir no Obsidian', onClick: () => api.vault.openInObsidian(ev.path).catch((err) => api.ui.toast(err.message, { type: 'error' })) })),
      h('div', { class: 'ev-foot-right' },
        h('button', { class: 'btn btn-ghost', type: 'button', text: 'Cancelar', onClick: () => onDone(null) }),
        h('button', { class: 'btn btn-primary', type: 'submit', text: 'Salvar' }))));
  queueMicrotask(() => titulo.focus());
  return form;
}
