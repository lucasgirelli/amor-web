// AMOR web: casca do site (abas, avisos, confirmações, Configurações) em volta das MESMAS abas do widget.
// O cofre vem do GitHub (github.js). Nada sai do aparelho além dos pedidos à API do GitHub.
import * as dates from './lib/dates.js';
import { h } from './lib/dom.js';
import { organizer } from './lib/organizador.js';
import { enter as fxEnter } from './lib/fluido.js';
import * as recursos from './lib/recursos.js';
import { createToast, createConfirm, applyPalette, PALETTES } from './lib/comum.js';
import { createBusca } from './busca.js';
import { createVault } from './github.js';
import { createFinance } from './financas-web.js'; // 1.4.0: aba Financeiro

const VERSION = '2.0.0';
const MODULES = ['hoje', 'agenda', 'dieta-treino', 'tarefas', 'financeiro', 'quarto']; // 2.0.0: Quarto · 1.3.0: Dieta e treino no lugar da Rotina · 1.4.0: Financeiro · 1.5.0: sai o Anotador
const REFRESH_MS = 30000; // confere commits novos a cada 30 s com o site aberto e visível
const CONFIG_KEY = 'amor-web-config';
const PALETA = 'oceano'; // a que o Lucas usa no PC
// Chaves de lib/recursos.js que fazem sentido aqui (as outras são da aba Claude, que só existe no PC).
const CHAVES = ['quadrados', 'buscar', 'captura', 'desfazer', 'adiar', 'amanha', 'pesca', 'colarLista', 'tarefaClaude'];
// O que mudou no site nesta versão (aviso na primeira abertura e cartão nas Configurações).
const NOVIDADES = [
  ['Tarefas em quadrados', 'Trabalho de um lado, o resto do outro. Segure um quadrado com o dedo para arrastar.'],
  ['Financeiro igual ao do PC', 'Resultado com proventos, evolução desde a primeira compra, comparação com o CDI e o Ibovespa, e os gastos no mês ou na fatura do cartão.'],
  ['Hoje mais completo', 'Pesca, adiar tarefas atrasadas, o cartão Amanhã à noite e Desfazer nos avisos.'],
  ['Buscar e criar', 'A lupa no alto acha tarefas, compromissos, ideias e notas, e cria tarefa entendendo "sexta", "#casa" e "!".'],
  ['Aba Quarto', 'O quarto em 3D, Normal e Reformado. Arraste com um dedo para girar e use dois para aproximar.'],
  ['Visual do PC', 'O mesmo vidro e movimento, com as paletas de cor nas Configurações.'],
];
const $ = (sel) => document.querySelector(sel);

const els = {
  app: $('#app'),
  setup: $('#setup'),
  tabs: $('#tabs'),
  body: $('#panel-body'),
  title: $('#top-title'),
  date: $('#top-date'),
  sync: $('#top-sync'),
  btnSettings: $('#btn-settings'),
  btnRefresh: $('#btn-refresh'),
  btnBusca: $('#btn-busca'),
  toasts: $('#toasts'),
  confirmLayer: $('#confirm-layer'),
};

const state = {
  vault: null,
  active: null,
  view: 'module',
  modules: new Map(),
  order: [],
  ocultas: new Set(), // abas escondidas (Configurações > Abas)
  glider: null,
  busca: null,
  settingsEl: null,
  refreshTimer: null,
  refreshing: null,
  lastRefresh: 0,
};

// Configuração no próprio navegador -------------------------------------------------------------
function loadConfig() {
  try { return JSON.parse(localStorage.getItem(CONFIG_KEY)) || {}; } catch { return {}; }
}
function saveConfig(patch) {
  const next = { ...loadConfig(), ...patch };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  return next;
}

// Avisos e confirmação: os mesmos do widget (lib/comum.js) --------------------------------------
const toast = createToast(els.toasts);
const confirm = createConfirm(els.confirmLayer);

// API entregue às abas (mesmo contrato do shell.js do widget) -----------------------------------
const vaultListeners = new Set();
function dispatchVaultChange(paths) {
  for (const entry of state.modules.values()) {
    if (entry.mounted && typeof entry.mod.onVaultChange === 'function') {
      try { entry.mod.onVaultChange(paths); } catch (err) { console.error(`[web] onVaultChange(${entry.mod.id}):`, err); }
    }
  }
  for (const cb of vaultListeners) {
    try { cb(paths); } catch (err) { console.error('[web] vault.onChange:', err); }
  }
}

