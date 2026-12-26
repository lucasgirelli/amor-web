// Aba Financeiro (1.25.0, pedido do Lucas: "meus gastos, que eu colocaria do jeito mais fácil possível no fim
// do mês, e a minha parte de investimentos sempre atualizada"). Três vistas:
//   Resumo        patrimônio, hoje, gastos do mês, saldo, evolução, para onde foi o dinheiro, alocação, 6 meses
//   Gastos        mês a mês; lançamento rápido ("45,90 mercado"); "Fechar o mês": colar a fatura/extrato,
//                 soltar o OFX/CSV ou mandar um print ao Claude; categorias por regra (aprende quando o Lucas
//                 troca) e pelo Claude (haiku) para o que sobrar; fixos e limites por categoria
//   Investimentos carteira com cotação do Yahoo, CDI/IPCA do Ipeadata e preço do Tesouro, atualizada sozinha
// 1.41.0: análise da carteira (lib/carteira.js) com o histórico do mercado (api.finance.history; no site vem da nota Historico.md): resultado com
// proventos e vendas, desdobramentos, evolução desde a 1ª operação, comparação com CDI/Ibovespa e proventos por mês.
// Sem o histórico (1ª abertura sem internet) a aba mostra o que mostrava antes.
// 1.42.0: banco pelo Open Finance (api.finance.banco, só no PC): os lançamentos novos caem na mesma tela "Confira e salve", e
// Investimentos ganha a conferência da carteira com a posição do banco (só mostra; não grava).
// 1.43.0: Gastos tem duas visões, "No mês" (tudo o que foi gasto nele, na data da compra) e "Fatura do cartão" (de um fechamento ao
// outro), com filtro por origem, busca e "sem categoria". Mudar a categoria de uma loja muda as outras compras dela que estavam em Outros.
// Formato das notas em lib/financas.js e no Financeiro/CLAUDE.md do cofre. Rede só no main (src/main/financas.js).
import { h } from '../../lib/dom.js';
import * as F from '../../lib/financas.js';
import * as C from '../../lib/carteira.js';
import { donut, area, bars, spark, stack, linhas, colunas } from '../../lib/graficos.js';

const VIEW_KEY = 'amor.fin.vista';
const HIDE_KEY = 'amor.fin.ocultar';
const PER_KEY = 'amor.fin.periodo';
const MODO_KEY = 'amor.fin.rendimento';
const GASTOS_KEY = 'amor.fin.gastos';
const CARTAO_KEY = 'amor.fin.cartao';
const SNAP_EVERY = 2 * 3600e3; // regrava o patrimônio do dia no máx. a cada 2 h
const MONTHS_BACK = 6;

let ctx = null;

