// Aba Dieta e treino (1.27.0, pedido do Lucas: "uma aba mostrando minha dieta e treino").
// Só mostra: lê wiki/areas/Treino.md e wiki/areas/Plano alimentar.md (lib/dieta-treino.js) e redesenha quando
// elas mudam (watcher). Hoje = treino do dia + refeições com a próxima em destaque; Treino = a semana e a ficha;
// Dieta = chat + dieta de hoje, meta, dia padrão, jantas e o resto do plano. Editar continua no Obsidian (botões no pé).
// 1.36.0 (pedido do Lucas): o chat refaz a dieta de HOJE pelo que ele conta (main/dieta-ia.js) e grava em
// Organizador/Dieta/AAAA-MM-DD.md; o plano de sempre não muda e volta com um clique. No site não há chat: a dieta do dia só aparece.
import { h } from '../../lib/dom.js';
import { markdown } from '../../lib/markdown.js';
import { flip } from '../../lib/fluido.js';
import { organizer } from '../../lib/organizador.js';
import * as DT from '../../lib/dieta-treino.js';

const VIEWS = [['hoje', 'Hoje'], ['treino', 'Treino'], ['dieta', 'Dieta']];
const VIEW_KEY = 'amor.dieta.view';
const DIA_LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const SEMANA = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro

const IDEIAS = ['Não tomei o shake da manhã', 'Quero macarrão ao molho branco na janta', 'Vou almoçar fora hoje'];

let ctx = null;

const temChat = () => typeof ctx.api.claude?.adjustDiet === 'function';
const isoHoje = () => ctx.api.dates.toISO(ctx.api.dates.today());
const horaAgora = () => new Date().toTimeString().slice(0, 5);
// Refeições de hoje: as que o chat refez ou, sem mudança, as do plano de sempre.
const deHoje = () => (ctx.dia && ctx.dia.refeicoes) || (ctx.dieta ? ctx.dieta.refeicoes : []);
const ajustada = () => !!(ctx.dia && ctx.dia.refeicoes);

const fmtNum = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR') : '—');

// Markdown da nota (texto escapado pelo markdown(); [[links]] viram texto; - [ ] vira caixinha).
function md(text, cls = '') {
  const src = DT.semWikilinks(text).replace(/^(\s*[-*+]\s+)\[ \]\s+/gm, '$1☐ ').replace(/^(\s*[-*+]\s+)\[[xX]\]\s+/gm, '$1☑ ');
  const div = h('div', { class: `dt-md ${cls}`.trim() });
  div.innerHTML = markdown(src); // seguro: markdown() escapa o texto antes de criar as tags
  for (const a of div.querySelectorAll('a[data-href]')) {
    a.addEventListener('click', (e) => { e.preventDefault(); ctx.api.ui.openUrl(a.dataset.href).catch(() => {}); });
  }
  return div;
}

const card = (title, ...children) => h('section', { class: 'card dt-card' }, title ? h('h2', { class: 'card-title', text: title }) : null, ...children);

// Pedaços ---------------------------------------------------------------------------------------------
function exercicios(dia) {
  return h('ol', { class: 'dt-ex' }, dia.exercicios.map((e) => h('li', {},
    h('span', { class: 'dt-ex-nome' }, e.nome, e.novo ? h('span', { class: 'dt-novo', text: 'novo', title: 'Entrou ou mudou nesta versão da ficha' }) : null),
    e.detalhe ? h('span', { class: 'dt-ex-det', text: e.detalhe }) : null)));
}

function diaTitulo(dia, comDia = true) {
  const sub = [comDia ? DIA_LONGO[dia.dow] : null, dia.foco].filter(Boolean).join(' · ');
  return h('div', { class: 'dt-dia-head' },
    h('span', { class: 'dt-letra num', text: dia.letra }),
    h('div', {},
      h('strong', { class: 'dt-dia-nome', text: dia.nome }),
      sub ? h('span', { class: 'small muted', text: sub }) : null));
}

function appBtn() {
  const url = ctx.treino && ctx.treino.app;
  return url ? h('button', { class: 'btn', type: 'button', text: 'Abrir o app de treino', title: url, onClick: () => ctx.api.ui.openUrl(url).catch(() => {}) }) : null;
}