// Lê, aplica transform e grava com o hash lido; se a nota mudou nesse meio-tempo, relê e reaplica.
async function patchNote(rel, transform, { createIfMissing = null } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let cur;
    try {
      cur = await state.vault.read(rel);
    } catch (err) {
      if (createIfMissing === null || !/ENOENT|no such file/i.test(err.message)) throw err;
      cur = { text: createIfMissing, hash: null };
    }
    const next = transform(cur.text);
    if (typeof next !== 'string' || next === cur.text) return cur;
    try {
      return await state.vault.write(rel, next, cur.hash ? { expectHash: cur.hash } : { create: true });
    } catch (err) {
      if (/\[(CONFLITO|EXISTE)\]/.test(err.message)) continue;
      throw err;
    }
  }
  throw new Error('A nota mudou várias vezes seguidas. Tente de novo.');
}

// 1.3.1 · Atualização do site. O código fica em <raiz>/<montagem>/ (scripts/montar-web.js); o version.json da raiz
// diz qual é a montagem publicada. Diferente da que está rodando: renova o index.html no cache e recarrega.
// Sem pasta de montagem (desenvolvimento) ou sem rede, não faz nada. No máximo uma conferência por minuto.
const BUILD = (() => { const m = /\/([^/]+)\/app\.js$/.exec(new URL(import.meta.url).pathname); return m && /^\d+\.\d+\.\d+-/.test(m[1]) ? m[1] : null; })();
let lastUpdateCheck = 0;
async function checkUpdate() {
  if (!BUILD || Date.now() - lastUpdateCheck < 60000) return;
  lastUpdateCheck = Date.now();
  try {
    const root = new URL('../', import.meta.url);
    const res = await fetch(new URL('version.json', root), { cache: 'no-store' });
    if (!res.ok) return;
    const { build } = await res.json();
    if (!build || build === BUILD) return;
    // Trava: uma tentativa por montagem nova (se o index.html continuar velho, não fica recarregando sem parar).
    if (sessionStorage.getItem('amor-web-recarregou') === build) return;
    sessionStorage.setItem('amor-web-recarregou', build);
    await fetch(root, { cache: 'reload' }).catch(() => {}); // troca o index.html guardado pelo novo
    location.reload();
  } catch { /* sem rede: tenta na próxima */ }
}

async function claudeCopy(text, images) {
  const print = !!(images && images.length);
  try {
    await navigator.clipboard.writeText(String(text || ''));
    toast(print ? 'Pedido copiado. Abra o app do Claude, cole e anexe o print (ou faça pelo AMOR do PC).' : 'Pedido copiado. Abra o app do Claude e cole.', { type: 'ok', timeout: 7000 });
  } catch {
    toast(print ? 'Pelo celular o print não vai direto ao Claude. Faça pelo AMOR do PC.' : 'Não consegui copiar o pedido. Faça pelo AMOR do PC.', { type: 'error', timeout: 6000 });
  }
  return false;
}

