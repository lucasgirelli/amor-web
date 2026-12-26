// Buscar e criar (1.29.0, recurso "buscar"; a lupa no alto ou Ctrl+K). Só no site: saiu do PC na 1.50.0, a pedido do Lucas.
// Ideia do everyday (Ctrl+K), do dayGLANCE (busca estilo Spotlight) e da 2.0.0 (desfeita), agora sem mexer no
// resto do app: acha tarefas (todos os quadros), compromissos, ideias, notas do cofre e abas; cria tarefa
// (entende "sexta", "#casa", "!"), ideia ou manda a frase para o Claude. ↑↓ escolhe, Enter faz, Esc fecha.
// Resultado que bate vem primeiro; sem resultado, "Nova tarefa" fica escolhida (Enter cria).
import { h } from './lib/dom.js';
import { categoryLabel, isRoutine, parseTaskText, boardName, TASKS_FILE } from './lib/organizador.js';
import { parseQuick } from './lib/captura.js';
import { loadIdeas, ideaNote, ideaPath, IDEAS_DIR } from './lib/ideias.js';
import * as recursos from './lib/recursos.js';

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (q) => fold(q).split(/\s+/).filter(Boolean);
const hit = (text, ws) => { const f = fold(text); return ws.every((w) => f.includes(w)); };

