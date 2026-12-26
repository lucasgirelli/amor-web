// Aba Quarto: o quarto do Lucas em 3D, desenhado das notas do cofre. Normal = como é hoje (Quarto/Quarto.md); Reformado = o mesmo
// quarto com a reforma por cima (Quarto/Quarto reformado.md, só o que muda), com a lista "O que muda". A câmera é a mesma nos dois.
// Mudou a nota, o 3D muda na hora: não precisa de versão nova do app. (Até a 1.34.0 eram duas abas, cada uma com a sua cena.)
// A cena (three.js) está em lib/quarto-cena.js; o formato das notas, em lib/quarto.js e no Quarto/CLAUDE.md do cofre.
import { h } from '../../lib/dom.js';
import { MODELOS_DIR, QUADROS_DIR, QUARTO_PATH, REFORMA_PATH, lerModelo, lerQuarto, lerReforma, medidasTexto, ondeMuda, usados } from '../../lib/quarto.js';

const VISTAS = [['3d', '3D'], ['planta', 'Planta'], ['dentro', 'Dentro']];
const LUZES = [['dia', 'Dia'], ['noite', 'Noite']];
const LADOS = [['normal', 'Normal'], ['reformado', 'Reformado']];
const FONTE = { medida: 'medida por você', estimada: 'estimada', calculada: 'calculada a partir das outras' };
const REFORMA = { entra: 'novo na reforma', muda: 'muda na reforma' };
const ETIQUETA = { sai: 'Sai', muda: 'Muda', entra: 'Entra', acabamento: 'Cor' };
const KEY_VISTA = 'amor.quarto.vista', KEY_LUZ = 'amor.quarto.luz', KEY_LADO = 'amor.quarto.lado';
const FECHA_MS = 3 * 60 * 1000; // aba escondida por esse tempo: a cena fecha e devolve a memória da placa de vídeo

function seg(label, items, current, onPick) {
  const wrap = h('div', { class: 'seg qt-seg', role: 'group', 'aria-label': label });
  const btns = items.map(([id, text]) => {
    const b = h('button', { type: 'button', class: `seg-btn${id === current ? ' is-on' : ''}`, 'aria-pressed': id === current ? 'true' : 'false', text, onClick: () => onPick(id) });
    b.dataset.id = id;
    return b;
  });
  wrap.append(...btns);
  wrap.setOn = (id) => btns.forEach((b) => { const on = b.dataset.id === id; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  return wrap;
}

const guardado = (key, items, padrao) => { const v = localStorage.getItem(key); return items.some(([id]) => id === v) ? v : padrao; };
const corValida = (c) => /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c || '').trim());

const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2l8 4.4v8.8L12 20.8l-8-4.4V7.6z"/><path d="M4 7.6l8 4.4 8-4.4M12 12v8.8"/></svg>';