function openUrl(url) {
  if (!/^https?:\/\//i.test(String(url))) return Promise.resolve(false);
  window.open(url, '_blank', 'noopener');
  return Promise.resolve(true);
}

let api = null;
function buildApi() {
  const v = state.vault;
  return Object.freeze({
    vault: Object.freeze({
      summary: () => v.summary(),
      list: (dir) => v.list(dir),
      read: (rel) => v.read(rel),
      image: (rel) => v.image(rel),
      write: (rel, text, opts) => v.write(rel, text, opts),
      patch: patchNote,
      rename: (from, to) => v.rename(from, to),
      trash: (rel) => v.trash(rel),
      search: (q, opts) => v.search(q, { ...opts, local: true }), // sem baixar o cofre inteiro pelo celular
      onChange: (cb) => { vaultListeners.add(cb); return () => vaultListeners.delete(cb); },
      openInObsidian: (rel) => v.openInObsidian(rel),
    }),
    // Sem Claude na web. 1.4.0: pedido com print (Financeiro) = copia o pedido para colar no app do Claude com o print.
    claude: Object.freeze({ send: claudeCopy, focus: async () => {}, session: Object.freeze({}) }),
    finance: createFinance(v, (cb) => { vaultListeners.add(cb); return () => vaultListeners.delete(cb); }),
    config: Object.freeze({
      get: async (key) => { const c = { userName: 'você', ...loadConfig() }; return key ? c[key] ?? null : c; },
      set: async (key, value) => { saveConfig({ [key]: value }); return value; },
    }),
    ui: Object.freeze({ toast, confirm, openUrl }),
    // Sem data do arquivo (o Git não guarda por arquivo), "há quanto tempo" fica em branco.
    dates: Object.freeze({ ...dates, formatRelative: (ms, now) => (ms ? dates.formatRelative(ms, now) : '') }),
  });
}

// Sincronização: confere o GitHub ao abrir, ao voltar para o app e a cada 30 s ----------------------
function setSync(stateName, text) {
  els.sync.dataset.state = stateName;
  els.sync.title = text;
  els.sync.setAttribute('aria-label', text);
}

function refreshNow({ quiet = true } = {}) {
  if (!state.vault) return Promise.resolve();
  if (state.refreshing) return state.refreshing;
  setSync('syncing', 'Conferindo o GitHub…');
  state.refreshing = state.vault.refresh()
    .then((changed) => {
      state.lastRefresh = Date.now();
      setSync('ok', `Em dia com o GitHub (${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`);
      if (!quiet) toast(changed.length ? `${changed.length} nota(s) atualizada(s).` : 'Tudo em dia.', { type: 'ok' });
    })
    .catch((err) => {
      setSync('error', err.message.replace(/^\[[A-Z_]+\]\s*/, ''));
      if (!quiet || /\[LOGIN\]/.test(err.message)) toast(err.message, { type: 'error', timeout: 6000 });
    })
    .finally(() => { state.refreshing = null; });
  return state.refreshing;
}

function scheduleRefresh() {
  clearInterval(state.refreshTimer);
  state.refreshTimer = setInterval(() => { if (!document.hidden) refreshNow(); }, REFRESH_MS);
}

// Abas ------------------------------------------------------------------------------------------
function loadStyle(id) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(`./modules/${id}/style.css`, import.meta.url).href; // 1.3.1: o código mora numa pasta por montagem
  document.head.append(link);
}

function addTab(id, mod) {
  const tab = h('button', { type: 'button', class: 'tab', id: `tab-${id}`, role: 'tab', 'aria-selected': 'false', 'aria-controls': `module-${id}` });
  const icon = h('span', { class: 'tab-icon', 'aria-hidden': 'true' });
  icon.innerHTML = typeof mod.icon === 'string' ? mod.icon : ''; // SVG fixo do próprio módulo
  tab.append(icon, h('span', { class: 'tab-label', text: mod.title }));
  tab.addEventListener('click', () => activate(id));
  tab.classList.toggle('is-oculta', state.ocultas.has(id));
  els.tabs.append(tab);
  const el = h('section', { class: `module module-${id}`, id: `module-${id}`, role: 'tabpanel', 'aria-labelledby': tab.id });
  el.hidden = true;
  els.body.append(el);
  return { tab, el };
}

async function ensureMounted(id) {
  const entry = state.modules.get(id);
  if (!entry || entry.mounted) return;
  entry.mounted = true;
  try {
    await entry.mod.mount(entry.el, api);
  } catch (err) {
    console.error(`[web] mount(${id}):`, err);
    entry.el.replaceChildren(h('p', { class: 'module-error', text: `Não consegui abrir esta aba: ${err.message}` }));
  }
}

// Destaque da aba ativa: desliza até a escolhida (some nas Configurações). Na barra do celular anda de lado; na coluna, para baixo.
function moveGlider() {
  const g = state.glider;
  const entry = state.view === 'module' ? state.modules.get(state.active) : null;
  if (!entry || !entry.tab.offsetHeight) { g.classList.add('is-off'); return; }
  const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: alto } = entry.tab;
  g.style.cssText = `--gx: ${x}px; --gy: ${y}px; width: ${w}px; height: ${alto}px`;
  g.classList.remove('is-off');
  if (g.classList.contains('no-anim')) requestAnimationFrame(() => requestAnimationFrame(() => g.classList.remove('no-anim')));
}

// Mesma regra do widget: só o botão some; pelo menos uma aba fica à vista.
const abasVisiveis = () => state.order.filter((id) => !state.ocultas.has(id));
function mostrarAba(id, on) {
  if (!on && abasVisiveis().length === 1) { toast('Deixe pelo menos uma aba ligada.', { type: 'error' }); return; }
  if (on) state.ocultas.delete(id); else state.ocultas.add(id);
  state.modules.get(id).tab.classList.toggle('is-oculta', !on);
  saveConfig({ abasOcultas: [...state.ocultas] });
}

