// Gráficos nas respostas do Claude (1.18.0, pedido do Lucas: "imagens e gráficos como no chat do Claude").
// O Claude escreve um bloco ```chart com JSON; aqui vira HTML + SVG desenhado pelo app (nada do Claude vira tag:
// todo texto é escapado e os números são conferidos). Cores por papel (var(--viz-N), claro e escuro no style.css
// da aba Claude, paleta validada para daltonismo). Passar o mouse numa marca mostra o valor (<title>).
//
// Formato: { type: bar|barh|line|area|pie|donut, title, labels: [..], series: [{ name, data: [..] }], unit, stacked }

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TYPES = new Set(['bar', 'barh', 'line', 'area', 'pie', 'donut']);
const MAX_SERIES = 6;
const MAX_POINTS = 200;
const W = 640;

function fmt(v, unit) {
  const a = Math.abs(v);
  let s;
  if (a >= 1e6) s = `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  else if (a >= 1e4) s = `${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  else s = v.toLocaleString('pt-BR', { maximumFractionDigits: a < 10 ? 2 : 1 });
  if (!unit) return s;
  if (/^(R\$|US\$|\$|€)$/.test(unit)) return `${unit} ${s}`;
  return unit === '%' ? `${s}%` : `${s} ${unit}`;
}

// Marcas "redondas" para o eixo (1, 2, 2,5, 5 × 10^n).
function niceTicks(min, max, count = 5) {
  if (min === max) { max = min + 1; }
  const raw = (max - min) / count;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw) || 10 * p;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

const trunc = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Retângulo com as pontas do lado do valor arredondadas (4 px), preso na linha de base.
function barPath(x, y, w, h, dir) {
  const r = Math.max(0, Math.min(4, w / 2, h / 2));
  if (h <= 0 || w <= 0) return '';
  if (dir === 'up') return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  if (dir === 'down') return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
  if (dir === 'right') return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`; // left
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() && Number.isFinite(Number(v.replace(',', '.'))) ? Number(v.replace(',', '.')) : null));

// Lê e confere o JSON. Erro = mensagem em pt-BR (o bloco volta a ser código).
export function parseChart(text) {
  let spec;
  try { spec = JSON.parse(text); } catch { throw new Error('O JSON do gráfico está incompleto ou com erro.'); }
  if (!spec || typeof spec !== 'object') throw new Error('Gráfico sem dados.');
  const ALIAS = { pizza: 'pie', rosca: 'donut', barra: 'bar', barras: 'bar', coluna: 'bar', colunas: 'bar', column: 'bar', linha: 'line', linhas: 'line', 'área': 'area', horizontal: 'barh' };
  const raw = String(spec.type || 'bar').toLowerCase();
  const type = ALIAS[raw] || raw;
  if (!TYPES.has(type)) throw new Error(`Tipo de gráfico desconhecido: ${type}.`);
  let series = Array.isArray(spec.series) ? spec.series : (Array.isArray(spec.data) ? [{ name: '', data: spec.data }] : []);
  series = series.slice(0, MAX_SERIES).map((s, i) => ({
    name: String((s && s.name) ?? (series.length > 1 ? `Série ${i + 1}` : '')).slice(0, 60),
    data: (Array.isArray(s && s.data) ? s.data : []).slice(0, MAX_POINTS).map(num),
  })).filter((s) => s.data.some((v) => v !== null));
  if (!series.length) throw new Error('Gráfico sem números.');
  const n = Math.max(...series.map((s) => s.data.length));
  const labels = Array.from({ length: n }, (_, i) => String((Array.isArray(spec.labels) && spec.labels[i]) ?? i + 1).slice(0, 60));
  return { type, title: String(spec.title || '').slice(0, 140), unit: String(spec.unit || '').slice(0, 12), stacked: !!spec.stacked, labels, series };
}

function legend(items) {
  return `<div class="gv-legend">${items.map((it) => `<span class="gv-key"><i style="background:var(--viz-${it.slot})"></i>${esc(it.name)}${it.extra ? ` <b>${esc(it.extra)}</b>` : ''}</span>`).join('')}</div>`;
}

function frame(spec, svg, keys) {
  return `<div class="gv">${spec.title ? `<div class="gv-title">${esc(spec.title)}</div>` : ''}${keys && keys.length ? legend(keys) : ''}${svg}</div>`;
}

// Cartesianos: bar, line, area (eixo y à esquerda) e barh (eixo x embaixo).
function cartesian(spec) {
  const { type, labels, series, unit } = spec;
  const horiz = type === 'barh';
  const stacked = spec.stacked && (type === 'bar' || type === 'barh' || type === 'area');
  const n = labels.length;
  // Extremos (empilhado = somas positivas e negativas separadas).
  let lo = 0; let hi = 0;
  for (let i = 0; i < n; i++) {
    if (stacked) {
      let pos = 0; let neg = 0;
      for (const s of series) { const v = s.data[i] ?? 0; if (v >= 0) pos += v; else neg += v; }
      hi = Math.max(hi, pos); lo = Math.min(lo, neg);
    } else for (const s of series) { const v = s.data[i]; if (v !== null && v !== undefined) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }
  }
  if (type !== 'bar' && type !== 'barh' && !stacked) {
    // Linha sem precisar começar no zero quando os valores estão longe dele.
    const vals = series.flatMap((s) => s.data.filter((v) => v !== null));
    const mn = Math.min(...vals); const mx = Math.max(...vals);
    if (mn > 0 && mn > (mx - mn) * 1.5) lo = mn - (mx - mn) * 0.1;
    hi = mx;
    if (mx < 0) hi = 0;
  }
  const ticks = niceTicks(lo, hi);
  const t0 = ticks[0]; const t1 = ticks[ticks.length - 1];
  const tickLabels = ticks.map((t) => fmt(t, unit));

  if (horiz) {
    const labW = Math.min(200, Math.max(60, Math.max(...labels.map((l) => trunc(l, 28).length)) * 6.6 + 12));
    const row = series.length > 1 && !stacked ? 12 * series.length + 14 : 28;
    const H = Math.max(120, n * row + 40);
    const L = labW; const R = W - 24; const T = 8; const B = H - 26;
    const x = (v) => L + ((v - t0) / (t1 - t0)) * (R - L);
    let g = '';
    for (const t of ticks) g += `<line class="gv-grid${t === 0 ? ' is-zero' : ''}" x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${B}"/><text class="gv-tick" x="${x(t)}" y="${B + 16}" text-anchor="middle">${esc(fmt(t, unit))}</text>`;
    const band = (B - T) / n;
    let marks = '';
    for (let i = 0; i < n; i++) {
      const y0 = T + i * band;
      marks += `<text class="gv-label" x="${L - 8}" y="${y0 + band / 2 + 4}" text-anchor="end"><title>${esc(labels[i])}</title>${esc(trunc(labels[i], 28))}</text>`;
      if (stacked) {
        let pos = 0; let neg = 0; const bh = Math.min(22, band * 0.7); const by = y0 + (band - bh) / 2;
        series.forEach((s, k) => {
          const v = s.data[i]; if (!v) return;
          const a = v >= 0 ? pos : neg + v; const b = v >= 0 ? pos + v : neg;
          if (v >= 0) pos += v; else neg += v;
          marks += `<rect class="gv-seg" x="${x(a)}" y="${by}" width="${Math.max(0, x(b) - x(a))}" height="${bh}" fill="var(--viz-${k + 1})"><title>${esc(`${labels[i]} · ${s.name ? `${s.name}: ` : ''}${fmt(v, unit)}`)}</title></rect>`;
        });
      } else {
        const inner = band * 0.76; const bh = Math.min(22, (inner - 2 * (series.length - 1)) / series.length);
        const start = y0 + (band - (bh * series.length + 2 * (series.length - 1))) / 2;
        series.forEach((s, k) => {
          const v = s.data[i]; if (v === null || v === undefined) return;
          const a = x(Math.min(0, v) < t0 ? t0 : Math.min(0, v)); const b = x(Math.max(0, v));
          const d = barPath(a, start + k * (bh + 2), Math.max(0, b - a), bh, v >= 0 ? 'right' : 'left');
          marks += `<path d="${d}" fill="var(--viz-${k + 1})"><title>${esc(`${labels[i]} · ${s.name ? `${s.name}: ` : ''}${fmt(v, unit)}`)}</title></path>`;
          if (series.length === 1) marks += `<text class="gv-value" x="${v >= 0 ? b + 6 : a - 6}" y="${start + bh / 2 + 4}" text-anchor="${v >= 0 ? 'start' : 'end'}">${esc(fmt(v, unit))}</text>`;
        });
      }
    }
    return { svg: `<svg class="gv-svg" viewBox="0 0 ${W} ${H}" role="img">${g}${marks}</svg>` };
  }

  const H = 300;
  const L = Math.min(110, Math.max(36, Math.max(...tickLabels.map((t) => t.length)) * 7 + 12)); const R = W - 16; const T = 12; const B = H - 34;
  const y = (v) => B - ((v - t0) / (t1 - t0)) * (B - T);
  let g = '';
  for (const t of ticks) g += `<line class="gv-grid${t === 0 ? ' is-zero' : ''}" x1="${L}" x2="${R}" y1="${y(t)}" y2="${y(t)}"/><text class="gv-tick" x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${esc(fmt(t, unit))}</text>`;
  const isBar = type === 'bar';
  const band = (R - L) / n;
  const cx = (i) => (isBar ? L + band * (i + 0.5) : (n === 1 ? (L + R) / 2 : L + 10 + (i * (R - L - 20)) / (n - 1)));
  // Rótulos do eixo x: pula alguns se não couberem.
  const maxChars = Math.max(...labels.map((l) => l.length));
  const room = (isBar ? band : (R - L) / Math.max(1, n - 1));
  const every = Math.max(1, Math.ceil((Math.min(maxChars, 14) * 6.4 + 8) / room));
  for (let i = 0; i < n; i += every) g += `<text class="gv-tick" x="${cx(i)}" y="${B + 18}" text-anchor="middle"><title>${esc(labels[i])}</title>${esc(trunc(labels[i], 14))}</text>`;

  let marks = '';
  const tip = (i, s, v) => `<title>${esc(`${labels[i]} · ${s.name ? `${s.name}: ` : ''}${v === null || v === undefined ? 'sem dado' : fmt(v, unit)}`)}</title>`;
  if (isBar) {
    for (let i = 0; i < n; i++) {
      if (stacked) {
        let pos = 0; let neg = 0; const bw = Math.min(46, band * 0.62); const bx = cx(i) - bw / 2;
        series.forEach((s, k) => {
          const v = s.data[i]; if (!v) return;
          const a = v >= 0 ? pos : neg + v; const b = v >= 0 ? pos + v : neg;
          if (v >= 0) pos += v; else neg += v;
          marks += `<rect class="gv-seg" x="${bx}" y="${y(b)}" width="${bw}" height="${Math.max(0, y(a) - y(b))}" fill="var(--viz-${k + 1})">${tip(i, s, v)}</rect>`;
        });
      } else {
        const inner = band * 0.72; const bw = Math.min(46, (inner - 2 * (series.length - 1)) / series.length);
        const start = cx(i) - (bw * series.length + 2 * (series.length - 1)) / 2;
        series.forEach((s, k) => {
          const v = s.data[i]; if (v === null || v === undefined) return;
          const top = y(Math.max(0, v)); const bot = y(Math.min(0, v) < t0 ? t0 : Math.min(0, v));
          marks += `<path d="${barPath(start + k * (bw + 2), top, bw, Math.max(0, bot - top), v >= 0 ? 'up' : 'down')}" fill="var(--viz-${k + 1})">${tip(i, s, v)}</path>`;
          if (series.length === 1 && n <= 12) marks += `<text class="gv-value" x="${start + bw / 2}" y="${v >= 0 ? top - 6 : bot + 14}" text-anchor="middle">${esc(fmt(v, unit))}</text>`;
        });
      }
    }
  } else {
    const base = Math.max(t0, Math.min(0, t1));
    const acc = new Array(n).fill(0);
    series.forEach((s, k) => {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const v = s.data[i];
        if (v === null || v === undefined) { pts.push(null); continue; }
        const lowV = stacked ? acc[i] : base;
        const val = stacked ? acc[i] + v : v;
        if (stacked) acc[i] = val;
        pts.push({ i, x: cx(i), y: y(val), y0: y(lowV), v });
      }
      // Quebra a linha onde falta dado.
      const runs = [];
      let cur = [];
      for (const p of pts) { if (p) cur.push(p); else if (cur.length) { runs.push(cur); cur = []; } }
      if (cur.length) runs.push(cur);
      for (const r of runs) {
        const line = r.map((p, j) => `${j ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
        if (type === 'area') {
          const back = r.slice().reverse().map((p) => `L${p.x.toFixed(1)},${p.y0.toFixed(1)}`).join('');
          marks += `<path d="${line}${back}Z" fill="var(--viz-${k + 1})" class="gv-area"/>`;
        }
        marks += `<path d="${line}" fill="none" stroke="var(--viz-${k + 1})" class="gv-line"/>`;
      }
      const showDots = n <= 24;
      for (const p of pts) {
        if (!p) continue;
        if (showDots) marks += `<circle class="gv-dot" cx="${p.x}" cy="${p.y}" r="4" fill="var(--viz-${k + 1})"/>`;
        marks += `<circle class="gv-hit" cx="${p.x}" cy="${p.y}" r="10">${tip(p.i, s, p.v)}</circle>`;
      }
      // Rótulo direto só no último ponto (até 4 séries).
      const last = [...pts].reverse().find(Boolean);
      if (last && series.length <= 4 && series.length > 1 && s.name) marks += `<text class="gv-value" x="${Math.min(last.x, R - 4)}" y="${last.y - 9}" text-anchor="end">${esc(trunc(s.name, 18))}</text>`;
    });
  }
  return { svg: `<svg class="gv-svg" viewBox="0 0 ${W} ${H}" role="img">${g}${marks}</svg>` };
}

function pie(spec) {
  const s = spec.series[0];
  const items = spec.labels.map((label, i) => ({ label, v: s.data[i] })).filter((d) => d.v !== null && d.v > 0);
  if (!items.length) throw new Error('Gráfico de pizza precisa de valores positivos.');
  // Mais de 6 fatias: as menores viram "Outros".
  items.sort((a, b) => b.v - a.v);
  if (items.length > 6) {
    const rest = items.splice(5);
    items.push({ label: 'Outros', v: rest.reduce((t, d) => t + d.v, 0) });
  }
  const total = items.reduce((t, d) => t + d.v, 0);
  const H = 240; const cx = 120; const cy = H / 2; const r = 100; const ri = spec.type === 'donut' ? 58 : 0;
  let a0 = -Math.PI / 2;
  let paths = '';
  items.forEach((d, k) => {
    const frac = d.v / total;
    const a1 = a0 + frac * 2 * Math.PI;
    const pct = `${(frac * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    const title = `<title>${esc(`${d.label}: ${fmt(d.v, spec.unit)} (${pct})`)}</title>`;
    if (frac >= 0.9999) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${(r + ri) / 2}" fill="none" stroke="var(--viz-${k + 1})" stroke-width="${r - ri || r}">${title}</circle>`;
    } else {
      const big = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, a) => `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
      const dPath = ri
        ? `M${p(r, a0)}A${r},${r} 0 ${big} 1 ${p(r, a1)}L${p(ri, a1)}A${ri},${ri} 0 ${big} 0 ${p(ri, a0)}Z`
        : `M${cx},${cy}L${p(r, a0)}A${r},${r} 0 ${big} 1 ${p(r, a1)}Z`;
      paths += `<path class="gv-slice" d="${dPath}" fill="var(--viz-${k + 1})">${title}</path>`;
    }
    d.pct = pct;
    a0 = a1;
  });
  const center = ri ? `<text class="gv-center" x="${cx}" y="${cy + 2}" text-anchor="middle">${esc(fmt(total, spec.unit))}</text><text class="gv-tick" x="${cx}" y="${cy + 20}" text-anchor="middle">total</text>` : '';
  // Legenda ao lado, com valor e porcentagem (a cor nunca fica sozinha).
  let keys = '';
  const ky = cy - (items.length * 26) / 2 + 13;
  items.forEach((d, k) => {
    const yy = ky + k * 26;
    keys += `<rect x="260" y="${yy - 9}" width="12" height="12" rx="3" fill="var(--viz-${k + 1})"/><text class="gv-label" x="280" y="${yy + 1}">${esc(trunc(d.label, 30))}</text><text class="gv-value" x="${W - 16}" y="${yy + 1}" text-anchor="end">${esc(`${fmt(d.v, spec.unit)} · ${d.pct}`)}</text>`;
  });
  return { svg: `<svg class="gv-svg gv-pie" viewBox="0 0 ${W} ${H}" role="img">${paths}${center}${keys}</svg>` };
}

// Texto do bloco ```chart -> HTML pronto (seguro). Lança Error com mensagem para o Lucas se não der.
export function chartHtml(text) {
  const spec = parseChart(text);
  if (spec.type === 'pie' || spec.type === 'donut') return frame(spec, pie(spec).svg, null);
  const { svg } = cartesian(spec);
  const keys = spec.series.length > 1 ? spec.series.map((s, k) => ({ name: s.name, slot: k + 1 })) : null;
  return frame(spec, svg, keys);
}

// Tabela com os mesmos dados (botão "Tabela": acessível e dá para copiar).
export function chartTableHtml(text) {
  const spec = parseChart(text);
  const head = `<tr><th></th>${spec.series.map((s) => `<th>${esc(s.name || 'Valor')}</th>`).join('')}</tr>`;
  const rows = spec.labels.map((l, i) => `<tr><td>${esc(l)}</td>${spec.series.map((s) => `<td>${s.data[i] === null || s.data[i] === undefined ? '—' : esc(fmt(s.data[i], spec.unit))}</td>`).join('')}</tr>`).join('');
  return `<div class="md-table"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
}
