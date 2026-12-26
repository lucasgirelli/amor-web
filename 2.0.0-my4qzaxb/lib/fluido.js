// Fluido (1.24.0, pedido do Lucas: "deixar o projeto todo fluido", no estilo de um vídeo do Instagram).
// Utilitários de movimento usados pelo shell e pelas abas. Tudo respeita o "menos movimento" do Windows
// (prefers-reduced-motion) e nada fica animando parado: só roda quando algo muda ou o Lucas mexe.
//
// - enter(el): entrada de uma aba (o conteúdo sobe e aparece, cartões um depois do outro, números contam).
// - flip(container): os itens com data-key deslizam do lugar antigo para o novo quando a aba se redesenha
//   (tarefa que muda de coluna, ideia que sobe na lista). Itens novos aparecem com um leve zoom.
// - settle(el): pequena "batida" de confirmação (ex.: o cartão concluído).
// - countUp(el): número que conta até o valor.
// - revelar(el, mudar): a aparência nova abre em círculo a partir de `el` (1.51.0).

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'cubic-bezier(.16, 1, .3, 1)'; // sai rápido e assenta devagar (tipo mola, sem quicar)

// Entrada de aba ------------------------------------------------------------------------------------
const STAGGER = [
  '.card', '.tk-col', '.tk-done', '.tk-card', '.id-card', '.ag2-card', '.mem-row', '.rt-card',
  '.cr-face', '.hj-task', '.id-filters', '.tk-filter', '.tk-boards', '.ag-bar', '.mp-wrap',
].join(',');
const MAX_STAGGER = 14;

export function enter(el) {
  if (!el || reduce()) return;
  el.classList.remove('fx-enter');
  void el.offsetWidth; // reinicia a animação
  el.classList.add('fx-enter');
  // Só o nível de fora sobe (a coluna, não cada cartão dela); passou do limite, sobe junto com o último.
  let i = 0;
  for (const c of el.querySelectorAll(STAGGER)) {
    if (c.closest('[hidden]') || !c.getClientRects().length) continue;
    if (c.parentElement && c.parentElement.closest('.fx-rise')) continue;
    c.style.setProperty('--fx-i', String(Math.min(i++, MAX_STAGGER)));
    c.classList.add('fx-rise');
  }
  for (const n of el.querySelectorAll('[data-count], .folhinha-num, .id-count .num, .mem-count .num, .hj-w-temp')) countUp(n);
  clearTimeout(el._fxTimer);
  el._fxTimer = setTimeout(() => {
    el.classList.remove('fx-enter');
    for (const c of el.querySelectorAll('.fx-rise')) { c.classList.remove('fx-rise'); c.style.removeProperty('--fx-i'); }
  }, 900);
}

// Número que conta (mantém o que vem depois, ex.: "28°").
export function countUp(node, ms = 650) {
  if (!node || reduce() || node._fxCounting) return;
  const m = /^(\D*)(\d{1,5})(.*)$/s.exec(node.textContent.trim());
  if (!m) return;
  const [, pre, num, post] = m;
  const to = Number(num);
  if (to < 2) return;
  node._fxCounting = true;
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const v = Math.round(to * (1 - (1 - p) ** 3));
    // Se a aba se redesenhou no meio, o nó mudou de texto: para sem mexer.
    if (!node.isConnected) { node._fxCounting = false; return; }
    node.textContent = `${pre}${String(v).padStart(num.length > 1 && num.startsWith('0') ? num.length : 1, '0')}${post}`;
    if (p < 1) requestAnimationFrame(step);
    else { node.textContent = `${pre}${num}${post}`; node._fxCounting = false; }
  };
  requestAnimationFrame(step);
}