// Utilidades -----------------------------------------------------------------------------------------
const todayIso = () => F.isoDate(new Date());
const curMonth = () => todayIso().slice(0, 7);
const money = (v, cls = '') => h('span', { class: `fin-money ${cls}`.trim(), text: F.fmtBRL(v) });
const signed = (v) => h('span', { class: `fin-money ${v > 0.004 ? 'is-up' : v < -0.004 ? 'is-down' : ''}`, text: `${v > 0.004 ? '+' : ''}${F.fmtBRL(v)}` });
const pct = (v) => h('span', { class: `fin-pct ${v > 0.004 ? 'is-up' : v < -0.004 ? 'is-down' : ''}`, text: F.fmtPct(v) });
const catDot = (c) => { const el = h('span', { class: 'fin-dot', 'aria-hidden': 'true' }); el.style.background = c.cor; return el; };
const hourLabel = (ms) => (ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');

// Lê só o que existe (a lista vem do índice do cofre, sem tocar no disco): nota que falta = null, sem erro no log.
async function existing() {
  const set = new Set();
  const ls = async (dir) => { try { return await ctx.api.vault.list(dir); } catch { return []; } };
  if (!(await ls('')).some((x) => x.type === 'dir' && x.path === F.DIR)) return set;
  const top = await ls(F.DIR);
  for (const x of top) if (x.type === 'file') set.add(x.path);
  if (top.some((x) => x.type === 'dir' && x.path === F.GASTOS_DIR)) for (const x of await ls(F.GASTOS_DIR)) if (x.type === 'file') set.add(x.path);
  return set;
}
async function readOr(rel, have) {
  if (have && !have.has(rel)) return null;
  try { return (await ctx.api.vault.read(rel)).text; } catch (err) { if (/ENOENT|no such file|não existe/i.test(err.message)) return null; throw err; }
}

async function run(action, okMsg) {
  try {
    const r = await action();
    if (okMsg) ctx.api.ui.toast(okMsg, { type: 'ok' });
    return r === undefined ? true : r;
  } catch (err) {
    ctx.api.ui.toast(err.message, { type: 'error' });
    return false;
  }
}

// Imagem colada (print do app do banco ou do íon) → formato do chat ({ mediaType, data }), reduzida a 1568 px.
async function toImage(file) {
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui abrir a imagem.')); i.src = url; });
  const k = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let out = c.toDataURL('image/png');
  if (out.length > 6.5e6) out = c.toDataURL('image/jpeg', 0.88);
  return { mediaType: out.slice(5, out.indexOf(';')), data: out.slice(out.indexOf(',') + 1) };
}

// Dados ------------------------------------------------------------------------------------------------
async function loadAll() {
  const seq = ++ctx.seq;
  const mes = ctx.mes;
  const months = [];
  for (let i = MONTHS_BACK - 1; i >= 0; i--) months.push(F.addMonths(curMonth(), -i));
  for (const m of [mes, F.addMonths(mes, -1), F.addMonths(mes, -2)]) if (!months.includes(m)) months.push(m); // a fatura pega compras de até 2 meses antes
  const have = await existing();
  const [texts, carteira, fixos, orc, regras, patr, cartoes] = await Promise.all([
    Promise.all(months.map((m) => readOr(F.monthPath(m), have))),
    readOr(F.FILES.carteira, have), readOr(F.FILES.fixos, have), readOr(F.FILES.orcamento, have), readOr(F.FILES.regras, have), readOr(F.FILES.patrimonio, have), readOr(F.FILES.cartoes, have),
  ]);
  if (!ctx || seq !== ctx.seq) return;
  ctx.months = new Map(months.map((m, i) => [m, { text: texts[i], ...F.parseMonth(texts[i] || '') }]));
  ctx.hasCarteira = carteira !== null;
  ctx.cart = F.parseCarteira(carteira || '');
  ctx.fixos = F.parseFixos(fixos || '');
  ctx.orc = F.parseOrcamento(orc || '');
  ctx.regras = F.parseRegras(regras || '');
  ctx.patr = F.parsePatrimonio(patr || '');
  ctx.cartoes = F.parseCartoes(cartoes || '');
  ctx.loaded = true;
  render();
  loadMarket(false);
  marcarCartoes();
}

// As compras que vieram do banco ganham na nota o cartão e a fatura (1.43.0). Uma vez por busca do banco e leitura das notas.
async function marcarCartoes() {
  const vistos = ctx && ctx.banco && ctx.banco.vistos;
  if (!vistos || !vistos.length || ctx.marcando) return;
  ctx.marcando = true;
  try {
    for (const [m, x] of [...ctx.months]) {
      const doMes = vistos.filter((v) => F.monthOf(v.date) === m);
      if (!x.text || !doMes.length || F.marcarCartoes(x.text, doMes) === x.text) continue;
      await ctx.api.vault.patch(F.monthPath(m), (text) => F.marcarCartoes(text, doMes));
      if (!ctx) return;
    }
  } catch (err) { console.error('[financeiro] cartões:', err.message); } finally { if (ctx) ctx.marcando = false; }
}

// Cotações, índices e Tesouro (o main guarda em cache e responde na hora se estiver em dia).
async function loadMarket(force) {
  if (!ctx || ctx.marketBusy) return;
  const symbols = F.positions(ctx.cart.ops).filter((p) => p.qtd > 0).map((p) => F.yahooSymbol(p.ticker, p.classe));
  const pedido = ctx.api.finance.history ? C.pedidoDe(ctx.cart) : null;
  const needIdx = !!pedido || ctx.cart.rf.some((r) => r.taxa.idx !== 'PRE');
  const needTes = ctx.cart.tesouro.length > 0;
  if (!symbols.length && !needIdx && !needTes) { ctx.market.at = Date.now(); afterMarket(); return; }
  ctx.marketBusy = true;
  renderStatus();
  try {
    const [q, idx, tes, hist] = await Promise.all([
      symbols.length ? ctx.api.finance.quotes(symbols, { force }) : null,
      needIdx ? ctx.api.finance.indices({ force }) : null,
      needTes ? ctx.api.finance.tesouro({ force }) : null,
      pedido ? ctx.api.finance.history(pedido, { force }).catch((err) => { console.error('[financeiro] histórico:', err.message); return null; }) : null,
    ]);
    if (!ctx) return;
    if (q) { ctx.market.quotes = { ...ctx.market.quotes, ...q.quotes }; ctx.market.fx = q.fx; ctx.market.errors = q.errors || {}; ctx.market.open = q.open; }
    if (idx) ctx.market.idx = idx;
    if (tes) ctx.market.tes = tes;
    if (hist) { ctx.hist = hist; if (Object.keys(hist.errors).length) console.warn('[financeiro] histórico incompleto:', JSON.stringify(hist.errors)); }
    ctx.market.at = Date.now();
    if (force) ctx.api.ui.toast(Object.keys(ctx.market.errors || {}).length ? `Cotações atualizadas, menos ${Object.keys(ctx.market.errors).join(', ')}.` : 'Cotações atualizadas.', { type: 'ok' });
  } catch (err) {
    if (ctx) ctx.api.ui.toast(`Sem cotações agora: ${err.message}`, { type: 'error' });
  } finally {
    if (ctx) { ctx.marketBusy = false; afterMarket(); }
  }
}

function afterMarket() {
  if (ctx.bancoAberto) renderStatus(); else render(); // a chave do banco pode estar sendo digitada
  snapshot();
}

// A análise só é refeita quando muda a nota, o histórico, o IPCA/CDI ou o dia.
function analise() {
  const chave = [ctx.cart, ctx.hist, ctx.market.idx, todayIso()];
  if (!ctx.memo || chave.some((x, i) => x !== ctx.memo.chave[i])) ctx.memo = { chave, ...C.analisar(ctx.cart, ctx.hist, { hoje: chave[3], idx: ctx.market.idx }) };
  return ctx.memo;
}
const temAnalise = () => !!ctx.hist && analise().dias.length > 1;

function valuation() {
  return F.valuate(analise().cart, { quotes: ctx.market.quotes, fx: ctx.market.fx, idx: ctx.market.idx || {}, tes: ctx.market.tes, hoje: todayIso() });
}

// Guarda o patrimônio do dia em Financeiro/Patrimonio.md (só com as cotações em dia; no máx. a cada 2 h).
async function snapshot() {
  if (!ctx || !ctx.hasCarteira || !ctx.market.at) return;
  const v = valuation();
  if (!v.items.length || v.total <= 0 || v.items.some((i) => i.stale && i.kind === 'ativo')) return;
  const day = todayIso();
  const last = ctx.patr[ctx.patr.length - 1];
  const today = last && last.date === day;
  if (today && Date.now() - ctx.lastSnap < SNAP_EVERY) return;
  ctx.lastSnap = Date.now();
  if (!today || Math.abs(last.valor - v.total) >= 0.01) {
    const line = F.patrimonioLine(day, v.total);
    await ctx.api.vault.patch(F.FILES.patrimonio, (text) => {
      const cur = F.parsePatrimonio(text).find((x) => x.date === day);
      return cur ? F.replaceLine(text, cur.raw, 0, line) : F.appendToSection(text, 'Dias', [line]);
    }, { createIfMissing: F.patrimonioNote() }).catch((err) => console.error('[financeiro] patrimônio:', err.message));
  }
  // 1.27.2: as mesmas cotações vão para o cofre, para o AMOR web (o celular não busca cotações). Só o PC grava.
  // A hora da nota é a da cotação mais nova: sem cotação nova, o texto fica igual e nada é gravado.
  if (!ctx.api.finance.doCofre) {
    const newest = Math.max(0, ...Object.values(ctx.market.quotes || {}).map((q) => q.at || 0)) || ctx.market.at;
    const desde = [...ctx.cart.rf.map((r) => r.date), F.addMonths(curMonth(), -24)].filter(Boolean).sort()[0].slice(0, 7);
    const note = F.cotacoesNote(ctx.market, new Date(newest), desde);
    await ctx.api.vault.patch(F.FILES.cotacoes, () => note, { createIfMissing: '' }).catch((err) => console.error('[financeiro] cotações:', err.message));
    // 1.49.0: e o histórico, só quando veio inteiro.
    if (ctx && ctx.hist && !Object.keys(ctx.hist.errors).length) {
      const historia = F.historicoNote(ctx.hist);
      await ctx.api.vault.patch(F.FILES.historico, () => historia, { createIfMissing: '' }).catch((err) => console.error('[financeiro] histórico no cofre:', err.message));
    }
  }
}

// Gravações ---------------------------------------------------------------------------------------------
async function addRows(rows, okMsg) {
  const byMonth = new Map();
  for (const r of rows) { const m = F.monthOf(r.date); if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(r); }
  return run(async () => {
    for (const [m, list] of byMonth) await ctx.api.vault.patch(F.monthPath(m), (text) => F.addLancs(text, m, list), { createIfMissing: F.monthNote(m) });
  }, okMsg);
}

async function learn(rows) {
  const have = new Set(ctx.regras.map((r) => r.key));
  const add = [];
  for (const r of rows) {
    const key = F.ruleKey(r.desc);
    if (!key || key.length < 3 || have.has(key) || r.cat === 'outros' || r.cat === 'extra') continue;
    have.add(key);
    add.push(F.regraLine(key, r.cat));
  }
  if (!add.length) return;
  await ctx.api.vault.patch(F.FILES.regras, (text) => F.appendToSection(text, 'Regras', add), { createIfMissing: F.regrasNote() }).catch(() => {});
}

// Troca a categoria de vários lançamentos já salvos. [[lançamento, categoria]]
async function mudaCategorias(trocas, okMsg) {
  const porMes = new Map();
  for (const [t, cat] of trocas) { const m = F.monthOf(t.date); if (!porMes.has(m)) porMes.set(m, []); porMes.get(m).push([t, cat]); }
  return run(async () => {
    for (const [m, l] of porMes) {
      l.sort((x, y) => y[0].ordinal - x[0].ordinal); // linhas iguais: de trás para a frente, para a ocorrência não mudar no meio
      await ctx.api.vault.patch(F.monthPath(m), (text) => l.reduce((tx, [t, cat]) => F.replaceLine(tx, t.raw, t.ordinal, F.lancLine({ ...t, cat })), text));
    }
  }, okMsg);
}

// A escolha vale para a loja: as outras compras dela que estavam em Outros vão junto.
async function changeLanc(t, patch) {
  if (!patch.cat || patch.cat === t.cat) return;
  const chave = F.ruleKey(t.desc);
  const iguais = chave.length >= 3 && t.tipo === 'gasto' ? [...ctx.months.values()].flatMap((m) => m.gastos).filter((g) => g.raw !== t.raw && g.cat === 'outros' && F.ruleKey(g.desc) === chave) : [];
  const ok = await mudaCategorias([t, ...iguais].map((g) => [g, patch.cat]), iguais.length ? `${iguais.length + 1} lançamentos iguais foram para ${F.catInfo(patch.cat).label}.` : null);
  if (ok) learn([{ ...t, cat: patch.cat }]);
}

async function removeLanc(t) {
  const yes = await ctx.api.ui.confirm({ title: 'Apagar este lançamento?', message: `${t.desc} · ${F.fmtBRL(t.valor)} em ${t.date.split('-').reverse().join('/')}`, confirmLabel: 'Apagar', danger: true });
  if (yes) await run(() => ctx.api.vault.patch(F.monthPath(F.monthOf(t.date)), (text) => F.replaceLine(text, t.raw, t.ordinal, null)), 'Lançamento apagado.');
}

async function carteiraAppend(section, lines, okMsg) {
  return run(() => ctx.api.vault.patch(F.FILES.carteira, (text) => F.appendToSection(text, section, lines), { createIfMissing: F.carteiraNote() }), okMsg);
}

async function carteiraRemove(item) {
  const yes = await ctx.api.ui.confirm({ title: 'Apagar esta linha da carteira?', message: item.raw.replace(/^-\s*/, ''), confirmLabel: 'Apagar', danger: true });
  if (yes) await run(() => ctx.api.vault.patch(F.FILES.carteira, (text) => F.replaceLine(text, item.raw, item.ordinal, null)), 'Linha apagada.');
}

// Pedir ao Claude (print do banco ou do íon): manda a imagem com as instruções e abre a aba Claude.
function askClaudeWithImages(kind, images) {
  const mes = ctx.mes;
  const txt = kind === 'gastos'
    ? `Leia ${images.length > 1 ? 'estes prints' : 'este print'} (fatura do cartão ou extrato do banco) e lance os gastos e entradas nas notas de Financeiro/Gastos/ (uma nota por mês, AAAA-MM.md; o mês aberto no AMOR é ${mes}), seguindo exatamente o formato de Financeiro/CLAUDE.md: "- AAAA-MM-DD · valor · descrição · categoria". Use as categorias de lá e as regras de Financeiro/Regras.md. Pule pagamento de fatura, saldo e aplicação automática, e não repita o que já estiver na nota. No fim, me diga quantos lançamentos entraram e o total.`
    : `Leia ${images.length > 1 ? 'estes prints' : 'este print'} da minha carteira (app íon do Itaú ou B3) e atualize Financeiro/Carteira.md seguindo exatamente o formato de Financeiro/CLAUDE.md. Ações, FIIs, ETFs e BDRs: se não houver operações desse ativo, acrescente uma compra com a quantidade e o preço médio do print, com a data de hoje; se já houver, só acrescente a diferença de quantidade. Renda fixa, Tesouro e previdência nas seções certas. Mostre o que mudou antes de gravar.`;
  return ctx.api.claude.send(txt, images);
}

// Vistas ------------------------------------------------------------------------------------------------
function render() {
  if (!ctx) return;
  const root = ctx.el;
  root.classList.toggle('is-hidden-values', ctx.hide);
  if (!ctx.loaded) { root.replaceChildren(h('p', { class: 'muted', text: 'Lendo o Financeiro…' })); return; }
  // O cofre mudou enquanto um formulário estava aberto: relê agora que fechou.
  if (ctx.pendingReload && !ocupado()) { ctx.pendingReload = false; loadAll(); }
  const body = ctx.bancoAberto ? viewBanco() : ctx.view === 'gastos' ? viewGastos() : ctx.view === 'investimentos' ? viewInvest() : viewResumo();
  root.replaceChildren(header(), body);
}

function header() {
  const tabs = [['resumo', 'Resumo'], ['gastos', 'Gastos'], ['investimentos', 'Investimentos']];
  ctx.statusEl = h('span', { class: 'fin-status small muted' });
  renderStatus();
  return h('header', { class: 'fin-head' },
    h('h1', { class: 'display', text: 'Financeiro' }),
    h('div', { class: 'seg fin-views', role: 'tablist' }, tabs.map(([id, label]) => h('button', {
      class: `seg-btn${ctx.view === id && !ctx.bancoAberto ? ' is-on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(ctx.view === id && !ctx.bancoAberto), text: label,
      onClick: () => { ctx.view = id; try { localStorage.setItem(VIEW_KEY, id); } catch { /* */ } ctx.importing = null; ctx.bancoAberto = false; render(); },
    }))),
    h('div', { class: 'fin-head-right' }, ctx.statusEl,
      ctx.banco ? h('button', { class: `btn btn-ghost${ctx.bancoAberto ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(!!ctx.bancoAberto), text: ctx.banco.configurado ? 'Banco' : 'Conectar banco', onClick: () => { ctx.bancoAberto = !ctx.bancoAberto; ctx.importing = null; render(); } }) : null,
      h('button', { class: 'icon-btn', type: 'button', title: 'Atualizar cotações', 'aria-label': 'Atualizar cotações', text: '↻', onClick: () => loadMarket(true) }),
      h('button', {
        class: `icon-btn fin-eye${ctx.hide ? ' is-on' : ''}`, type: 'button', title: ctx.hide ? 'Mostrar valores' : 'Esconder valores', 'aria-pressed': String(ctx.hide),
        text: ctx.hide ? '🙈' : '👁', onClick: () => { ctx.hide = !ctx.hide; try { localStorage.setItem(HIDE_KEY, ctx.hide ? '1' : ''); } catch { /* */ } render(); },
      })));
}

function renderStatus() {
  if (!ctx || !ctx.statusEl) return;
  const m = ctx.market;
  if (ctx.marketBusy) { ctx.statusEl.textContent = 'Atualizando cotações…'; ctx.statusEl.classList.add('is-busy'); return; }
  ctx.statusEl.classList.remove('is-busy');
  const qs = Object.values(m.quotes || {});
  if (!qs.length && !m.idx && !m.tes) { ctx.statusEl.textContent = ''; return; }
  const newest = Math.max(0, ...qs.map((q) => q.at || 0));
  ctx.statusEl.textContent = `Cotações das ${hourLabel(newest || m.at)}${m.open ? ' · pregão aberto' : ''}`;
}

// Banco (1.42.0) -----------------------------------------------------------------------------------------
// Com algo sendo digitado, nada redesenha a aba por baixo.
const ocupado = () => !!(ctx.form || ctx.importing || ctx.editBudget || ctx.bancoAberto);
const linhasDoBanco = () => (ctx.banco && ctx.banco.configurado
  ? F.bankRows(ctx.banco.lancs, { regras: ctx.regras, existing: [...ctx.months.values()].flatMap((m) => [...m.gastos, ...m.entradas]), hoje: todayIso() }) : []);
const quandoLabel = (ms) => { if (!ms) return 'nunca'; const d = new Date(ms); return `${F.isoDate(d) === todayIso() ? 'hoje' : diaBr(F.isoDate(d)).slice(0, 5)} às ${hourLabel(ms)}`; };

async function acaoBanco(fn, okMsg) {
  const s = await run(fn, okMsg);
  if (!ctx) return false;
  if (s && typeof s === 'object') ctx.banco = s;
  else if (ctx.api.finance.banco) ctx.banco = await ctx.api.finance.banco.estado().catch(() => ctx.banco);
  return !!s;
}

// Faixa no Resumo e em Gastos: o que chegou do banco, ou o motivo de não ter chegado.
function faixaBanco(naConexao = false) {
  const b = ctx.banco;
  if (!b || !b.configurado) return null;
  const novos = linhasDoBanco().filter((r) => r.on);
  const problema = naConexao ? null : b.erro || (b.conexoes.flatMap((c) => c.falhas)[0] || {}).msg;
  if (!novos.length && !problema) return null;
  const soma = (tipo) => novos.filter((r) => r.tipo === tipo).reduce((s, r) => s + r.valor, 0);
  return h('section', { class: `card fin-card fin-aviso${novos.length ? '' : ' is-problema'}` },
    h('p', {}, novos.length ? [h('strong', { text: `${novos.length} ${novos.length === 1 ? 'lançamento novo' : 'lançamentos novos'} do banco` }), ': ', money(soma('gasto')), ' em gastos', soma('entrada') ? [' e ', money(soma('entrada')), ' em entradas'] : null, '.'] : null,
      problema ? h('span', { class: 'fin-banco-erro', text: `${novos.length ? ' ' : ''}${problema}` }) : null),
    h('span', { class: 'fin-aviso-b' },
      novos.length ? h('button', { class: 'btn btn-primary', type: 'button', text: 'Conferir e salvar', onClick: () => { ctx.bancoAberto = false; ctx.view = 'gastos'; ctx.importing = { step: 'review', kind: 'banco', rows: linhasDoBanco() }; render(); } }) : null,
      problema ? h('button', { class: 'btn', type: 'button', text: 'Ver a conexão', onClick: () => { ctx.bancoAberto = true; render(); } }) : null));
}

function viewBanco() {
  const b = ctx.banco;
  const site = (texto) => h('button', { class: 'btn', type: 'button', text: texto, onClick: () => ctx.api.ui.openUrl('https://meu.pluggy.ai') });
  const entrada = (attrs) => h('input', { class: 'input', type: 'text', autocomplete: 'off', spellcheck: 'false', ...attrs });
  const cliente = entrada({ placeholder: b.cliente ? `guardado (final ${b.cliente})` : 'xxxxxxxx-xxxx-…' });
  const segredo = entrada({ type: 'password', placeholder: b.configurado ? 'guardado (vazio = manter)' : 'aparece uma vez só no site' });
  const itens = entrada({ placeholder: b.configurado ? 'para acrescentar outra conexão' : 'um por banco, separados por vírgula' });
  const conectar = h('button', { class: 'btn btn-primary', type: 'submit', text: b.configurado ? 'Salvar e buscar' : 'Conectar' });
  const form = h('form', { class: 'fin-banco-form' },
    h('div', { class: 'fin-form-grid' }, field('Client ID', cliente), field('Client Secret', segredo), field('Item ID', itens)),
    h('div', { class: 'fin-import-bar' }, h('span', { class: 'small muted', text: 'O Client Secret fica só neste PC, cifrado pelo Windows. Não vai para o cofre nem para o GitHub.' }), h('span', { class: 'fin-grow' }), conectar));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    conectar.disabled = true; conectar.textContent = 'Conferindo com a Pluggy…';
    const ok = await acaoBanco(() => ctx.api.finance.banco.configurar({ clientId: cliente.value, segredo: segredo.value, itens: itens.value }), 'Banco conectado.');
    if (!ctx) return;
    if (ok) render(); else { conectar.disabled = false; conectar.textContent = b.configurado ? 'Salvar e buscar' : 'Conectar'; }
  });
  const topo = h('div', { class: 'fin-card-head' }, h('h2', { class: 'display fin-import-t', text: b.configurado ? 'Banco' : 'Conectar o banco' }), h('span', { class: 'fin-grow' }),
    h('button', { class: 'btn btn-ghost', type: 'button', text: 'Fechar', onClick: () => { ctx.bancoAberto = false; render(); } }));

  if (!b.configurado) {
    const passo = (n, t, d, acao) => h('li', { class: 'fin-step' }, h('span', { class: 'fin-step-n num', text: String(n) }), h('div', {}, h('strong', { text: t }), h('p', { class: 'small muted', text: d }), acao));
    return h('div', { class: 'fin-body' }, h('section', { class: 'card fin-card' }, topo,
      h('p', { class: 'muted', text: 'Pelo Open Finance, o AMOR lê seus gastos, entradas e investimentos sozinho. É só leitura: ele não consegue movimentar dinheiro nem vê a sua senha.' }),
      h('ol', { class: 'fin-steps' },
        passo(1, 'Autorize o banco', 'Entre no Meu Pluggy (grátis para os seus dados) e conecte o Itaú e os outros. A autorização acontece no app de cada banco.', site('Abrir o Meu Pluggy')),
        passo(2, 'Crie o acesso', 'No mesmo site, abra "Acesso à API", marque as conexões e crie o acesso. Deixe a página aberta: o Client Secret aparece uma vez só.', null),
        passo(3, 'Cole aqui', 'Copie o Client ID, o Client Secret e o Item ID de cada conexão para os campos abaixo.', null)),
      form));
  }

  const conta = (c) => h('li', {}, h('span', { text: `${c.tipo === 'cartao' ? 'Cartão' : 'Conta'}${c.final ? ` final ${c.final}` : ''}` }), h('span', { class: 'small muted', text: c.nome }), c.saldo === null ? null : h('span', { class: 'fin-banco-saldo' }, h('span', { class: 'small muted', text: c.tipo === 'cartao' ? 'fatura ' : 'saldo ' }), money(c.saldo)));
  const tirar = async (c) => {
    const nome = c ? c.bancos.join(', ') || `final ${c.final}` : 'todos os bancos';
    const sim = await ctx.api.ui.confirm({ title: `Desconectar ${nome}?`, message: 'O que já foi salvo no Financeiro continua. Para cancelar a autorização no banco, use o Meu Pluggy.', confirmLabel: 'Desconectar', danger: true });
    if (sim && await acaoBanco(() => ctx.api.finance.banco.remover(c ? c.ref : null), 'Desconectado.')) render();
  };
  const buscar = h('button', { class: 'btn btn-primary', type: 'button', text: 'Buscar agora' });
  buscar.addEventListener('click', async () => { buscar.disabled = true; buscar.textContent = 'Buscando…'; await acaoBanco(() => ctx.api.finance.banco.buscar({ force: true }), 'Banco atualizado.'); if (ctx) render(); });
  return h('div', { class: 'fin-body' }, faixaBanco(true),
    h('section', { class: 'card fin-card' }, topo,
      h('p', { class: 'small muted', text: `Última busca: ${quandoLabel(b.quando)}. Com o AMOR aberto, ele busca de novo a cada 6 horas.` }),
      b.erro ? h('p', { class: 'fin-banco-erro', text: b.erro }) : null,
      b.conexoes.map((c) => h('div', { class: 'fin-banco-con' },
        h('div', { class: 'fin-card-head' }, h('strong', { text: c.bancos.join(', ') || `Conexão final ${c.final}` }), h('span', { class: 'small muted', text: c.ate ? `o banco atualizou ${quandoLabel(Date.parse(c.ate))}` : '' }), h('span', { class: 'fin-grow' }),
          h('button', { class: 'btn btn-ghost', type: 'button', text: 'Desconectar', onClick: () => tirar(c) })),
        c.falhas.map((f) => h('p', { class: 'fin-banco-erro small', text: `${f.parte}: ${f.msg}` })),
        h('ul', { class: 'fin-banco-contas' }, b.contas.filter((x) => x.ref === c.ref).map(conta)))),
      h('div', { class: 'fin-import-bar' }, site('Abrir o Meu Pluggy'), h('span', { class: 'fin-grow' }), h('button', { class: 'btn btn-ghost', type: 'button', text: 'Desconectar tudo', onClick: () => tirar(null) }), buscar)),
    h('details', { class: 'card fin-card fin-ops' }, h('summary', { class: 'card-title', text: 'Acrescentar banco ou trocar a chave' }), form));
}
// Investimentos: a carteira da nota contra a posição do banco. Só mostra.
function cardConferencia() {
  const b = ctx.banco;
  if (!b || !b.configurado || !b.posicoes || !b.posicoes.length) return null;
  const c = F.bankPositions(b.posicoes, F.positions(analise().cart.ops));
  const lista = (itens) => h('ul', { class: 'fin-banco-contas' }, itens);
  return h('section', { class: 'card fin-card' },
    h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: 'Conferência com o banco' }), h('span', { class: 'fin-grow' }), h('span', { class: 'small muted' }, 'no banco ', money(c.total))),
    c.iguais || c.difs.length ? h('p', { class: 'fin-frase', text: c.difs.length ? `${c.iguais} ${c.iguais === 1 ? 'ativo bate' : 'ativos batem'}, ${c.difs.length} ${c.difs.length === 1 ? 'não' : 'não batem'}. A carteira não muda sozinha: lance a compra ou a venda que faltou.` : `Os ${c.iguais} ativos de bolsa batem com a carteira.` }) : null,
    c.difs.length ? lista(c.difs.map((d) => h('li', {}, h('strong', { text: d.ticker }), h('span', { class: 'small muted', text: `carteira ${F.fmtQtd(d.nota)} · banco ${F.fmtQtd(d.banco)}` }), h('span', { class: 'fin-banco-saldo', text: `${d.banco > d.nota ? '+' : '−'}${F.fmtQtd(Math.abs(d.banco - d.nota))}` })))) : null,
    c.faltaNoBanco.length ? h('p', { class: 'small muted', text: `Só na carteira: ${c.faltaNoBanco.join(', ')}. Pode estar em outra corretora.` }) : null,
    c.resto.length ? h('details', {}, h('summary', { class: 'small', text: `Tesouro, renda fixa e fundos no banco (${c.resto.length})` }), lista(c.resto.map((p) => h('li', {}, h('span', { text: p.nome }), h('span', { class: 'small muted', text: p.banco }), h('span', { class: 'fin-banco-saldo' }, money(p.valor)))))) : null);
}

