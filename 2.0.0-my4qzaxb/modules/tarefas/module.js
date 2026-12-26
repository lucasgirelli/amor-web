// Aba Tarefas: kanban sobre Organizador/Tarefas.md. Arrastar entre colunas, criar, editar e concluir pelo círculo.
// 1.39.0 (pedido do Lucas): as tarefas em quadrados, separadas em caixas (Trabalho e resto, ou por categoria): quadrados.js.
// 1.17.0 (ideias do IRON): vários quadros (Tarefas.md = Principal + um arquivo por projeto em Organizador/Kanban/),
// 📌 para mostrar a tarefa na pílula e prazo por subtarefa.
import { h } from '../../lib/dom.js';
import { flip, completeThen } from '../../lib/fluido.js'; // 1.24.0: cartões deslizam e conclusão animada
import {
  organizer, COLUMNS, CATEGORIES, categoryLabel, parseTaskText, starredOn, MAX_STARS, dueLabel, TASKS_FILE, boardName,
} from '../../lib/organizador.js';
import { PERIODS, isPeriod, periodRange, periodLabel, cardInPeriod, periodSummary, summaryText, dayShort } from '../../lib/periodo.js'; // 1.26.0
import { parseQuick, splitLines } from '../../lib/captura.js'; // 1.29.0: datas em português no campo rápido e Colar lista
import * as recursos from '../../lib/recursos.js'; // 1.29.0: novidades que dá para desligar
import { offerUndo } from '../../lib/desfazer.js'; // 1.29.0: Desfazer no aviso
import { MODOS, MODO_PADRAO, ehModo } from '../../lib/quadro.js'; // 1.39.0: quadrados separados em caixas
import { criarQuadro } from './quadrados.js';

const BOARD_KEY = 'amor.tarefas.quadro'; // quadro aberto (só neste PC)
const FILTER_KEY = 'amor.tarefas.filtro'; // 1.20.0: categorias filtradas (só neste PC); [] = todas
const NO_CAT = '_sem'; // "Sem categoria" no filtro
const PERIOD_KEY = 'amor.tarefas.periodo'; // 1.26.0: Tudo · Hoje · Ontem · Semana (só neste PC)
const MODE_KEY = 'amor.tarefas.divisao'; // 1.39.0: como o quadro se separa (trabalho | categoria | junto; só neste PC)

const BOARD = ['para-fazer', 'fazendo', 'em-espera'];
const DONE_PREVIEW = 6;

let ctx = null;

const todayIso = () => ctx.api.dates.toISO(ctx.api.dates.today());
const short = (t, n = 42) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const colTitle = (id) => COLUMNS.find((c) => c.id === id).title;
const fmtDay = (iso) => {
  const d = ctx.api.dates.fromISO(iso);
  return d ? `${d.getDate()} ${ctx.api.dates.MONTHS_SHORT[d.getMonth()]}` : iso;
};

async function run(action, okMsg) {
  try {
    await action();
    if (okMsg) ctx.api.ui.toast(okMsg, { type: 'ok' });
    return true;
  } catch (err) {
    ctx.api.ui.toast(err.message, { type: 'error' });
    ctx.org.reload();
    return false;
  }
}

// Card -------------------------------------------------------------------------------------------
function chips(task) {
  const out = [];
  const today = todayIso();
  if (task.star === today) out.push(h('span', { class: 'tk-chip tk-star', title: 'Prioridade de hoje', text: '★ hoje' }));
  const due = dueLabel(task.due, today);
  if (due && !task.done) out.push(h('span', { class: `tk-chip tk-due is-${due.tone}`, title: `Prazo: ${fmtDay(task.due)}`, text: due.text }));
  if (task.prio === 'alta') out.push(h('span', { class: 'tk-chip tk-prio is-alta', title: 'Prioridade alta', text: '↑ alta' }));
  if (task.prio === 'baixa') out.push(h('span', { class: 'tk-chip tk-prio is-baixa', title: 'Prioridade baixa', text: '↓ baixa' }));
  if (task.pin) out.push(h('span', { class: 'tk-chip tk-pin', title: 'Aparece na pílula', text: '📌' }));
  if (task.subtasks.length) {
    const done = task.subtasks.filter((s) => s.done).length;
    out.push(h('span', { class: 'tk-chip', title: 'Subtarefas', text: `☑ ${done}/${task.subtasks.length}` }));
    const next = task.subtasks.filter((s) => !s.done && s.due).sort((a, b) => a.due.localeCompare(b.due))[0];
    const sd = next && !task.done ? dueLabel(next.due, today) : null;
    if (sd) out.push(h('span', { class: `tk-chip tk-due is-${sd.tone}`, title: `Subtarefa "${next.text}": ${fmtDay(next.due)}`, text: `↳ ${sd.text}` }));
  }
  if (task.category) out.push(h('span', { class: 'tk-chip tk-cat', text: categoryLabel(task.category) }));
  return out;
}