function tiles() {
  const m = ctx.dieta && ctx.dieta.meta;
  if (!m || (!m.kcal && !m.pesoMeta)) return null;
  const tile = (label, valor, sub) => h('div', { class: 'dt-tile' }, h('span', { class: 'dt-tile-label', text: label }), h('span', { class: 'dt-tile-num num', text: valor }), sub ? h('span', { class: 'small muted', text: sub }) : null);
  return h('section', { class: 'dt-tiles' },
    m.pesoMeta ? tile('Peso', `${fmtNum(m.pesoAtual)} → ${fmtNum(m.pesoMeta)}`, 'kg, partida → meta') : null,
    m.kcal ? tile('Por dia', fmtNum(m.kcal), 'kcal') : null,
    m.proteina ? tile('Proteína', fmtNum(m.proteina), 'g') : null,
    m.carbo ? tile('Carboidrato', fmtNum(m.carbo), 'g') : null,
    m.gordura ? tile('Gordura', fmtNum(m.gordura), 'g') : null);
}

function jantaDoDia(dow) {
  return ctx.dieta ? ctx.dieta.jantas.find((j) => j.dow === dow) || null : null;
}

// destaque = o dia de hoje (com o que o chat mudou); sem destaque = o dia padrão do plano.
function refeicoes(destaque) {
  const lista = destaque ? deHoje() : ctx.dieta.refeicoes;
  const padrao = ctx.dieta ? ctx.dieta.refeicoes : [];
  const vezes = new Map(); // chave do deslize: o nome (o "Shake" que muda de hora desliza até o lugar novo)
  const now = new Date();
  const agora = now.getHours() * 60 + now.getMinutes();
  const { atual, proxima } = destaque ? DT.refeicaoAgora(lista, agora) : { atual: null, proxima: null };
  const janta = jantaDoDia(now.getDay());
  return h('ol', { class: 'dt-meals' }, lista.map((r, i) => {
    const m = DT.minutos(r.hora);
    const passou = destaque && m != null && i !== atual && m < agora;
    const tag = r.situacao || (i === atual ? 'agora' : i === proxima ? 'próxima' : '');
    const nova = destaque && ajustada() && r.situacao !== 'pulada' && DT.mudou(r, padrao);
    const ehJanta = /janta/i.test(r.nome) && janta && janta.janta && !nova;
    const n = (vezes.get(r.nome) || 0) + 1;
    vezes.set(r.nome, n);
    return h('li', {
      class: `dt-meal${i === atual ? ' is-now' : ''}${i === proxima ? ' is-next' : ''}${passou ? ' is-past' : ''}${r.situacao === 'pulada' ? ' is-skip' : ''}`,
      dataset: destaque ? { key: `${r.nome}#${n}` } : {},
    },
      h('span', { class: 'dt-meal-hora mono', text: r.hora }),
      h('div', { class: 'dt-meal-main' },
        h('span', { class: 'dt-meal-nome' }, h('span', { class: 'dt-meal-txt', text: r.nome }),
          tag ? h('span', { class: `dt-meal-tag${r.situacao ? ' is-sit' : ''}`, text: tag }) : null,
          nova ? h('span', { class: 'dt-novo', text: 'mudou', title: 'Diferente do plano de sempre' }) : null),
        r.oque ? h('span', { class: 'dt-meal-oque', text: r.oque }) : null,
        destaque && ehJanta ? h('span', { class: 'dt-meal-hoje', text: `Hoje: ${janta.janta}${janta.quem ? ` · ${janta.quem}` : ''}` }) : null),
      h('span', { class: 'dt-meal-kcal small muted', text: r.kcal && String(r.kcal) !== '0' ? `${r.kcal} kcal`.replace(/kcal kcal$/, 'kcal') : '' }));
  }));
}

