// Aba Agenda: mês e semana, painel do dia, criar e editar evento (uma nota por evento em Organizador/Agenda/).
// Mostra só os compromissos avulsos; o que se repete toda semana fica na aba Rotina.
// 1.17.0 (ideias do IRON): na Semana, arrastar move (dia e hora, de 15 em 15 min) e a borda de baixo estica;
// no Mês, arrastar um compromisso leva para outro dia; Ctrl+Z desfaz; zoom da grade; presença por data
// (✓ Fui · Não fui/Não vou · A confirmar) no painel do dia. Só compromissos que não se repetem andam arrastando
// (mexer num que repete mudaria a série inteira: esses abrem o editor).
// 1.21.0: eventos de vários dias (repete nao + ate) viram uma faixa no Mês e na linha "dia" da Semana;
// em tela larga (janela completa) o mês ocupa a altura toda, o painel do dia fica ao lado e cada dia
// mostra quantos compromissos couberem (o resto vira "+N").
import { h } from '../../lib/dom.js';
import { organizer, categoryLabel, isRoutine } from '../../lib/organizador.js';
import { holidaysOn } from '../../lib/feriados.js';
import { REPETE_LABEL } from '../../lib/recorrencia.js';
import { eventEditor } from '../../lib/evento-editor.js';

const HOUR_FROM = 7;
const HOUR_TO = 24;
const ZOOMS = [30, 44, 60, 80];
const ZOOM_KEY = 'amor.agenda.zoom';
const SNAP = 15; // minutos
let HOUR_PX = 44;
const WEEK_HEAD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

let ctx = null;

const D = () => ctx.api.dates;
const iso = (d) => D().toISO(d);
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const isRed = (isoDate) => D().fromISO(isoDate).getDay() === 0 || holidaysOn(isoDate).some((x) => x.type === 'nacional');
const catVar = (el, cat) => { if (cat) el.style.setProperty('--cat', `var(--cat-${cat})`); return el; };

const movable = (o) => o.ev.repete === 'nao' && !o.multi;
const shortDate = (isoDate) => { const d = D().fromISO(isoDate); return `${d.getDate()} ${D().MONTHS_SHORT[d.getMonth()]}`; };
const spanTxt = (o) => (o.multi ? `${shortDate(o.ev.data)} a ${shortDate(o.ev.ate)}` : '');
// Classes da faixa de vários dias: começa/termina aqui ou continua da semana anterior/para a próxima.
function spanCls(o) {
  if (!o.multi) return '';
  const dow = D().fromISO(o.date).getDay();
  const head = o.first || dow === 0;
  return ` is-multi${o.first ? '' : ' is-cont-l'}${o.last ? '' : ' is-cont-r'}${head ? ' is-head' : ''}`;
}
const chipText = (o) => {
  if (o.multi) return o.first || D().fromISO(o.date).getDay() === 0 ? o.ev.titulo : '\u00a0';
  return o.allDay ? o.ev.titulo : `${hhmm(o.start)} ${o.ev.titulo}`;
};
const stateCls = (o) => `${o.skip ? ' is-skip' : ''}${o.went ? ' is-went' : ''}${o.tentative ? ' is-tentative' : ''}`;
const stateTxt = (o) => (o.went ? ' (fui)' : o.skip ? ' (não fui)' : o.tentative ? ' (a confirmar)' : '');

// Desfazer (Ctrl+Z) --------------------------------------------------------------------------------
// Cada mudança feita na grade guarda como o evento era; desfazer grava de volta.
async function change(ev, patch, label) {
  const before = { ...ev };
  try {
    const path = await ctx.org.saveEvent(ev, { ...ev, ...patch });
    ctx.undo.push({ path, before, label });
    if (ctx.undo.length > 30) ctx.undo.shift();
    ctx.api.ui.toast(`${label} · Ctrl+Z desfaz`, { type: 'ok' });
  } catch (err) {
    ctx.api.ui.toast(err.message, { type: 'error' });
    ctx.org.reload();
  }
}

async function undo() {
  const last = ctx.undo.pop();
  if (!last) { ctx.api.ui.toast('Nada para desfazer.'); return; }
  const cur = ctx.org.events.find((e) => e.path === last.path);
  if (!cur) { ctx.api.ui.toast('O compromisso mudou por fora; não dá para desfazer.', { type: 'error' }); return; }
  try {
    await ctx.org.saveEvent(cur, last.before);
    ctx.api.ui.toast(`Desfeito: ${last.label}`, { type: 'ok' });
  } catch (err) { ctx.api.ui.toast(err.message, { type: 'error' }); }
}