// Resumo
function viewResumo() {
  const mes = curMonth();
  const month = ctx.months.get(mes) || { gastos: [], entradas: [] };
  const sum = F.summarize(month);
  const v = valuation();
  const prevMonths = [1, 2, 3].map((i) => ctx.months.get(F.addMonths(mes, -i))).filter((m) => m && m.gastos.length);
  const avg = prevMonths.length ? prevMonths.reduce((s, m) => s + F.summarize(m).total, 0) / prevMonths.length : 0;
  const empty = !ctx.hasCarteira && !month.gastos.length && ![...ctx.months.values()].some((m) => m.gastos.length);

  const tiles = h('div', { class: 'fin-tiles' },
    tile('Patrimônio', money(v.total, 'fin-big'), v.items.length ? h('span', {}, 'aplicado ', money(v.custo)) : h('span', { text: 'cadastre a carteira' }), 'pen'),
    tile('Hoje', signed(v.dia), v.items.length ? pct(v.diaPct) : h('span', { text: '—' }), v.dia >= 0 ? 'ok' : 'danger'),
    tile(`Gastos de ${F.monthLabel(mes).split(' ')[0]}`, money(sum.total, 'fin-big'), avg ? h('span', {}, h('span', { class: `fin-pct ${sum.total > avg ? 'is-down' : 'is-up'}`, text: F.fmtPct(((sum.total - avg) / avg) * 100, 0) }), ' vs. média de 3 meses') : h('span', { text: `${sum.count} lançamentos` }), 'marker'),
    tile('Saldo do mês', signed(sum.saldo), h('span', {}, 'entrou ', money(sum.entradas)), sum.saldo >= 0 ? 'ok' : 'danger'));

  const kids = [faixaBanco(), tiles];
  if (empty) kids.push(onboarding());

  // Evolução do patrimônio
  const evo = temAnalise() ? cardEvolucao(v) : cardEvolucaoDaNota(v);

  // Para onde foi o dinheiro (mês atual)
  const where = h('section', { class: 'card fin-card' }, h('h2', { class: 'card-title', text: `Para onde foi o dinheiro em ${F.monthLabel(mes).split(' ')[0]}` }));
  if (sum.cats.length) {
    where.append(h('div', { class: 'fin-donut-row' },
      donut(sum.cats.map((c) => { const i = F.catInfo(c.id); return { valor: c.valor, cor: i.cor, label: i.label }; }), { centro: { top: F.fmtBRL(sum.total), bottom: `${sum.count} gastos` }, fmt: F.fmtBRL }),
      legend(sum.cats.slice(0, 7).map((c) => ({ ...F.catInfo(c.id), valor: c.valor, pct: c.pct })))));
  } else where.append(h('p', { class: 'muted small', text: 'Nenhum gasto lançado neste mês ainda.' }), h('button', { class: 'btn btn-primary', type: 'button', text: 'Lançar gastos', onClick: () => { ctx.view = 'gastos'; render(); } }));

  // Alocação
  const alloc = h('section', { class: 'card fin-card' }, h('h2', { class: 'card-title', text: 'Onde está o patrimônio' }));
  if (v.alloc.length) {
    alloc.append(h('div', { class: 'fin-donut-row' },
      donut(v.alloc.map((a) => { const i = F.classInfo(a.id); return { valor: a.valor, cor: i.cor, label: i.label }; }), { centro: { top: `${v.items.length}`, bottom: v.items.length === 1 ? 'investimento' : 'investimentos' }, fmt: F.fmtBRL }),
      legend(v.alloc.map((a) => ({ ...F.classInfo(a.id), valor: a.valor, pct: a.pct })))));
  } else alloc.append(h('p', { class: 'muted small', text: 'Sem investimentos cadastrados.' }), h('button', { class: 'btn btn-primary', type: 'button', text: 'Cadastrar a carteira', onClick: () => { ctx.view = 'investimentos'; render(); } }));

  // 6 meses
  const six = h('section', { class: 'card fin-card fin-six' }, h('h2', { class: 'card-title', text: 'Últimos 6 meses' }));
  const groups = [];
  for (let i = MONTHS_BACK - 1; i >= 0; i--) {
    const m = F.addMonths(mes, -i);
    const s = F.summarize(ctx.months.get(m) || { gastos: [], entradas: [] });
    groups.push({ label: F.monthShort(m), a: s.total, b: s.entradas, now: i === 0 });
  }
  // 1.28.2: sem nenhum lançamento nos 6 meses o card ficava vazio (só o espaço das barras).
  if (groups.some((g) => g.a || g.b)) six.append(bars(groups, { fmt: F.fmtBRL }), h('div', { class: 'fin-keys small' }, h('span', { class: 'fin-key is-a', text: 'Gastos' }), h('span', { class: 'fin-key is-b', text: 'Entradas' })));
  else six.append(h('p', { class: 'muted small', text: 'Nenhum gasto ou entrada lançado nos últimos 6 meses. Os meses aparecem aqui conforme você lança em Gastos.' }));

  if (temAnalise()) {
    // Sem nenhum gasto lançado, "Últimos 6 meses" só repetiria o aviso do cartão ao lado.
    const provs = analise().provs.length ? [cardProventos(), cardAReceber()] : [];
    kids.push(h('div', { class: 'fin-grid' }, evo, alloc, provs, groups.some((g) => g.a || g.b) ? six : null, where));
    return h('div', { class: 'fin-body' }, kids);
  }
  kids.push(h('div', { class: 'fin-grid' }, evo, six, where, alloc));
  if (v.divs12 > 0 || v.proventos.length) {
    const recebidos12 = v.proventos.filter((p) => p.date >= F.isoDate(new Date(Date.now() - 365 * 86400e3))).reduce((s, p) => s + p.valor, 0);
    kids.push(h('section', { class: 'card fin-card fin-prov' }, h('h2', { class: 'card-title', text: 'Proventos' }),
      h('div', { class: 'fin-tiles is-small' },
        tile('Estimado em 12 meses', money(v.divs12), h('span', {}, money(v.divs12 / 12), ' por mês'), 'ok'),
        tile('Lançados em 12 meses', money(recebidos12), h('span', { text: `${v.proventos.length} lançamento(s)` }), 'pen'))));
  }
  return h('div', { class: 'fin-body' }, kids);
}