export function createBusca({ api, org, panel, openPanel, openIn, activate, showSettings, claudeSend, tabs }) {
  const D = api.dates;
  let layer = null;
  let input = null;
  let listEl = null;
  let items = [];
  let sel = 0;
  let ideas = null;
  let notes = [];
  let noteSeq = 0;
  let noteTimer = null;
  let lastFocus = null;

  const todayIso = () => D.toISO(D.today());
  const fmtDay = (iso) => {
    if (!iso) return '';
    const n = D.daysBetween(todayIso(), iso);
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n === -1) return 'ontem';
    const d = D.fromISO(iso);
    return `${D.WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()} ${D.MONTHS_SHORT[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
  };

  async function run(fn, ok) {
    try {
      await fn();
      close();
      if (ok) api.ui.toast(ok, { type: 'ok' });
    } catch (err) {
      api.ui.toast(err.message, { type: 'error' });
    }
  }

  function build(q) {
    const text = q.trim();
    const ws = words(text);
    const found = [];
    const create = [];
    const nav = [];
    if (ws.length) {
      // Tarefas abertas de todos os quadros
      for (const t of org.tasks.filter((x) => !x.done && hit(x.title, ws)).slice(0, 6)) {
        found.push({
          group: 'Tarefas', label: t.title,
          hint: [t.due ? `📅 ${fmtDay(t.due)}` : null, t.category ? categoryLabel(t.category) : null, t.board !== TASKS_FILE ? boardName(t.board) : null].filter(Boolean).join(' · '),
          run: () => { close(); openIn('tarefas', { task: t.key }); },
        });
      }
      // Compromissos: os próximos primeiro, depois os que passaram; rotina por último
      const di = todayIso();
      const evs = org.events.filter((e) => hit(e.titulo, ws))
        .sort((a, b) => (isRoutine(a) - isRoutine(b)) || ((a.data >= di) === (b.data >= di) ? (a.data >= di ? a.data.localeCompare(b.data) : b.data.localeCompare(a.data)) : a.data >= di ? -1 : 1))
        .slice(0, 5);
      for (const e of evs) {
        found.push({
          group: 'Agenda', label: e.titulo,
          hint: isRoutine(e) ? 'rotina' : `${fmtDay(e.data)}${e.inicio ? ` · ${e.inicio}` : ''}`,
          run: () => { close(); if (isRoutine(e)) activate('rotina'); else openIn('agenda', { date: e.data }); },
        });
      }
      if (ideas) {
        for (const i of ideas.filter((x) => hit(x.titulo, ws)).slice(0, 4)) {
          found.push({ group: 'Ideias', label: i.titulo, hint: i.status, run: () => { close(); openIn('ideias', { path: i.path }); } });
        }
      }
      const parse = recursos.ligado('captura') ? parseQuick(text, D.today()) : parseTaskText(text);
      if (parse.title) {
        const chips = [parse.due ? `📅 ${fmtDay(parse.due)}` : null, parse.prio === 'alta' ? '↑ alta' : null, parse.category ? categoryLabel(parse.category) : null].filter(Boolean);
        create.push({
          group: 'Criar', label: `Nova tarefa: ${parse.title}`, hint: chips.join(' · ') || 'Para fazer, no quadro Principal',
          run: () => run(async () => {
            const snap = await org.addTask({ title: parse.title, due: parse.due, prio: parse.prio, star: parse.star, pin: parse.pin, category: parse.category, tags: parse.tags });
            return snap;
          }, `Tarefa criada${parse.due ? ` para ${fmtDay(parse.due)}` : ''}.`),
        });
      }
      create.push({
        group: 'Criar', label: `Nova ideia: ${text}`, hint: 'nota em Ideias/',
        run: () => run(() => api.vault.write(ideaPath(text), ideaNote({ titulo: text, status: 'ideia', categoria: null, criada: todayIso(), link: null, descricao: '', changes: [], anotacoes: '' }), { create: true }), 'Ideia criada (aba Ideias).'),
      });
      create.push({ group: 'Criar', label: `Perguntar ao Claude: ${text}`, hint: 'abre a aba Claude', run: () => { close(); claudeSend(text); } });
      for (const n of notes) {
        found.push({ group: 'Notas do cofre', label: n.title, hint: n.path.split('/').slice(0, -1).join('/') || 'raiz', run: () => { close(); api.vault.openInObsidian(n.path); } });
      }
    }
    for (const t of tabs()) {
      // 1.32.0: aba escondida da lateral só aparece quando ele procura pelo nome.
      if (ws.length ? hit(t.title, ws) : !t.oculta) nav.push({ group: 'Abas', label: t.title, hint: t.oculta ? 'escondida da lateral' : 'ir para a aba', run: () => { close(); activate(t.id); } });
    }
    if (!ws.length || hit('configuracoes novidades', ws)) {
      nav.push({ group: 'Abas', label: 'Configurações', hint: 'novidades e chaves', run: () => { close(); showSettings('novidades'); } });
    }
    // Resultado que bate vem primeiro (Enter abre); sem resultado, criar fica na frente (Enter cria a tarefa).
    return found.length ? [...found, ...create, ...nav] : [...create, ...nav];
  }

  function draw() {
    items = build(input.value);
    if (sel >= items.length) sel = Math.max(0, items.length - 1);
    let group = null;
    const rows = [];
    items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; rows.push(h('li', { class: 'bk-group', role: 'presentation', text: group })); }
      rows.push(h('li', {
        class: `bk-item${i === sel ? ' is-sel' : ''}`, role: 'option', 'aria-selected': String(i === sel), id: `bk-item-${i}`,
        onMousemove: () => { if (sel !== i) { sel = i; mark(); } },
        onClick: () => it.run(),
      }, h('span', { class: 'bk-label', text: it.label }), it.hint ? h('span', { class: 'bk-hint', text: it.hint }) : null));
    });
    listEl.replaceChildren(...(rows.length ? rows : [h('li', { class: 'bk-empty', text: 'Nada encontrado.' })]));
    mark();
  }

  function mark() {
    for (const el of listEl.querySelectorAll('.bk-item')) {
      const on = el.id === `bk-item-${sel}`;
      el.classList.toggle('is-sel', on);
      el.setAttribute('aria-selected', String(on));
      if (on) el.scrollIntoView({ block: 'nearest' });
    }
    input.setAttribute('aria-activedescendant', items.length ? `bk-item-${sel}` : '');
  }

  // Notas do cofre: busca local do main (sem tokens), um pouco depois de parar de digitar.
  function searchNotes() {
    clearTimeout(noteTimer);
    const q = input.value.trim();
    if (q.length < 3) { notes = []; return; }
    noteTimer = setTimeout(async () => {
      const seq = ++noteSeq;
      try {
        const res = await api.vault.search(q, { limit: 12 });
        if (seq !== noteSeq || !layer) return;
        notes = res.filter((n) => !n.path.startsWith('Organizador/') && !n.path.startsWith(`${IDEAS_DIR}/`)).slice(0, 6);
        draw();
      } catch { /* busca indisponível */ }
    }, 160);
  }

  function onKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      mark();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[sel]) items[sel].run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // não fecha o painel
      close();
    }
  }

  async function open(initial = '') {
    if (layer) { input.focus(); input.select(); return; }
    const abrindo = openPanel(); // no site volta na hora: o iPhone só abre o teclado se o foco vier dentro do toque
    if (abrindo) await abrindo;
    lastFocus = document.activeElement;
    input = h('input', {
      class: 'bk-input', type: 'text', spellcheck: 'false', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true',
      'aria-controls': 'bk-list', 'aria-label': 'Buscar ou criar', placeholder: 'Buscar, ou escrever uma tarefa nova…',
    });
    listEl = h('ul', { class: 'bk-list', id: 'bk-list', role: 'listbox' });
    const box = h('div', { class: 'bk-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Buscar e criar' },
      h('div', { class: 'bk-head' }, h('span', { class: 'bk-icon', 'aria-hidden': 'true' }), input, h('button', { type: 'button', class: 'bk-kbd', text: 'Esc', 'aria-label': 'Fechar', onClick: () => close() })),
      listEl,
      h('div', { class: 'bk-foot small muted' },
        h('span', { text: '↑↓ escolher' }), h('span', { text: 'Enter abrir ou criar' }), h('span', { text: '"sexta", "#casa", "!" valem na tarefa nova' })));
    box.querySelector('.bk-icon').innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>';
    layer = h('div', { class: 'bk-layer', onMousedown: (e) => { if (e.target === layer) close(); } }, box);
    input.addEventListener('input', () => { sel = 0; draw(); searchNotes(); });
    input.addEventListener('keydown', onKey);
    panel.append(layer);
    input.value = initial;
    sel = 0;
    draw();
    input.focus({ preventScroll: true });
    requestAnimationFrame(() => { if (layer) layer.classList.add('is-open'); });
    // Ideias: lidas uma vez por abertura (rápido; são poucas notas).
    loadIdeas(api.vault).then((list) => { ideas = list; if (layer && input.value.trim()) draw(); }).catch(() => { ideas = []; });
  }

  function close() {
    if (!layer) return;
    const l = layer;
    layer = null;
    clearTimeout(noteTimer);
    notes = [];
    l.classList.remove('is-open');
    l.classList.add('is-leaving');
    setTimeout(() => l.remove(), 220);
    if (lastFocus && lastFocus.isConnected && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
  }

  return { open, close, toggle: () => (layer ? close() : open()), get isOpen() { return !!layer; } };
}