// 1.51.0 (pedido do Lucas, "igual no vídeo"): `mudar` troca o tema ou a cor, e a tela nova aparece num círculo que cresce de `el`.
export async function revelar(el, mudar) {
  if (reduce()) { await mudar(); return; }
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const raio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  let erro = null;
  const troca = document.startViewTransition(() => mudar().catch((e) => { erro = e; }));
  try {
    await troca.ready;
    document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${raio}px at ${x}px ${y}px)`] },
      { duration: 800, easing: 'cubic-bezier(.45, .05, .4, 1)', pseudoElement: '::view-transition-new(root)' });
  } catch { /* janela coberta ou outra troca por cima: muda sem animar */ }
  await troca.updateCallbackDone;
  if (erro) throw erro;
}

// FLIP automático ------------------------------------------------------------------------------------
// Guarda onde cada [data-key] estava (relativo ao container) e, depois de cada redesenho, anima do lugar
// antigo para o novo. Sem layout (aba escondida) só esquece as posições; ao voltar, guarda de novo.
export function flip(container, { selector = '[data-key]', duration = 420 } = {}) {
  if (!container) return () => {};
  let last = new Map();
  let frame = 0;
  // 1.39.0: quem ainda está deslizando (chave -> { el, dx, dy, anim }). Uma mudança no meio do caminho parte de onde o item está
  // na tela, e não de onde ele ia parar: sem isso, arrastar uma tarefa pelo quadro fazia as vizinhas pularem.
  const voo = new Map();
  const falta = (k) => {
    const v = voo.get(k);
    const p = v && v.anim.playState === 'running' ? v.anim.effect.getComputedTiming().progress : null;
    if (p === null) { voo.delete(k); return null; }
    return { el: v.el, x: v.dx * (1 - p), y: v.dy * (1 - p) };
  };

  const desvio = (el) => { const [x, y] = getComputedStyle(el).translate.split(' ').map(parseFloat); return [x || 0, y || 0]; }; // "none" = 0

  // O lugar de cada item no layout, descontando a animação em curso.
  const measure = () => {
    const base = container.getBoundingClientRect();
    const map = new Map();
    if (!base.width && !base.height) return map;
    for (const el of container.querySelectorAll(selector)) {
      const k = el.dataset.key;
      if (!k || map.has(k)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const f = falta(k);
      const meu = f && f.el === el;
      map.set(k, { el, x: r.left - base.left - (meu ? f.x : 0), y: r.top - base.top - (meu ? f.y : 0), w: r.width, h: r.height });
    }
    return map;
  };

  const run = () => {
    frame = 0;
    const now = measure();
    if (!now.size || reduce() || container.classList.contains('fx-enter')) { last = now; return; }
    const base = container.getBoundingClientRect();
    for (const [k, to] of now) {
      const { el } = to;
      if (el.classList.contains('is-dragging')) continue;
      const from = last.get(k);
      if (!from) {
        if (last.size) el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
        continue;
      }
      const f = falta(k);
      if (f && f.el === el && Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1) continue; // já está indo para lá
      const dx = from.x + (f ? f.x : 0) - to.x;
      const dy = from.y + (f ? f.y : 0) - to.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      // Grandes saltos (ex.: rolou a lista) não animam.
      if (Math.abs(dy) > base.height * 1.5 && Math.abs(dx) < 1) continue;
      if (f && f.el === el) voo.get(k).anim.cancel();
      // `translate` (e não transform): deixa livre o transform do hover e do arraste. Soma aqui o que o CSS já deslocou (composite:
      // 'add' faria isso sozinho, mas tira a animação da placa de vídeo).
      const [bx, by] = desvio(el);
      voo.set(k, { el, dx, dy, anim: el.animate([{ translate: `${bx + dx}px ${by + dy}px` }, { translate: `${bx}px ${by}px` }], { duration, easing: EASE }) });
    }
    last = now;
  };

  const mo = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(run); });
  mo.observe(container, { childList: true, subtree: true });
  const ro = new ResizeObserver(() => { last = measure(); });
  ro.observe(container);
  const onShow = () => requestAnimationFrame(() => { last = measure(); });
  container.addEventListener('module:show', onShow);
  requestAnimationFrame(() => { last = measure(); });
  return () => { mo.disconnect(); ro.disconnect(); container.removeEventListener('module:show', onShow); cancelAnimationFrame(frame); };
}

// Conclusão: anima o elemento (classe .fx-done no CSS) e só depois roda a ação (que redesenha a aba).
export function completeThen(el, action, ms = 360) {
  if (!el || reduce()) return action();
  el.classList.add('fx-done');
  return new Promise((resolve, reject) => {
    setTimeout(() => { Promise.resolve().then(action).then(resolve, (err) => { el.classList.remove('fx-done'); reject(err); }); }, ms);
  });
}

export function settle(el) {
  if (!el || reduce()) return;
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 300, easing: EASE });
}