// Análise da carteira (1.41.0) ----------------------------------------------------------------------------
// Troca só o cartão (sem redesenhar a aba): período e modo mudam no lugar, com a rolagem parada.
function cartao(monta) {
  let el;
  const troca = () => {
    const grupo = el.contains(document.activeElement) && document.activeElement.closest('.seg'); // o foco do teclado continua no mesmo seletor
    const novo = monta(troca); el.replaceWith(novo); el = novo;
    if (grupo) { const b = novo.querySelector(`.seg[aria-label="${grupo.getAttribute('aria-label')}"] .is-on`); if (b) b.focus({ preventScroll: true }); }
  };
  el = monta(troca);
  return el;
}
const guardar = (chave, v) => { try { localStorage.setItem(chave, v); } catch { /* */ } };
const seg = (rotulo, opcoes, valor, muda) => h('div', { class: 'seg fin-seg', role: 'radiogroup', 'aria-label': rotulo }, opcoes.map(([id, label]) => h('button', { class: `seg-btn${valor === id ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(valor === id), text: label, onClick: () => { if (id !== valor) muda(id); } })));
const segPeriodo = (troca) => seg('Período', C.PERIODOS, ctx.per, (id) => { ctx.per = id; guardar(PER_KEY, id); troca(); });
const chave = (nome, cor, { valor = null, cls = '' } = {}) => { const e = h('span', { class: `fin-chave ${cls}`.trim() }, nome, valor !== null ? h('strong', { text: valor }) : null); e.style.setProperty('--c', cor); return e; };
const milhar = (v) => (Math.abs(v) >= 1000 ? `${F.fmtNum(v / 1000, 0, 1)} mil` : F.fmtNum(v, 0, 0));
const diaBr = (d) => d.split('-').reverse().join('/');
const mesCurto = (m) => F.monthShort(m);

function cardEvolucao(v) {
  return cartao((troca) => {
    const dias = C.recorte(analise().dias, ctx.per, todayIso());
    const card = h('section', { class: 'card fin-card fin-evo' }, h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: 'Evolução do patrimônio' }), segPeriodo(troca)));
    if (dias.length < 2) { card.append(h('p', { class: 'muted small', text: 'Ainda não há dois dias de história neste período.' })); return card; }
    // O último ponto é o valor de agora, com a cotação mais nova.
    const pts = dias.map((x) => ({ d: x.d, v: x.v, ap: x.ap }));
    const fim = pts[pts.length - 1];
    if (fim.d === todayIso()) { fim.v = v.total; fim.ap = v.custo; } else if (new Date().getDay() % 6) pts.push({ d: todayIso(), v: v.total, ap: v.custo });
    const meses = C.porMes(dias);
    const rendeu = meses.reduce((s, m) => s + m.ganho, 0);
    const aportes = dias.slice(1).reduce((s, x) => s + x.entrou - x.saiu, 0);
    card.append(
      h('p', { class: 'fin-sub' }, signed(rendeu), h('span', { class: 'muted' }, `de rendimento desde ${diaBr(dias[0].d)}`, Math.abs(aportes) >= 1 ? [`, com ${aportes > 0 ? 'aportes' : 'resgates'} de `, money(Math.abs(aportes))] : null)),
      linhas({
        dias: pts.map((x) => x.d), fmt: F.fmtBRL, fmtEixo: milhar, dinheiro: true, rotulo: 'Evolução do patrimônio e do valor aplicado',
        series: [{ nome: 'Patrimônio', cor: 'var(--s-cart)', valores: pts.map((x) => x.v), area: true }, { nome: 'Aplicado', cor: 'var(--muted)', valores: pts.map((x) => x.ap), tracejada: true }],
      }),
      h('p', { class: 'fin-chaves' }, chave('Patrimônio', 'var(--s-cart)'), chave('Valor aplicado', 'var(--muted)', { cls: 'is-tracejada' })));
    return card;
  });
}

// Sem o histórico do mercado: só os dias que o AMOR guardou em Patrimonio.md.
function cardEvolucaoDaNota(v) {
  const pts = ctx.patr.map((p) => ({ x: p.date.slice(8, 10) + '/' + p.date.slice(5, 7), y: p.valor, date: p.date }));
  if (v.total > 0 && (!pts.length || pts[pts.length - 1].date !== todayIso())) pts.push({ x: 'hoje', y: v.total, date: todayIso() });
  const evo = h('section', { class: 'card fin-card fin-evo' }, h('h2', { class: 'card-title', text: 'Evolução do patrimônio' }));
  if (pts.length >= 2) {
    const first = pts[0].y; const last = pts[pts.length - 1].y;
    evo.append(h('p', { class: 'fin-sub' }, signed(last - first), ' ', pct(first ? ((last - first) / first) * 100 : 0), h('span', { class: 'muted', text: ` desde ${pts[0].date.split('-').reverse().join('/')}` })), area(pts.slice(-120), { fmt: F.fmtBRL }));
  } else evo.append(h('p', { class: 'muted small', text: 'O AMOR guarda o valor da carteira uma vez por dia (Financeiro/Patrimonio.md). Em poucos dias o gráfico aparece aqui.' }));
  return evo;
}

function cardComparacao() {
  return cartao((troca) => {
    const a = analise(); const hoje = todayIso(); const idx = ctx.market.idx || {};
    const dias = C.recorte(a.dias, ctx.per, hoje);
    const card = h('section', { class: 'card fin-card' }, h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: 'Rentabilidade' }),
      seg('Mostrar', [['total', 'Acumulada'], ['mes', 'Por mês']], ctx.modo, (id) => { ctx.modo = id; guardar(MODO_KEY, id); troca(); }), segPeriodo(troca)));
    const c = C.comparar(dias, ctx.hist, idx);
    if (!c) { card.append(h('p', { class: 'muted small', text: 'Ainda não há dois dias de história neste período.' })); return card; }
    const ult = (l) => { const i = l.findLastIndex((x) => Number.isFinite(x)); return i < 0 ? null : l[i]; };
    const p1 = (x) => F.fmtPct(x, 1);
    const series = [['Carteira', 'var(--s-cart)', c.carteira], ['CDI', 'var(--s-cdi)', c.cdi], ['Ibovespa', 'var(--s-ibov)', c.ibov]].filter(([, , l]) => ult(l) !== null);
    if (ctx.modo === 'mes') {
      const meses = C.porMes(dias).slice(-16);
      card.append(colunas({
        fmt: F.fmtPct, rotulo: 'Rentabilidade da carteira por mês',
        itens: meses.map((m) => ({ rotulo: mesCurto(m.mes).split('/')[0], titulo: F.monthLabel(m.mes), now: m.mes === curMonth(), topo: F.fmtNum(m.pct, 1), partes: [{ nome: 'rentabilidade', v: m.pct, cls: m.pct < 0 ? 'is-c-perda' : 'is-c-ganho' }], extra: [{ nome: 'em reais', valor: F.fmtBRL(m.ganho), dinheiro: true }] })),
      }));
    } else card.append(linhas({ dias: c.d, fmt: p1, fmtEixo: (x) => `${F.fmtNum(x, 0, 1)}%`, rotulo: 'Rentabilidade acumulada da carteira, do CDI e do Ibovespa', series: series.map(([nome, cor, valores]) => ({ nome, cor, valores })) }));
    card.append(h('p', { class: 'fin-chaves' }, ctx.modo === 'mes' ? h('span', { class: 'muted', text: 'No período:' }) : null, series.map(([nome, cor, l]) => chave(nome, cor, { valor: p1(ult(l)), cls: ctx.modo === 'mes' ? 'is-texto' : '' }))));
    const cdi = C.noCdi(a.dias, ctx.hist.cdi);
    const dif = cdi === null ? 0 : cdi - a.dias[a.dias.length - 1].inv;
    card.append(h('p', { class: 'fin-frase' }, c.ipca !== null ? `A inflação do período foi de ${F.fmtNum(c.ipca, 1)}%. ` : null,
      Math.abs(dif) >= 1 ? ['Se cada aporte desde o começo tivesse ido para o CDI, você teria ', h('strong', {}, money(Math.abs(dif))), dif > 0 ? ' a mais hoje, antes do imposto.' : ' a menos hoje, antes do imposto.'] : null));
    return card;
  });
}

function cardResultado(v) {
  const x = C.resultado(v, analise().cart, analise().provs);
  const maior = Math.max(1, ...[x.aberto, x.vendas, x.proventos].map(Math.abs));
  const parte = (nome, nota, valor) => {
    const i = h('i'); i.style.width = `${(Math.abs(valor) / maior) * 100}%`; i.style.background = valor < 0 ? 'var(--danger)' : 'var(--ok)';
    return h('div', { class: 'fin-parte' }, h('dt', {}, nome, h('small', { text: nota })), h('dd', {}, signed(valor)), h('div', { class: 'fin-parte-t', 'aria-hidden': 'true' }, i));
  };
  return h('section', { class: 'card fin-card' }, h('h2', { class: 'card-title', text: 'De onde vem o resultado' }),
    h('dl', { class: 'fin-partes' },
      parte('Valorização', 'o que você ainda tem, contra o que pagou', x.aberto),
      parte('Vendas', 'lucro ou prejuízo já realizado', x.vendas),
      parte('Proventos', 'já recebidos, sem o imposto do JCP e dos cupons', x.proventos),
      h('div', { class: 'fin-parte is-total' }, h('dt', { text: 'Total' }), h('dd', {}, signed(x.total)))),
    x.aReceber >= 0.01 ? h('p', { class: 'fin-frase' }, 'Faltam cair mais ', money(x.aReceber), ' de proventos já anunciados.') : null);
}

const recebidos12 = () => { const de = C.maisDias(todayIso(), -365); return analise().provs.filter((p) => p.estado === 'recebido' && p.pag > de).reduce((s, p) => s + p.valor, 0); };

function cardProventos() {
  const meses = C.proventosPorMes(analise().provs, todayIso(), 12);
  const total = recebidos12();
  return h('section', { class: 'card fin-card' }, h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: 'Proventos por mês' })),
    h('p', { class: 'fin-sub' }, money(total), h('span', { class: 'muted' }, 'em 12 meses, ', money(total / 12), ' por mês')),
    colunas({
      fmt: F.fmtBRL, dinheiro: true, rotulo: 'Proventos por mês',
      itens: meses.map((m) => ({ rotulo: mesCurto(m.mes).split('/')[0], titulo: F.monthLabel(m.mes), now: m.mes === curMonth(), topo: m.recebido + m.aReceber > 0 ? F.fmtNum(m.recebido + m.aReceber, 0, 0) : '', partes: [{ nome: 'recebido', v: m.recebido, cls: 'is-c-ganho' }, { nome: 'a receber', v: m.aReceber, cls: 'is-c-receber' }] })),
    }),
    h('p', { class: 'fin-chaves' }, chave('Recebido', 'var(--ok)', { cls: 'is-bloco' }), chave('A receber', 'color-mix(in srgb, var(--ok) 38%, var(--sheet))', { cls: 'is-bloco' })));
}

// Os próximos pagamentos (os do mesmo ativo e dia somados) e, embaixo, os últimos que caíram.
function cardAReceber() {
  const junta = (l) => { const m = new Map(); for (const p of l) { const k = `${p.ticker}|${p.pag}`; const x = m.get(k) || { ...p, valor: 0 }; x.valor += p.valor; m.set(k, x); } return [...m.values()]; };
  const provs = analise().provs;
  const vem = junta(provs.filter((p) => p.estado === 'a receber'));
  const caiu = junta(provs.filter((p) => p.estado === 'recebido')).slice(-Math.max(3, 8 - vem.length)).reverse();
  const linha = (p) => h('li', { title: p.estimada ? 'Data estimada: a fonte não informa o dia do pagamento' : null }, h('span', { class: 'small muted', text: p.pag ? `${p.estimada ? '~' : ''}${diaBr(p.pag).slice(0, 5)}` : 'sem data' }), h('span', { text: p.ticker }), h('strong', {}, money(p.valor)));
  return h('section', { class: 'card fin-card' },
    vem.length ? [h('h2', { class: 'card-title', text: 'A receber' }), h('ul', { class: 'fin-lista' }, vem.slice(0, 8).map(linha))] : null,
    h('h2', { class: 'card-title', text: 'Últimos recebidos' }), h('ul', { class: 'fin-lista' }, caiu.map(linha)));
}

// Desdobramento que o mercado registrou e a nota não tem: já vale na conta; ele confirma ou recusa, e a resposta vira uma
// linha em "## Operações".
function avisosDesdobramento() {
  return analise().eventos.filter((e) => !e.certo).map((e) => {
    const grava = (fator, msg) => carteiraAppend('Operações', [F.opLine({ date: e.date, tipo: 'desdobramento', ticker: e.ticker, fator })], msg);
    return h('section', { class: 'card fin-card fin-aviso' },
      h('p', {}, h('strong', { text: e.ticker }), `: em ${diaBr(e.date)}, ${F.fmtQtd(e.antes)} viraram ${F.fmtQtd(e.depois)} cotas (${e.fator < 1 ? 'grupamento' : 'desdobramento ou bonificação'}). A conta já usa ${F.fmtQtd(e.depois)}. Confere com o íon?`),
      h('span', { class: 'fin-aviso-b' }, h('button', { class: 'btn btn-primary', type: 'button', text: `Sim, são ${F.fmtQtd(e.depois)}`, onClick: () => grava(e.fator, 'Desdobramento guardado na carteira.') }),
      h('button', { class: 'btn', type: 'button', text: `Não, são ${F.fmtQtd(e.antes)}`, onClick: () => grava(1, `Certo: ${e.ticker} continua com ${F.fmtQtd(e.antes)}.`) })));
  });
}

function tile(label, value, sub, tone) {
  return h('div', { class: `fin-tile is-${tone}` }, h('span', { class: 'fin-tile-label', text: label }), h('span', { class: 'fin-tile-value' }, value), h('span', { class: 'fin-tile-sub small' }, sub));
}

function legend(items) {
  return h('ul', { class: 'fin-legend' }, items.map((i) => h('li', {}, catDot(i), h('span', { class: 'fin-legend-l', text: i.label }), money(i.valor), h('span', { class: 'fin-legend-p small muted', text: `${i.pct.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%` }))));
}

function onboarding() {
  const step = (n, t, d, action) => h('li', { class: 'fin-step' }, h('span', { class: 'fin-step-n num', text: String(n) }), h('div', {}, h('strong', { text: t }), h('p', { class: 'small muted', text: d }), action));
  return h('section', { class: 'card fin-onb' },
    h('h2', { class: 'card-title', text: 'Comece em 2 minutos' }),
    h('ol', { class: 'fin-steps' },
      step(1, 'Feche o mês em um passo', 'No fim do mês, copie a fatura do cartão ou o extrato (do app, do site ou do PDF) e cole na aba Gastos. Também vale soltar o arquivo OFX/CSV ou mandar um print: o AMOR separa e põe a categoria.',
        h('button', { class: 'btn btn-primary', type: 'button', text: 'Fechar o mês', onClick: () => { ctx.view = 'gastos'; ctx.importing = { step: 'paste' }; render(); } })),
      step(2, 'Cadastre a carteira uma vez', 'Cole a posição da B3 (Área do Investidor), mande um print do íon para o Claude ou lance as compras. Renda fixa e Tesouro também.',
        h('button', { class: 'btn', type: 'button', text: 'Cadastrar a carteira', onClick: () => { ctx.view = 'investimentos'; render(); } })),
      step(3, 'Pronto', 'As cotações se atualizam sozinhas com o AMOR aberto (de 15 em 15 min no pregão) e o patrimônio do dia fica guardado no cofre.', null)));
}

// Gastos ----------------------------------------------------------------------------------------------
// Os cartões conhecidos: os do banco, os da nota Cartoes.md e os que aparecem nas compras.
function cartoesConhecidos() {
  const m = new Map();
  const poe = (id, x) => { if (id) m.set(id, { ...(m.get(id) || { id, nome: '' }), ...x }); };
  for (const c of (ctx.banco && ctx.banco.contas) || []) if (c.tipo === 'cartao') poe(c.final || c.banco, { nome: c.banco, ...F.cicloPadrao(c.vence ? Number(c.vence.slice(8, 10)) : 10) });
  for (const x of ctx.months.values()) for (const g of x.gastos) if (g.cartao && !m.has(g.cartao)) poe(g.cartao, F.cicloPadrao());
  for (const [id, c] of Object.entries(ctx.cartoes || {})) poe(id, c);
  const usos = (id) => [...ctx.months.values()].reduce((n, x) => n + x.gastos.filter((g) => g.cartao === id).length, 0);
  return [...m.values()].map((c) => ({ ...c, usos: usos(c.id) })).sort((x, y) => y.usos - x.usos);
}
const cartaoAtual = (lista) => lista.find((c) => c.id === ctx.cartao) || lista[0] || null;
const faturaAberta = (c) => F.faturaDe({ date: todayIso() }, c);

function trocaModo(modo) {
  const c = cartaoAtual(cartoesConhecidos());
  ctx.modoGastos = modo; ctx.filterCat = null;
  try { localStorage.setItem(GASTOS_KEY, modo); } catch { /* */ }
  ctx.mes = modo === 'fatura' && c ? faturaAberta(c) : curMonth();
  loadAll();
}

function viewGastos() {
  if (ctx.importing) return viewImport();
  const cartoes = cartoesConhecidos();
  const cartao = ctx.modoGastos === 'fatura' ? cartaoAtual(cartoes) : null;
  const modos = cartoes.length ? h('div', { class: 'seg fin-modos', role: 'group', 'aria-label': 'O que mostrar' }, [['mes', 'No mês'], ['fatura', 'Fatura do cartão']].map(([id, label]) => h('button', {
    class: `seg-btn${(cartao ? 'fatura' : 'mes') === id ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String((cartao ? 'fatura' : 'mes') === id), text: label, onClick: () => trocaModo(id),
  }))) : null;
  return cartao ? viewFatura(cartao, cartoes, modos) : viewMes(modos);
}

const navMes = (titulo, atual, volta, ...resto) => h('div', { class: 'fin-month' },
  h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Anterior', text: '‹', onClick: () => goMonth(-1) }),
  h('h2', { class: 'fin-month-t display', text: titulo }),
  h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Próximo', text: '›', onClick: () => goMonth(1) }),
  ctx.mes !== atual ? h('button', { class: 'btn btn-ghost', type: 'button', text: volta, onClick: () => { ctx.mes = atual; loadAll(); } }) : null,
  h('span', { class: 'fin-grow' }), ...resto);

// No mês: tudo o que foi gasto nele, no cartão ou na conta, pela data da compra.
function viewMes(modos) {
  const mes = ctx.mes;
  const month = ctx.months.get(mes) || { gastos: [], entradas: [] };
  const sum = F.summarize(month);
  const fixosPend = ctx.fixos.filter((f) => !month[f.tipo === 'entrada' ? 'entradas' : 'gastos'].some((g) => F.norm(g.desc) === F.norm(f.desc) && Math.abs(g.valor - f.valor) < 0.01));
  const nav = navMes(F.monthLabel(mes), curMonth(), 'Este mês',
    ctx.fixos.length ? h('button', {
      class: 'btn', type: 'button', disabled: fixosPend.length ? null : true, title: fixosPend.length ? fixosPend.map((f) => `${f.desc}: ${F.fmtBRL(f.valor)}`).join('\n') : 'Os fixos já estão neste mês',
      text: fixosPend.length ? `Lançar fixos (${fixosPend.length})` : 'Fixos lançados ✓',
      onClick: () => addRows(fixosPend.map((f) => ({ ...f, date: `${mes}-${String(Math.min(f.dia, F.daysInMonth(mes))).padStart(2, '0')}` })), `${fixosPend.length} fixo(s) lançado(s).`),
    }) : null,
    h('button', { class: `btn${ctx.banco && ctx.banco.configurado ? '' : ' btn-primary'}`, type: 'button', text: 'Importar extrato', title: 'Colar a fatura ou o extrato, soltar o arquivo ou mandar um print', onClick: () => { ctx.importing = { step: 'paste' }; render(); } }));

  // Lançamento rápido com prévia ao vivo da categoria
  const preview = h('span', { class: 'fin-quick-preview small' });
  const quick = h('input', { class: 'input fin-quick-input', type: 'text', placeholder: 'Lançar: 45,90 mercado · ontem uber 23 · 12/12 farmácia 30 · +1800 bolsa', 'aria-label': 'Lançamento rápido' });
  const showPreview = () => {
    const r = F.parseQuick(quick.value, mes === curMonth() ? todayIso() : `${mes}-${String(Math.min(new Date().getDate(), F.daysInMonth(mes))).padStart(2, '0')}`, ctx.regras);
    preview.replaceChildren();
    if (!r) { preview.classList.remove('is-on'); return; }
    const c = F.catInfo(r.cat);
    preview.classList.add('is-on');
    preview.append(catDot(c), `${c.label} · ${r.tipo === 'entrada' ? 'entrada' : 'gasto'} de ${F.fmtBRL(r.valor)} em ${r.date.split('-').reverse().slice(0, 2).join('/')}`, h('kbd', { text: 'Enter' }));
  };
  quick.addEventListener('input', showPreview);
  quick.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const r = F.parseQuick(quick.value, mes === curMonth() ? todayIso() : `${mes}-${String(Math.min(new Date().getDate(), F.daysInMonth(mes))).padStart(2, '0')}`, ctx.regras);
    if (!r) { ctx.api.ui.toast('Escreva o valor e o que foi. Ex.: 45,90 mercado', { type: 'error' }); return; }
    r.desc = r.desc.charAt(0).toUpperCase() + r.desc.slice(1);
    if (await addRows([r], `${r.desc}: ${F.fmtBRL(r.valor)} em ${F.catInfo(r.cat).label}.`)) { ctx.focusQuick = true; }
  });
  if (ctx.focusQuick) { ctx.focusQuick = false; requestAnimationFrame(() => quick.focus()); }

  const noCartao = month.gastos.filter((g) => g.cartao).reduce((s, g) => s + g.valor, 0);
  const tiles = h('div', { class: 'fin-tiles' },
    tile('Gastos', money(sum.total, 'fin-big'), noCartao ? h('span', {}, 'cartão ', money(noCartao), ' · conta ', money(sum.total - noCartao)) : h('span', { text: `${sum.count} lançamento(s)` }), 'marker'),
    tile('Entradas', money(sum.entradas, 'fin-big'), h('span', { text: `${month.entradas.length} lançamento(s)` }), 'ok'),
    tile('Saldo', signed(sum.saldo), h('span', { text: sum.saldo >= 0 ? 'sobrou' : 'faltou' }), sum.saldo >= 0 ? 'ok' : 'danger'),
    tile('Por dia', money(sum.total / (mes === curMonth() ? new Date().getDate() : F.daysInMonth(mes))), h('span', { text: 'média' }), 'pen'));
  return h('div', { class: 'fin-body' }, faixaBanco(), modos, nav, h('div', { class: 'fin-quick' }, quick, preview), tiles,
    painelGastos([...month.gastos, ...month.entradas], { origem: true, nota: month.text ? F.monthPath(mes) : null, limites: true, vazio: 'Use o campo acima ou espere os lançamentos do banco.' }));
}

