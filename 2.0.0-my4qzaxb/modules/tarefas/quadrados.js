// O quadro da aba Tarefas em quadrados (1.39.0): caixas simples (lib/quadro.js) com um quadrado por tarefa, todos do mesmo tamanho.
// Arrastar (pointer events, como na Semana da Agenda): o próprio quadrado vira a vaga e anda na caixa, uma cópia segue o mouse e só
// grava depois de pousar. Com um na mão aparece embaixo a barra de etapas (Para fazer, Fazendo, Em espera, Feito).
// O visual está no style.css (parte "Quadrados"). `T` é o que a aba empresta (ver quadroDe no module.js).
import { h } from '../../lib/dom.js';
import { completeThen, EASE } from '../../lib/fluido.js';
import { categoryLabel, dueLabel } from '../../lib/organizador.js';
import { partesDoQuadro, categoriaAoSoltar, queFaltam, repartir, faixaDaEtapa, lugarMaisPerto, ETAPAS, VAO, BEIRA } from '../../lib/quadro.js';
import { offerUndo } from '../../lib/desfazer.js';

const LIMIAR = 5; // px até o clique virar arraste
const TOQUE_LONGO = 380; // ms segurando o dedo até o quadrado sair do lugar (celular)
const BORDA = 64; // px perto da borda em que a página rola sozinha durante o arraste
const LINHAS = 6; // subtarefas desenhadas; o quadrado mostra as que couberem
const PEQUENO = 0.42; // tamanho dele em cima da barra de etapas, para não tapar o nome da etapa
const parado = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Espera a animação, mas com limite: painel fechado no meio dela para as animações, e a gravação não pode esperar ele abrir de novo.
const animar = (el, quadros, ms) => Promise.race([el.animate(quadros, { duration: ms, easing: EASE, fill: 'forwards' }).finished.catch(() => {}), new Promise((r) => setTimeout(r, ms + 100))]);
// Subtarefa vinda do Obsidian pode trazer "📅 data ✅ data" no texto: aqui, só o que está escrito.
const semDatas = (t) => t.replace(/\s(?:📅|✅)️?\s*\d{4}-\d{2}-\d{2}(?=\s|$)/gu, '').trim() || t;