function card(task) {
  const el = h('article', {
    class: 'tk-card', draggable: 'true', tabindex: '0', 'aria-label': task.title, 'data-key': task.title,
    onClick: () => openEditor(task),
    onKeydown: (e) => { if (e.key === 'Enter') openEditor(task); },
    onDragstart: (e) => {
      ctx.drag = task;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', task.key);
      requestAnimationFrame(() => el.classList.add('is-dragging'));
    },
    onDragend: () => { ctx.drag = null; clearDropMarkers(); el.classList.remove('is-dragging'); },
  },
  h('button', {
    class: 'tk-check', type: 'button', title: 'Concluir', 'aria-label': `Concluir ${task.title}`,
    onClick: async (e) => {
      e.stopPropagation();
      const { api, org } = ctx;
      let snap = null;
      if (await run(async () => { snap = await completeThen(el, () => org.toggleTask(task)); })) offerUndo(api, org, snap, `Concluída: ${short(task.title)}`);
    },
  }),
  h('div', { class: 'tk-main' },
    h('span', { class: 'tk-title', text: task.title }),
    h('div', { class: 'tk-meta' }, chips(task))),
  h('button', {
    class: `tk-pin-btn${task.pin ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(!!task.pin),
    title: task.pin ? 'Tirar da pílula' : 'Mostrar na pílula', 'aria-label': task.pin ? 'Tirar da pílula' : 'Mostrar na pílula', text: '📌',
    onClick: (e) => { e.stopPropagation(); run(() => ctx.org.togglePin(task)); },
  }));
  if (task.category) el.style.setProperty('--cat', `var(--cat-${task.category})`);
  return el;
}

// Arrastar --------------------------------------------------------------------------------------
function clearDropMarkers() {
  for (const m of ctx.el.querySelectorAll('.tk-drop')) m.remove();
  for (const c of ctx.el.querySelectorAll('.is-over')) c.classList.remove('is-over');
}

function dropIndex(list, y) {
  const cards = [...list.querySelectorAll('.tk-card:not(.is-dragging)')];
  const i = cards.findIndex((c) => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
  return { index: i < 0 ? cards.length : i, before: i < 0 ? null : cards[i] };
}

function makeDropZone(zone, list, column) {
  zone.addEventListener('dragover', (e) => {
    if (!ctx.drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearDropMarkers();
    zone.classList.add('is-over');
    if (list) {
      const { before } = dropIndex(list, e.clientY);
      const marker = h('div', { class: 'tk-drop' });
      if (before) list.insertBefore(marker, before);
      else list.append(marker);
    }
  });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) clearDropMarkers(); });
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    const task = ctx.drag;
    const vis = list ? dropIndex(list, e.clientY).index : 0;
    clearDropMarkers();
    ctx.drag = null;
    if (!task) return;
    // Com filtro, a posição na tela conta só as visíveis: converte para a posição na coluna inteira.
    const full = boardTasks().filter((t) => t.column === column && t !== task);
    const shown = full.filter(passes);
    const target = shown[vis];
    const index = !list ? 0 : target ? full.indexOf(target) : (shown.length ? full.indexOf(shown[shown.length - 1]) + 1 : full.length);
    if (task.column === column) {
      const same = boardTasks().filter((t) => t.column === column);
      if (same.indexOf(task) === index) return;
    }
    const { api, org } = ctx;
    let snap = null;
    run(async () => { snap = await org.moveTask(task, column, index); }).then((ok) => {
      if (ok && column === 'feito' && task.column !== 'feito') offerUndo(api, org, snap, `Concluída: ${short(task.title)}`);
    });
  });
}

// Quadro ----------------------------------------------------------------------------------------
// 1.29.0 (recurso "captura"): o campo entende datas em português ("sexta", "amanhã", "dia 15", "20/01"), "!" e
// #categoria com acento, e mostra embaixo o que entendeu antes de criar (lib/captura.js).
function dueText(iso) {
  const D = ctx.api.dates;
  const n = D.daysBetween(todayIso(), iso);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  const d = D.fromISO(iso);
  return `${D.WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()} ${D.MONTHS_SHORT[d.getMonth()]}${n > 1 && n <= 14 ? ` · em ${n} dias` : ''}`;
}

// Filtrando uma categoria só, a tarefa nova já nasce nela (se não veio #categoria no texto).
const onlyCat = () => (ctx.filter.length === 1 && ctx.filter[0] !== NO_CAT ? ctx.filter[0] : null);

function quickAdd() {
  const smart = recursos.ligado('captura');
  const input = h('input', {
    class: 'input', type: 'text', 'aria-label': 'Nova tarefa',
    placeholder: smart ? 'Nova tarefa… ex.: pagar boleto sexta #financas !' : 'Nova tarefa… (aceita 📅 2026-11-20, ⏫, #categoria)',
  });
  const parse = (raw) => (smart ? parseQuick(raw, ctx.api.dates.today()) : parseTaskText(raw));
  const preview = h('div', { class: 'tk-quick-preview', 'aria-live': 'polite' });
  const drawPreview = () => {
    const raw = input.value.trim();
    const p = raw ? parse(raw) : null;
    const chipsOf = !p ? [] : [
      p.due ? h('span', { class: `tk-chip tk-due is-${p.due === todayIso() ? 'today' : 'later'}`, text: `📅 ${dueText(p.due)}` }) : null,
      p.prio === 'alta' ? h('span', { class: 'tk-chip tk-prio is-alta', text: '↑ alta' }) : null,
      p.prio === 'baixa' ? h('span', { class: 'tk-chip tk-prio is-baixa', text: '↓ baixa' }) : null,
      p.star ? h('span', { class: 'tk-chip tk-star', text: '★ hoje' }) : null,
      p.category ? h('span', { class: 'tk-chip tk-cat', style: `--cat: var(--cat-${p.category})`, text: categoryLabel(p.category) }) : null,
    ].filter(Boolean);
    if (!chipsOf.length) { preview.classList.remove('is-on'); return; }
    preview.replaceChildren(h('span', { class: 'tk-quick-what', text: p.title || 'Escreva o título' }), ...chipsOf);
    preview.classList.add('is-on');
  };
  if (smart) input.addEventListener('input', drawPreview);
  const add = async () => {
    const raw = input.value.trim();
    if (!raw) { input.focus(); return; }
    const p = parse(raw);
    if (!p.title) { ctx.api.ui.toast('Escreva o título da tarefa.', { type: 'error' }); return; }
    const only = onlyCat();
    // Limpa já (a aba se redesenha ao gravar e o foco fica no campo, ver renderBoard); se der erro, o texto volta.
    input.value = '';
    drawPreview();
    const ok = await run(() => ctx.org.addTask({ title: p.title, due: p.due, prio: p.prio, star: p.star, pin: p.pin, category: p.category || only, tags: p.tags }, 'para-fazer', Infinity, ctx.board),
      smart && p.due ? `Tarefa criada para ${dueText(p.due).split(' · ')[0]}.` : null);
    if (!ok && ctx) {
      const now = ctx.el.querySelector('.tk-quick input');
      if (now && !now.value) { now.value = raw; now.dispatchEvent(new Event('input')); now.focus(); }
    }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  return h('div', { class: 'tk-quick-wrap' },
    h('div', { class: 'tk-quick' }, input,
      h('button', { class: 'btn btn-primary', type: 'button', onClick: add, text: 'Adicionar' }),
      h('button', { class: 'btn', type: 'button', onClick: () => openEditor(null), text: 'Com detalhes' }),
      recursos.ligado('colarLista') ? h('button', {
        class: `btn${ctx.paste ? ' is-on' : ''}`, type: 'button', text: 'Colar lista', 'aria-expanded': String(!!ctx.paste),
        title: 'Cole uma mensagem, ata ou lista: o Claude separa em tarefas e você confere antes de adicionar',
        onClick: () => { ctx.paste = ctx.paste ? null : { text: '', busy: false, items: null, error: null, fresh: true }; render(); },
      }) : null),
    smart ? preview : null);
}

// Colar lista (1.29.0, recurso "colarLista"; ideia do "Brain Dump" do dayGLANCE): cola um texto bagunçado, o Claude
// (haiku, pelo main) separa em tarefas com prazo e categoria, e o Lucas confere, ajusta e escolhe o que entra.
// Sem o Claude (ou no site), "Uma por linha" faz o mesmo localmente. Grava tudo de uma vez, com Desfazer.
async function pasteSplit(withClaude) {
  const P = ctx.paste;
  if (!P || P.busy) return;
  if (P.text.trim().length < 3) { ctx.api.ui.toast('Cole um texto com as tarefas.', { type: 'error' }); return; }
  P.error = null;
  if (!withClaude) {
    P.items = splitLines(P.text, ctx.api.dates.today()).map((x) => ({ ...x, on: true }));
    if (!P.items.length) P.error = 'Nenhuma linha virou tarefa.';
    render();
    return;
  }
  P.busy = true;
  render();
  let items = null;
  try { items = await ctx.api.claude.extractTasks(P.text); } catch (err) { if (ctx && ctx.paste === P) P.error = String(err.message || err).replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, ''); }
  if (!ctx || ctx.paste !== P) return; // fechou enquanto o Claude pensava
  P.busy = false;
  if (items) {
    P.items = items.map((x) => ({ ...x, on: true }));
    if (!P.items.length) P.error = 'O Claude não achou tarefas nesse texto.';
  }
  render();
}

async function pasteAdd() {
  const P = ctx.paste;
  const only = onlyCat();
  const list = (P.items || []).filter((x) => x.on && x.title.trim()).map((x) => ({
    title: x.title.trim(), due: x.due || null, prio: x.prio || 'media', category: x.category || only, tags: [],
    subtasks: (x.subtasks || []).map((t) => ({ done: false, text: t })),
  }));
  if (!list.length) { ctx.api.ui.toast('Marque pelo menos uma tarefa.', { type: 'error' }); return; }
  const { api, org } = ctx;
  let snap = null;
  if (await run(async () => { snap = await org.addTasks(list, ctx.board); })) {
    ctx.paste = null;
    render();
    offerUndo(api, org, snap, `${list.length} ${list.length === 1 ? 'tarefa adicionada' : 'tarefas adicionadas'} em Para fazer.`, { always: true });
  }
}

function pasteCard() {
  const P = ctx.paste;
  if (!P) return null;
  const hasClaude = typeof ctx.api.claude.extractTasks === 'function';
  const ta = h('textarea', {
    class: 'input tk-paste-text', rows: '4', 'aria-label': 'Texto com as tarefas', disabled: P.busy ? true : null,
    placeholder: 'Cole aqui uma mensagem, ata ou lista. Ex.: "amanhã mandar o relatório pro Pedro, sexta pagar o boleto do condomínio e ver o orçamento da tomada"',
  });
  ta.value = P.text;
  ta.addEventListener('input', () => { P.text = ta.value; });
  const kids = [
    h('header', { class: 'tk-paste-head' },
      h('strong', { text: 'Colar lista' }),
      h('span', { class: 'small muted', text: hasClaude ? 'O Claude separa em tarefas; você confere antes de adicionar.' : 'Cada linha vira uma tarefa (datas e #categoria valem).' }),
      h('button', { class: 'icon-btn tk-paste-close', type: 'button', title: 'Fechar', 'aria-label': 'Fechar Colar lista', text: '×', onClick: () => { ctx.paste = null; render(); } })),
    ta,
    h('div', { class: 'tk-paste-actions' },
      hasClaude ? h('button', { class: 'btn btn-primary', type: 'button', disabled: P.busy ? true : null, text: P.busy ? 'Separando…' : 'Separar com o Claude', onClick: () => pasteSplit(true) }) : null,
      h('button', { class: `btn${hasClaude ? '' : ' btn-primary'}`, type: 'button', disabled: P.busy ? true : null, text: 'Uma por linha', onClick: () => pasteSplit(false) }),
      P.busy ? h('span', { class: 'tk-paste-busy small muted' }, h('i', { class: 'tk-paste-dot' }), 'o Claude está lendo o texto…') : null),
    P.error ? h('p', { class: 'small tk-paste-error', text: P.error }) : null,
  ];
  if (P.items && P.items.length) {
    const cats = [['', 'Sem categoria'], ...CATEGORIES.map((c) => [c.id, c.label])];
    const count = () => P.items.filter((x) => x.on && x.title.trim()).length;
    const addBtn = h('button', { class: 'btn btn-primary', type: 'button', onClick: pasteAdd });
    const drawCount = () => { const n = count(); addBtn.textContent = `Adicionar ${n} ${n === 1 ? 'tarefa' : 'tarefas'}`; addBtn.disabled = !n; };
    const rows = P.items.map((x) => {
      const cb = h('input', { type: 'checkbox', checked: x.on ? true : null, 'aria-label': 'Adicionar esta' });
      cb.addEventListener('change', () => { x.on = cb.checked; row.classList.toggle('is-off', !x.on); drawCount(); });
      const title = h('input', { class: 'input', type: 'text', value: x.title, 'aria-label': 'Título' });
      title.addEventListener('input', () => { x.title = title.value; drawCount(); });
      const due = h('input', { class: 'input tk-paste-due', type: 'date', value: x.due || '', 'aria-label': 'Prazo' });
      due.addEventListener('input', () => { x.due = due.value || null; });
      const cat = h('select', { class: 'input tk-paste-cat', 'aria-label': 'Categoria' }, cats.map(([v, l]) => h('option', { value: v, selected: (x.category || '') === v ? true : null, text: l })));
      cat.addEventListener('change', () => { x.category = cat.value || null; });
      const row = h('div', { class: `tk-paste-row${x.on ? '' : ' is-off'}` }, cb,
        h('div', { class: 'tk-paste-main' }, title,
          x.subtasks && x.subtasks.length ? h('span', { class: 'small muted', title: x.subtasks.join('\n'), text: `+ ${x.subtasks.length} ${x.subtasks.length === 1 ? 'subtarefa' : 'subtarefas'}: ${x.subtasks.join(' · ')}` }) : null),
        x.prio === 'alta' ? h('span', { class: 'tk-chip tk-prio is-alta', text: '↑ alta' }) : null,
        due, cat);
      return row;
    });
    drawCount();
    kids.push(h('div', { class: `tk-paste-list${rows.length > 6 ? ' is-long' : ''}` }, rows),
      h('footer', { class: 'tk-paste-foot' },
        h('span', { class: 'small muted', text: `Entram no fim de "Para fazer" do quadro ${boardName(ctx.board)}.` }),
        addBtn));
  }
  const card = h('section', { class: `card tk-paste${P.fresh ? ' fx-new' : ''}` }, kids);
  P.fresh = false;
  if (!P.items && !P.busy && !P.text) requestAnimationFrame(() => ta.focus());
  return card;
}

// Quadrados (1.39.0) ------------------------------------------------------------------------------
// O desenho e o arraste ficam no quadrados.js; aqui, o que ele precisa da aba. Com o recurso "quadrados" desligado, a aba
// volta às três colunas de antes (column).
const emQuadrados = () => recursos.ligado('quadrados');

function quadroDe() {
  return criarQuadro({
    ctx: () => ctx,
    tarefas: () => boardTasks(),
    passa: (t) => passes(t),
    filtro: () => ctx.filter.map((c) => (c === NO_CAT ? null : c)),
    soUma: onlyCat,
    hoje: todayIso,
    dia: fmtDay,
    diasAtras: (iso) => ctx.api.dates.daysBetween(iso, todayIso()),
    quando: dueText,
    curto: short,
    colTitulo: colTitle,
    feito: doneSection,
    ler: (texto) => (recursos.ligado('captura') ? parseQuick(texto, ctx.api.dates.today()) : parseTaskText(texto)),
    abrir: openEditor,
    rodar: run,
    redesenhar: render,
    retomar: () => { if (ctx && ctx.pendente) render(); }, // o arquivo mudou com um quadrado na mão
    mover: soltarQuadrado,
  });
}

// `index` conta só os quadrados à vista naquela caixa e etapa: converte para a posição na coluna inteira do arquivo. Sem caixa
// (`parte` null: veio da barra de etapas ou de Feito), vai para o começo da coluna.
async function soltarQuadrado(task, column, index, parte, category) {
  const { api, org } = ctx;
  const full = boardTasks().filter((t) => t.column === column && t.key !== task.key);
  const shown = parte ? full.filter((t) => passes(t) && parte.tem(t)) : full;
  const target = shown[index];
  const at = !parte ? 0 : target ? full.indexOf(target) : shown.length ? full.indexOf(shown[shown.length - 1]) + 1 : full.length;
  let snap = null;
  const ok = await run(async () => { snap = await org.moveTask(task, column, at, category); });
  if (!ok) return;
  if (column === 'feito') offerUndo(api, org, snap, `Concluída: ${short(task.title)}`);
  else if (category !== undefined) offerUndo(api, org, snap, `"${short(task.title, 32)}" agora está ${category ? `em ${categoryLabel(category)}` : 'sem categoria'}.`);
}

function setMode(m) {
  ctx.mode = m;
  try { localStorage.setItem(MODE_KEY, m); } catch { /* sem localStorage */ }
  render();
}

function modeBar() {
  return h('div', { class: 'tk-divisao' },
    h('span', { class: 'small muted', id: 'tk-divisao', text: 'Separar' }),
    h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'tk-divisao' }, MODOS.map(([id, label, title]) => h('button', {
      class: `seg-btn${ctx.mode === id ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(ctx.mode === id), text: label, title,
      onClick: () => { if (ctx.mode !== id) setMode(id); },
    }))));
}