// Fatura do cartão: as compras de um fechamento ao outro, com o nome do mês em que ela vence.
function viewFatura(cartao, cartoes, modos) {
  const mes = ctx.mes;
  const p = F.periodoDaFatura(mes, cartao);
  const todas = [...ctx.months.values()].flatMap((m) => m.gastos).filter((g) => g.cartao === cartao.id);
  const da = (m) => todas.filter((g) => F.faturaDe(g, cartao) === m);
  const soma = (l) => l.reduce((s, g) => s + g.valor, 0);
  const itens = da(mes); const total = soma(itens); const antes = soma(da(F.addMonths(mes, -1)));
  const parcelas = itens.filter((g) => /\s\d{1,2}\/\d{1,2}$/.test(g.desc));
  const aberta = mes === faturaAberta(cartao);
  const doBanco = ((ctx.banco && ctx.banco.faturas) || []).find((f) => f.mes === mes && f.final === cartao.id && f.total > 0);
  const dif = doBanco ? doBanco.total - total : 0;
  const curto = (d) => diaBr(d).slice(0, 5);
  const nav = navMes(`Fatura de ${F.monthLabel(mes).split(' ')[0]}`, faturaAberta(cartao), 'Fatura aberta',
    cartoes.length > 1 ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Cartão' }, cartoes.map((c) => h('button', { class: `seg-btn${c.id === cartao.id ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(c.id === cartao.id), text: `${c.nome} ${c.id === c.nome ? '' : `final ${c.id}`}`.trim(), onClick: () => {
      ctx.cartao = c.id; ctx.filterCat = null; try { localStorage.setItem(CARTAO_KEY, c.id); } catch { /* */ } render();
    } }))) : h('span', { class: 'small muted', text: `${cartao.nome} final ${cartao.id}`.trim() }));
  const tiles = h('div', { class: 'fin-tiles' },
    tile(aberta ? 'Fatura até agora' : mes > faturaAberta(cartao) ? 'Próxima fatura' : 'Fatura fechada', money(total, 'fin-big'), h('span', { text: `${itens.length} ${itens.length === 1 ? 'compra' : 'compras'}` }), 'marker'),
    tile('Vence', h('span', { text: curto(p.vence) }), h('span', { text: `compras de ${curto(p.de)} a ${curto(p.ate)}` }), 'pen'),
    tile('Parcelas', money(soma(parcelas)), h('span', { text: `${parcelas.length} nesta fatura` }), 'pen'),
    doBanco ? tile('No banco', money(doBanco.total), Math.abs(dif) < 0.01 ? h('span', { text: 'bate com as compras' }) : h('span', {}, 'diferença de ', money(Math.abs(dif))), Math.abs(dif) < 0.01 ? 'ok' : 'marker')
      : tile('Fatura anterior', money(antes), antes ? h('span', {}, h('span', { class: `fin-pct ${total > antes ? 'is-down' : 'is-up'}`, text: F.fmtPct(((total - antes) / antes) * 100, 0) }), aberta ? ' até agora' : ' nesta') : h('span', { text: 'sem compras' }), 'ok'));

  const dia = (v) => h('input', { class: 'input', type: 'number', min: '1', max: '31', value: String(v) });
  const fecha = dia(cartao.fecha); const vence = dia(cartao.vence);
  const ajuste = h('details', { class: 'card fin-card fin-ops' }, h('summary', { class: 'card-title', text: `Fecha dia ${cartao.fecha} e vence dia ${cartao.vence}. Ajustar` }),
    h('div', { class: 'fin-import-bar' }, field('Último dia que entra na fatura', fecha), field('Dia do vencimento', vence), h('span', { class: 'fin-grow' }),
      h('button', { class: 'btn btn-primary', type: 'button', text: 'Salvar', onClick: () => {
        const v = [Number(fecha.value), Number(vence.value)];
        if (!v.every((x) => Number.isInteger(x) && x >= 1 && x <= 31)) { ctx.api.ui.toast('Use dias de 1 a 31.', { type: 'error' }); return; }
        run(() => ctx.api.vault.patch(F.FILES.cartoes, (text) => F.cartoesNote({ ...F.parseCartoes(text), [cartao.id]: { fecha: v[0], vence: v[1] } }), { createIfMissing: '' }), 'Cartão ajustado.');
      } })),
    h('p', { class: 'small muted', text: 'O banco não informa o dia do fechamento. Nas faturas que ele já fechou, vale a lista dele; na aberta, este dia.' }));
  return h('div', { class: 'fin-body' }, faixaBanco(), modos, nav, tiles, painelGastos(itens, { vazio: 'Nenhuma compra deste cartão nesta fatura.' }), ajuste);
}

// Filtros, categorias e lista. A busca e os filtros redesenham só esta parte (o cursor fica no campo).
const semCategoria = (t) => t.tipo === 'gasto' && t.cat === 'outros';
function filtraLanc(lista, { origem, busca, revisar }) {
  const termos = F.norm(busca).split(/\s+/).filter(Boolean);
  return lista.filter((t) => {
    if (origem === 'cartao' && !t.cartao) return false;
    if (origem === 'conta' && t.cartao) return false;
    if ((origem === 'entrada') !== (t.tipo === 'entrada')) return false; // salário e proventos só em Entradas
    if (revisar && !semCategoria(t)) return false;
    const texto = `${F.norm(t.desc)} ${F.norm(F.catInfo(t.cat).label)} ${F.fmtNum(t.valor)}`;
    return termos.every((x) => { const v = /^([<>])(.+)$/.exec(x); const n = v ? F.parseMoney(v[2]) : null; return n !== null ? (v[1] === '>' ? t.valor > n : t.valor < n) : texto.includes(x); });
  });
}

