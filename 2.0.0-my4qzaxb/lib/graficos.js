// Gráficos do Financeiro (1.25.0) e da aba Robôs (1.56.0, só `linhas`): SVG desenhado aqui, com animação de entrada e o valor ao
// passar o mouse (<title>). CSS: o das linhas e da legenda em comum.css; o resto no style.css do Financeiro. Nada vem de fora: rótulos passam por textContent (createElementNS + text).
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k) el.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return el;
}
const title = (t) => s('title', {}, t);

// Rosca: segs [{ valor, cor, label }]. centro = { top, bottom } (texto no meio).
export function donut(segs, { size = 180, thick = 22, centro = null, fmt = String } = {}) {
  const r = (size - thick) / 2;
  const c = 2 * Math.PI * r;
  const total = segs.reduce((a, x) => a + Math.max(0, x.valor), 0);
  const svg = s('svg', { class: 'fg-donut', viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: 'img' });
  svg.append(s('circle', { class: 'fg-donut-track', cx: size / 2, cy: size / 2, r, 'stroke-width': thick }));
  let acc = 0;
  segs.forEach((x, i) => {
    if (!total || x.valor <= 0) return;
    const len = (x.valor / total) * c;
    const gap = segs.length > 1 ? Math.min(2, len / 3) : 0;
    const seg = s('circle', {
      class: 'fg-donut-seg', cx: size / 2, cy: size / 2, r, 'stroke-width': thick,
      stroke: x.cor, 'stroke-dasharray': `${Math.max(0, len - gap)} ${c}`, 'stroke-dashoffset': -acc,
      transform: `rotate(-90 ${size / 2} ${size / 2})`, style: `--i:${i}; --len:${len}`,
    }, title(`${x.label}: ${fmt(x.valor)} (${((x.valor / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)`));
    svg.append(seg);
    acc += len;
  });
  if (centro) {
    svg.append(s('text', { class: 'fg-donut-top', x: size / 2, y: size / 2 - 4, 'text-anchor': 'middle' }, centro.top || ''));
    svg.append(s('text', { class: 'fg-donut-bottom', x: size / 2, y: size / 2 + 16, 'text-anchor': 'middle' }, centro.bottom || ''));
  }
  return svg;
}