async function setPresence(o, state) {
  try { await ctx.org.setPresence(o.ev, o.date, state); } catch (err) { ctx.api.ui.toast(err.message, { type: 'error' }); }
}

function timeLabel(o) {
  if (o.allDay) return 'dia todo';
  return o.ev.fim ? `${hhmm(o.start)}–${hhmm(o.end)}` : hhmm(o.start);
}

function byDate(occs) {
  const map = new Map();
  for (const o of occs) {
    if (!map.has(o.date)) map.set(o.date, []);
    map.get(o.date).push(o);
  }
  return map;
}

// Barra de ferramentas --------------------------------------------------------------------------
function title() {
  const { MONTHS, MONTHS_SHORT, startOfWeek, addDays } = D();
  if (ctx.view === 'mes') return `${MONTHS[ctx.cursor.getMonth()]} ${ctx.cursor.getFullYear()}`;
  const a = startOfWeek(ctx.cursor);
  const b = addDays(a, 6);
  const left = a.getMonth() === b.getMonth() ? `${a.getDate()}` : `${a.getDate()} ${MONTHS_SHORT[a.getMonth()]}`;
  return `${left} – ${b.getDate()} ${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}`;
}

function move(step) {
  const { addMonths, addDays } = D();
  ctx.cursor = ctx.view === 'mes' ? addMonths(ctx.cursor, step) : addDays(ctx.cursor, 7 * step);
  render();
}

function goToday() {
  const t = D().today();
  ctx.selected = iso(t);
  ctx.cursor = ctx.view === 'mes' ? new Date(t.getFullYear(), t.getMonth(), 1) : t;
  render();
}

function setView(v) {
  if (ctx.view === v) return;
  ctx.view = v;
  const sel = D().fromISO(ctx.selected);
  ctx.cursor = v === 'mes' ? new Date(sel.getFullYear(), sel.getMonth(), 1) : sel;
  render();
}