// Quadros ---------------------------------------------------------------------------------------
const boardTasks = () => ctx.org.tasksOf(ctx.board);

function setBoard(b) {
  ctx.board = b;
  try { localStorage.setItem(BOARD_KEY, b); } catch { /* sem localStorage */ }
  render();
}

async function newBoard() {
  const input = h('input', { class: 'input', type: 'text', placeholder: 'Nome do projeto (ex.: TCC, Estágio, Casa)' });
  const form = h('form', { class: 'tk-newboard', onSubmit: async (e) => {
    e.preventDefault();
    try {
      const rel = await ctx.org.createBoard(input.value);
      setBoard(rel);
      ctx.api.ui.toast(`Quadro "${boardName(rel)}" criado.`, { type: 'ok' });
    } catch (err) { ctx.api.ui.toast(err.message, { type: 'error' }); input.focus(); }
  } }, input, h('button', { class: 'btn btn-primary', type: 'submit', text: 'Criar' }),
  h('button', { class: 'btn btn-ghost', type: 'button', text: 'Cancelar', onClick: () => render() }));
  ctx.el.querySelector('.tk-boards').replaceWith(form);
  input.focus();
}

function boardsBar() {
  const all = ctx.org.boards;
  const count = (b) => ctx.org.tasksOf(b).filter((t) => !t.done).length;
  return h('nav', { class: 'tk-boards', 'aria-label': 'Quadros' },
    all.map((b) => h('button', {
      class: `tk-board-tab${b === ctx.board ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(b === ctx.board),
      title: b, onClick: () => setBoard(b),
    }, h('span', { text: boardName(b) }), h('span', { class: 'tk-count', text: String(count(b)) }))),
    h('button', { class: 'btn btn-ghost tk-board-add', type: 'button', text: '+ Quadro', title: `Novo quadro (arquivo em Organizador/Kanban/)`, onClick: newBoard }));
}

// Filtro por categoria (1.20.0, pedido do Lucas) --------------------------------------------------
// Chips com as categorias que aparecem no quadro (e quantas abertas cada uma tem). Clique liga/desliga
// (dá para juntar várias); "Todas" limpa. Fica guardado neste PC e vale para todos os quadros.
const catOf = (t) => t.category || NO_CAT;
const passesCat = (t) => !ctx.filter.length || ctx.filter.includes(catOf(t));
const passes = (t) => passesCat(t) && cardInPeriod(t, range(), todayIso());

// Período (1.26.0, do IRON 0.20.7) ------------------------------------------------------------------
const range = () => periodRange(ctx.period, ctx.api.dates.today(), ctx.weekOffset);
function setPeriod(p, off = 0) {
  ctx.period = p;
  ctx.weekOffset = off;
  try { localStorage.setItem(PERIOD_KEY, p); } catch { /* sem localStorage */ }
  render();
}
function periodBar() {
  const seg = h('div', { class: 'seg tk-period', role: 'radiogroup', 'aria-label': 'Período' },
    PERIODS.map(([id, label]) => h('button', {
      class: `seg-btn${ctx.period === id ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(ctx.period === id), text: label,
      title: { tudo: 'Quadro inteiro, sem filtro de data', hoje: 'O que é de hoje', ontem: 'Dia útil anterior (pula fim de semana e feriado): o que você fez', semana: 'Semana de segunda a domingo' }[id],
      onClick: () => { if (ctx.period !== id) setPeriod(id, 0); },
    })));
  const week = ctx.period === 'semana' ? h('span', { class: 'tk-period-week' },
    h('button', { class: 'icon-btn', type: 'button', title: 'Semana anterior', 'aria-label': 'Semana anterior', text: '‹', onClick: () => setPeriod('semana', ctx.weekOffset - 1) }),
    h('button', { class: 'icon-btn', type: 'button', title: 'Semana seguinte', 'aria-label': 'Semana seguinte', text: '›', onClick: () => setPeriod('semana', ctx.weekOffset + 1) }),
    ctx.weekOffset !== 0 ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Esta semana', onClick: () => setPeriod('semana', 0) }) : null) : null;
  const r = range();
  return h('div', { class: 'tk-periodbar' }, seg, week, r ? h('span', { class: 'small muted tk-period-label', text: periodLabel(r) }) : null);
}
function periodSummaryCard() {
  const r = range();
  if (!r) return null;
  const ti = todayIso();
  const tasks = boardTasks().filter(passesCat);
  const appts = ctx.org.appointments(r.from, r.to);
  const todayAppts = r.period === 'ontem' ? ctx.org.appointments(ti, ti) : [];
  const data = periodSummary({ tasks, appts, todayAppts }, r, ti);
  const pad = (n) => String(n).padStart(2, '0');
  const tm = (o) => (o.allDay ? 'dia todo' : `${pad(Math.floor(o.start / 60))}:${pad(o.start % 60)}`);
  const sec = (title, items, empty) => h('section', { class: 'tk-sum-sec' },
    h('h3', { class: 'tk-sum-title' }, title, h('span', { class: 'tk-count', text: String(items.length) })),
    items.length ? h('ul', { class: 'tk-sum-list' }, items) : h('p', { class: 'small muted', text: empty }));
  const taskLi = (t, extra) => h('li', { class: 'tk-sum-row', onClick: () => openEditor(t), title: 'Abrir a tarefa' }, h('span', { text: t.title }), extra ? h('span', { class: 'small muted tk-sum-extra', text: extra }) : null);
  const apptLi = (o) => h('li', { class: `tk-sum-row${o.skip ? ' is-skip' : ''}` },
    h('span', { class: 'mono small', text: `${r.from !== r.to ? `${dayShort(o.date)} · ` : ''}${tm(o)}` }), h('span', { text: o.ev.titulo }),
    h('span', { class: 'small muted tk-sum-extra', text: o.went ? '✓ fui' : o.skip ? 'não fui' : o.tentative ? 'a confirmar' : '' }));
  const copy = async () => {
    try { await navigator.clipboard.writeText(summaryText(data, r, ti)); ctx.api.ui.toast('Resumo copiado.', { type: 'ok' }); } catch { ctx.api.ui.toast('Não consegui copiar.', { type: 'error' }); }
  };
  return h('section', { class: 'card tk-summary' },
    h('header', { class: 'tk-sum-head' }, h('strong', { text: 'Resumo do período' }), h('span', { style: 'flex:1' }),
      h('button', { class: 'btn btn-ghost', type: 'button', text: 'Copiar resumo', title: 'Copia em texto (para colar no Teams ou numa conversa)', onClick: copy })),
    h('div', { class: 'tk-sum-grid' },
      sec('Feito', data.done.map((t) => taskLi(t, t.doneDate && r.from !== r.to ? dayShort(t.doneDate) : '')), 'Nada concluído no período.'),
      sec('Compromissos', data.appts.map(apptLi), 'Sem compromissos no período.'),
      sec('Em andamento', data.ongoing.map((t) => taskLi(t, t.due && t.due < ti ? `atrasada · era ${dayShort(t.due)}` : 'fazendo')), 'Nada em andamento.'),
      r.period === 'ontem' ? sec('Hoje', [...data.stars.map((t) => taskLi(t, '★ prioridade')), ...data.todayAppts.map(apptLi)], 'Nada marcado para hoje.') : null,
      data.waiting.length ? sec('Em espera', data.waiting.map((t) => taskLi(t)), '') : null));
}

function setFilter(list) {
  ctx.filter = list;
  try { localStorage.setItem(FILTER_KEY, JSON.stringify(list)); } catch { /* sem localStorage */ }
  render();
}

function filterBar() {
  const all = boardTasks().filter((t) => cardInPeriod(t, range(), todayIso()));
  const open = (id) => all.filter((t) => !t.done && catOf(t) === id).length;
  const present = new Set(all.filter((t) => !t.done).map(catOf)); // só as que têm tarefa aberta
  const ids = [...CATEGORIES.map((c) => c.id), NO_CAT].filter((id) => present.has(id) || ctx.filter.includes(id));
  if (ids.length < 2 && !ctx.filter.length) return null; // uma categoria só: filtro não ajuda
  const chip = (id, label, on, onClick, n) => h('button', {
    class: `tk-filter-chip${on ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(on), onClick,
    style: id && id !== NO_CAT ? `--cat: var(--cat-${id})` : null,
  }, id ? h('i', { class: `tk-filter-dot${id === NO_CAT ? ' is-none' : ''}` }) : null, h('span', { text: label }), n !== undefined ? h('span', { class: 'tk-count', text: String(n) }) : null);
  const toggle = (id) => () => setFilter(ctx.filter.includes(id) ? ctx.filter.filter((x) => x !== id) : [...ctx.filter, id]);
  return h('nav', { class: 'tk-filter', 'aria-label': 'Filtrar por categoria' },
    chip(null, 'Todas', !ctx.filter.length, () => setFilter([])),
    ids.map((id) => chip(id, id === NO_CAT ? 'Sem categoria' : categoryLabel(id), ctx.filter.includes(id), toggle(id), open(id))));
}

function column(colId) {
  const tasks = boardTasks().filter((t) => t.column === colId && passes(t));
  const list = h('div', { class: 'tk-list' }, tasks.length ? tasks.map(card) : h('p', { class: 'tk-empty', text: 'Arraste uma tarefa para cá' }));
  const col = h('section', { class: 'tk-col', dataset: { col: colId } },
    h('header', { class: 'tk-col-head' }, h('span', { text: colTitle(colId) }), h('span', { class: 'tk-count', text: String(tasks.length) })),
    list);
  makeDropZone(col, list, colId);
  return col;
}

function doneSection() {
  const all = boardTasks().filter((t) => t.column === 'feito' && passes(t));
  const shown = ctx.showAllDone ? all : all.slice(0, DONE_PREVIEW);
  const sec = h('section', { class: 'tk-done' },
    h('header', { class: 'tk-col-head' },
      h('span', { text: 'Feito' }), h('span', { class: 'tk-count', text: String(all.length) }),
      all.length > DONE_PREVIEW
        ? h('button', { class: 'btn btn-ghost tk-more', type: 'button', text: ctx.showAllDone ? 'Mostrar menos' : 'Mostrar todas', onClick: () => { ctx.showAllDone = !ctx.showAllDone; render(); } })
        : null),
    shown.length
      ? h('ul', { class: 'tk-done-list' }, shown.map((t) => h('li', { class: 'tk-done-row', 'data-key': t.title, onClick: () => openEditor(t) },
        h('button', {
          class: 'tk-check is-done', type: 'button', title: 'Reabrir', 'aria-label': `Reabrir ${t.title}`,
          onClick: (e) => { e.stopPropagation(); run(() => ctx.org.toggleTask(t)); },
        }),
        h('span', { class: 'tk-title', text: t.title }),
        t.doneDate ? h('span', { class: 'small muted', text: fmtDay(t.doneDate) }) : null)))
      : h('p', { class: 'tk-empty', text: 'Arraste para cá o que terminou' }));
  makeDropZone(sec, null, 'feito');
  return sec;
}

function renderBoard() {
  if (!ctx.org.boards.includes(ctx.board)) ctx.board = TASKS_FILE;
  // 1.29.0: o arquivo mudou (gravação, sincronização, Obsidian) com o Lucas digitando no campo rápido:
  // o campo novo fica com o mesmo texto, o foco e o cursor.
  const old = ctx.el.querySelector('.tk-quick input');
  const keep = old && (old.value || document.activeElement === old)
    ? { value: old.value, focus: document.activeElement === old, a: old.selectionStart, b: old.selectionEnd } : null;
  const open = boardTasks().filter((t) => !t.done).length;
  const openShown = boardTasks().filter((t) => !t.done && passes(t)).length;
  const countTxt = ctx.filter.length ? `${openShown} de ${open} ${open === 1 ? 'aberta' : 'abertas'}` : `${open} ${open === 1 ? 'aberta' : 'abertas'}`;
  const quadrados = emQuadrados();
  ctx.pendente = false;
  ctx.quadro.antesDeTrocar();
  ctx.el.replaceChildren(...[ // filter: sem período, periodSummaryCard() é null e o replaceChildren escreveria "null"
    h('header', { class: 'tk-head' },
      h('h1', { class: 'display', text: 'Tarefas' }),
      h('span', { class: 'small muted', text: `${countTxt} · ${ctx.board}` })),
    ...(quadrados ? [h('div', { class: 'tk-tools' }, boardsBar(), periodBar(), modeBar())] : [boardsBar(), periodBar()]),
    filterBar(),
    periodSummaryCard(),
    quickAdd(),
    recursos.ligado('colarLista') ? pasteCard() : null,
    ...(quadrados ? [ctx.quadro.desenhar(ctx.mode)] : [h('div', { class: 'tk-board' }, BOARD.map(column)), doneSection()]),
  ].filter(Boolean));
  ctx.quadro.depoisDeTrocar();
  const input = keep && ctx.el.querySelector('.tk-quick input');
  if (input) {
    input.value = keep.value;
    if (keep.value) input.dispatchEvent(new Event('input'));
    if (keep.focus) { input.focus({ preventScroll: true }); try { input.setSelectionRange(keep.a, keep.b); } catch { /* sem seleção */ } }
  }
}

// Editor ----------------------------------------------------------------------------------------
function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { text: label }), control, hint ? h('small', { class: 'muted', text: hint }) : null);
}

function select(options, value) {
  return h('select', { class: 'input' }, options.map(([v, label]) => h('option', { value: v, selected: v === value ? true : null, text: label })));
}

function openEditor(task) {
  ctx.view = 'edit';
  ctx.editing = task;
  render();
}

function closeEditor() {
  ctx.view = 'board';
  ctx.editing = null;
  render();
}

function renderEditor() {
  const task = ctx.editing;
  const today = todayIso();
  const title = h('input', { class: 'input', type: 'text', value: task ? task.title : '', placeholder: 'O que precisa ser feito?' });
  const col = select(COLUMNS.map((c) => [c.id, c.title]), task ? task.column : 'para-fazer');
  const due = h('input', { class: 'input', type: 'date', value: task && task.due ? task.due : '' });
  const cat = select([['', 'Sem categoria'], ...CATEGORIES.map((c) => [c.id, c.label])], task && task.category ? task.category : '');

  let prio = task ? task.prio : 'media';
  const prioBox = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Prioridade' });
  const drawPrio = () => prioBox.replaceChildren(...[['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']].map(([v, label]) => h('button', {
    class: `seg-btn${prio === v ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(prio === v), text: label,
    onClick: () => { prio = v; drawPrio(); },
  })));
  drawPrio();

  const starCb = h('input', { type: 'checkbox', checked: task && task.star === today ? true : null });
  const star = h('label', { class: 'switch' }, starCb, h('span', { class: 'track' }), h('span', { text: '★ Prioridade de hoje (até 3 por dia)' }));
  const pinCb = h('input', { type: 'checkbox', checked: task && task.pin ? true : null });
  const pin = h('label', { class: 'switch' }, pinCb, h('span', { class: 'track' }), h('span', { text: '📌 Mostrar na pílula' }));
  const boardSel = select(ctx.org.boards.map((b) => [b, boardName(b)]), task ? task.board : ctx.board);

  const subs = task ? task.subtasks.map((s) => ({ ...s })) : [];
  const subList = h('div', { class: 'tk-subs' });
  const drawSubs = () => subList.replaceChildren(...subs.map((s, i) => h('div', { class: 'tk-sub' },
    h('input', { type: 'checkbox', checked: s.done ? true : null, 'aria-label': 'Feita', onChange: (e) => { s.done = e.target.checked; } }),
    h('input', { class: 'input', type: 'text', value: s.text, placeholder: 'Subtarefa', onInput: (e) => { s.text = e.target.value; } }),
    h('input', { class: 'input tk-sub-due', type: 'date', value: s.due || '', title: 'Prazo da subtarefa (opcional)', 'aria-label': 'Prazo da subtarefa', onInput: (e) => { s.due = e.target.value || null; } }),
    h('button', { class: 'icon-btn', type: 'button', title: 'Tirar', 'aria-label': 'Tirar subtarefa', text: '×', onClick: () => { subs.splice(i, 1); drawSubs(); } }))));
  drawSubs();
  const addSub = h('button', {
    class: 'btn btn-ghost', type: 'button', text: '+ Subtarefa',
    onClick: () => { subs.push({ done: false, text: '' }); drawSubs(); subList.querySelector('.tk-sub:last-child .input').focus(); },
  });
  const notes = h('textarea', { class: 'input tk-notes', rows: '3', placeholder: 'Uma observação por linha' });
  notes.value = task ? task.notes.join('\n') : '';

  const save = async () => {
    const t = title.value.trim();
    if (!t) { ctx.api.ui.toast('Escreva o título da tarefa.', { type: 'error' }); title.focus(); return; }
    const wantStar = starCb.checked;
    if (wantStar && !(task && task.star === today) && starredOn(ctx.org.tasks, today).length >= MAX_STARS) {
      ctx.api.ui.toast(`Já há ${MAX_STARS} prioridades hoje. Tire uma antes.`, { type: 'error' });
      return;
    }
    const column = col.value;
    const data = {
      title: t,
      due: due.value || null,
      prio,
      star: wantStar ? today : null,
      pin: pinCb.checked,
      category: cat.value || null,
      tags: task ? task.tags : [],
      subtasks: subs.filter((s) => s.text.trim()),
      notes: notes.value.split('\n').map((x) => x.trim()).filter(Boolean),
    };
    const board = boardSel.value;
    const ok = await run(async () => {
      if (!task) return ctx.org.addTask({ ...data, doneDate: column === 'feito' ? today : null }, column, column === 'feito' ? 0 : Infinity, board);
      await ctx.org.saveTask(task, data, column);
      if (board !== task.board) {
        const moved = ctx.org.tasksOf(task.board).find((t) => t.title === data.title && t.column === column);
        if (moved) await ctx.org.moveToBoard(moved, board);
      }
      return null;
    }, task ? 'Tarefa salva.' : 'Tarefa criada.');
    if (ok) closeEditor();
  };

  const remove = async () => {
    const yes = await ctx.api.ui.confirm({
      title: 'Apagar esta tarefa?', message: `"${task.title}" sai de ${task.board.split('/').pop()}, junto com as subtarefas.`, confirmLabel: 'Apagar', danger: true,
    });
    if (!yes) return;
    const { api, org } = ctx;
    let snap = null;
    if (await run(async () => { snap = await org.removeTask(task); })) {
      closeEditor();
      offerUndo(api, org, snap, 'Tarefa apagada.', { always: true });
    }
  };

  // 1.29.0 (recurso "tarefaClaude"; ideia do "Hand to Claude" do personal-assistant): manda a tarefa, do jeito
  // que está no editor, para a aba Claude montar um plano e adiantar o que der. No site, o pedido é copiado.
  const askClaude = () => {
    const subsTxt = subs.filter((x) => x.text.trim()).map((x) => `  - [${x.done ? 'x' : ' '}] ${x.text.trim()}${x.due ? ` (até ${fmtDay(x.due)})` : ''}`);
    const notesTxt = notes.value.split('\n').map((x) => x.trim()).filter(Boolean);
    const board = boardSel.value;
    const lines = [
      `Quero ajuda com esta tarefa do meu quadro${board === TASKS_FILE ? '' : ` "${boardName(board)}"`} (${board}):`,
      `"${title.value.trim() || (task && task.title) || ''}"`,
      `- Coluna: ${colTitle(col.value)}`,
      `- Prazo: ${due.value ? fmtDay(due.value) + ` (${due.value})` : 'sem prazo'}`,
      cat.value ? `- Categoria: ${categoryLabel(cat.value)}` : null,
      `- Prioridade: ${{ alta: 'alta', media: 'média', baixa: 'baixa' }[prio] || prio}`,
      subsTxt.length ? '- Subtarefas:' : null, ...subsTxt,
      notesTxt.length ? `- Observações: ${notesTxt.join(' / ')}` : null,
      '',
      'Monte um plano curto e prático para eu terminar isso. Se der para você adiantar alguma parte agora (pesquisar, escrever, organizar, rascunhar uma mensagem), já faça. Se fizer sentido quebrar em subtarefas, sugira; só grave no arquivo se eu concordar, seguindo o Organizador/CLAUDE.md.',
    ].filter((x) => x !== null);
    ctx.api.claude.send(lines.join('\n'));
  };

  ctx.el.replaceChildren(h('form', { class: 'tk-editor card', onSubmit: (e) => { e.preventDefault(); save(); } },
    h('header', { class: 'tk-editor-head' }, h('h1', { class: 'display', text: task ? 'Editar tarefa' : 'Nova tarefa' })),
    field('Título', title),
    h('div', { class: 'tk-row' }, field('Quadro', boardSel), field('Coluna', col), field('Prazo', due), field('Categoria', cat)),
    field('Prioridade', prioBox),
    star,
    pin,
    h('div', { class: 'field' }, h('span', { text: 'Subtarefas' }), subList, addSub),
    field('Observações', notes),
    h('footer', { class: 'tk-editor-foot' },
      task ? h('button', { class: 'btn btn-danger', type: 'button', text: 'Apagar', onClick: remove }) : h('span'),
      h('div', { class: 'tk-editor-actions' },
        task && recursos.ligado('tarefaClaude') ? h('button', { class: 'btn tk-ask-claude', type: 'button', text: 'Pedir ajuda ao Claude', title: 'Manda a tarefa (com subtarefas e observações) para a aba Claude montar um plano', onClick: askClaude }) : null,
        h('button', { class: 'btn btn-ghost', type: 'button', text: 'Cancelar', onClick: closeEditor }),
        h('button', { class: 'btn btn-primary', type: 'submit', text: 'Salvar' })))));
  title.focus();
}

function render() {
  if (!ctx) return;
  if (ctx.view === 'board' && ctx.quadro.ocupada) { ctx.pendente = true; return; } // quadrado na mão: redesenha quando ele pousar
  if (ctx.view === 'edit') renderEditor();
  else renderBoard();
}

export default {
  id: 'tarefas',
  title: 'Tarefas',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="9.5" y="4" width="5" height="11" rx="1.5"/><rect x="16" y="4" width="5" height="7" rx="1.5"/></svg>',

  async mount(el, api) {
    const org = organizer(api);
    let board = TASKS_FILE;
    try { board = localStorage.getItem(BOARD_KEY) || TASKS_FILE; } catch { /* sem localStorage */ }
    let filter = [];
    try { const f = JSON.parse(localStorage.getItem(FILTER_KEY) || '[]'); if (Array.isArray(f)) filter = f.filter((x) => typeof x === 'string'); } catch { /* sem localStorage */ }
    let period = 'tudo';
    try { const p = localStorage.getItem(PERIOD_KEY); if (isPeriod(p)) period = p; } catch { /* sem localStorage */ }
    let mode = MODO_PADRAO;
    try { const m = localStorage.getItem(MODE_KEY); if (ehModo(m)) mode = m; } catch { /* sem localStorage */ }
    ctx = { api, el, org, board, filter, period, mode, weekOffset: 0, view: 'board', editing: null, drag: null, showAllDone: false, paste: null, pendente: false, quadro: null, offs: [] };
    ctx.quadro = quadroDe();
    el.replaceChildren(h('p', { class: 'muted', text: 'Lendo as tarefas…' }));
    await org.ready();
    ctx.offs.push(org.subscribe(() => { if (ctx && ctx.view === 'board') render(); }));
    ctx.offs.push(api.dates.onDayChange(() => { if (ctx && ctx.view === 'board') render(); }));
    ctx.offs.push(flip(el));
    ctx.offs.push(recursos.assinar(() => { if (ctx && ctx.view === 'board') render(); })); // 1.29.0: chave mudou
    // 1.29.0: a busca do site (web/busca.js) pede para abrir uma tarefa no editor.
    const onOpen = (e) => {
      const key = e.detail && e.detail.task;
      if (!ctx || !key) return;
      const t = ctx.org.tasks.find((x) => x.key === key);
      if (!t) { api.ui.toast('Essa tarefa mudou no arquivo. Procure de novo.', { type: 'error' }); return; }
      ctx.board = t.board;
      try { localStorage.setItem(BOARD_KEY, t.board); } catch { /* sem localStorage */ }
      openEditor(t);
    };
    el.addEventListener('module:open', onOpen);
    ctx.offs.push(() => el.removeEventListener('module:open', onOpen));
    const onShow = () => { if (ctx) ctx.quadro.medir(); };
    el.addEventListener('module:show', onShow);
    ctx.offs.push(() => el.removeEventListener('module:show', onShow));
    render();
  },

  unmount() {
    if (!ctx) return;
    ctx.quadro.fechar();
    for (const off of ctx.offs) off();
    ctx = null;
  },
};