// Abre uma aba num item (Buscar). O que não tem aba aqui: rotina vai para a Agenda; ideia abre no Obsidian.
async function openIn(id, detail) {
  if (id === 'ideias') { state.vault.openInObsidian(detail.path); return; }
  await activate(id);
  state.modules.get(id).el.dispatchEvent(new CustomEvent('module:open', { detail }));
}

async function activate(id) {
  if (!state.modules.has(id)) return;
  state.view = 'module';
  els.btnSettings.setAttribute('aria-selected', 'false');
  if (state.settingsEl) state.settingsEl.hidden = true;
  state.active = id;
  for (const [mid, entry] of state.modules) {
    const on = mid === id;
    entry.tab.setAttribute('aria-selected', String(on));
    entry.el.hidden = !on;
  }
  els.title.textContent = state.modules.get(id).mod.title;
  els.body.scrollTop = 0;
  moveGlider();
  saveConfig({ lastTab: id });
  await ensureMounted(id);
  if (state.active !== id || state.view !== 'module') return;
  const { el } = state.modules.get(id);
  el.dispatchEvent(new CustomEvent('module:show'));
  requestAnimationFrame(() => fxEnter(el));
}

// Configurações --------------------------------------------------------------------------------
function card(title, ...children) {
  return h('section', { class: 'card set-card' }, h('h2', { class: 'card-title', text: title }), ...children);
}

// Paleta: as cores vêm do theme.css; a barra do navegador acompanha a faixa do topo.
function setPalette(name) {
  applyPalette(name);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--strip').trim();
}