function abaQuarto() {
  let ctx = null;

  function showMsg(text) {
    if (!ctx) return;
    ctx.msgEl.textContent = text;
    ctx.msgEl.hidden = !text;
  }

  function showCard(item) {
    if (!ctx) return;
    const card = ctx.cardEl;
    clearTimeout(ctx.cardTimer);
    if (!item) {
      if (card.hidden) return;
      card.classList.add('is-leaving');
      ctx.cardTimer = setTimeout(() => { if (ctx) { card.hidden = true; card.classList.remove('is-leaving'); } }, 200);
      return;
    }
    const porta = item.kind === 'porta';
    const medidas = porta
      ? `${String(item.largura).replace('.', ',')} × ${String(item.altura).replace('.', ',')} cm (largura × altura)`
      : `${medidasTexto(item)} (largura × fundo × altura)`;
    const origem = REFORMA[item.reforma];
    card.replaceChildren(
      h('strong', { class: 'qt-card-title', text: item.nome }),
      h('span', { class: 'qt-card-dim num', text: medidas }),
      h('span', { class: `qt-card-src is-${origem ? 'reforma' : item.medida}`, text: origem || FONTE[item.medida] || item.medida }),
      h('button', { type: 'button', class: 'btn btn-ghost qt-card-open', text: 'Abrir no Obsidian', onClick: () => ctx && ctx.api.vault.openInObsidian(origem ? REFORMA_PATH : QUARTO_PATH) }),
    );
    card.classList.remove('is-leaving');
    if (card.hidden) { card.hidden = false; card.classList.remove('is-in'); void card.offsetWidth; card.classList.add('is-in'); }
  }

  function showAvisos(avisos) {
    if (!ctx) return;
    ctx.avisosEl.hidden = !avisos.length;
    ctx.avisosEl.textContent = avisos.length ? `${avisos.length === 1 ? 'Aviso' : `${avisos.length} avisos`} na nota: ${avisos.join(' ')}` : '';
  }

  // Lista "O que muda": só refaz quando a nota mudou de verdade (assim as linhas não piscam a cada leitura).
  function showMudancas(mudancas) {
    if (!ctx) return;
    const chave = JSON.stringify(mudancas);
    if (chave === ctx.listaChave) return;
    ctx.listaChave = chave;
    ctx.contaEl.textContent = mudancas.length ? String(mudancas.length) : '';
    if (!mudancas.length) {
      ctx.listaEl.replaceChildren(h('li', { class: 'qt-mud is-vazia', text: 'Nada mudou ainda. Peça no chat do Claude o que você quer mudar.' }));
      return;
    }
    ctx.listaEl.replaceChildren(...mudancas.map((m) => h('li', { class: `qt-mud is-${m.tipo}` },
      h('span', { class: 'qt-mud-tag', text: ETIQUETA[m.tipo] || m.tipo }),
      h('span', { class: 'qt-mud-corpo' },
        h('span', { class: 'qt-mud-nome' }, m.nome, corValida(m.cor) ? h('i', { class: 'qt-mud-cor', style: `background:${m.cor.trim()}`, 'aria-hidden': 'true' }) : null),
        m.texto ? h('span', { class: 'qt-mud-texto', text: m.texto }) : null))));
  }

  // Normal ou Reformado: mesma cena e mesma câmera; muda o modelo, e a lista entra ou sai.
  function mostrarLado(lado) {
    if (!ctx || !ctx.modelos) return;
    const tem = !!ctx.modelos.reformado, qual = tem ? lado : 'normal';
    ctx.lado = qual;
    ctx.ladoSeg.hidden = !tem;
    ctx.ladoSeg.setOn(qual);
    mostrarLista(qual === 'reformado');
    const model = ctx.modelos[qual];
    ctx.model = model;
    showAvisos(model.avisos);
    if (!ctx.scene) return;
    const sel = ctx.selId;
    try {
      ctx.scene.setModel(model);
    } catch (err) {
      showMsg(`Não consegui montar o 3D: ${err && err.message ? err.message : err}`);
      return;
    }
    if (sel && !ctx.scene.selectId(sel)) { ctx.selId = null; showCard(null); }
  }
  function mostrarLista(sim) {
    const el = ctx.mudancasEl;
    clearTimeout(ctx.listaTimer);
    if (sim) { if (el.hidden) { el.hidden = false; void el.offsetWidth; } el.classList.remove('is-fora'); return; }
    el.classList.add('is-fora');
    ctx.listaTimer = setTimeout(() => { el.hidden = true; }, 260);
  }

  const texto = async (rel) => { try { return (await ctx.api.vault.read(rel)).text; } catch { return null; } };

  // Figura de um quadro, já pronta para desenhar. Fica guardada até o arquivo mudar (onVaultChange).
  async function figura(nome) {
    const guardadas = ctx.figuras, rel = `${QUADROS_DIR}/${nome}`;
    if (guardadas.has(rel)) return guardadas.get(rel);
    try {
      const { url, mtime } = await ctx.api.vault.image(rel), img = new Image();
      img.src = url;
      await img.decode();
      guardadas.set(rel, { img, versao: mtime });
      return guardadas.get(rel);
    } catch { return null; } // vira aviso em quarto.js
  }
  // O que as notas citam fora delas: móveis desenhados por peças e figuras dos quadros.
  async function lerExtras(...textos) {
    const u = usados(...textos), modelos = new Map(), imagens = new Map();
    await Promise.all([
      ...u.tipos.map(async (t) => { const nota = await texto(`${MODELOS_DIR}/${t}.md`); if (nota !== null) modelos.set(t, lerModelo(nota)); }),
      ...u.imagens.map(async (n) => { const f = await figura(n); if (f) imagens.set(n, f); }),
    ]);
    return { modelos, imagens };
  }

  async function load() {
    if (!ctx || !ctx.scene) return;
    const token = (ctx.loadToken = (ctx.loadToken || 0) + 1);
    const soReforma = ctx.mudouReforma;
    ctx.mudouReforma = false;
    const base = await texto(QUARTO_PATH), nova = ctx ? await texto(REFORMA_PATH) : null;
    if (!ctx || token !== ctx.loadToken) return;
    if (base === null) {
      ctx.modelos = null;
      ctx.model = null;
      showMsg('Ainda não existe a nota Quarto/Quarto.md no cofre. O formato está em Quarto/CLAUDE.md.');
      return;
    }
    const extras = await lerExtras(base, nova || '');
    if (!ctx || token !== ctx.loadToken) return;
    const normal = lerQuarto(base, extras), r = nova === null ? null : lerReforma(base, nova, extras);
    const ruim = [normal, r].find((m) => m && !m.ok);
    if (ruim) { showAvisos(ruim.avisos); showMsg(ruim.erro); return; }
    showMsg('');
    showMudancas(r ? r.mudancas : []);
    ctx.mudancas = r ? r.mudancas : [];
    // no Reformado, a câmera vira para onde mudou: ao abrir, o que difere do quarto de hoje; depois, só a mudança nova
    const lado = soReforma ? 'reformado' : ctx.lado, antes = ctx.modelos && ctx.modelos.reformado;
    const foco = r && lado === 'reformado' ? ondeMuda(antes || r.antes, r.depois) : null;
    ctx.modelos = { normal, reformado: r ? r.depois : null };
    if (foco && (soReforma || !ctx.voltou)) ctx.scene.olhar(foco);
    ctx.voltou = false;
    mostrarLado(lado);
  }

  function schedule(ms = 300) {
    if (!ctx) return;
    clearTimeout(ctx.timer);
    ctx.timer = setTimeout(load, ms);
  }

  // A cena nasce com a aba e fecha depois de um tempo escondida; ao voltar, abre no mesmo lugar.
  async function abreCena() {
    if (ctx.scene || ctx.abrindo) return;
    ctx.abrindo = true;
    try {
      const { createScene } = await import('../../lib/quarto-cena.js');
      if (!ctx) return;
      ctx.scene = createScene(ctx.hostEl, {
        onSelect: (item) => { if (!ctx) return; ctx.selId = item ? item.id : null; showCard(item); },
        onError: (msg) => showMsg(msg),
        onVolta: () => { fechaCena(); showMsg(''); abreCena(); },
        onPronto: () => { if (ctx) { clearTimeout(ctx.esperaTimer); ctx.esperaEl.classList.remove('is-on'); } },
      });
    } catch (err) {
      showMsg(`O 3D não abriu nesta máquina (${err && err.message ? err.message : 'WebGL indisponível'}).`);
      return;
    } finally { if (ctx) ctx.abrindo = false; }
    // na primeira vez depois de uma atualização, preparar os shaders leva um instante: aí avisa, em vez de um palco vazio
    ctx.esperaTimer = setTimeout(() => { if (ctx) ctx.esperaEl.classList.add('is-on'); }, 350);
    const cena = ctx.scene;
    if (ctx.camera) { cena.camera = ctx.camera; ctx.voltou = true; } else cena.setView(guardado(KEY_VISTA, VISTAS, '3d'));
    cena.setLuz(guardado(KEY_LUZ, LUZES, 'dia'));
    cena.pause(ctx.el.hidden);
    await load();
  }
  function fechaCena() {
    if (!ctx || !ctx.scene) return;
    ctx.camera = ctx.scene.camera;
    ctx.selId = null;
    showCard(null);
    ctx.scene.destroy();
    ctx.scene = null;
    ctx.figuras.clear();
  }

  return {
    id: 'quarto',
    title: 'Quarto',
    icon,

    async mount(el, api) {
      const vista = guardado(KEY_VISTA, VISTAS, '3d');
      const luz = guardado(KEY_LUZ, LUZES, 'dia');
      ctx = { api, el, scene: null, model: null, modelos: null, mudancas: [], figuras: new Map(), lado: guardado(KEY_LADO, LADOS, 'reformado'), camera: null, selId: null, timer: null, cardTimer: null, offs: [] };
      ctx.hostEl = h('div', { class: 'qt-host' });
      ctx.msgEl = h('p', { class: 'qt-msg', hidden: true });
      ctx.cardEl = h('div', { class: 'qt-card', role: 'status', 'aria-live': 'polite', hidden: true });
      ctx.avisosEl = h('p', { class: 'qt-avisos', hidden: true });
      const vistaSeg = seg('Vista', VISTAS, vista, (v) => { vistaSeg.setOn(v); localStorage.setItem(KEY_VISTA, v); if (ctx.scene) ctx.scene.setView(v); });
      const luzSeg = seg('Luz', LUZES, luz, (v) => { luzSeg.setOn(v); localStorage.setItem(KEY_LUZ, v); if (ctx.scene) ctx.scene.setLuz(v); });
      ctx.ladoSeg = seg('Quarto', LADOS, ctx.lado, (v) => { if (ctx.lado === v) return; localStorage.setItem(KEY_LADO, v); mostrarLado(v); });
      const hint = h('p', { class: 'qt-hint', text: 'Arraste para girar · roda aproxima · clique num móvel' });
      ctx.esperaEl = h('p', { class: 'qt-espera', text: 'Montando o quarto…' });
      ctx.listaEl = h('ul', { class: 'qt-mud-lista' });
      ctx.contaEl = h('span', { class: 'qt-mud-conta num' });
      ctx.mudancasEl = h('section', { class: 'qt-mudancas is-fora', 'aria-label': 'O que muda na reforma', hidden: true },
        h('header', { class: 'qt-mud-topo' }, h('h2', { class: 'qt-mud-titulo', text: 'O que muda' }), ctx.contaEl,
          h('button', { type: 'button', class: 'btn btn-ghost qt-mud-abrir', text: 'Abrir no Obsidian', onClick: () => ctx && ctx.api.vault.openInObsidian(REFORMA_PATH) })),
        ctx.listaEl);
      el.classList.add('qt-aba');
      el.replaceChildren(
        h('div', { class: 'qt-stage' }, ctx.hostEl, h('div', { class: 'qt-top' }, ctx.ladoSeg, vistaSeg, luzSeg), ctx.cardEl, hint, ctx.esperaEl, ctx.msgEl),
        ctx.avisosEl, ctx.mudancasEl);
      ctx.offs.push(() => { if (ctx.scene) ctx.scene.destroy(); });
      // aba escondida: o desenho para na hora e, depois de um tempo, a cena fecha
      const mo = new MutationObserver(() => {
        if (!ctx) return;
        clearTimeout(ctx.fechaTimer);
        if (ctx.scene) ctx.scene.pause(el.hidden);
        if (el.hidden) ctx.fechaTimer = setTimeout(fechaCena, FECHA_MS); else abreCena();
      });
      mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
      ctx.offs.push(() => mo.disconnect());
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onTheme = () => setTimeout(() => { if (ctx && ctx.scene) ctx.scene.retheme(); }, 50);
      mq.addEventListener('change', onTheme);
      ctx.offs.push(() => mq.removeEventListener('change', onTheme));
      // ganchos da tela de teste (só leem ou mudam a vista; nada grava)
      window.__quarto = {
        ready: () => !!(ctx && ctx.model && ctx.scene && ctx.scene.aberta),
        stats: () => (ctx && ctx.scene ? ctx.scene.stats() : null),
        vista: (v) => { vistaSeg.setOn(v); ctx.scene.setView(v); },
        luz: (v) => { luzSeg.setOn(v); ctx.scene.setLuz(v); },
        lado: (v) => mostrarLado(v),
        fecha: () => fechaCena(),
        abre: () => abreCena(),
        selecionar: (v) => ctx.scene.selectId(v),
        limpar: () => ctx.scene.clear(),
        camera: (pos, alvo, fov) => ctx.scene.setCamera(pos, alvo, fov),
        cena: () => (ctx ? ctx.scene : null),
        avisos: () => (ctx && ctx.model ? ctx.model.avisos : null),
        mudancas: () => (ctx ? ctx.mudancas : null),
        itens: () => (ctx && ctx.model ? ctx.model.moveis.map((m) => m.id) : null),
        item: (v) => (ctx && ctx.model ? { sala: ctx.model.quarto, item: ctx.model.moveis.find((m) => m.id === v) || null } : null),
      };
      ctx.offs.push(() => { delete window.__quarto; });
      await abreCena();
    },

    unmount() {
      if (!ctx) return;
      for (const x of ['timer', 'cardTimer', 'listaTimer', 'esperaTimer', 'fechaTimer']) clearTimeout(ctx[x]);
      for (const off of ctx.offs) { try { off(); } catch { /* já saiu */ } }
      ctx = null;
    },

    onVaultChange(paths) {
      if (!ctx) return;
      const daPasta = (p) => p.startsWith(`${MODELOS_DIR}/`) || p.startsWith(`${QUADROS_DIR}/`);
      for (const p of paths) ctx.figuras.delete(p);
      if (!paths.some((p) => p === QUARTO_PATH || p === REFORMA_PATH || daPasta(p) || p === 'Quarto' || !/\.\w+$/.test(p))) return;
      if (paths.includes(REFORMA_PATH)) ctx.mudouReforma = true; // mostra o resultado no Reformado
      schedule(300);
    },
  };
}

export default abaQuarto();