function painelGastos(itens, { origem = false, nota = null, limites = false, vazio }) {
  const f = ctx.filtro;
  if (!origem) f.origem = 'tudo';
  const box = h('div', { class: 'fin-grid is-gastos' });
  const barra = h('div', { class: 'fin-filtros' });
  const busca = h('input', { class: 'input fin-busca', type: 'search', placeholder: 'Buscar loja, categoria ou valor (>100)', 'aria-label': 'Buscar nos lançamentos', value: f.busca });
  busca.addEventListener('input', () => { f.busca = busca.value; lista(); });
  busca.addEventListener('focus', () => { ctx.naBusca = true; });
  busca.addEventListener('blur', () => { if (busca.isConnected) ctx.naBusca = false; });
  if (ctx.naBusca) requestAnimationFrame(() => { if (busca.isConnected) { busca.focus(); busca.setSelectionRange(busca.value.length, busca.value.length); } });
  function filtros() {
    const soltos = itens.filter(semCategoria);
    barra.replaceChildren(...[
      origem ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Origem' }, [['tudo', 'Todos os gastos'], ['cartao', 'Cartão'], ['conta', 'Conta e Pix'], ['entrada', 'Entradas']].map(([id, label]) => h('button', { class: `seg-btn${f.origem === id ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(f.origem === id), text: label, onClick: () => { f.origem = id; filtros(); lista(); } }))) : null,
      busca,
      soltos.length || f.revisar ? h('button', { class: `btn${f.revisar ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(f.revisar), text: `Sem categoria (${soltos.length})`, onClick: () => { f.revisar = !f.revisar; filtros(); lista(); } }) : null,
      f.revisar && soltos.length && ctx.api.finance.banco ? h('button', { class: 'btn', type: 'button', text: 'Categorizar com o Claude', title: 'Manda só os nomes (sem valores) ao Claude (haiku)', onClick: (e) => categorizaSalvos(soltos, e.currentTarget) }) : null].filter(Boolean));
  }
  function lista() {
    const base = filtraLanc(itens, f);
    const inteiro = limites && f.origem === 'tudo' && !f.busca && !f.revisar;
    if (!inteiro) ctx.editBudget = false;
    box.classList.toggle('is-uma', f.origem === 'entrada');
    box.replaceChildren(...[f.origem === 'entrada' ? null : cardCategorias(base, inteiro), cardLista(base.filter((t) => !ctx.filterCat || t.cat === ctx.filterCat), { nota, vazio: itens.length ? 'Nada com esse filtro.' : vazio, origem })].filter(Boolean));
  }
  filtros(); lista();
  return [barra, box];
}

async function categorizaSalvos(soltos, btn) {
  const nomes = [...new Set(soltos.map((t) => t.desc))];
  btn.disabled = true; btn.textContent = 'Perguntando ao Claude…';
  const res = await run(() => ctx.api.finance.categorize(nomes, F.CATEGORIAS.map((c) => ({ id: c.id, label: c.label }))));
  if (!ctx) return;
  const cat = new Map((Array.isArray(res) ? res : []).filter((x) => nomes[x.i] && x.c !== 'outros').map((x) => [nomes[x.i], x.c]));
  const trocas = soltos.filter((t) => cat.has(t.desc)).map((t) => [t, cat.get(t.desc)]);
  if (trocas.length) await mudaCategorias(trocas, `O Claude categorizou ${trocas.length} de ${soltos.length}. Confira e troque o que não servir.`);
  else if (res) ctx.api.ui.toast('O Claude não reconheceu esses nomes.', { type: 'error' });
  if (ctx && !trocas.length) render();
}

// Categorias, com o limite do mês quando a lista é o mês inteiro.
function cardCategorias(base, comLimite) {
  const sum = F.summarize({ gastos: base.filter((t) => t.tipo !== 'entrada'), entradas: [] });
  const orc = comLimite ? ctx.orc : {};
  const editando = comLimite && ctx.editBudget;
  const cats = h('section', { class: 'card fin-card fin-cats' },
    h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: 'Por categoria' }),
      !comLimite ? null : h('button', { class: 'btn btn-ghost', type: 'button', text: ctx.editBudget ? 'Pronto' : 'Limites', onClick: () => { if (ctx.editBudget) saveBudget(); ctx.editBudget = !ctx.editBudget; render(); } })));
  const shownCats = editando ? F.CATEGORIAS.map((c) => ({ id: c.id, valor: (sum.cats.find((x) => x.id === c.id) || { valor: 0 }).valor })) : sum.cats.concat(Object.keys(orc).filter((id) => !sum.cats.some((c) => c.id === id)).map((id) => ({ id, valor: 0 })));
  const maxV = Math.max(1, ...shownCats.map((c) => Math.max(c.valor, orc[c.id] || 0)));
  ctx.budgetInputs = new Map();
  cats.append(h('ul', { class: `fin-catlist${editando || Object.keys(orc).length ? ' is-limites' : ''}` }, shownCats.map((c, i) => {
    const info = F.catInfo(c.id);
    const lim = orc[c.id] || 0;
    const ratio = lim ? c.valor / lim : 0;
    const bar = h('span', { class: `fin-catbar-fill${lim && ratio > 1 ? ' is-over' : lim && ratio > 0.85 ? ' is-warn' : ''}` });
    bar.style.width = `${(c.valor / maxV) * 100}%`;
    bar.style.background = info.cor;
    bar.style.setProperty('--i', String(i));
    const limMark = lim ? h('span', { class: 'fin-catbar-lim', title: `Limite: ${F.fmtBRL(lim)}` }) : null;
    if (limMark) limMark.style.left = `${(lim / maxV) * 100}%`;
    let right;
    if (editando) {
      const inp = h('input', { class: 'input fin-budget-input', type: 'text', inputmode: 'decimal', placeholder: 'sem limite', value: lim ? F.fmtNum(lim) : '' });
      ctx.budgetInputs.set(c.id, inp);
      right = inp;
    } else right = h('span', { class: 'fin-cat-v' }, money(c.valor), lim ? h('span', { class: `small ${ratio > 1 ? 'is-down' : 'muted'}`, text: ` de ${F.fmtBRL(lim)}` }) : null);
    return h('li', { class: `fin-cat${ctx.filterCat === c.id ? ' is-on' : ''}`, onClick: (e) => { if (editando || e.target.closest('input')) return; ctx.filterCat = ctx.filterCat === c.id ? null : c.id; render(); } },
      h('span', { class: 'fin-cat-l' }, h('span', { class: 'fin-cat-ico', text: info.icone }), info.label),
      h('span', { class: 'fin-catbar' }, bar, limMark), right);
  })));
  if (!shownCats.length) cats.append(h('p', { class: 'muted small', text: 'Nenhum gasto aqui.' }));
  return cats;
}

// Lista por dia, com a soma do dia.
function cardLista(itens, { nota, vazio, origem }) {
  const total = itens.reduce((s, t) => s + t.valor, 0);
  const list = h('section', { class: 'card fin-card fin-list' },
    h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: ctx.filterCat ? `Lançamentos · ${F.catInfo(ctx.filterCat).label}` : 'Lançamentos' }),
      itens.length ? h('span', { class: 'small muted' }, `${itens.length} · `, money(total)) : null, h('span', { class: 'fin-grow' }),
      ctx.filterCat ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Ver todos', onClick: () => { ctx.filterCat = null; render(); } }) : null,
      nota ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Obsidian', onClick: () => ctx.api.vault.openInObsidian(nota).catch(() => {}) }) : null));
  if (!itens.length) list.append(h('div', { class: 'empty' }, h('strong', { text: 'Nada aqui' }), h('span', { text: vazio })));
  const dias = new Map();
  for (const t of [...itens].sort((a, b) => b.date.localeCompare(a.date) || b.valor - a.valor)) { if (!dias.has(t.date)) dias.set(t.date, []); dias.get(t.date).push(t); }
  for (const [day, l] of dias) {
    const label = new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const soma = l.reduce((s, t) => s + t.valor, 0);
    list.append(h('h3', { class: 'fin-day small' }, label.charAt(0).toUpperCase() + label.slice(1), l.length > 1 ? h('span', { class: 'fin-day-v' }, money(soma)) : null), h('ul', { class: 'fin-rows' }, l.map((t) => lancRow(t, origem))));
  }
  return list;
}

function catSelect(value, tipo, onChange) {
  const opts = tipo === 'entrada' ? F.ENTRADAS : F.CATEGORIAS;
  const sel = h('select', { class: 'fin-catsel', 'aria-label': 'Categoria' }, opts.map((c) => h('option', { value: c.id, selected: c.id === value ? true : null, text: `${c.icone} ${c.label}` })));
  sel.style.setProperty('--c', F.catInfo(value).cor);
  sel.addEventListener('change', () => { sel.style.setProperty('--c', F.catInfo(sel.value).cor); onChange(sel.value); });
  return sel;
}

function lancRow(t, origem = false) {
  const info = F.catInfo(t.cat);
  const el = h('li', { class: `fin-row is-${t.tipo}`, 'data-key': `${t.date}|${t.desc}|${t.valor}` },
    h('span', { class: 'fin-row-ico', text: info.icone }),
    h('span', { class: 'fin-row-desc', title: t.desc }, t.desc, origem && t.cartao ? h('span', { class: 'small muted', text: ' · cartão' }) : null),
    catSelect(t.cat, t.tipo, (cat) => changeLanc(t, { cat })),
    h('span', { class: 'fin-row-v' }, t.tipo === 'entrada' ? signed(t.valor) : money(t.valor)),
    h('button', { class: 'icon-btn fin-row-rm', type: 'button', title: 'Apagar', 'aria-label': `Apagar ${t.desc}`, text: '×', onClick: () => removeLanc(t) }));
  el.style.setProperty('--c', info.cor);
  return el;
}

function goMonth(n) { ctx.mes = F.addMonths(ctx.mes, n); ctx.filterCat = null; loadAll(); }

async function saveBudget() {
  const next = { ...ctx.orc };
  for (const [id, inp] of ctx.budgetInputs || []) { const v = F.parseMoney(inp.value); if (v && v > 0) next[id] = v; else delete next[id]; }
  await run(() => ctx.api.vault.patch(F.FILES.orcamento, () => F.orcamentoNote(next), { createIfMissing: '' }), 'Limites salvos.');
}

// Fechar o mês (importação) ----------------------------------------------------------------------------
function viewImport() {
  const imp = ctx.importing;
  if (imp.step === 'review') return viewReview();
  const area = h('textarea', { class: 'input fin-paste', rows: '9', placeholder: 'Cole aqui (Ctrl+V) o texto da fatura ou do extrato: do app, do site do banco, do PDF ou de uma planilha.\n\nExemplo:\n03/12 UBER *TRIP 23,90\n04/12 IFOOD *IFOOD 52,30\n\nTambém dá para soltar aqui o arquivo OFX/CSV ou colar um print (imagem).' });
  area.value = imp.text || '';
  const zone = h('div', { class: 'fin-drop' }, area);
  const go = (text, name) => {
    const year = Number(ctx.mes.slice(0, 4));
    const existing = [...ctx.months.values()].flatMap((m) => [...m.gastos, ...m.entradas]);
    const res = F.importRows(text, { year, regras: ctx.regras, existing, fatura: imp.fatura ?? null });
    if (!res.rows.length) { ctx.api.ui.toast('Não achei lançamentos nesse texto. Confira se tem data e valor em cada linha.', { type: 'error' }); return; }
    ctx.importing = { step: 'review', text, name, ...res };
    render();
  };
  const onImages = async (files) => {
    try {
      const images = await Promise.all(files.slice(0, 5).map(toImage));
      ctx.importing = null;
      if (await askClaudeWithImages('gastos', images)) ctx.api.ui.toast('Mandei o print ao Claude. Ele lança no mês e te mostra o total.', { type: 'ok' });
    } catch (err) { ctx.api.ui.toast(err.message, { type: 'error' }); }
  };
  area.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData && e.clipboardData.files ? e.clipboardData.files : [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); onImages(files); }
  });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', async (e) => {
    e.preventDefault(); zone.classList.remove('is-over');
    const files = [...e.dataTransfer.files];
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (imgs.length) { onImages(imgs); return; }
    const f = files[0];
    if (!f) return;
    const buf = await f.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
    go(text, f.name);
  });
  const faturaSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Tipo' }, [[null, 'Descobrir sozinho'], [true, 'Fatura do cartão'], [false, 'Extrato da conta']].map(([v, label]) => h('button', {
    class: `seg-btn${(imp.fatura ?? null) === v ? ' is-on' : ''}`, type: 'button', text: label, onClick: () => { ctx.importing = { ...imp, text: area.value, fatura: v }; render(); },
  })));
  setTimeout(() => area.focus(), 50);
  return h('div', { class: 'fin-body' },
    h('section', { class: 'card fin-card fin-import' },
      h('div', { class: 'fin-card-head' }, h('h2', { class: 'display fin-import-t', text: 'Fechar o mês' }), h('button', { class: 'btn btn-ghost', type: 'button', text: 'Cancelar', onClick: () => { ctx.importing = null; render(); } })),
      h('p', { class: 'muted', text: 'Do jeito que for mais fácil: copie a fatura ou o extrato e cole, solte o arquivo exportado do banco (OFX ou CSV), ou cole um print. O AMOR separa cada lançamento, pula pagamento de fatura e saldo, marca o que já foi lançado e sugere a categoria.' }),
      zone,
      h('div', { class: 'fin-import-bar' }, faturaSeg, h('span', { class: 'fin-grow' }),
        h('button', { class: 'btn', type: 'button', text: 'Escolher arquivo…', onClick: async () => { const f = await run(() => ctx.api.finance.pickFile()); if (f && f.text) go(f.text, f.name); } }),
        h('button', { class: 'btn btn-primary', type: 'button', text: 'Separar lançamentos', onClick: () => { if (area.value.trim()) go(area.value); else ctx.api.ui.toast('Cole o texto da fatura ou do extrato primeiro.', { type: 'error' }); } })),
      h('details', { class: 'fin-help small' }, h('summary', { text: 'Onde pego a fatura ou o extrato?' }),
        h('ul', {},
          h('li', { text: 'App Itaú, cartão: Fatura > selecione os lançamentos e copie, ou abra o PDF da fatura, Ctrl+A e Ctrl+C.' }),
          h('li', { text: 'Site do Itaú, conta: Conta corrente > Extrato > Exportar > OFX (Money) ou "salvar em Excel" (CSV).' }),
          h('li', { text: 'Nubank, Inter e outros: o CSV/OFX exportado pelo app ou mandado por e-mail.' }),
          h('li', { text: 'Só tem o print? Cole a imagem aqui: o Claude lê e lança direto no mês.' })))));
}

function viewReview() {
  const imp = ctx.importing;
  const rows = imp.rows;
  const unsure = rows.filter((r) => r.on && !r.sure && r.tipo === 'gasto').length;
  const tot = (tipo) => rows.filter((r) => r.on && r.tipo === tipo).reduce((s, r) => s + r.valor, 0);
  const count = (tipo) => rows.filter((r) => r.on && r.tipo === tipo).length;
  const summary = h('div', { class: 'fin-review-sum' },
    h('span', {}, h('strong', { text: String(count('gasto')) }), ' gastos · ', money(tot('gasto'))),
    h('span', {}, h('strong', { text: String(count('entrada')) }), ' entradas · ', money(tot('entrada'))),
    rows.some((r) => r.dup) ? h('span', { class: 'muted', text: `${rows.filter((r) => r.dup).length} já lançado(s)` }) : null,
    rows.some((r) => r.skip) ? h('span', { class: 'muted', text: `${rows.filter((r) => r.skip).length} ignorado(s)` }) : null);
  const table = h('ul', { class: 'fin-review' }, rows.map((r, i) => {
    const cb = h('input', { type: 'checkbox', checked: r.on ? true : null, 'aria-label': 'Lançar' });
    cb.addEventListener('change', () => { r.on = cb.checked; render(); });
    const tipoBtn = h('button', { class: `fin-tipo is-${r.tipo}`, type: 'button', title: 'Trocar entre gasto e entrada', text: r.tipo === 'entrada' ? '+ entrada' : '− gasto', onClick: () => { r.tipo = r.tipo === 'entrada' ? 'gasto' : 'entrada'; r.cat = F.guessCat(r.desc, ctx.regras, r.tipo).cat; render(); } });
    const li = h('li', { class: `fin-rv${r.on ? '' : ' is-off'}${r.sure ? '' : ' is-unsure'}`, style: `--i:${Math.min(i, 20)}` },
      cb,
      h('span', { class: 'fin-rv-date mono small', text: r.date.split('-').reverse().slice(0, 2).join('/') }),
      h('span', { class: 'fin-rv-desc', title: r.origem ? `${r.desc} · ${r.origem}` : r.desc }, r.desc, r.origem ? h('span', { class: 'small muted', text: ` · ${r.origem}` }) : null),
      h('span', { class: 'fin-rv-flag' }, r.dup ? h('span', { class: 'chip fin-flag', text: 'já lançado' }) : r.skip ? h('span', { class: 'chip fin-flag', text: 'ignorado' }) : (!r.sure && r.tipo === 'gasto' ? h('span', { class: 'chip fin-flag is-q', title: 'Categoria no chute', text: '?' }) : null)),
      tipoBtn,
      catSelect(r.cat, r.tipo, (cat) => { r.cat = cat; r.sure = true; r.changed = true; }),
      h('span', { class: 'fin-rv-v' }, money(r.valor)));
    return li;
  }));
  const save = async () => {
    const list = rows.filter((r) => r.on).map((r) => ({ date: r.date, valor: r.valor, desc: r.desc, cat: r.cat, tipo: r.tipo, ...(r.cartao && r.tipo === 'gasto' ? { cartao: r.cartao, fatura: r.fatura } : {}) }));
    if (!list.length) { ctx.api.ui.toast('Marque pelo menos um lançamento.', { type: 'error' }); return; }
    const changed = rows.filter((r) => r.on && r.changed);
    if (await addRows(list, `${list.length} lançamento(s) salvos.`)) {
      await learn(changed);
      if (imp.kind === 'banco') await acaoBanco(() => ctx.api.finance.banco.tratar(rows.map((r) => r.id))); // o que ficou desmarcado também foi conferido
      if (!ctx) return;
      ctx.importing = null; ctx.modoGastos = 'mes';
      ctx.mes = F.monthOf(list[imp.kind === 'banco' ? 0 : list.length - 1].date);
      loadAll();
    }
  };
  const askAI = async (btn) => {
    const targets = rows.filter((r) => r.on && !r.sure && r.tipo === 'gasto');
    if (!targets.length) return;
    btn.disabled = true; btn.textContent = 'Perguntando ao Claude…';
    const res = await run(() => ctx.api.finance.categorize(targets.map((r) => r.desc), F.CATEGORIAS.map((c) => ({ id: c.id, label: c.label }))));
    if (Array.isArray(res)) {
      for (const { i, c } of res) if (targets[i]) { targets[i].cat = c; targets[i].sure = true; targets[i].changed = true; }
      ctx.api.ui.toast(`O Claude categorizou ${res.length} de ${targets.length}. As escolhas viram regras quando você salvar.`, { type: 'ok' });
    }
    if (ctx && ctx.importing === imp) render();
  };
  const aiBtn = unsure ? h('button', { class: 'btn', type: 'button', text: `Categorizar ${unsure} com o Claude`, title: 'Manda só as descrições (sem valores) ao Claude (haiku)' }) : null;
  if (aiBtn) aiBtn.addEventListener('click', () => askAI(aiBtn));
  return h('div', { class: 'fin-body' },
    h('section', { class: 'card fin-card fin-import' },
      h('div', { class: 'fin-card-head' },
        h('h2', { class: 'display fin-import-t', text: 'Confira e salve' }),
        h('span', { class: 'small muted', text: imp.kind === 'banco' ? 'direto do banco · o que ficar desmarcado não volta' : `${imp.name ? `${imp.name} · ` : ''}${imp.kind === 'ofx' ? 'OFX' : imp.kind === 'planilha' ? 'planilha' : 'texto'} · ${imp.fatura ? 'fatura de cartão' : 'extrato da conta'}` }),
        h('span', { class: 'fin-grow' }),
        h('button', { class: 'btn btn-ghost', type: 'button', text: 'Voltar', onClick: () => { ctx.importing = imp.kind === 'banco' ? null : { step: 'paste', text: imp.text, fatura: imp.fatura }; render(); } })),
      summary, table,
      h('div', { class: 'fin-import-bar' },
        h('span', { class: 'small muted', text: 'Troque a categoria no próprio lançamento: o AMOR aprende e acerta da próxima vez.' }),
        h('span', { class: 'fin-grow' }), aiBtn,
        h('button', { class: 'btn btn-primary', type: 'button', text: `Salvar ${count('gasto') + count('entrada')} lançamento(s)`, onClick: save }))));
}

// Investimentos -------------------------------------------------------------------------------------------
function viewInvest() {
  const v = valuation();
  const kids = [];
  const tem = temAnalise();
  const res = tem ? C.resultado(v, analise().cart, analise().provs) : { total: v.resultado, pct: v.custo ? (v.resultado / v.custo) * 100 : 0 };
  const divs = tem ? recebidos12() : v.divs12;
  kids.push(h('div', { class: 'fin-tiles' },
    tile('Carteira', money(v.total, 'fin-big'), h('span', {}, 'aplicado ', money(v.custo)), 'pen'),
    tile('Resultado', signed(res.total), h('span', {}, pct(res.pct), tem ? ' com proventos e vendas' : null), res.total >= 0 ? 'ok' : 'danger'),
    tile('Hoje', signed(v.dia), pct(v.diaPct), v.dia >= 0 ? 'ok' : 'danger'),
    tile('Proventos (12 meses)', money(divs), h('span', {}, money(divs / 12), ' por mês'), 'marker')));
  kids.push(...avisosDesdobramento());
  kids.push(cardConferencia());
  if (tem) kids.push(h('div', { class: 'fin-grid' }, cardComparacao(), cardResultado(v)));

  if (v.alloc.length) {
    kids.push(h('section', { class: 'card fin-card' }, h('h2', { class: 'card-title', text: 'Alocação' }),
      stack(v.alloc.map((a) => { const i = F.classInfo(a.id); return { valor: a.valor, cor: i.cor, label: i.label }; }), { fmt: F.fmtBRL }),
      h('div', { class: 'fin-alloc-keys' }, v.alloc.map((a) => { const i = F.classInfo(a.id); return h('span', { class: 'fin-alloc-key' }, catDot(i), i.label, h('strong', { text: ` ${a.pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` })); }))));
  }

  kids.push(investActions());
  if (ctx.form) kids.push(investForm());

  const groups = F.CLASSES.map((c) => ({ c, items: v.items.filter((i) => i.classe === c.id) })).filter((g) => g.items.length);
  if (!groups.length && !ctx.form) kids.push(h('div', { class: 'empty fin-empty' }, h('strong', { text: 'Sua carteira ainda está vazia' }), h('span', { text: 'Use "Colar da B3", mande um print do íon para o Claude ou lance a primeira compra. Tudo vai para Financeiro/Carteira.md.' })));
  // Por ativo: quanto já caiu de provento desde a compra.
  const porAtivo = new Map();
  if (tem) for (const p of analise().provs) if (p.estado === 'recebido') porAtivo.set(p.ticker, (porAtivo.get(p.ticker) || 0) + p.valor);
  for (const g of groups) kids.push(classTable(g.c, g.items, v.total, porAtivo));

  if (ctx.cart.ops.length || ctx.cart.rf.length || ctx.cart.tesouro.length || ctx.cart.outros.length) {
    const all = [...ctx.cart.ops, ...ctx.cart.rf, ...ctx.cart.tesouro, ...ctx.cart.outros].sort((a, b) => b.date.localeCompare(a.date));
    kids.push(h('details', { class: 'card fin-card fin-ops' }, h('summary', { class: 'card-title', text: `Lançamentos da carteira (${all.length})` }),
      h('ul', { class: 'fin-oplist' }, all.slice(0, 200).map((o) => h('li', {}, h('span', { class: 'mono small', text: o.raw.replace(/^-\s*/, '') }),
        h('button', { class: 'icon-btn fin-row-rm', type: 'button', title: 'Apagar', 'aria-label': 'Apagar', text: '×', onClick: () => carteiraRemove(o) })))),
      h('button', { class: 'btn btn-ghost', type: 'button', text: 'Abrir Carteira.md no Obsidian', onClick: () => ctx.api.vault.openInObsidian(F.FILES.carteira).catch(() => {}) })));
  }
  return h('div', { class: 'fin-body' }, kids);
}

function investActions() {
  const b = (id, label, primary = false) => h('button', { class: `btn${primary ? ' btn-primary' : ''}${ctx.form && ctx.form.kind === id ? ' is-on' : ''}`, type: 'button', text: label, onClick: () => { ctx.form = ctx.form && ctx.form.kind === id ? null : { kind: id }; render(); } });
  const printInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  printInput.addEventListener('change', async () => {
    try {
      const images = await Promise.all([...printInput.files].slice(0, 5).map(toImage));
      if (images.length && await askClaudeWithImages('carteira', images)) ctx.api.ui.toast('Mandei o print ao Claude. Ele mostra o que muda antes de gravar.', { type: 'ok' });
    } catch (err) { ctx.api.ui.toast(err.message, { type: 'error' }); }
  });
  return h('div', { class: 'fin-actions' },
    b('op', '+ Compra ou venda', true), b('rf', '+ Renda fixa'), b('tesouro', '+ Tesouro'), b('outro', '+ Outro (previdência, caixinha…)'), b('b3', 'Colar da B3'),
    h('button', { class: 'btn', type: 'button', text: 'Print do íon → Claude', title: 'Escolha um print da carteira no app íon; o Claude atualiza a Carteira.md', onClick: () => printInput.click() }), printInput);
}

function field(label, control, cls = '') { return h('label', { class: `field ${cls}` }, h('span', { text: label }), control); }

function investForm() {
  const f = ctx.form;
  const today = todayIso();
  const date = h('input', { class: 'input', type: 'date', value: today });
  const close = () => { ctx.form = null; render(); };
  const wrap = (title, fieldsEl, onSave, extra = null) => {
    const form = h('form', { class: 'card fin-card fin-form', onSubmit: async (e) => { e.preventDefault(); if (await onSave()) close(); } },
      h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title', text: title }), h('button', { class: 'btn btn-ghost', type: 'button', text: 'Cancelar', onClick: close })),
      h('div', { class: 'fin-form-grid' }, fieldsEl), extra,
      h('div', { class: 'fin-import-bar' }, h('span', { class: 'fin-grow' }), h('button', { class: 'btn btn-primary', type: 'submit', text: 'Salvar' })));
    setTimeout(() => { const i = form.querySelector('input:not([type=date]), textarea'); if (i) i.focus(); }, 30);
    return form;
  };

  if (f.kind === 'op') {
    const tipo = h('select', { class: 'input' }, [['compra', 'Compra'], ['venda', 'Venda'], ['provento', 'Provento recebido']].map(([v, l]) => h('option', { value: v, text: l })));
    const ticker = h('input', { class: 'input mono', type: 'text', placeholder: 'MXRF11, PETR4, IVVB11, AAPL, BTC', autocomplete: 'off', spellcheck: 'false' });
    const qtd = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '100' });
    const preco = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '10,05' });
    const info = h('p', { class: 'fin-tk-info small muted' });
    const sug = h('ul', { class: 'fin-sug' });
    let timer = 0;
    const lookup = async () => {
      const t = ticker.value.trim().toUpperCase();
      if (t.length < 2) { info.textContent = ''; sug.replaceChildren(); return; }
      const sym = F.yahooSymbol(t);
      try {
        const r = await ctx.api.finance.quotes([sym]);
        const q = r.quotes[sym];
        if (q && Number.isFinite(q.price)) {
          const p = q.currency === 'USD' && r.fx ? q.price * r.fx : q.price;
          info.textContent = `${q.name || sym} · ${F.classInfo(F.guessClass(t, q.name)).label} · agora ${F.fmtBRL(p)}${q.currency === 'USD' ? ` (US$ ${F.fmtNum(q.price)})` : ''}`;
          info.classList.remove('is-down');
          if (!preco.value && tipo.value !== 'provento') preco.placeholder = F.fmtNum(p);
          sug.replaceChildren();
          return;
        }
      } catch { /* sem rede */ }
      info.textContent = 'Não achei esse código. Sugestões:';
      info.classList.add('is-down');
      const list = await ctx.api.finance.search(t).catch(() => []);
      sug.replaceChildren(...list.slice(0, 6).map((x) => h('li', {}, h('button', { class: 'btn btn-ghost', type: 'button', text: `${x.symbol.replace(/\.SA$/, '')} · ${x.name}`, onClick: () => { ticker.value = x.symbol.replace(/\.SA$/, '').replace(/-USD$/, ''); lookup(); } }))));
    };
    ticker.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(lookup, 450); });
    const qtdField = field('Quantidade', qtd);
    const precoField = field('Preço por cota (R$)', preco);
    tipo.addEventListener('change', () => { const prov = tipo.value === 'provento'; qtdField.hidden = prov; precoField.querySelector('span').textContent = prov ? 'Valor recebido (R$)' : 'Preço por cota (R$)'; });
    return wrap('Compra, venda ou provento', [field('Tipo', tipo), field('Ativo', ticker), qtdField, precoField, field('Data', date)], async () => {
      const t = ticker.value.trim().toUpperCase();
      if (!/^[A-Z0-9.\-]{2,12}$/.test(t)) { ctx.api.ui.toast('Escreva o código do ativo (ex.: MXRF11).', { type: 'error' }); return false; }
      if (tipo.value === 'provento') {
        const valor = F.parseMoney(preco.value);
        if (!valor) { ctx.api.ui.toast('Escreva o valor recebido.', { type: 'error' }); return false; }
        return carteiraAppend('Operações', [F.opLine({ date: date.value, tipo: 'provento', ticker: t, valor })], 'Provento lançado.');
      }
      const q = F.parseMoney(qtd.value);
      const p = F.parseMoney(preco.value || preco.placeholder);
      if (!q || !p) { ctx.api.ui.toast('Escreva a quantidade e o preço.', { type: 'error' }); return false; }
      if (tipo.value === 'venda') {
        const pos = F.positions(analise().cart.ops).find((x) => x.ticker === t);
        if (!pos || pos.qtd + 1e-9 < q) { ctx.api.ui.toast(`Você tem ${pos ? F.fmtQtd(pos.qtd) : 0} de ${t}.`, { type: 'error' }); return false; }
      }
      return carteiraAppend('Operações', [F.opLine({ date: date.value, tipo: tipo.value, ticker: t, qtd: q, preco: p })], `${tipo.value === 'compra' ? 'Compra' : 'Venda'} de ${F.fmtQtd(q)} ${t} lançada.`);
    }, h('div', {}, info, sug));
  }

  if (f.kind === 'rf') {
    const nome = h('input', { class: 'input', type: 'text', placeholder: 'CDB Itaú, LCI, LCA, Tesouro Selic…' });
    const valor = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '5.000,00' });
    const taxa = h('input', { class: 'input', type: 'text', placeholder: '102% CDI · IPCA + 6% · 12,5% pré' });
    const venc = h('input', { class: 'input', type: 'date' });
    const prev = h('p', { class: 'small muted' });
    taxa.addEventListener('input', () => { const t = F.parseTaxa(taxa.value); prev.textContent = t ? (t.idx === 'CDI' ? `${F.fmtNum(t.taxa, 0, 2)}% do CDI (corrigido pelo CDI mensal)` : t.idx === 'IPCA' ? `IPCA + ${F.fmtNum(t.taxa, 0, 2)}% ao ano` : `${F.fmtNum(t.taxa, 0, 2)}% ao ano prefixado`) : 'Não entendi a taxa. Ex.: 102% CDI'; });
    return wrap('Renda fixa', [field('Nome', nome), field('Valor aplicado (R$)', valor), field('Rende', taxa), field('Aplicado em', date), field('Vencimento (opcional)', venc)], async () => {
      const v = F.parseMoney(valor.value); const t = F.parseTaxa(taxa.value);
      if (!nome.value.trim() || !v || !t) { ctx.api.ui.toast('Preencha o nome, o valor e a taxa (ex.: 102% CDI).', { type: 'error' }); return false; }
      return carteiraAppend('Renda fixa', [F.rfLine({ date: date.value, nome: nome.value.trim(), valor: v, taxaText: taxa.value.trim(), vencimento: venc.value || null })], 'Aplicação lançada.');
    }, prev);
  }

  if (f.kind === 'tesouro') {
    const tes = ctx.market.tes;
    const titles = tes && tes.atuais && tes.atuais.length ? tes.atuais.map((t) => `${t.nome} ${t.vencimento.slice(0, 4)}`).filter((x, i, a) => a.indexOf(x) === i).sort() : [];
    const titulo = titles.length
      ? h('select', { class: 'input' }, titles.map((t) => h('option', { value: t, text: t })))
      : h('input', { class: 'input', type: 'text', placeholder: 'Tesouro IPCA+ 2035' });
    if (!titles.length) ctx.api.finance.tesouro().then((r) => { if (ctx && r && r.atuais && r.atuais.length) { ctx.market.tes = r; render(); } }).catch(() => {});
    const qtd = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '0,42' });
    const aplic = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '1.500,00' });
    return wrap('Tesouro Direto', [field('Título', titulo), field('Quantidade de títulos', qtd), field('Valor aplicado (R$, opcional)', aplic), field('Comprado em', date)], async () => {
      const q = F.parseMoney(qtd.value);
      if (!/^tesouro\s.+\s\d{4}$/i.test(titulo.value.trim()) || !q) { ctx.api.ui.toast('Escolha o título e a quantidade (está no extrato do Tesouro ou do íon).', { type: 'error' }); return false; }
      return carteiraAppend('Tesouro', [F.tesouroLine({ date: date.value, nome: titulo.value.trim(), qtd: q, aplicado: F.parseMoney(aplic.value) || null })], 'Título lançado.');
    }, h('p', { class: 'small muted', text: 'O valor de hoje vem do preço de venda do Tesouro Transparente, atualizado todo dia útil.' }));
  }

  if (f.kind === 'outro') {
    const nome = h('input', { class: 'input', type: 'text', placeholder: 'Previdência Itaú, Caixinha, Poupança…' });
    const valor = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '4.200,00' });
    return wrap('Outro investimento (valor atual)', [field('Nome', nome), field('Valor hoje (R$)', valor), field('Data', date)], async () => {
      const v = F.parseMoney(valor.value);
      if (!nome.value.trim() || v === null) { ctx.api.ui.toast('Preencha o nome e o valor.', { type: 'error' }); return false; }
      return carteiraAppend('Outros', [F.outroLine({ date: date.value, nome: nome.value.trim(), valor: v })], 'Valor guardado. Para atualizar, lance de novo com a data nova.');
    });
  }

  // Colar da B3
  const area = h('textarea', { class: 'input fin-paste', rows: '7', placeholder: 'Na B3 (Área do Investidor > Extratos > Negociação ou Posição), selecione a tabela, copie e cole aqui. Também vale uma planilha com Código e Quantidade.' });
  return wrap('Colar da B3', [h('div', { class: 'fin-span' }, area)], async () => {
    const r = F.importB3(area.value, todayIso());
    if (!r.ops.length) { ctx.api.ui.toast('Não achei a tabela. Copie junto o cabeçalho (Código, Quantidade, Preço…).', { type: 'error' }); return false; }
    const have = new Set(ctx.cart.ops.map((o) => o.raw));
    const lines = r.ops.map(F.opLine).filter((l) => !have.has(l));
    if (!lines.length) { ctx.api.ui.toast('Tudo isso já está na carteira.', { type: 'ok' }); return true; }
    const msg = r.kind === 'posicao' ? `${lines.length} posição(ões) lançadas como compra de hoje${r.ops.some((o) => !o.preco) ? ' (sem preço médio: edite no Obsidian se quiser o resultado certo)' : ''}.` : `${lines.length} operação(ões) lançadas.`;
    return carteiraAppend('Operações', lines, msg);
  });
}

function classTable(c, items, total, provs = new Map()) {
  const comProv = (i) => [signed(i.resultado), provs.get(i.nome) >= 0.01 ? h('span', { class: 'fin-mais', title: 'Proventos já recebidos deste ativo' }, h('span', { class: 'fin-money', text: `+${F.fmtNum(provs.get(i.nome))}` }), ' prov.') : null];
  const sub = items.reduce((s, i) => s + i.valor, 0);
  const subRes = items.reduce((s, i) => s + (i.resultado || 0), 0);
  const subDia = items.reduce((s, i) => s + (i.dia || 0), 0);
  const isAtivo = items[0].kind === 'ativo';
  const head = isAtivo ? ['Ativo', '', 'Qtd', 'Preço médio', 'Cotação', 'Dia', 'Valor', 'Resultado', '%']
    : items[0].kind === 'rf' ? ['Aplicação', 'Rende', 'Desde', 'Aplicado', '', '', 'Valor bruto', 'Rendeu', '%']
      : items[0].kind === 'tesouro' ? ['Título', 'Taxa hoje', 'Qtd', 'Aplicado', 'Preço', 'Dia', 'Valor', 'Resultado', '%']
        : ['Nome', 'Atualizado', '', '', '', '', 'Valor', '', '%'];
  const rows = items.sort((a, b) => b.valor - a.valor).map((i) => {
    const share = total ? (i.valor / total) * 100 : 0;
    const cells = isAtivo ? [
      h('span', { class: 'fin-tk' }, h('strong', { class: 'mono', text: i.nome }), h('span', { class: 'small muted', text: i.longName || '' })),
      spark((ctx.market.quotes[i.sym] || {}).spark),
      h('span', { class: 'num-cell', text: F.fmtQtd(i.qtd) }), money(i.pm), i.price !== null ? money(i.price) : h('span', { class: 'muted', text: 'sem cotação' }),
      i.diaPct !== null ? pct(i.diaPct) : h('span', { class: 'muted', text: '—' }), money(i.valor), h('span', {}, comProv(i)), h('span', { class: 'small muted', text: `${share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` }),
    ] : i.kind === 'rf' ? [
      h('strong', { text: i.nome }), h('span', { class: 'small', text: i.taxaText }), h('span', { class: 'small muted', text: i.desde.split('-').reverse().join('/') }), money(i.custo), h('span'), h('span'),
      money(i.valor), signed(i.resultado), h('span', { class: 'small muted', text: `${share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` }),
    ] : i.kind === 'tesouro' ? [
      h('strong', { text: i.nome }), h('span', { class: 'small', text: i.taxaCompra ? `${F.fmtNum(i.taxaCompra)}%` : '—' }), h('span', { class: 'num-cell', text: F.fmtQtd(i.qtd) }), money(i.custo),
      i.price ? money(i.price) : h('span', { class: 'muted', text: 'sem preço' }), signed(i.dia), money(i.valor), h('span', {}, comProv(i)), h('span', { class: 'small muted', text: `${share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` }),
    ] : [
      h('strong', { text: i.nome }), h('span', { class: 'small muted', text: i.desde.split('-').reverse().join('/') }), h('span'), h('span'), h('span'), h('span'), money(i.valor), h('span'), h('span', { class: 'small muted', text: `${share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` }),
    ];
    // 1.28.2: data-label = cabeçalho da coluna (no celular cada linha vira um bloco com rótulos; coluna sem título some).
    return h('tr', { class: i.stale ? 'is-stale' : '', 'data-key': i.id }, cells.map((x, k) => h('td', { 'data-label': head[k], class: head[k] ? null : 'fin-c-nolabel' }, x)));
  });
  const card = h('section', { class: 'card fin-card fin-class' },
    h('div', { class: 'fin-card-head' }, h('h2', { class: 'card-title' }, catDot(c), c.label),
      h('span', { class: 'fin-class-sum' }, money(sub), ' ', signed(subRes), subDia ? h('span', { class: 'small muted' }, ' · hoje ', signed(subDia)) : null)),
    h('div', { class: 'fin-table-wrap' }, h('table', { class: 'fin-table' }, h('thead', {}, h('tr', {}, head.map((x) => h('th', { text: x })))), h('tbody', {}, rows))));
  return card;
}

// Módulo -----------------------------------------------------------------------------------------------
export default {
  id: 'financeiro',
  title: 'Financeiro',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/><path d="M3 21h18"/></svg>',

  async mount(el, api) {
    let view = 'resumo'; let hide = false; let per = '12m'; let modo = 'total'; let modoGastos = 'mes'; let cartao = null;
    try { view = localStorage.getItem(VIEW_KEY) || 'resumo'; hide = localStorage.getItem(HIDE_KEY) === '1'; per = localStorage.getItem(PER_KEY) || per; modo = localStorage.getItem(MODO_KEY) || modo; modoGastos = localStorage.getItem(GASTOS_KEY) || modoGastos; cartao = localStorage.getItem(CARTAO_KEY); } catch { /* */ }
    ctx = {
      api, el, seq: 0, view, hide, per, modo, hist: null, memo: null, mes: curMonth(), loaded: false, months: new Map(), cart: { ops: [], rf: [], tesouro: [], outros: [] },
      fixos: [], orc: {}, regras: [], patr: [], market: { quotes: {}, fx: null, idx: null, tes: null, at: 0, errors: {} },
      marketBusy: false, importing: null, form: null, filterCat: null, editBudget: false, cartoes: {}, modoGastos, cartao, filtro: { origem: 'tudo', busca: '', revisar: false }, naBusca: false, marcando: false, banco: null, bancoAberto: false, lastSnap: 0, timer: null, offs: [],
    };
    el.replaceChildren(h('p', { class: 'muted', text: 'Lendo o Financeiro…' }));
    ctx.offs.push(api.finance.onUpdated((u) => {
      if (ctx && u.type === 'banco') { ctx.banco = u.estado; if (ctx.loaded && !ocupado()) render(); if (ctx.loaded) marcarCartoes(); return; }
      if (!ctx || u.type !== 'quotes') return;
      ctx.market.quotes = { ...ctx.market.quotes, ...u.quotes };
      if (u.fx) ctx.market.fx = u.fx;
      ctx.market.open = u.open;
      ctx.market.at = Date.now();
      // Não redesenha no meio de um formulário ou de uma importação (perderia o que o Lucas digitou).
      if (!ocupado()) afterMarket(); else snapshot();
    }));
    const onShow = () => { if (ctx && ctx.loaded && Date.now() - ctx.market.at > 10 * 60e3) loadMarket(false); };
    el.addEventListener('module:show', onShow);
    ctx.offs.push(() => el.removeEventListener('module:show', onShow));
    ctx.offs.push(api.dates.onDayChange(() => { if (ctx) { if (ctx.modoGastos !== 'fatura' && ctx.mes === F.addMonths(curMonth(), -1)) ctx.mes = curMonth(); loadAll(); } }));
    if (api.finance.banco) {
      try { const b = await api.finance.banco.estado(); if (ctx) ctx.banco = b; } catch (err) { console.error('[financeiro] banco:', err.message); }
      if (!ctx) return;
    }
    await loadAll();
    // Guardado em "Fatura do cartão": abre na fatura aberta, não na do mês do calendário.
    if (ctx && ctx.modoGastos === 'fatura') { const c = cartaoAtual(cartoesConhecidos()); if (c && faturaAberta(c) !== ctx.mes) { ctx.mes = faturaAberta(c); await loadAll(); } }
  },

  onVaultChange(paths) {
    // As notas de cotações e do histórico (geradas aqui mesmo, para o AMOR web) não pedem releitura.
    if (!ctx || !paths.some((p) => (p === F.DIR || p.startsWith(`${F.DIR}/`)) && p !== F.FILES.cotacoes && p !== F.FILES.historico)) return;
    clearTimeout(ctx.timer);
    ctx.timer = setTimeout(() => { if (ctx && !ocupado()) loadAll(); else if (ctx) ctx.pendingReload = true; }, 250);
  },

  unmount() {
    if (!ctx) return;
    clearTimeout(ctx.timer);
    for (const off of ctx.offs) off();
    ctx = null;
  },
};