// Área com linha: pts [{ x: rótulo, y }]. Marca o último ponto.
export function area(pts, { w = 640, h = 200, fmt = String, cor = 'var(--pen)' } = {}) {
  const svg = s('svg', { class: 'fg-area', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', role: 'img' });
  if (pts.length < 2) return svg;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const ys = pts.map((p) => p.y);
  let lo = Math.min(...ys); let hi = Math.max(...ys);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const spread = hi - lo; lo -= spread * 0.12; hi += spread * 0.08;
  const X = (i) => pad.l + (i / (pts.length - 1)) * (w - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b);
  // Curva suave (Catmull-Rom → Bézier)
  const P = pts.map((p, i) => [X(i), Y(p.y)]);
  let d = `M${P[0][0]},${P[0][1]}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i]; const p1 = P[i]; const p2 = P[i + 1]; const p3 = P[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  const id = `fg${Math.random().toString(36).slice(2, 8)}`;
  svg.append(s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 },
    s('stop', { offset: '0%', 'stop-color': cor, 'stop-opacity': 0.35 }), s('stop', { offset: '100%', 'stop-color': cor, 'stop-opacity': 0 }))));
  svg.append(s('path', { class: 'fg-area-fill', d: `${d} L${P[P.length - 1][0]},${h - pad.b} L${P[0][0]},${h - pad.b} Z`, fill: `url(#${id})` }));
  svg.append(s('path', { class: 'fg-area-line', d, stroke: cor, pathLength: 1 }));
  // rótulos: primeiro, meio e último
  const marks = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])];
  for (const i of marks) svg.append(s('text', { class: 'fg-axis', x: X(i), y: h - 6, 'text-anchor': i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle' }, pts[i].x));
  // pontos com valor ao passar o mouse
  pts.forEach((p, i) => svg.append(s('circle', { class: 'fg-hit', cx: P[i][0], cy: P[i][1], r: 7 }, title(`${p.x}: ${fmt(p.y)}`))));
  const L = P[P.length - 1];
  svg.append(s('circle', { class: 'fg-last-halo', cx: L[0], cy: L[1], r: 9, fill: cor }));
  svg.append(s('circle', { class: 'fg-last', cx: L[0], cy: L[1], r: 4, fill: cor }));
  return svg;
}

// Barras agrupadas por mês: groups [{ label, a, b }] (a = gastos, b = entradas).
export function bars(groups, { w = 640, h = 190, fmt = String, nomes = ['Gastos', 'Entradas'] } = {}) {
  const svg = s('svg', { class: 'fg-bars', viewBox: `0 0 ${w} ${h}`, role: 'img' });
  if (!groups.length) return svg;
  const pad = { l: 6, r: 6, t: 16, b: 24 };
  const max = Math.max(1, ...groups.map((g) => Math.max(g.a || 0, g.b || 0)));
  const gw = (w - pad.l - pad.r) / groups.length;
  const bw = Math.min(26, gw / 3);
  const Hh = h - pad.t - pad.b;
  groups.forEach((g, i) => {
    const cx = pad.l + gw * i + gw / 2;
    const bar = (v, x, cls, nome, k) => {
      const bh = Math.max(v > 0 ? 2 : 0, (v / max) * Hh);
      svg.append(s('rect', { class: `fg-bar ${cls}`, x, y: pad.t + Hh - bh, width: bw, height: bh, rx: 4, style: `--i:${i * 2 + k}` }, title(`${g.label} · ${nome}: ${fmt(v)}`)));
    };
    bar(g.a || 0, cx - bw - 2, 'is-a', nomes[0], 0);
    bar(g.b || 0, cx + 2, 'is-b', nomes[1], 1);
    svg.append(s('text', { class: `fg-axis${g.now ? ' is-now' : ''}`, x: cx, y: h - 6, 'text-anchor': 'middle' }, g.label));
  });
  return svg;
}

// Minigráfico (últimos pregões): sobe = verde, desce = vermelho.
export function spark(values, { w = 72, h = 24 } = {}) {
  const svg = s('svg', { class: 'fg-spark', viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true' });
  const v = (values || []).filter((x) => Number.isFinite(x));
  if (v.length < 2) return svg;
  const lo = Math.min(...v); const hi = Math.max(...v);
  const X = (i) => (i / (v.length - 1)) * (w - 2) + 1;
  const Y = (x) => (hi === lo ? h / 2 : 2 + (1 - (x - lo) / (hi - lo)) * (h - 4));
  const d = v.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x).toFixed(1)}`).join(' ');
  svg.append(s('path', { d, class: v[v.length - 1] >= v[0] ? 'is-up' : 'is-down', pathLength: 1 }));
  return svg;
}

// Barra empilhada (alocação): segs [{ valor, cor, label }].
export function stack(segs, { fmt = String } = {}) {
  const total = segs.reduce((a, x) => a + Math.max(0, x.valor), 0);
  const wrap = document.createElement('div');
  wrap.className = 'fg-stack';
  segs.forEach((x, i) => {
    if (!total || x.valor <= 0) return;
    const b = document.createElement('span');
    b.style.flexGrow = String(x.valor / total);
    b.style.background = x.cor;
    b.style.setProperty('--i', String(i));
    b.title = `${x.label}: ${fmt(x.valor)} (${((x.valor / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)`;
    wrap.append(b);
  });
  return wrap;
}

// Linhas no tempo e colunas (1.41.0) ----------------------------------------------------------------------
// O traço é SVG esticado na largura do cartão; rótulos, bolinhas e o balão são HTML, para o texto nunca esticar junto.
// `dinheiro`: os números levam a classe fin-money e somem com o botão de esconder valores.
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
const DIA = (d) => d.split('-').reverse().join('/');
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Marcas redondas do eixo (de 3 a 5).
function marcas(lo, hi) {
  const bruto = (hi - lo) / 4 || 1;
  const p = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= bruto);
  const out = [];
  for (let v = Math.floor(lo / passo) * passo; v <= hi + passo * 0.999; v += passo) out.push(Math.abs(v) < passo / 1e6 ? 0 : v);
  return out;
}

function balao(raiz) {
  const b = el('div', 'fg-balao'); b.setAttribute('role', 'status');
  raiz.append(b);
  return {
    mostra(titulo, linhas, x) { // x em % da largura
      b.replaceChildren(el('strong', 'fg-balao-t', titulo), ...linhas.map((l) => {
        const r = el('span', 'fg-balao-l');
        const k = el('i'); if (l.cls) k.className = l.cls; if (l.cor) k.style.background = l.cor;
        r.append(k, el('b', l.dinheiro ? 'fin-money' : '', l.valor), el('span', '', l.nome));
        return r;
      }));
      b.classList.add('is-on');
      const w = raiz.clientWidth; const bw = b.offsetWidth;
      const px = (x / 100) * w;
      b.style.left = `${Math.max(0, Math.min(w - bw, px + 14 + bw > w ? px - bw - 14 : px + 14))}px`;
    },
    some() { b.classList.remove('is-on'); },
  };
}

// dias: ['AAAA-MM-DD'] · series: [{ nome, cor (variável do CSS), valores, area, tracejada }] · fmt: texto do valor · fmtEixo: do eixo.
// quando(i, noEixo): texto do instante, para quem tem mais de um ponto por dia.
export function linhas({ dias, series, fmt, fmtEixo = fmt, dinheiro = false, rotulo = '', quando = null }) {
  const raiz = el('div', 'fg-linhas');
  raiz.tabIndex = 0; raiz.setAttribute('role', 'group'); raiz.setAttribute('aria-label', rotulo);
  const n = dias.length;
  const todos = series.flatMap((x) => x.valores).filter((v) => Number.isFinite(v));
  if (n < 2 || !todos.length) return raiz;
  const ms = marcas(Math.min(...todos), Math.max(...todos));
  const lo = ms[0]; const hi = ms[ms.length - 1];
  const X = (i) => (i / (n - 1)) * 100;
  const Y = (v) => (1 - (v - lo) / (hi - lo)) * 100;

  const plano = el('div', 'fg-plano');
  for (const m of ms) {
    const g = el('span', `fg-grade${m === 0 && lo < 0 ? ' is-zero' : ''}`); g.style.top = `${Y(m)}%`;
    const t = el('span', `fg-eixo-y${dinheiro ? ' fin-money' : ''}`, fmtEixo(m)); t.style.top = `${Y(m)}%`;
    plano.append(g, t);
  }
  const svg = s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  for (const x of series) {
    let d = ''; let solta = true; let p0 = null; let p1 = null;
    x.valores.forEach((v, i) => {
      if (!Number.isFinite(v)) { solta = true; return; }
      d += `${solta ? 'M' : 'L'}${X(i).toFixed(3)},${Y(v).toFixed(3)}`; solta = false;
      if (p0 === null) p0 = X(i); p1 = X(i);
    });
    if (x.area) svg.append(s('path', { class: 'fg-lavado', d: `${d}L${p1},100L${p0},100Z`, style: `fill:${x.cor}` }));
    svg.append(s('path', { class: `fg-traco${x.tracejada ? ' is-tracejada' : ''}`, d, style: `stroke:${x.cor}` }));
  }
  plano.append(svg);
  const pontos = series.map((x) => {
    const p = el('span', 'fg-ponto'); p.style.background = x.cor;
    const i = x.valores.findLastIndex((v) => Number.isFinite(v));
    p.style.left = `${X(i)}%`; p.style.top = `${Y(x.valores[i])}%`;
    plano.append(p);
    return p;
  });
  const fio = el('span', 'fg-fio'); plano.append(fio);

  // Datas: no máximo 5, a primeira e a última encostadas nas pontas.
  const curto = (Date.parse(dias[n - 1]) - Date.parse(dias[0])) / 864e5 < 100;
  const k = Math.min(5, n);
  for (let j = 0; j < k; j++) {
    const i = Math.round((j / (k - 1)) * (n - 1));
    const [a, m, d] = dias[i].split('-');
    const t = el('span', `fg-eixo-x${j === 0 ? ' is-ini' : j === k - 1 ? ' is-fim' : ''}${j % 2 ? ' is-meio' : ''}`, quando ? quando(i, true) : curto ? `${d}/${m}` : `${MES[Number(m) - 1]}/${a.slice(2)}`);
    t.style.left = `${X(i)}%`;
    plano.append(t);
  }
  raiz.append(plano);
  const b = balao(plano);

  let em = n - 1;
  const mostra = (i) => {
    em = Math.max(0, Math.min(n - 1, i));
    fio.style.left = `${X(em)}%`; raiz.classList.add('is-lendo');
    series.forEach((x, j) => { const v = x.valores[em]; pontos[j].hidden = !Number.isFinite(v); if (Number.isFinite(v)) { pontos[j].style.left = `${X(em)}%`; pontos[j].style.top = `${Y(v)}%`; } });
    b.mostra(quando ? quando(em, false) : DIA(dias[em]), series.filter((x) => Number.isFinite(x.valores[em])).map((x) => ({ nome: x.nome, cor: x.cor, valor: fmt(x.valores[em]), dinheiro })), X(em));
  };
  const some = () => {
    raiz.classList.remove('is-lendo'); b.some();
    series.forEach((x, j) => { const i = x.valores.findLastIndex((v) => Number.isFinite(v)); pontos[j].hidden = false; pontos[j].style.left = `${X(i)}%`; pontos[j].style.top = `${Y(x.valores[i])}%`; });
    em = n - 1;
  };
  raiz.addEventListener('pointermove', (e) => { const r = plano.getBoundingClientRect(); mostra(Math.round(((e.clientX - r.left) / r.width) * (n - 1))); });
  raiz.addEventListener('pointerleave', some);
  raiz.addEventListener('blur', some);
  raiz.addEventListener('keydown', (e) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1, PageUp: -21, PageDown: 21, Home: -n, End: n }[e.key];
    if (!passo) return;
    e.preventDefault(); mostra(em + passo);
  });
  return raiz;
}

// Colunas a partir do zero (valor negativo desce). itens: [{ rotulo, titulo, now, partes: [{ nome, v, cls }], topo: texto }].
// As partes do mesmo item se empilham.
export function colunas({ itens, fmt, dinheiro = false, rotulo = '' }) {
  const raiz = el('div', 'fg-colunas'); raiz.setAttribute('role', 'group'); raiz.setAttribute('aria-label', rotulo);
  const cima = (x) => x.partes.reduce((a, p) => a + Math.max(0, p.v), 0);
  const baixo = (x) => x.partes.reduce((a, p) => a + Math.max(0, -p.v), 0);
  const hi = Math.max(...itens.map(cima), 0); const lo = Math.max(...itens.map(baixo), 0);
  const tudo = hi + lo || 1;
  const plano = el('div', 'fg-colunas-plano');
  plano.style.setProperty('--zero', `${(hi / tudo) * 100}%`);
  itens.forEach((x, i) => {
    const c = el('div', `fg-coluna${x.now ? ' is-now' : ''}`); c.tabIndex = 0; c.style.setProperty('--i', String(i));
    c.setAttribute('aria-label', `${x.titulo}: ${x.partes.map((p) => `${p.nome} ${fmt(p.v)}`).join(', ')}`);
    const corpo = el('div', 'fg-coluna-corpo');
    let sobe = 0;
    const visiveis = x.partes.filter((p) => Math.abs(p.v) > 1e-9);
    visiveis.forEach((p, j) => {
      const alto = (Math.abs(p.v) / tudo) * 100;
      const b = el('span', `fg-barra ${p.cls}${p.v < 0 ? ' is-neg' : ''}${j === visiveis.length - 1 ? ' is-ponta' : ''}`);
      b.style.height = `max(2px, ${alto}%${j ? ' - 2px' : ''})`;
      if (p.v < 0) b.style.top = `${(hi / tudo) * 100}%`; else { b.style.bottom = `calc(${(lo / tudo) * 100 + sobe}%${j ? ' + 2px' : ''})`; sobe += alto; }
      corpo.append(b);
    });
    if (x.topo) {
      const neg = !cima(x) && baixo(x) > 0;
      const t = el('span', `fg-topo${neg ? ' is-neg' : ''}${dinheiro ? ' fin-money' : ''}`, x.topo);
      if (neg) t.style.top = `${((hi + baixo(x)) / tudo) * 100}%`; else t.style.bottom = `${((lo + cima(x)) / tudo) * 100}%`;
      corpo.append(t);
    }
    c.append(corpo, el('span', 'fg-coluna-r', x.rotulo));
    const mostra = () => b1.mostra(x.titulo, x.partes.filter((p) => Math.abs(p.v) > 1e-9 || x.partes.length === 1).map((p) => ({ nome: p.nome, cls: p.cls, valor: fmt(p.v), dinheiro: p.dinheiro ?? dinheiro })).concat(x.extra || []), ((i + 0.5) / itens.length) * 100);
    c.addEventListener('pointerenter', mostra); c.addEventListener('focus', mostra);
    c.addEventListener('pointerleave', () => b1.some()); c.addEventListener('blur', () => b1.some());
    plano.append(c);
  });
  raiz.append(plano);
  const b1 = balao(raiz);
  return raiz;
}