function paletteGrid() {
  const grid = h('div', { class: 'pal-grid', role: 'radiogroup', 'aria-label': 'Cores' });
  const draw = () => {
    const atual = loadConfig().palette || PALETA;
    grid.replaceChildren(...PALETTES.map(([v, label, cores]) => h('button', {
      class: `pal-btn${atual === v ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(atual === v),
      onClick: () => { saveConfig({ palette: v }); setPalette(v); draw(); },
    }, h('span', { class: 'pal-sw' }, ...cores.map((c) => h('i', { style: `background:${c}` }))), h('span', { class: 'pal-name', text: label }))));
  };
  draw();
  return grid;
}

function chave(id) {
  const r = recursos.RECURSOS.find((x) => x.id === id);
  const cb = h('input', { type: 'checkbox', checked: recursos.ligado(id) ? true : null, 'aria-label': r.titulo });
  cb.addEventListener('change', () => recursos.mudar(api, id, cb.checked));
  return h('label', { class: 'switch set-news-row' }, cb, h('span', { class: 'track' }), h('span', { class: 'set-news-text' }, h('strong', { text: r.titulo }), h('span', { class: 'small muted', text: r.texto })));
}

function showSettings(focus = null) {
  state.view = 'settings';
  for (const entry of state.modules.values()) {
    entry.el.hidden = true;
    entry.tab.setAttribute('aria-selected', 'false');
  }
  els.btnSettings.setAttribute('aria-selected', 'true');
  els.title.textContent = 'Configurações';
  els.body.scrollTop = 0;
  moveGlider();
  if (!state.settingsEl) {
    state.settingsEl = h('section', { class: 'module settings-view' });
    els.body.append(state.settingsEl);
  }
  state.settingsEl.hidden = false;
  const cfg = loadConfig();
  const name = h('input', { class: 'input', type: 'text', value: cfg.userName || '', placeholder: 'Seu nome', 'aria-label': 'Seu nome' });
  const news = card(`Novidades da ${VERSION}`,
    h('div', { class: 'set-news' }, NOVIDADES.map(([titulo, texto]) => h('div', { class: 'set-news-row is-fix' }, h('span', { class: 'set-news-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'set-news-text' }, h('strong', { text: titulo }), h('span', { class: 'small muted', text: texto })))),
    h('h3', { class: 'set-news-sub', text: 'Ligar e desligar neste aparelho' }), CHAVES.map(chave)));
  state.settingsEl.replaceChildren(h('div', { class: 'settings' },
    card('Abas', h('p', { class: 'small muted', text: 'Desligue as que você não usa neste aparelho. Nada é apagado.' }),
      h('div', { class: 'set-tabs' }, state.order.map((id) => {
        const { mod, tab } = state.modules.get(id);
        const cb = h('input', { type: 'checkbox', checked: state.ocultas.has(id) ? null : true });
        cb.addEventListener('change', () => { mostrarAba(id, cb.checked); cb.checked = !state.ocultas.has(id); });
        return h('label', { class: 'switch set-tab' }, cb, h('span', { class: 'track' }), tab.querySelector('.tab-icon').cloneNode(true), h('span', { class: 'set-tab-name', text: mod.title }));
      }))),
    card('Cores', paletteGrid()),
    card('Seu nome',
      h('p', { class: 'small muted', text: 'Usado na saudação da aba Hoje.' }),
      h('div', { class: 'settings-row' }, name,
        h('button', { class: 'btn btn-primary', type: 'button', text: 'Salvar', onClick: () => { saveConfig({ userName: name.value.trim() }); toast('Nome salvo.', { type: 'ok' }); } }))),
    card('Cofre no GitHub',
      h('p', { class: 'mono small', text: cfg.repo || '' }),
      h('p', { class: 'small muted', text: 'Cada mudança feita aqui vira um commit "AMOR web: …". O AMOR do PC puxa sozinho. Este site confere o GitHub ao abrir, ao voltar para ele e a cada 30 s.' }),
      h('div', { class: 'settings-row' },
        h('button', { class: 'btn', type: 'button', text: 'Conferir agora', onClick: () => refreshNow({ quiet: false }) }),
        h('button', {
          class: 'btn btn-ghost', type: 'button', text: 'Sair deste aparelho',
          onClick: async () => {
            const yes = await confirm({ title: 'Sair deste aparelho?', message: 'O token do GitHub é apagado deste navegador. Para voltar, cole o token de novo.', confirmLabel: 'Sair', danger: true });
            if (!yes) return;
            saveConfig({ token: '' });
            location.reload();
          },
        }))),
    card('Como app no celular',
      h('p', { class: 'small', text: 'iPhone: abra no Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Android: menu do Chrome, "Adicionar à tela inicial".' })),
    news,
    h('p', { class: 'small muted', text: `AMOR web ${VERSION}` })));
  if (focus === 'novidades') news.scrollIntoView({ block: 'start', behavior: 'instant' });
}

// Login: repositório + token (só neste navegador) ------------------------------------------------
function showSetup(message = '') {
  els.app.hidden = true;
  els.setup.hidden = false;
  const cfg = loadConfig();
  const repo = h('input', { class: 'input mono', type: 'text', value: cfg.repo || '', placeholder: 'dono/cofre', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Repositório' });
  const who = h('input', { class: 'input', type: 'text', value: cfg.userName || '', placeholder: 'Como o AMOR te chama', autocomplete: 'given-name', 'aria-label': 'Seu nome' });
  const token = h('input', { class: 'input mono', type: 'password', value: '', placeholder: 'github_pat_…', autocomplete: 'off', 'aria-label': 'Token do GitHub' });
  const err = h('p', { class: 'setup-error', text: message, role: 'alert' });
  const btn = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Entrar' });
  const form = h('form', {
    class: 'card setup-card',
    onSubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      btn.disabled = true;
      btn.textContent = 'Conferindo…';
      try {
        const v = createVault({ repo: repo.value.trim(), token: token.value.trim(), apiBase: cfg.apiBase });
        await v.whenReady();
        saveConfig({ repo: v.repo, token: token.value.trim(), ...(who.value.trim() ? { userName: who.value.trim() } : {}) });
        location.reload();
      } catch (e2) {
        err.textContent = e2.message.replace(/^\[[A-Z_]+\]\s*/, '');
        btn.disabled = false;
        btn.textContent = 'Entrar';
      }
    },
  },
  h('h1', { class: 'display setup-title', text: 'AMOR' }),
  h('p', { text: 'Sua agenda, tarefas e ideias do cofre, de qualquer lugar. Os dados ficam no seu repositório do GitHub; o token fica só neste navegador.' }),
  h('label', { class: 'setup-label' }, h('span', { text: 'Seu nome' }), who),
  h('label', { class: 'setup-label' }, h('span', { text: 'Repositório do cofre' }), repo),
  h('label', { class: 'setup-label' }, h('span', { text: 'Token do GitHub' }), token),
  h('details', { class: 'setup-help small' },
    h('summary', { text: 'Como criar o token' }),
    h('ol', {},
      h('li', { text: 'No GitHub: Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token.' }),
      h('li', { text: 'Repository access: "Only select repositories" e escolha só o repositório do cofre.' }),
      h('li', { text: 'Permissions > Repository permissions > Contents: "Read and write".' }),
      h('li', { text: 'Escolha a validade (ex.: 1 ano), gere e cole aqui.' }))),
  err,
  btn);
  els.setup.replaceChildren(form);
}

// Início ---------------------------------------------------------------------------------------
function renderDate() {
  const d = dates.today();
  els.date.textContent = dates.capitalize(dates.formatLong(d));
}

async function init() {
  const cfg = loadConfig();
  setPalette(cfg.palette || PALETA);
  state.ocultas = new Set(cfg.abasOcultas);
  if (!cfg.repo || !cfg.token) { showSetup(); return; }
  try {
    state.vault = createVault({ repo: cfg.repo, token: cfg.token, apiBase: cfg.apiBase });
    await state.vault.whenReady();
  } catch (err) {
    showSetup(err.message.replace(/^\[[A-Z_]+\]\s*/, ''));
    return;
  }
  api = buildApi();
  state.vault.onChange(dispatchVaultChange);
  setSync('ok', 'Em dia com o GitHub');
  state.lastRefresh = Date.now();
  renderDate();
  dates.onDayChange(renderDate);

  state.glider = h('span', { class: 'tab-glider is-off no-anim', 'aria-hidden': 'true' });
  els.tabs.append(state.glider);
  await recursos.carregar(api); // antes das abas: elas leem as chaves
  for (const id of MODULES) {
    try {
      const mod = (await import(`./modules/${id}/module.js`)).default;
      if (!mod || mod.id !== id || typeof mod.mount !== 'function') throw new Error('não segue o contrato de módulo');
      loadStyle(id);
      const { tab, el } = addTab(id, mod);
      state.modules.set(id, { mod, tab, el, mounted: false });
      state.order.push(id);
    } catch (err) {
      console.error(`[web] módulo ${id}:`, err);
    }
  }

  // Vidro e movimento do widget, depois dos estilos das abas para vencer a cascata.
  document.head.append(h('link', { rel: 'stylesheet', href: new URL('./fluido.css', import.meta.url).href }));
  new ResizeObserver(moveGlider).observe(els.tabs); // girou o aparelho, ou uma aba sumiu da barra

  state.busca = createBusca({
    api, org: organizer(api), panel: els.app, openPanel: () => null, openIn, showSettings, claudeSend: claudeCopy,
    activate: (id) => activate(state.modules.has(id) ? id : 'agenda'), // rotina: não tem aba aqui
    tabs: () => state.order.map((id) => ({ id, title: state.modules.get(id).mod.title, oculta: state.ocultas.has(id) })),
  });
  const drawBusca = () => { els.btnBusca.hidden = !recursos.ligado('buscar'); if (els.btnBusca.hidden) state.busca.close(); };
  drawBusca();
  recursos.assinar(drawBusca);
  els.btnBusca.addEventListener('click', () => state.busca.open());

  els.btnSettings.addEventListener('click', () => showSettings());
  els.btnRefresh.addEventListener('click', () => refreshNow({ quiet: false }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') confirm.cancelar();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && !els.btnBusca.hidden) { e.preventDefault(); state.busca.toggle(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      dates.refreshDay?.();
      if (Date.now() - state.lastRefresh > 5000) refreshNow();
    }
  });
  window.addEventListener('focus', () => { if (Date.now() - state.lastRefresh > 5000) refreshNow(); });
  // 1.3.1: versão nova publicada = recarrega sozinho (ao abrir e ao voltar para o site).
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  scheduleRefresh();

  const visiveis = abasVisiveis();
  const first = visiveis.includes(cfg.lastTab) ? cfg.lastTab : visiveis[0] || state.order[0];
  if (first) activate(first);
  if (cfg.versaoVista !== VERSION) {
    saveConfig({ versaoVista: VERSION });
    setTimeout(() => toast(`AMOR web ${VERSION}: ${NOVIDADES.length} novidades`, { timeout: 15000, action: { label: 'Ver', onClick: () => showSettings('novidades') } }), 900);
  }
}

init();