function toolbar() {
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Visão' },
    [['mes', 'Mês'], ['semana', 'Semana']].map(([v, label]) => h('button', {
      class: `seg-btn${ctx.view === v ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(ctx.view === v), text: label, onClick: () => setView(v),
    })));
  return h('header', { class: 'ag-bar' },
    h('div', { class: 'ag-nav' },
      h('button', { class: 'icon-btn', type: 'button', title: 'Anterior', 'aria-label': 'Anterior', text: '‹', onClick: () => move(-1) }),
      h('button', { class: 'icon-btn', type: 'button', title: 'Próximo', 'aria-label': 'Próximo', text: '›', onClick: () => move(1) }),
      h('button', { class: 'btn btn-ghost', type: 'button', text: 'Hoje', onClick: goToday })),
    h('h1', { class: 'display ag-title', text: title() }),
    ctx.view === 'semana' ? h('div', { class: 'ag-zoom', role: 'group', 'aria-label': 'Zoom da grade' },
      h('button', { class: 'icon-btn', type: 'button', title: 'Diminuir as horas', 'aria-label': 'Diminuir as horas', text: '−', disabled: HOUR_PX === ZOOMS[0] ? true : null, onClick: () => zoom(-1) }),
      h('button', { class: 'icon-btn', type: 'button', title: 'Aumentar as horas', 'aria-label': 'Aumentar as horas', text: '+', disabled: HOUR_PX === ZOOMS[ZOOMS.length - 1] ? true : null, onClick: () => zoom(1) })) : null,
    seg,
    h('button', { class: 'btn btn-primary', type: 'button', text: 'Novo evento', onClick: () => openEditor(null, ctx.selected) }));
}

function zoom(step) {
  const i = Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(HOUR_PX) + step));
  HOUR_PX = ZOOMS[i];
  try { localStorage.setItem(ZOOM_KEY, String(HOUR_PX)); } catch { /* sem localStorage */ }
  render();
}

// Mês ---------------------------------------------------------------------------------------------
function monthView() {
  const { startOfWeek, addDays, today } = D();
  const first = ctx.cursor;
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);
  const start = startOfWeek(first);
  const end = addDays(start, weeks * 7 - 1);
  const map = byDate(ctx.org.appointments(iso(start), iso(end)));
  const todayIso = iso(today());

  const head = h('div', { class: 'ag-week-head' }, WEEK_HEAD.map((w, i) => h('span', { class: i === 0 ? 'is-red' : '', text: w })));
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i);
    const di = iso(d);
    const occs = map.get(di) || [];
    const hol = holidaysOn(di)[0];
    const cls = ['ag-cell'];
    if (d.getMonth() !== first.getMonth()) cls.push('is-out');
    if (di === todayIso) cls.push('is-today');
    if (di === ctx.selected) cls.push('is-selected');
    if (isRed(di)) cls.push('is-red');
    const cell = h('button', {
      class: cls.join(' '), type: 'button', 'aria-label': `${d.getDate()}, ${occs.length} compromissos`,
      onClick: () => { ctx.selected = di; render(); },
      onDblclick: () => openEditor(null, di),
      onDragover: (e) => { if (ctx.dragOcc) { e.preventDefault(); cell.classList.add('is-drop'); } },
      onDragleave: () => cell.classList.remove('is-drop'),
      onDrop: (e) => {
        e.preventDefault();
        cell.classList.remove('is-drop');
        const o = ctx.dragOcc;
        ctx.dragOcc = null;
        if (o && o.date !== di) { ctx.selected = di; change(o.ev, { data: di }, `"${o.ev.titulo}" foi para ${d.getDate()}/${pad(d.getMonth() + 1)}`); }
      },
    },
    h('span', { class: 'ag-cell-top' },
      h('span', { class: 'ag-num num', text: String(d.getDate()) }),
      hol ? h('span', { class: `ag-hol is-${hol.type}`, title: hol.name, text: hol.name }) : null),
    occs.map((o) => catVar(h('span', {
      class: `ag-chip${o.allDay ? ' is-allday' : ''}${spanCls(o)}${stateCls(o)}`,
      title: `${o.multi ? spanTxt(o) : timeLabel(o)} ${o.ev.titulo}${stateTxt(o)}${movable(o) ? ' · arraste para outro dia' : ''}`,
      text: chipText(o), draggable: movable(o) ? 'true' : null,
      onDragstart: (e) => { ctx.dragOcc = o; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', o.key); },
      onDragend: () => { ctx.dragOcc = null; },
    }), o.ev.categoria)),
    h('span', { class: 'ag-more', hidden: true }));
    cells.push(cell);
  }
  const grid = h('div', { class: 'ag-grid' }, cells);
  grid.style.setProperty('--weeks', String(weeks));
  return h('div', { class: 'ag-month' }, head, grid);
}

// Mostra em cada dia os compromissos que cabem; o resto vira "+N". Roda ao desenhar e quando o tamanho muda.
function fitMonth(grid) {
  for (const cell of grid.children) {
    const chips = [...cell.querySelectorAll('.ag-chip')];
    const more = cell.querySelector('.ag-more');
    for (const c of chips) c.hidden = false;
    more.hidden = true;
    if (cell.scrollHeight <= cell.clientHeight + 1) continue;
    more.hidden = false;
    let hidden = 0;
    for (let i = chips.length - 1; i >= 0 && cell.scrollHeight > cell.clientHeight + 1; i--) {
      chips[i].hidden = true;
      hidden++;
      more.textContent = `+${hidden}`;
    }
    if (!hidden) more.hidden = true;
  }
}

// Semana ----------------------------------------------------------------------------------------
function lanes(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start || b.end - a.end);
  const ends = [];
  for (const o of sorted) {
    let lane = ends.findIndex((e) => e <= o.start);
    if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = o.end;
    o.lane = lane;
  }
  for (const o of sorted) o.lanes = ends.length;
  return sorted;
}

function weekView() {
  const { startOfWeek, addDays, today, WEEKDAYS_SHORT } = D();
  const start = startOfWeek(ctx.cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const map = byDate(ctx.org.appointments(iso(days[0]), iso(days[6])));
  const todayIso = iso(today());
  const height = (HOUR_TO - HOUR_FROM) * HOUR_PX;

  const head = h('div', { class: 'ag-wk-head' }, h('span'),
    days.map((d) => {
      const di = iso(d);
      return h('button', {
        class: `ag-wk-day${isRed(di) ? ' is-red' : ''}${di === todayIso ? ' is-today' : ''}${di === ctx.selected ? ' is-selected' : ''}`,
        type: 'button', onClick: () => { ctx.selected = di; render(); },
      }, h('span', { class: 'small', text: WEEKDAYS_SHORT[d.getDay()] }), h('span', { class: 'num', text: String(d.getDate()) }));
    }));

  const allDay = h('div', { class: 'ag-wk-allday' }, h('span', { class: 'small muted', text: 'dia' }),
    days.map((d) => {
      const di = iso(d);
      const hol = holidaysOn(di)[0];
      const allDayOccs = (map.get(di) || []).filter((o) => o.allDay);
      const chip = (o) => catVar(h('button', {
          class: `ag-chip is-allday${spanCls(o)}${stateCls(o)}`, type: 'button', title: `${o.multi ? `${spanTxt(o)} ` : ''}${o.ev.titulo}${stateTxt(o)}`,
          text: o.multi ? chipText(o) : o.ev.titulo, onClick: () => openEditor(o.ev, di),
        }), o.ev.categoria);
      // Faixas de vários dias primeiro (ficam alinhadas na semana), depois o feriado e o resto.
      return h('div', { class: 'ag-wk-allday-cell' },
        allDayOccs.filter((o) => o.multi).map(chip),
        hol ? h('span', { class: `ag-hol is-${hol.type}`, title: hol.name, text: hol.name }) : null,
        allDayOccs.filter((o) => !o.multi).map(chip));
    }));

  const hours = h('div', { class: 'ag-wk-hours' },
    Array.from({ length: HOUR_TO - HOUR_FROM }, (_, i) => h('span', { class: 'mono', text: `${pad(HOUR_FROM + i)}:00` })));
  const cols = days.map((d) => {
    const di = iso(d);
    const col = h('div', {
      class: `ag-wk-col${di === todayIso ? ' is-today' : ''}`,
      onClick: (e) => {
        if (e.target !== col) return;
        const min = HOUR_FROM * 60 + Math.floor(((e.offsetY / HOUR_PX) * 60) / 30) * 30;
        openEditor(null, di, hhmm(Math.min(min, 23 * 60)));
      },
    });
    col.style.height = `${height}px`;
    for (const o of lanes((map.get(di) || []).filter((x) => !x.allDay))) {
      const top = Math.max(0, (o.start - HOUR_FROM * 60) / 60 * HOUR_PX);
      const bottom = Math.min(height, (o.end - HOUR_FROM * 60) / 60 * HOUR_PX);
      const block = catVar(h('button', {
        class: `ag-wk-ev${stateCls(o)}${movable(o) ? ' is-movable' : ''}`, type: 'button',
        title: `${timeLabel(o)} ${o.ev.titulo}${stateTxt(o)}${movable(o) ? ' · arraste para mover; puxe a borda de baixo para mudar o fim' : ''}`,
      }, h('span', { class: 'mono', text: hhmm(o.start) }), h('span', { class: 'ag-wk-ev-title', text: o.ev.titulo })), o.ev.categoria);
      if (movable(o)) block.append(h('span', { class: 'ag-wk-grip', 'aria-hidden': 'true' }));
      bindBlock(block, o, days);
      block.style.top = `${top}px`;
      block.style.height = `${Math.max(18, bottom - top - 1)}px`;
      block.style.left = `${(o.lane / o.lanes) * 100}%`;
      block.style.width = `calc(${100 / o.lanes}% - 2px)`;
      col.append(block);
    }
    return col;
  });
  if (days.some((d) => iso(d) === todayIso)) {
    const nowMin = D().nowMinutes();
    if (nowMin >= HOUR_FROM * 60) {
      const line = h('div', { class: 'ag-now' });
      line.style.top = `${(nowMin - HOUR_FROM * 60) / 60 * HOUR_PX}px`;
      cols[days.findIndex((d) => iso(d) === todayIso)].append(line);
    }
  }
  const body = h('div', { class: 'ag-wk-body' }, hours, cols);
  const week = h('div', { class: 'ag-week' }, head, allDay, body);
  week.style.setProperty('--hour-px', `${HOUR_PX}px`);
  return week;
}

// Arrastar e esticar na Semana (pointer events). Sem mover = clique (abre o editor).
function bindBlock(block, o, days) {
  block.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const resize = e.target.classList.contains('ag-wk-grip');
    const start = { x: e.clientX, y: e.clientY, top: parseFloat(block.style.top), height: parseFloat(block.style.height) };
    let moved = false;
    let ghost = null;
    let snap = '';
    let target = { date: o.date, start: o.start, end: o.end };
    const cols = [...ctx.el.querySelectorAll('.ag-wk-col')];
    const onMove = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved && !movable(o)) return;
      moved = true;
      block.classList.add('is-dragging');
      const dMin = Math.round(((dy / HOUR_PX) * 60) / SNAP) * SNAP;
      if (resize) {
        const end = Math.max(o.start + SNAP, Math.min(24 * 60, o.end + dMin));
        target = { date: o.date, start: o.start, end };
        block.style.height = `${Math.max(18, ((end - o.start) / 60) * HOUR_PX - 1)}px`;
        block.querySelector('.mono').textContent = `${hhmm(o.start)}–${hhmm(end)}`;
        return;
      }
      const len = o.end - o.start;
      const st = Math.max(0, Math.min(24 * 60 - len, o.start + dMin));
      const col = cols.findIndex((c) => { const r = c.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX < r.right; });
      const date = col >= 0 ? iso(days[col]) : o.date;
      target = { date, start: st, end: st + len };
      const from = cols[days.findIndex((d) => iso(d) === o.date)].getBoundingClientRect();
      const to = col >= 0 ? cols[col].getBoundingClientRect() : from;
      // 1.24.0 (fluido): o bloco segue o mouse solto (sem pular de 15 em 15 min) e um fantasma tracejado
      // mostra onde ele vai cair; ao soltar, o bloco desliza até o fantasma.
      block.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-2, Math.min(2, dx / 120))}deg)`;
      snap = `translate(${to.left - from.left}px, ${((st - o.start) / 60) * HOUR_PX}px)`;
      const host = col >= 0 ? cols[col] : cols[days.findIndex((d) => iso(d) === o.date)];
      if (!ghost) ghost = h('div', { class: 'ag-wk-ghost', 'aria-hidden': 'true' });
      if (ghost.parentNode !== host) host.append(ghost);
      ghost.style.top = `${Math.max(0, (st - HOUR_FROM * 60) / 60 * HOUR_PX)}px`;
      ghost.style.height = block.style.height;
      block.querySelector('.mono').textContent = hhmm(st);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved) { openEditor(o.ev, o.date); return; }
      block.classList.remove('is-dragging');
      if (ghost) ghost.remove();
      const same = target.date === o.date && target.start === o.start && target.end === o.end;
      const commit = () => {
        if (!ctx) return;
        if (same) { render(); return; }
        const patch = { data: target.date, inicio: hhmm(target.start), fim: hhmm(target.end) };
        ctx.selected = target.date;
        change(o.ev, patch, resize ? `"${o.ev.titulo}" agora vai até ${patch.fim}` : `"${o.ev.titulo}" foi para ${patch.inicio}`);
      };
      if (resize || !snap || matchMedia('(prefers-reduced-motion: reduce)').matches) { commit(); return; }
      block.classList.add('is-settling');
      block.style.transform = same ? '' : snap;
      setTimeout(commit, 260);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    e.preventDefault();
  });
  block.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditor(o.ev, o.date); } });
}