// Comida de hoje (abas Hoje e Dieta) -------------------------------------------------------------------
function cartaoHoje({ botao = false } = {}) {
  const lista = deHoje();
  if (!lista.length) return null;
  const total = DT.somaKcal(lista);
  const prot = DT.somaProteina(lista);
  const m = (ctx.dieta && ctx.dieta.meta) || {};
  const soma = !ajustada() ? '' : [
    `cerca de ${fmtNum(total)}${m.kcal ? ` de ${fmtNum(m.kcal)}` : ''} kcal`,
    prot ? `${fmtNum(prot)}${m.proteina ? ` de ${fmtNum(m.proteina)}` : ''} g de proteína` : '',
  ].filter(Boolean).join(' · ');
  const c = card(`Comida de hoje${total && !ajustada() ? ` · cerca de ${fmtNum(total)} kcal` : ''}`,
    ajustada() ? h('p', { class: 'dt-ajuste small' }, h('strong', { text: 'Ajustada para hoje' }), ` · ${soma}`) : null,
    refeicoes(true),
    h('div', { class: 'dt-actions' },
      botao && temChat() ? h('button', { class: 'btn', type: 'button', text: 'Mudar a dieta de hoje', onClick: abrirChat }) : null,
      ajustada() && temChat() ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Voltar ao plano de sempre', onClick: voltarAoPlano }) : null));
  c.classList.add('dt-hoje');
  return c;
}

function abrirChat() {
  mudarView('dieta');
  ctx.chat.input.focus();
}

// Chat da dieta ------------------------------------------------------------------------------------------
// Um nó só, criado uma vez e recolocado a cada redesenho: o texto que ele está escrevendo, o foco e o pedido em andamento ficam.
function criarChat() {
  const list = h('div', { class: 'dt-chat-list', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversa sobre a dieta de hoje' });
  const input = h('textarea', { class: 'dt-chat-input', rows: '1', maxlength: '1500', placeholder: 'O que mudou hoje?', 'aria-label': 'O que mudou na dieta de hoje' });
  const send = h('button', { class: 'btn btn-primary dt-chat-send', type: 'button', title: 'Enviar (Enter)', 'aria-label': 'Enviar', onClick: enviar });
  send.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); }
  });
  const el = card('Chat da dieta', list, h('div', { class: 'dt-chat-box' }, input, send));
  el.classList.add('dt-chat');
  list.addEventListener('animationend', (e) => e.target.classList.remove('fx-new'));
  return { el, list, input, send, pendente: null, erro: '', vistas: new Set() };
}