export function criarQuadro(T) {
  const dono = new WeakMap(); // quadrado -> { task, parte }
  const zonas = new WeakMap(); // caixa, Feito ou etapa da barra -> { parte, col, lista }
  const medidor = new ResizeObserver(() => medir()); // olha o painel, que não muda de tamanho por causa do quadro
  let mao = null; // quadrado na mão
  let pousando = 0; // os que ainda não chegaram (ou não gravaram): dá para pegar outro enquanto isso
  let novo = null; // quadrado em branco sendo escrito: { parte, el, campo }

  // Quadrados do mesmo tamanho em todas as caixas, preenchendo a largura (o espaço da barra de rolagem é fixo: ver style.css).
  function medir() {
    const quadro = T.ctx().el.querySelector('.tk-quadro');
    if (!quadro || !quadro.clientWidth) return; // aba escondida
    const caixas = [...quadro.querySelectorAll('.tk-parte')];
    const { lado, colunas, cresce } = repartir(quadro.clientWidth, caixas.map((c) => Number(c.dataset.n)), quadro.dataset.modo);
    quadro.style.setProperty('--lado', `${lado}px`);
    caixas.forEach((c, i) => { c.style.setProperty('--k', String(colunas[i])); c.style.flexGrow = cresce[i] ? String(colunas[i]) : '0'; });
  }

  // Quadrado -----------------------------------------------------------------------------------------
  const pintar = (cat) => (cat ? `--cat: var(--cat-${cat})` : null);

  function prazo(task) {
    const p = task.done ? null : dueLabel(task.due, T.hoje());
    if (!p) return null;
    const dias = T.diasAtras(task.due);
    const texto = p.tone === 'late' ? (dias === 1 ? 'era ontem' : `atrasada ${dias} dias`) : p.text;
    return h('span', { class: `tk-prazo is-${p.tone}`, title: `Prazo: ${T.dia(task.due)}`, text: texto });
  }

  function lista(task) {
    const hoje = T.hoje();
    return h('ul', { class: 'tk-linhas' }, queFaltam(task.subtasks).slice(0, LINHAS).map((s) => {
      const p = dueLabel(s.due, hoje);
      const li = h('li', { title: semDatas(s.text) },
        h('button', {
          class: 'tk-caixinha', type: 'button', role: 'checkbox', 'aria-checked': 'false', 'aria-label': `Marcar ${semDatas(s.text)}`,
          onClick: (e) => {
            e.stopPropagation();
            if (li.classList.contains('is-marcada')) return;
            li.classList.add('is-marcada'); // marca, a linha se fecha e só depois grava (que redesenha o quadro)
            setTimeout(() => T.rodar(() => T.ctx().org.toggleSubtask(task, s.i)), parado() ? 0 : 420);
          },
        }),
        h('span', { class: 'tk-linha-txt', text: semDatas(s.text) }),
        p ? h('small', { class: `tk-linha-prazo is-${p.tone}`, title: `Prazo: ${T.dia(s.due)}`, text: p.text }) : null);
      return li;
    }));
  }

  function quadrado(task, parte) {
    const { api, org } = T.ctx();
    const total = task.subtasks.length;
    const feitas = task.subtasks.filter((s) => s.done).length;
    const faltam = total > feitas;
    const obs = !faltam && task.notes.length ? task.notes[0] : null;
    const el = h('article', {
      class: `tk-card tk-quad${faltam || obs ? ' tem-mais' : ''}`,
      tabindex: '0', 'aria-label': task.title, 'data-key': task.title, dataset: { col: task.column }, style: pintar(task.category),
      onClick: () => T.abrir(task),
      onKeydown: (e) => { if (e.key === 'Enter' && e.target === el) T.abrir(task); },
    },
    h('div', { class: 'tk-topo' },
      h('button', {
        class: 'tk-check', type: 'button', title: 'Concluir', 'aria-label': `Concluir ${task.title}`,
        onClick: async (e) => {
          e.stopPropagation();
          let snap = null;
          if (await T.rodar(async () => { snap = await completeThen(el, () => org.toggleTask(task)); })) offerUndo(api, org, snap, `Concluída: ${T.curto(task.title)}`);
        },
      }),
      task.column !== 'para-fazer' ? h('span', { class: `tk-etapa is-${task.column}`, text: T.colTitulo(task.column) }) : null,
      task.category && parte.mostraCategoria ? h('span', { class: 'tk-assunto', text: categoryLabel(task.category) }) : null),
    h('p', { class: 'tk-escrito', title: task.title }, h('span', { class: 'tk-title', text: task.title })),
    faltam ? lista(task) : obs ? h('p', { class: 'tk-obs', text: obs }) : null,
    h('div', { class: 'tk-pe' },
      prazo(task),
      task.star === T.hoje() ? h('span', { class: 'tk-marca is-hoje', title: 'Prioridade de hoje', text: '★ hoje' }) : null,
      task.prio === 'alta' ? h('span', { class: 'tk-marca is-alta', title: 'Prioridade alta', text: '↑ alta' }) : null,
      task.prio === 'baixa' ? h('span', { class: 'tk-marca', title: 'Prioridade baixa', text: '↓ baixa' }) : null,
      total ? h('span', { class: 'tk-marca', title: 'Subtarefas feitas', text: `${feitas} de ${total}` }) : null),
    h('button', {
      class: `tk-pin-btn${task.pin ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(!!task.pin),
      title: task.pin ? 'Tirar da pílula' : 'Mostrar na pílula', 'aria-label': task.pin ? 'Tirar da pílula' : 'Mostrar na pílula', text: '📌',
      onClick: (e) => { e.stopPropagation(); T.rodar(() => org.togglePin(task)); },
    }));
    dono.set(el, { task, parte });
    return el;
  }

  // Quadrado em branco: escreve direto na caixa, e a tarefa já nasce na categoria certa --------------------
  function escrever(parte) {
    preparar(parte, novo ? novo.campo.value : ''); // já escrevia em outra caixa: o texto vem junto
    T.redesenhar();
  }

  function preparar(parte, texto) {
    const campo = h('textarea', { class: 'tk-campo', rows: '3', maxlength: '300', 'aria-label': `Nova tarefa em ${parte.titulo}`, placeholder: 'Escreva a tarefa…', 'data-keep-esc': '' });
    const previa = h('div', { class: 'tk-pe tk-novo-previa', 'aria-live': 'polite' });
    const cat = parte.nova || T.soUma(); // filtrando uma categoria só, a tarefa nasce nela
    const el = h('article', { class: 'tk-quad is-escrevendo', 'data-key': `+${parte.id}`, dataset: { col: 'escrevendo' }, style: pintar(cat) },
      campo, previa, h('span', { class: 'tk-dica', text: 'Enter cria · Esc desiste' }));
    // Sai só este nó: o clique que tirou o foco daqui pode ser em outro quadrado, e redesenhar tudo comeria o clique.
    const largar = () => {
      if (novo !== eu) return;
      novo = null;
      if (parado() || !el.isConnected) el.remove();
      else animar(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.95)' }], 160).then(() => el.remove());
    };
    const desenhar = () => {
      const lido = campo.value.trim() ? T.ler(campo.value) : null;
      const c = (lido && lido.category) || cat;
      if (c) el.style.setProperty('--cat', `var(--cat-${c})`); else el.style.removeProperty('--cat');
      previa.replaceChildren(...(lido ? entendido(lido) : []));
    };
    const eu = { parte: parte.id, el, campo, desenhar };
    campo.value = texto;
    campo.addEventListener('input', desenhar);
    campo.addEventListener('blur', () => { if (!eu.mexendo && !campo.value.trim()) largar(); });
    campo.addEventListener('keydown', async (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); campo.value = ''; largar(); return; }
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const escrito = campo.value.replace(/\s+/g, ' ').trim();
      if (!escrito) { largar(); return; }
      const lido = T.ler(escrito);
      if (!lido.title) { T.ctx().api.ui.toast('Escreva o título da tarefa.', { type: 'error' }); return; }
      campo.value = ''; // continua aberto para a próxima; se a gravação falhar, o texto volta
      desenhar();
      const { org, board } = T.ctx();
      const ok = await T.rodar(() => org.addTask({ title: lido.title, due: lido.due, prio: lido.prio, star: lido.star, pin: lido.pin, category: lido.category || cat, tags: lido.tags }, 'para-fazer', Infinity, board));
      if (!ok && !campo.value) { campo.value = escrito; desenhar(); campo.focus(); }
    });
    novo = eu;
  }

  // O que ele entendeu do que está sendo escrito (prazo, prioridade, categoria).
  function entendido(lido) {
    const p = dueLabel(lido.due, T.hoje());
    return [
      p ? h('span', { class: `tk-prazo is-${p.tone}`, text: T.quando(lido.due) }) : null,
      lido.prio === 'alta' ? h('span', { class: 'tk-marca is-alta', text: '↑ alta' }) : null,
      lido.category ? h('span', { class: 'tk-assunto', text: categoryLabel(lido.category) }) : null,
    ].filter(Boolean);
  }

  // Caixas ----------------------------------------------------------------------------------------------------
  function caixa(parte) {
    const tarefas = T.tarefas().filter((t) => ETAPAS.includes(t.column) && T.passa(t) && parte.tem(t));
    const escrevendo = novo && novo.parte === parte.id;
    const grade = h('div', { class: 'tk-grade' }, ETAPAS.flatMap((e) => (e === 'escrevendo' ? (escrevendo ? [novo.el] : []) : tarefas.filter((t) => t.column === e).map((t) => quadrado(t, parte)))));
    const el = h('section', { class: 'tk-parte', dataset: { parte: parte.id, n: tarefas.length + (escrevendo ? 1 : 0) }, 'aria-label': parte.titulo },
      h('header', { class: 'tk-parte-topo' },
        parte.cor ? h('i', { class: 'tk-ponto', style: pintar(parte.cor) }) : null,
        h('h2', { text: parte.titulo }), h('span', { class: 'tk-count', text: String(tarefas.length) }),
        h('button', { class: 'icon-btn tk-nova', type: 'button', title: `Nova tarefa em ${parte.titulo}`, 'aria-label': `Nova tarefa em ${parte.titulo}`, text: '+', onClick: () => escrever(parte) })),
      grade, h('p', { class: 'tk-vazio', text: 'Nada por aqui' }));
    zonas.set(el, { parte, lista: grade });
    return el;
  }

  // O quadrado na mão ------------------------------------------------------------------------------------------
  // A barra de etapas fica presa na tela, no pé do painel, e não no quadro, que muda de altura.
  function abrirBarra(painel, etapaDele) {
    const b = painel.getBoundingClientRect();
    const alvos = ['para-fazer', 'fazendo', 'em-espera', 'feito'].filter((col) => col !== etapaDele).map((col) => {
      const alvo = h('span', { class: 'tk-doca-alvo', dataset: { col }, text: T.colTitulo(col) });
      zonas.set(alvo, { parte: null, col });
      return alvo;
    });
    const el = h('div', { class: 'tk-doca', 'aria-hidden': 'true', style: `left: ${b.left + b.width / 2}px; bottom: ${innerHeight - Math.min(innerHeight, b.bottom) + 16}px` }, alvos);
    document.body.append(el);
    return { el, fechar() { el.classList.add('is-saindo'); setTimeout(() => el.remove(), 280); } };
  }

  function levantar(el, x, y) {
    const { task, parte: parteDeCasa } = dono.get(el);
    const quadro = el.closest('.tk-quadro');
    const rolagem = el.closest('.panel-body') || document.scrollingElement;
    const r = el.getBoundingClientRect();
    const lado = parseFloat(quadro.style.getPropertyValue('--lado')) || r.height;
    const casa = { lista: el.parentNode, depois: el.nextSibling };
    // Com ele na mão, nenhuma caixa empurra outra: a que enche ou esvazia mudaria de altura, e o alvo fugiria de debaixo do mouse.
    // Só crescem as da última fileira, que têm embaixo apenas o Feito.
    const caixas = [...quadro.querySelectorAll('.tk-parte')];
    const alturas = caixas.map((c) => c.getBoundingClientRect().height);
    const ultima = Math.max(...caixas.map((c) => c.offsetTop));
    caixas.forEach((c, i) => { c.style.minHeight = `${alturas[i]}px`; });
    const mapa = new Map(); // caixa -> os outros quadrados dela, onde este pode cair e se há lugar
    const lugaresDe = (cx, grade) => {
      if (!mapa.has(cx)) {
        const outros = [...grade.children].filter((c) => c !== el);
        const colunas = getComputedStyle(grade).gridTemplateColumns.split(' ').length;
        const fileiras = Math.floor((cx.getBoundingClientRect().bottom - BEIRA - grade.getBoundingClientRect().top + VAO + 1) / (lado + VAO));
        mapa.set(cx, { outros, colunas, faixa: faixaDaEtapa(outros.map((c) => c.dataset.col), task.column), cheia: outros.length >= colunas * fileiras && cx.offsetTop < ultima });
      }
      return mapa.get(cx);
    };
    lugaresDe(el.closest('.tk-parte'), casa.lista);
    const copia = el.cloneNode(true);
    copia.removeAttribute('data-key');
    copia.classList.add('is-na-mao');
    Object.assign(copia.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px`, transformOrigin: `${x - r.left}px ${y - r.top}px` }); // encolhe em volta da mão
    copia.style.setProperty('--pequeno', `translateY(${-Math.round((r.bottom - y) * PEQUENO + 30)}px) scale(${PEQUENO})`); // e fica acima dela
    const barra = abrirBarra(rolagem, task.column);
    document.body.append(copia);
    el.classList.add('is-dragging');

    let px = x; let py = y; let quadroRaf = 0; let antes = 0; let aceso = null;
    let alvo = { parte: parteDeCasa, lugar: null }; // { parte, col, lugar, zona, semVaga }
    const calmo = parado();

    const mudarVaga = (grade, ref) => {
      if (el.parentNode === grade && (el.nextSibling === ref || ref === el)) return;
      grade.insertBefore(el, ref);
    };
    const naBarra = () => !!alvo.zona && barra.el.contains(alvo.zona);
    const mirar = (novoAlvo) => {
      alvo = novoAlvo;
      if (aceso !== (alvo.zona || null)) { if (aceso) aceso.classList.remove('is-over'); aceso = alvo.zona || null; if (aceso) aceso.classList.add('is-over'); }
      copia.classList.toggle('is-pequeno', naBarra());
      const c = alvo.parte ? categoriaAoSoltar(alvo.parte, task) : undefined;
      const cat = c === undefined ? task.category : c; // a cor já mostra a categoria que ele vai ganhar
      if (cat) copia.style.setProperty('--cat', `var(--cat-${cat})`); else copia.style.removeProperty('--cat');
    };
    const paraCasa = () => mudarVaga(casa.lista, casa.depois);
    const desistir = () => { paraCasa(); mirar({ parte: parteDeCasa, lugar: null }); };
    const procurar = () => {
      // A cópia fica debaixo do mouse (é dela o cursor de mão fechada, e nenhum outro acende na passagem): olha o que há atrás.
      const embaixo = document.elementsFromPoint(px, py).find((e) => !copia.contains(e));
      const aqui = !!embaixo && (quadro.contains(embaixo) || barra.el.contains(embaixo));
      const zona = aqui ? embaixo.closest('.tk-doca-alvo, .tk-parte, .tk-done') : null;
      if (!zona) { if (!aqui) desistir(); return; } // entre as caixas: fica onde estava
      const { parte, col, lista: grade } = zonas.get(zona);
      if (!parte) { paraCasa(); mirar({ parte: null, col, lugar: 0, zona }); return; } // uma etapa da barra, ou Feito
      const { outros, colunas, faixa, cheia } = lugaresDe(zona, grade);
      const base = grade.getBoundingClientRect();
      const i = lugarMaisPerto(faixa, colunas, lado, r.left + r.width / 2 + px - x - base.left, r.top + r.height / 2 + py - y - base.top);
      if (cheia) paraCasa(); else mudarVaga(grade, outros[i] || null);
      mirar({ parte, col: task.column, lugar: i - faixa.de, zona, semVaga: cheia });
    };
    // Perto da borda de cima ou de baixo, a página rola sozinha (em cima da barra de etapas, não).
    const forca = () => {
      const b = rolagem.getBoundingClientRect();
      const topo = Math.max(0, b.top); const pe = Math.min(innerHeight, b.bottom);
      if (naBarra()) return 0;
      return py < topo + BORDA ? -(1 - Math.max(0, py - topo) / BORDA) : py > pe - BORDA ? 1 - Math.max(0, pe - py) / BORDA : 0;
    };
    const rolar = (t) => {
      const dt = antes ? Math.min(48, t - antes) : 16;
      const y0 = rolagem.scrollTop;
      const f = forca();
      if (f) rolagem.scrollBy({ top: f * dt * 0.9, behavior: 'instant' });
      quadroRaf = f && rolagem.scrollTop !== y0 ? requestAnimationFrame(rolar) : 0;
      antes = quadroRaf ? t : 0;
    };
    // A página rolou debaixo dele. Direto no evento, e não num rAF: ali a vaga mudaria depois de o flip() ter passado, e os
    // vizinhos apareceriam um quadro no lugar final antes de deslizar.
    const roda = () => { if (mao) procurar(); };
    rolagem.addEventListener('scroll', roda, { passive: true });
    copia.addEventListener('wheel', (e) => rolagem.scrollBy({ top: e.deltaY, behavior: 'instant' }), { passive: true }); // a cópia está fora do painel: a roda não chegaria nele

    // Soltou: ele voa da mão até `d` (um lugar da tela) e a cópia some lá.
    const largar = () => {
      cancelAnimationFrame(quadroRaf); rolagem.removeEventListener('scroll', roda); barra.fechar();
      mao = null; pousando += 1;
      copia.classList.add('is-pousando');
    };
    const voar = (d, sumindo = false) => {
      if (calmo) return Promise.resolve();
      const de = { translate: copia.style.translate || '0px 0px', transform: getComputedStyle(copia).transform, opacity: 1 };
      const ate = sumindo
        ? { translate: `${d.left + d.width / 2 - x}px ${d.top + Math.min(d.height, 60) / 2 - y}px`, transform: 'scale(.15)', opacity: 0 }
        : { translate: `${d.left - r.left}px ${d.top - r.top}px`, transform: 'none', opacity: 1 };
      return animar(copia, [de, ate], 280);
    };
    const fim = (vaga) => {
      copia.remove();
      vaga.classList.remove('is-dragging');
      if (aceso) aceso.classList.remove('is-over');
      if (!mao) for (const c of caixas) c.style.minHeight = '';
      T.retomar();
    };
    // Com a vaga à vista (ou sumindo em Feito): pousa e só depois grava, que redesenha o quadro. Assim nada pisca.
    const pousar = async (gravar, em = null) => {
      largar();
      await voar((em || el).getBoundingClientRect(), !!em);
      pousando -= 1;
      if (gravar) await gravar();
      fim(el);
    };
    // Sem vaga à vista (etapa da barra, ou caixa cheia): grava, e voa para o lugar que ganhou no quadro já redesenhado.
    const gravarEVoar = async (gravar) => {
      largar();
      pousando -= 1; // deixa o quadro se redesenhar
      await gravar();
      pousando += 1;
      const ctx = T.ctx();
      const nele = ctx ? [...ctx.el.querySelectorAll('.tk-quad')].filter((q) => dono.has(q) && q.dataset.key === task.title) : [];
      const vaga = nele.find((q) => q === el || dono.get(q).task.column === alvo.col) || nele[0] || null;
      if (vaga) { vaga.classList.add('is-dragging'); await voar(vaga.getBoundingClientRect()); } else await voar(copia.getBoundingClientRect(), true); // o filtro esconde: some ali mesmo
      pousando -= 1;
      fim(vaga || el);
    };
    return {
      seguir(nx, ny) { px = nx; py = ny; copia.style.translate = `${px - x}px ${py - y}px`; procurar(); if (!quadroRaf && forca()) quadroRaf = requestAnimationFrame(rolar); },
      devolver() { desistir(); pousar(null); },
      soltar() {
        const { parte, col, lugar, zona, semVaga } = alvo;
        if (lugar === null || (parte && !semVaga && el.parentNode === casa.lista && el.nextSibling === casa.depois)) { desistir(); pousar(null); return; }
        const gravar = () => T.mover(task, col, lugar, parte, parte ? categoriaAoSoltar(parte, task) : undefined);
        if (col === 'feito') pousar(gravar, zona); else if (!parte || semVaga) gravarEVoar(gravar); else pousar(gravar);
      },
    };
  }

  function aoPegar(e) {
    if (mao || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.target.closest('.tk-quad');
    if (!el || !dono.has(el) || e.target.closest('button, textarea, a')) return;
    const x0 = e.clientX; const y0 = e.clientY;
    const dedo = e.pointerType === 'touch';
    let espera = 0;
    const pegar = (x, y) => {
      // O quadro pode ter se redesenhado entre apertar e mover (uma gravação que terminou): pega o quadrado novo da mesma tarefa.
      const vivo = el.isConnected ? el : [...T.ctx().el.querySelectorAll('.tk-quad')].find((p) => dono.has(p) && p.dataset.key === el.dataset.key);
      if (!vivo) { fim(); return; }
      mao = levantar(vivo, x0, y0);
      mao.seguir(x, y);
    };
    const mover = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!dedo && !ev.buttons) { cancelar(ev); return; } // soltou o botão fora da janela
      if (!mao) {
        const andou = Math.hypot(ev.clientX - x0, ev.clientY - y0);
        if (dedo) { if (andou > 10) fim(); return; } // o dedo andou antes do tempo: é rolagem
        if (andou < LIMIAR) return;
        pegar(ev.clientX, ev.clientY);
        return;
      }
      mao.seguir(ev.clientX, ev.clientY);
    };
    const segurar = (ev) => { if (mao) ev.preventDefault(); }; // com ele na mão, o dedo não rola a página nem abre menu
    const fim = () => {
      clearTimeout(espera);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', cima);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('keydown', tecla, true);
      window.removeEventListener('touchmove', segurar);
      window.removeEventListener('contextmenu', segurar);
    };
    const semClique = (aindaPreso) => { // o soltar também gera um clique, que abriria o editor (no Esc, o botão ainda vai soltar)
      const calar = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      const passou = () => setTimeout(() => window.removeEventListener('click', calar, true), 0);
      window.addEventListener('click', calar, { capture: true, once: true });
      if (aindaPreso) window.addEventListener('pointerup', passou, { once: true }); else passou();
    };
    const cima = (ev) => { if (ev.pointerId !== e.pointerId) return; fim(); if (mao) { semClique(); mao.soltar(); } };
    const cancelar = (ev) => { if (ev.pointerId !== e.pointerId) return; fim(); if (mao) mao.devolver(); };
    const tecla = (ev) => { if (ev.key === 'Escape' && mao) { ev.preventDefault(); ev.stopPropagation(); fim(); semClique(true); mao.devolver(); } };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', cima);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('keydown', tecla, true);
    if (dedo) {
      window.addEventListener('touchmove', segurar, { passive: false });
      window.addEventListener('contextmenu', segurar);
      espera = setTimeout(() => pegar(x0, y0), TOQUE_LONGO);
    }
  }

  return {
    get ocupada() { return !!mao || pousando > 0; },
    fechar() { medidor.disconnect(); },
    medir, // desenhado com a aba escondida, nada tinha largura
    // O quadro inteiro. `modo` = trabalho | categoria | junto.
    desenhar(modo) {
      const partes = partesDoQuadro(modo, T.tarefas().filter(T.passa), T.filtro());
      for (const p of partes) p.mostraCategoria = modo !== 'categoria' && p.id !== 'trabalho';
      if (novo && !partes.some((p) => p.id === novo.parte)) { // a caixa sumiu (filtro, outra divisão): o texto muda para a primeira
        const texto = novo.campo.value;
        novo = null;
        if (texto.trim()) preparar(partes[0], texto);
      }
      const feito = T.feito();
      zonas.set(feito, { parte: null, col: 'feito' });
      const el = h('div', { class: 'tk-quadro', dataset: { modo } }, partes.map(caixa), feito);
      el.addEventListener('pointerdown', aoPegar);
      return el;
    },
    // Redesenhar troca os nós: o quadrado que está sendo escrito continua com o texto, o cursor e o foco.
    antesDeTrocar() { if (novo) { novo.mexendo = true; novo.foco = document.activeElement === novo.campo; } },
    depoisDeTrocar() {
      if (novo) novo.desenhar();
      medir();
      const painel = T.ctx().el.closest('.panel-body');
      if (painel) medidor.observe(painel); // o mesmo sempre: observar de novo não repete
      if (!novo) return;
      novo.mexendo = false;
      if (novo.foco || !novo.jaAbriu) novo.campo.focus({ preventScroll: !!novo.jaAbriu });
      novo.jaAbriu = true;
    },
  };
}