// Presença: liga/desliga, exclusivos. "Fui" só depois que começou; antes disso, "A confirmar" e "Não vou".
function presence(o) {
  const today = iso(D().today());
  const started = o.date < today || (o.date === today && (o.allDay || D().nowMinutes() >= o.start));
  const b = (on, text, state, title) => h('button', {
    class: `btn btn-ghost ag-pr${on ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(on), text, title,
    onClick: (e) => { e.stopPropagation(); setPresence(o, on ? null : state); },
  });
  return h('span', { class: 'ag-prs' },
    started ? b(o.went, '✓ Fui', 'fui', 'Marcar que você foi (só nesta data)') : null,
    !started || o.tentative ? b(o.tentative, 'A confirmar', 'confirmar', 'Ainda não sei se vou (só nesta data)') : null,
    b(o.skip, started ? 'Não fui' : 'Não vou', 'nao', 'Fica na agenda, riscado (só nesta data)'));
}

// Painel do dia -----------------------------------------------------------------------------------
function dayPanel() {
  const { fromISO, formatLong, capitalize } = D();
  const di = ctx.selected;
  const occs = ctx.org.appointments(di, di);
  const hols = holidaysOn(di);
  return h('section', { class: 'card ag-day' },
    h('header', { class: 'ag-day-head' },
      h('h2', { class: `ag-day-title${isRed(di) ? ' is-red' : ''}`, text: capitalize(formatLong(fromISO(di))) }),
      h('button', { class: 'btn', type: 'button', text: '+ Evento neste dia', onClick: () => openEditor(null, di) })),
    hols.length ? h('p', { class: 'ag-day-hols' }, hols.map((x) => h('span', { class: `ag-hol is-${x.type}`, text: `${x.name}${x.type === 'facultativo' ? ' (ponto facultativo)' : ''}` }))) : null,
    occs.length
      ? h('ul', { class: 'ag-day-list' }, occs.map((o) => h('li', { class: `ag-day-item${stateCls(o)}` },
        catVar(h('button', { class: 'ag-day-row', type: 'button', onClick: () => openEditor(o.ev, di) },
          h('span', { class: 'ag-day-time mono', text: o.multi && o.allDay ? 'vários dias' : timeLabel(o) }),
          h('span', { class: 'ag-day-main' },
            h('span', { class: 'ag-day-ev', text: o.ev.titulo }),
            h('span', { class: 'small muted', text: [o.multi ? spanTxt(o) : null, categoryLabel(o.ev.categoria), o.ev.local, o.ev.repete !== 'nao' ? `↻ ${REPETE_LABEL[o.ev.repete].toLowerCase()}` : null].filter(Boolean).join(' · ') }))), o.ev.categoria),
        presence(o))))
      : h('p', { class: 'muted', text: 'Nenhum compromisso. A rotina da semana fica na aba Rotina; dê dois cliques num dia para criar.' }));
}

// Editor ----------------------------------------------------------------------------------------
function openEditor(ev, date, startTime) {
  ctx.editing = { ev, date, startTime };
  render();
}

function renderEditor() {
  const { ev, date, startTime } = ctx.editing;
  ctx.el.replaceChildren(eventEditor({
    api: ctx.api, org: ctx.org, ev, date, startTime,
    onDone: (saved) => {
      if (saved && !isRoutine(saved)) {
        ctx.selected = saved.data;
        const d = D().fromISO(saved.data);
        ctx.cursor = ctx.view === 'mes' ? new Date(d.getFullYear(), d.getMonth(), 1) : d;
      }
      ctx.editing = null;
      render();
    },
  }));
}

// ----------------------------------------------------------------------------------------------
function render() {
  if (!ctx) return;
  if (ctx.ro) { ctx.ro.disconnect(); ctx.ro = null; }
  if (ctx.editing) { renderEditor(); return; }
  const view = ctx.view === 'mes' ? monthView() : weekView();
  ctx.el.replaceChildren(h('div', { class: `ag-wrap is-${ctx.view}` }, toolbar(), view, dayPanel()));
  if (ctx.view === 'mes') {
    const grid = view.querySelector('.ag-grid');
    ctx.ro = new ResizeObserver(() => fitMonth(grid));
    ctx.ro.observe(grid);
  }
}

export default {
  id: 'agenda',
  title: 'Agenda',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 13h.01M12 13h.01M16.5 13h.01M7.5 16.5h.01M12 16.5h.01"/></svg>',

  async mount(el, api) {
    const org = organizer(api);
    const t = api.dates.today();
    ctx = { api, el, org, view: 'mes', cursor: new Date(t.getFullYear(), t.getMonth(), 1), selected: api.dates.toISO(t), editing: null, undo: [], dragOcc: null, offs: [] };
    try { const z = Number(localStorage.getItem(ZOOM_KEY)); if (ZOOMS.includes(z)) HOUR_PX = z; } catch { /* sem localStorage */ }
    const onKey = (e) => {
      if (!ctx || ctx.editing || el.hidden || !(e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z')) return;
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      undo();
    };
    document.addEventListener('keydown', onKey);
    ctx.offs.push(() => document.removeEventListener('keydown', onKey));
    el.replaceChildren(h('p', { class: 'muted', text: 'Lendo a agenda…' }));
    await org.ready();
    ctx.offs.push(org.subscribe(() => { if (ctx && !ctx.editing) render(); }));
    ctx.offs.push(api.dates.onDayChange(() => { if (ctx && !ctx.editing) render(); }));
    // 1.29.0: a busca do site (web/busca.js) pede para mostrar um dia (o painel do dia lista os compromissos dele).
    const onOpen = (e) => {
      const day = e.detail && e.detail.date;
      if (!ctx || ctx.editing || !day || !api.dates.fromISO(day)) return;
      const d = api.dates.fromISO(day);
      ctx.selected = day;
      ctx.cursor = ctx.view === 'mes' ? new Date(d.getFullYear(), d.getMonth(), 1) : d;
      render();
    };
    el.addEventListener('module:open', onOpen);
    ctx.offs.push(() => el.removeEventListener('module:open', onOpen));
    render();
  },

  unmount() {
    if (!ctx) return;
    if (ctx.ro) ctx.ro.disconnect();
    for (const off of ctx.offs) off();
    ctx = null;
  },
};