function desenharChat() {
  const c = ctx.chat;
  const conversa = (ctx.dia && ctx.dia.conversa) || [];
  const msgs = c.pendente ? [...conversa, { quem: 'Lucas', ...c.pendente }] : conversa;
  const primeira = !c.vistas.size; // ao abrir a aba, a conversa de antes já está lá: só o que chega depois anima
  const filhos = msgs.map((m) => {
    const k = `${m.quem}|${m.hora}|${m.texto}`;
    const novo = !primeira && !c.vistas.has(k);
    c.vistas.add(k);
    return h('div', { class: `dt-msg is-${m.quem.toLowerCase()}${novo ? ' fx-new' : ''}`, title: m.hora },
      h('span', { class: 'dt-sr', text: `${m.quem}: ` }), m.quem === 'AMOR' ? m.texto.replace(/^Lucas /, 'Você ') : m.texto);
  });
  c.vistas.add('aberta');
  if (!msgs.length) {
    filhos.push(h('p', { class: 'dt-chat-vazio muted', text: 'Conte o que mudou e eu refaço a dieta de hoje, olhando a hora, o treino e a sua agenda.' }),
      h('div', { class: 'dt-chat-ideias' }, IDEIAS.map((t) => h('button', { class: 'btn dt-chat-ideia', type: 'button', text: t, onClick: () => { c.input.value = t; c.input.focus(); } }))));
  }
  if (c.pendente) filhos.push(h('div', { class: 'dt-chat-espera small muted', role: 'status' }, h('span', { class: 'dt-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), 'Refazendo a dieta…'));
  if (c.erro) filhos.push(h('p', { class: 'dt-chat-erro small', role: 'alert', text: c.erro }));
  c.list.replaceChildren(...filhos);
  c.send.disabled = !!c.pendente;
  rolarChat();
}
const rolarChat = () => { const l = ctx.chat.list; l.scrollTop = l.scrollHeight; };

async function agendaDeHoje(iso) {
  try {
    const org = organizer(ctx.api);
    await org.ready();
    return org.occurrences(iso, iso).filter((o) => !o.skip).map((o) => [
      o.allDay ? 'dia todo' : `${o.ev.inicio} às ${o.ev.fim || '?'}`, o.ev.titulo, o.ev.local, o.tentative ? '(a confirmar)' : '',
    ].filter(Boolean).join(' · '));
  } catch (err) { console.error('[dieta] agenda:', err); return []; }
}

function treinoTexto(dow) {
  if (!ctx.treino) return '';
  const { hoje } = DT.treinoDoDia(ctx.treino, dow);
  return hoje ? `${hoje.nome}${hoje.foco ? ` (${hoje.foco})` : ''}, às ${ctx.treino.horario || 'horário não informado'}` : 'descanso, sem treino hoje';
}

async function enviar() {
  const c = ctx.chat;
  const texto = c.input.value.trim();
  if (!texto || c.pendente) return;
  const { api } = ctx;
  const iso = isoHoje();
  const agora = new Date();
  const hora = horaAgora();
  c.pendente = { hora, texto };
  c.erro = '';
  c.input.value = '';
  desenharChat();
  try {
    const antes = ctx.dia ? ctx.dia.refeicoes : null;
    const r = await api.claude.adjustDiet({
      mensagem: texto, data: iso, diaSemana: DIA_LONGO[agora.getDay()], hora,
      plano: ctx.dietaTexto || '', refeicoes: deHoje(), ajustada: ajustada(), treino: treinoTexto(agora.getDay()),
      agenda: await agendaDeHoje(iso), conversa: ctx.dia ? ctx.dia.conversa.slice(-16) : [],
    });
    c.pendente = null; // antes de gravar: o watcher pode redesenhar assim que a nota muda
    const novas = [{ quem: 'Lucas', hora, texto }, { quem: 'Claude', hora: horaAgora(), texto: r.resposta }];
    await api.vault.patch(DT.diaPath(iso), (t) => DT.comConversa(r.refeicoes ? DT.comRefeicoes(t, r.refeicoes) : t, novas), { createIfMissing: DT.notaDia(iso) });
    if (r.refeicoes) avisarMudanca(api, iso, 'Dieta de hoje refeita.', antes, 'desfez a última mudança');
  } catch (err) {
    c.pendente = null;
    c.erro = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    if (!c.input.value.trim()) c.input.value = texto; // nada do que ele escreveu se perde
    if (ctx) desenharChat();
  }
  if (ctx) await load(); // redesenha com a conversa e as refeições gravadas
}

// Aviso com Desfazer: volta a lista de antes (null = plano de sempre) e registra na conversa, para o Claude saber.
function avisarMudanca(api, iso, message, antes, registro) {
  api.ui.toast(message, {
    type: 'ok',
    timeout: 8000,
    action: { label: 'Desfazer', onClick: () => trocarRefeicoes(api, iso, antes, registro).catch((err) => api.ui.toast(err.message, { type: 'error' })) },
  });
}
async function trocarRefeicoes(api, iso, lista, registro) {
  await api.vault.patch(DT.diaPath(iso), (t) => DT.comConversa(DT.comRefeicoes(t, lista), [{ quem: 'AMOR', hora: horaAgora(), texto: `Lucas ${registro}.` }]), { createIfMissing: DT.notaDia(iso) });
  if (ctx) await load();
}
async function voltarAoPlano() {
  const { api } = ctx;
  if (ctx.chat.pendente) { api.ui.toast('Espere a dieta ficar pronta.'); return; }
  const iso = isoHoje();
  const antes = ctx.dia.refeicoes;
  try {
    await trocarRefeicoes(api, iso, null, 'voltou ao plano de sempre');
    avisarMudanca(api, iso, 'Hoje voltou ao plano de sempre.', antes, 'quis de volta a dieta ajustada');
  } catch (err) { api.ui.toast(err.message, { type: 'error' }); }
}

// Telas ------------------------------------------------------------------------------------------------
function viewHoje() {
  const now = new Date();
  const dow = now.getDay();
  const out = [];
  if (ctx.treino) {
    const { hoje, proximo } = DT.treinoDoDia(ctx.treino, dow);
    const titulo = `Treino de hoje · ${DIA_LONGO[dow]}${hoje && ctx.treino.horario ? `, ${ctx.treino.horario}` : ''}`;
    out.push(hoje
      ? card(titulo, diaTitulo(hoje, false), exercicios(hoje), h('div', { class: 'dt-actions' }, appBtn()))
      : card(titulo,
        h('p', { class: 'dt-descanso' }, h('strong', { text: 'Descanso hoje.' }), proximo ? ` Próximo: ${proximo.letra} · ${proximo.nome}, ${DIA_LONGO[proximo.dow]}.` : ''),
        h('div', { class: 'dt-actions' }, appBtn())));
  }
  out.push(cartaoHoje({ botao: true }));
  return [h('div', { class: 'dt-today' }, ...out), tiles()];
}

function viewTreino() {
  const tr = ctx.treino;
  if (!tr) return [faltou(DT.TREINO_PATH)];
  const dow = new Date().getDay();
  const strip = h('div', { class: 'dt-week', role: 'list' }, SEMANA.map((d) => {
    const dia = tr.dias.find((x) => x.dow === d);
    return h('button', {
      class: `dt-week-day${d === dow ? ' is-today' : ''}${dia ? '' : ' is-rest'}`, type: 'button', role: 'listitem',
      title: dia ? `${dia.letra} · ${dia.nome}` : 'Descanso',
      onClick: () => { const c = ctx.el.querySelector(`[data-dow="${d}"]`); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    }, h('span', { class: 'dt-week-wd', text: DIA_LONGO[d].slice(0, 3) }), h('span', { class: 'dt-week-l num', text: dia ? dia.letra : '—' }), h('span', { class: 'dt-week-n', text: dia ? dia.nome : 'descanso' }));
  }));
  const dias = h('div', { class: 'dt-days' }, tr.dias.map((dia) => {
    const c = card(null, diaTitulo(dia), exercicios(dia));
    c.dataset.dow = String(dia.dow);
    if (dia.dow === dow) c.classList.add('is-today');
    return c;
  }));
  const outras = tr.outras.map((s) => (/sa[ií]u|antig/i.test(s.titulo)
    ? h('details', { class: 'card dt-card dt-fold' }, h('summary', { class: 'card-title', text: s.titulo }), md(s.corpo))
    : card(s.titulo, md(s.corpo))));
  return [
    strip,
    tr.intro ? card(`${tr.titulo}${tr.versao ? ` · versão ${tr.versao}` : ''}`, md(tr.intro), h('div', { class: 'dt-actions' }, appBtn())) : null,
    dias,
    ...outras,
  ];
}

function viewDieta() {
  const d = ctx.dieta;
  if (!d) return [faltou(DT.DIETA_PATH)];
  const dow = new Date().getDay();
  // Chat e dieta de hoje lado a lado; no site, só a dieta do dia, e só quando ela mudou.
  const hoje = temChat() || ajustada() ? h('div', { class: 'dt-today' }, temChat() ? ctx.chat.el : null, cartaoHoje()) : null;
  const out = [hoje, tiles()];
  if (d.intro) out.push(md(d.intro, 'dt-intro'));
  if (d.meta.texto) out.push(card('Meta', md(d.meta.texto)));
  if (d.refeicoes.length || d.notasDia) out.push(card('Dia padrão', d.refeicoes.length ? refeicoes(false) : null, d.notasDia ? md(d.notasDia) : null));
  if (d.jantas.length || d.notasJantas) {
    const tab = d.jantas.length ? h('div', { class: 'dt-jantas', role: 'table' }, d.jantas.map((j) => h('div', { class: `dt-janta${j.dow === dow ? ' is-today' : ''}`, role: 'row' },
      h('span', { class: 'dt-janta-dia', role: 'cell', text: j.dia }),
      h('span', { class: 'dt-janta-txt', role: 'cell', text: j.janta || '—' }),
      h('span', { class: 'dt-janta-quem small muted', role: 'cell', text: j.quem })))) : null;
    out.push(card('Jantas da semana', tab, d.notasJantas ? md(d.notasJantas) : null));
  }
  for (const s of d.outras) out.push(card(s.titulo, md(s.corpo)));
  return out;
}

function faltou(rel) {
  return h('div', { class: 'empty' }, h('strong', { text: 'Nota não encontrada' }), h('span', { text: `A aba lê ${rel} do cofre.` }));
}

// Desenho ----------------------------------------------------------------------------------------------
function mudarView(id) {
  ctx.view = id;
  try { localStorage.setItem(VIEW_KEY, id); } catch { /* sem armazenamento */ }
  render();
}

function render() {
  if (!ctx) return;
  clearTimeout(ctx.timer);
  const escrevendo = document.activeElement === ctx.chat.input;
  const seg = h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Ver' }, VIEWS.map(([id, label]) => h('button', {
    class: `seg-btn${ctx.view === id ? ' is-on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(ctx.view === id), text: label,
    onClick: () => mudarView(id),
  })));
  const fonte = [ctx.treino && `${ctx.treino.titulo}${ctx.treino.versao ? ` (versão ${ctx.treino.versao})` : ''}`, ctx.dieta && `${ctx.dieta.titulo}${ctx.dieta.versao ? ` (versão ${ctx.dieta.versao})` : ''}`].filter(Boolean).join(' · ');
  const body = ctx.view === 'treino' ? viewTreino() : ctx.view === 'dieta' ? viewDieta() : viewHoje();
  ctx.el.replaceChildren(
    h('header', { class: 'dt-head' },
      h('div', {},
        h('h1', { class: 'display', text: 'Dieta e treino' }),
        h('span', { class: 'small muted', text: fonte ? `Do cofre: ${fonte}` : 'Lendo as notas…' })),
      seg),
    ...(ctx.treino || ctx.dieta ? body.filter(Boolean) : [faltou(`${DT.TREINO_PATH} e ${DT.DIETA_PATH}`)]),
    h('footer', { class: 'dt-foot' },
      ctx.treino ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Abrir Treino no Obsidian', onClick: () => ctx.api.vault.openInObsidian(DT.TREINO_PATH).catch(() => {}) }) : null,
      ctx.dieta ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'Abrir Plano alimentar no Obsidian', onClick: () => ctx.api.vault.openInObsidian(DT.DIETA_PATH).catch(() => {}) }) : null));
  if (ctx.chat.el.isConnected) {
    desenharChat();
    if (escrevendo) ctx.chat.input.focus({ preventScroll: true });
  }
  agendarDestaque();
}

// "Agora"/"próxima" mudam nos horários das refeições: um timer só, até a próxima troca (sem polling).
function agendarDestaque() {
  if (ctx.view === 'treino' || !ctx.dieta) return;
  const now = new Date();
  const agora = now.getHours() * 60 + now.getMinutes();
  let next = Infinity;
  for (const r of deHoje()) {
    const m = DT.minutos(r.hora);
    if (m == null) continue;
    if (m > agora) next = Math.min(next, m);
    else if (m + 90 > agora) next = Math.min(next, m + 90);
  }
  if (!Number.isFinite(next)) return;
  const ms = (next - agora) * 60e3 - now.getSeconds() * 1000 + 500;
  ctx.timer = setTimeout(() => { if (ctx && !ctx.el.hidden) render(); }, Math.max(1000, ms));
}

async function load() {
  const ler = async (rel) => { try { return (await ctx.api.vault.read(rel)).text; } catch { return null; } };
  const iso = isoHoje();
  const [t, d, dia] = await Promise.all([ler(DT.TREINO_PATH), ler(DT.DIETA_PATH), ler(DT.diaPath(iso))]);
  if (!ctx) return;
  // Gravou pelo chat: a aba já se redesenhou e o watcher avisa logo depois. Nada mudou = não redesenha de novo.
  const lido = JSON.stringify([iso, t, d, dia]);
  if (lido === ctx.lido) return;
  ctx.lido = lido;
  ctx.dietaTexto = d;
  ctx.dia = dia == null ? null : DT.lerDia(dia);
  ctx.treino = t == null ? null : DT.lerTreino(t);
  ctx.dieta = d == null ? null : DT.lerDieta(d);
  render();
}

export default {
  id: 'dieta-treino',
  title: 'Dieta e treino',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',

  async mount(el, api) {
    let view = 'hoje';
    try { view = localStorage.getItem(VIEW_KEY) || 'hoje'; } catch { /* padrão */ }
    ctx = { api, el, view: VIEWS.some(([id]) => id === view) ? view : 'hoje', treino: null, dieta: null, dietaTexto: null, dia: null, lido: '', chat: null, timer: 0, offs: [] };
    ctx.chat = criarChat();
    el.replaceChildren(h('p', { class: 'muted', text: 'Lendo o treino e a dieta…' }));
    const onShow = () => { if (ctx) render(); };
    el.addEventListener('module:show', onShow);
    ctx.offs.push(() => el.removeEventListener('module:show', onShow));
    ctx.offs.push(api.dates.onDayChange(() => { if (ctx) load(); })); // o dia novo tem outra nota (ou nenhuma)
    ctx.offs.push(flip(el)); // refeição que muda de hora desliza até o lugar novo
    await load();
  },

  unmount() {
    if (!ctx) return;
    clearTimeout(ctx.timer);
    for (const off of ctx.offs) off();
    ctx = null;
  },

  onVaultChange(paths) {
    if (ctx && (paths || []).some((p) => p === DT.TREINO_PATH || p === DT.DIETA_PATH || p === DT.diaPath(isoHoje()))) load();
  },
};
