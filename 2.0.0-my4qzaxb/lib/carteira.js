// História da carteira (1.41.0): o resultado de verdade (valorização + vendas + proventos), desdobramentos, a evolução dia a
// dia refeita a partir das operações e a comparação com o CDI e o Ibovespa. Funções puras (sem DOM nem rede), testadas por
// scripts/teste-carteira.mjs. Ideias tiradas do IRON 0.26.1 (app de um amigo do Lucas), refeitas para o formato daqui.
//
// `hist` vem do main (api.finance.history): { series: { SIMB: { d, c, divs, splits, prov } }, cdi: [[dia, %]], tes: { chave: [[dia, PU]] } }.
// Sem ele (sem internet na 1ª vez) quem chama continua no que já existia.
// **Tudo na base de hoje:** o Yahoo corrige preço e provento antigos pelos desdobramentos; as operações são convertidas do mesmo jeito.
import { fator, isB3, isoDate, norm, positions, yahooSymbol } from './financas.js';

export const IBOV = '^BVSP';
export const DOLAR = 'USDBRL=X';
const DIA = 86400e3;
const ms = (d) => Date.parse(`${d}T12:00:00Z`);
export const maisDias = (d, n) => new Date(ms(d) + n * DIA).toISOString().slice(0, 10);
const entre = (a, b) => Math.round((ms(b) - ms(a)) / DIA);
const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);
const chaveTes = (t) => `${norm(t.tipo).replace(/\s+/g, ' ').trim()}|${t.ano}`;

// Último valor de uma série ordenada até o dia `d` (null se ainda não há).
function ate(dias, valores, d) {
  let a = 0; let b = dias.length - 1; let r = -1;
  while (a <= b) { const m = (a + b) >> 1; if (dias[m] <= d) { r = m; a = m + 1; } else b = m - 1; }
  return r < 0 ? null : valores[r];
}

// O que pedir ao main para esta carteira (null = nada a buscar).
export function pedidoDe(cart) {
  const ops = cart.ops.filter((o) => o.tipo === 'compra' || o.tipo === 'venda');
  const datas = [...ops, ...cart.rf, ...cart.tesouro].map((x) => x.date).sort();
  if (!datas.length) return null;
  const from = datas[0];
  const ativos = new Map();
  for (const o of ops) {
    const sym = yahooSymbol(o.ticker, o.classe);
    const a = ativos.get(sym) || { sym, from: o.date, classe: null };
    if (o.date < a.from) a.from = o.date;
    a.classe = o.classe || a.classe || (isB3(o.ticker) ? (/11$/.test(o.ticker) ? 'fii' : 'acao') : null);
    ativos.set(sym, a);
  }
  ativos.set(IBOV, { sym: IBOV, from });
  if (ops.some((o) => !isB3(o.ticker))) ativos.set(DOLAR, { sym: DOLAR, from });
  const tes = cart.tesouro;
  return { from, ativos: [...ativos.values()], tesouro: tes.length ? { titulos: [...new Set(tes.map(chaveTes))], from: tes.map((t) => t.date).sort()[0] } : null };
}

// Desdobramentos, grupamentos e bonificações ------------------------------------------------------------
// Devolve { cart, eventos }: as operações na base de hoje e o que mudou. O print do íon às vezes já traz a compra
// corrigida: vale a base (de antes ou de hoje) que chega mais perto do preço do mercado no dia da compra.
// Uma linha "- 2026-01-02 · desdobramento · SLCE3 · 1,125" na nota manda no que veio do mercado (fator 1 = não aplicar).
export function ajustar(cart, hist = null) {
  const nota = cart.ops.filter((o) => o.tipo === 'desdobramento');
  const ops = []; const eventos = [];
  const porTicker = new Map();
  for (const o of cart.ops) if (o.tipo !== 'desdobramento') { if (!porTicker.has(o.ticker)) porTicker.set(o.ticker, []); porTicker.get(o.ticker).push(o); }
  for (const [ticker, lista] of porTicker) {
    const classe = (lista.find((o) => o.classe) || {}).classe;
    const s = hist && hist.series ? hist.series[yahooSymbol(ticker, classe)] : null;
    const minhas = nota.filter((n) => n.ticker === ticker);
    const splits = ((s && s.splits) || []).map((x) => {
      const n = minhas.find((y) => Math.abs(entre(y.date, x.d)) <= 10);
      return n ? { d: x.d, f: n.fator, certo: true } : { d: x.d, f: x.f, certo: false };
    }).concat(minhas.filter((n) => !((s && s.splits) || []).some((x) => Math.abs(entre(n.date, x.d)) <= 10)).map((n) => ({ d: n.date, f: n.fator, certo: true })))
      .filter((x) => x.f > 0 && x.f !== 1).sort((a, b) => a.d.localeCompare(b.d));
    if (!splits.length) { ops.push(...lista); continue; }
    const fatorApos = (d) => splits.reduce((f, x) => (x.d > d ? f * x.f : f), 1);
    const novas = lista.map((o) => {
      if (o.tipo === 'provento') return o;
      const f = fatorApos(o.date);
      if (f === 1) return o;
      const p = s ? ate(s.d, s.c, o.date) : null;
      const jaCorrigida = p && o.preco > 0 && Math.abs(Math.log(o.preco / p)) < Math.abs(Math.log(o.preco / (p * f)));
      return jaCorrigida ? o : { ...o, qtd: o.qtd * f, preco: o.preco / f, antes: o.qtd };
    });
    for (const x of splits) {
      const feitas = novas.filter((o) => o.antes && o.date < x.d);
      if (!feitas.length) continue;
      const depois = fatorApos(x.d); // o que ainda vai mudar depois deste
      const tem = soma(novas.filter((o) => o.tipo !== 'provento' && o.date < x.d), (o) => (o.tipo === 'compra' ? o.qtd : -o.qtd)) / depois;
      if (tem < 1e-9) continue;
      // Na B3 a fração de cota é vendida em leilão.
      const inteiro = isB3(ticker) ? Math.floor(tem + 1e-6) : tem;
      const p = s ? ate(s.d, s.c, x.d) : null;
      if (tem - inteiro > 1e-6 && p) novas.push({ date: x.d, tipo: 'venda', ticker, qtd: (tem - inteiro) * depois, preco: p, classe: null, raw: '', ordinal: 0, auto: true });
      eventos.push({ ticker, date: x.d, fator: x.f, antes: tem / x.f, depois: inteiro, certo: x.certo });
    }
    ops.push(...novas);
  }
  return { cart: { ...cart, ops }, eventos };
}

const qtdNoDia = (ops, d) => soma(ops.filter((o) => o.date <= d && o.tipo !== 'provento'), (o) => (o.tipo === 'compra' ? o.qtd : -o.qtd));

// Proventos ----------------------------------------------------------------------------------------------
// JCP tem imposto na fonte: 15% até 2025 e 17,5% desde 2026 (confere com BMGB4 e PETR4 pagos em nov e dez/2026).
const liquidoJcp = (v, pag) => v * (1 - (pag && pag < '2026-01-01' ? 0.15 : 0.175));
const DIAS_FII = 10; // da data-com ao pagamento, quando nenhuma fonte diz a data

// Todos os proventos: os que o mercado anunciou para o que ele tinha na data-com, trocados pelo valor da nota quando ele
// lançou. Cada item: { ticker, com, pag, valor (líquido), tipo, estado: 'recebido' | 'a receber', origem: 'nota' | 'mercado', estimada (a data) }.
export function proventos(cart, hist, { hoje, ipca = {} }) {
  const itens = [];
  const tickers = [...new Set(cart.ops.filter((o) => o.tipo === 'compra').map((o) => o.ticker))];
  for (const ticker of tickers) {
    const ops = cart.ops.filter((o) => o.ticker === ticker);
    const classe = (ops.find((o) => o.classe) || {}).classe;
    const s = hist && hist.series ? hist.series[yahooSymbol(ticker, classe)] : null;
    if (!s || !isB3(ticker)) continue;
    const base = (d) => s.splits.reduce((f, x) => (x.d > d ? f * x.f : f), 1);
    const anuncios = (s.prov || []).map((p) => ({ com: p.com, pag: p.pag, v: p.v / base(p.com), tipo: p.tipo }));
    for (const y of s.divs) {
      const iguais = anuncios.filter((a) => Math.abs(entre(a.com, y.com)) <= 4);
      if (!iguais.length) anuncios.push({ com: y.com, pag: null, v: y.v, tipo: classe === 'fii' ? 'rendimento' : null });
      else if (iguais.length === 1 && Math.abs(y.v / iguais[0].v - 1) <= 0.08) iguais[0].v = y.v; // o Yahoo tem mais casas
    }
    for (const a of anuncios) {
      const qtd = qtdNoDia(ops, a.com);
      if (qtd < 1e-9) continue;
      const estimada = !a.pag && (classe === 'fii' || entre(a.com, hoje) > 120);
      const pag = a.pag || (estimada ? maisDias(a.com, DIAS_FII) : null);
      const bruto = qtd * a.v;
      itens.push({ ticker, com: a.com, pag, valor: a.tipo === 'jcp' ? liquidoJcp(bruto, pag) : bruto, tipo: a.tipo || 'provento', origem: 'mercado', estimada });
    }
  }
  itens.push(...cupons(cart.tesouro, ipca, hoje));

  // O que ele lançou vale mais que a conta. Um pagamento lançado pode juntar dois anúncios (JCP + dividendo no mesmo dia).
  const perto = (a, b) => b > 0 && a / b >= 0.7 && a / b <= 1.35;
  for (const n of cart.ops.filter((o) => o.tipo === 'provento').sort((a, b) => a.date.localeCompare(b.date))) {
    const livres = itens.filter((i) => i.ticker === n.ticker && i.origem === 'mercado');
    const noDia = livres.filter((i) => i.pag && Math.abs(entre(i.pag, n.date)) <= 6 && !i.estimada);
    let alvo = perto(n.valor, soma(noDia, (i) => i.valor)) ? noDia : [];
    if (!alvo.length) {
      const um = livres.filter((i) => i.com <= n.date && entre(i.com, n.date) <= ((i.estimada || !i.pag) ? 75 : 6) && perto(n.valor, i.valor))
        .concat(noDia.filter((i) => perto(n.valor, i.valor)))
        .sort((a, b) => Math.abs(entre(a.pag || a.com, n.date)) - Math.abs(entre(b.pag || b.com, n.date)))[0];
      alvo = um ? [um] : [];
    }
    for (const i of alvo) itens.splice(itens.indexOf(i), 1);
    itens.push({ ticker: n.ticker, com: alvo.length ? alvo[0].com : null, pag: n.date, valor: n.valor, tipo: alvo.length === 1 ? alvo[0].tipo : 'provento', origem: 'nota', estimada: false });
  }
  for (const i of itens) i.estado = i.pag && i.pag <= hoje ? 'recebido' : 'a receber';
  return itens.sort((a, b) => (a.pag || '9999').localeCompare(b.pag || '9999') || a.ticker.localeCompare(b.ticker));
}

// Cupom dos títulos com juros semestrais: IPCA+ paga 2,9563% do valor corrigido (VNA, R$ 1.000 em 15/07/2000); Prefixado, R$ 48,81.
// Líquido do imposto regressivo. Sem a série inteira do IPCA, o cupom do IPCA+ fica de fora.
function cupons(titulos, ipca, hoje) {
  const out = [];
  for (const t of titulos) {
    if (!/juros semestrais/.test(norm(t.tipo))) continue;
    const pre = /prefixado/.test(norm(t.tipo));
    // Vencimentos do Tesouro Direto: Prefixado em 01/01; IPCA+ em 15/05 (ano ímpar) ou 15/08 (ano par).
    const [mm, dd] = pre ? ['01', '01'] : [t.ano % 2 ? '05' : '08', '15'];
    const meses = [Number(mm), ((Number(mm) + 5) % 12) + 1];
    for (let ano = Number(t.date.slice(0, 4)); ano <= Number(hoje.slice(0, 4)); ano++) for (const m of meses) {
      const dia = `${ano}-${String(m).padStart(2, '0')}-${dd}`;
      if (dia <= t.date || dia > hoje) continue;
      let v = 48.81;
      if (!pre) { const vna = vnaEm(dia, ipca); if (!vna) continue; v = vna * 0.029563; }
      const dias = entre(t.date, dia);
      const ir = dias <= 180 ? 0.225 : dias <= 360 ? 0.2 : dias <= 720 ? 0.175 : 0.15;
      out.push({ ticker: t.nome, com: maisDias(dia, -1), pag: dia, valor: t.qtd * v * (1 - ir), tipo: 'cupom', origem: 'mercado', estimada: false });
    }
  }
  return out;
}
function vnaEm(dia, ipca) {
  const fim = maisDias(`${dia.slice(0, 7)}-01`, -1).slice(0, 7); // no dia 15 vale o IPCA do mês anterior
  let v = 1000;
  for (let a = 2000, m = 7; ; m === 12 ? (a++, m = 1) : m++) {
    const k = `${a}-${String(m).padStart(2, '0')}`;
    if (k > fim) return v;
    if (!Number.isFinite(ipca[k])) return k >= maisDias(`${fim}-01`, -40).slice(0, 7) ? v : null; // o último mês pode não ter saído
    v *= 1 + ipca[k] / 100;
  }
}

// Evolução ------------------------------------------------------------------------------------------------
// Um ponto por dia: { d, v (patrimônio), ap (aplicado no que ele ainda tem), inv (v sem "Outros"), entrou, saiu, prov, r (rendimento do
// dia) }. O rendimento desconta aportes e resgates e conta o provento no dia em que o preço cai (ex). "Outros" (caixinha,
// previdência) entra no patrimônio e fica fora do rendimento: só se sabe o valor que ele digita.
const LONGE = 0.05; // compra a mais de 5% do preço do dia (print com a data de hoje): entra pelo preço do mercado
export function evolucao(cart, hist, provs, { hoje, idx = {} }) {
  const eixo = new Set();
  const inicio = [...cart.ops.filter((o) => o.tipo === 'compra'), ...cart.rf, ...cart.tesouro, ...cart.outros].map((x) => x.date).sort()[0];
  if (!inicio || !hist) return [];
  for (const s of Object.values(hist.series)) for (const d of s.d) if (d >= inicio && d <= hoje) eixo.add(d);
  for (const [d] of hist.cdi) if (d >= inicio && d <= hoje) eixo.add(d);
  if (!eixo.size) return [];
  const dias = [...eixo].sort();

  const papeis = [];
  const dolar = hist.series[DOLAR];
  for (const ticker of new Set(cart.ops.filter((o) => o.tipo === 'compra').map((o) => o.ticker))) {
    const ops = cart.ops.filter((o) => o.ticker === ticker && (o.tipo === 'compra' || o.tipo === 'venda')).sort((a, b) => a.date.localeCompare(b.date));
    const s = hist.series[yahooSymbol(ticker, (ops.find((o) => o.classe) || {}).classe)];
    const preco = (d) => { const p = s ? ate(s.d, s.c, d) : null; if (p === null || isB3(ticker)) return p; const u = dolar ? ate(dolar.d, dolar.c, d) : null; return u ? p * u : null; };
    papeis.push({ ops, preco, i: 0, qtd: 0, custo: 0 });
  }
  for (const t of cart.tesouro) {
    const s = hist.tes[chaveTes(t)] || [];
    const ds = s.map((x) => x[0]); const vs = s.map((x) => x[1]);
    const pu = (d) => ate(ds, vs, d);
    const p0 = pu(t.date) ?? vs[0] ?? null;
    const unit = t.aplicado ? t.aplicado / t.qtd : p0;
    if (!unit) continue;
    papeis.push({ ops: [{ date: t.date, tipo: 'compra', qtd: t.qtd, preco: unit }], preco: pu, i: 0, qtd: 0, custo: 0 });
  }
  const caixa = provs.filter((p) => p.com || p.pag).map((p) => ({ ex: p.com ? maisDias(p.com, 1) : p.pag, valor: p.valor })).sort((a, b) => a.ex.localeCompare(b.ex));
  const outros = [...cart.outros].sort((a, b) => a.date.localeCompare(b.date));

  const rfVista = new Set();
  const out = []; let antes = 0; let ic = 0;
  for (const d of dias) {
    let entrou = 0; let saiu = 0; let inv = 0; let ap = 0; let prov = 0;
    for (const p of papeis) {
      const m = p.preco(d);
      while (p.i < p.ops.length && p.ops[p.i].date <= d) {
        const o = p.ops[p.i++];
        const real = m && Math.abs(o.preco / m - 1) > LONGE ? m : o.preco;
        if (o.tipo === 'compra') { p.qtd += o.qtd; p.custo += o.qtd * o.preco; entrou += o.qtd * real; } else {
          const q = Math.min(o.qtd, p.qtd);
          if (p.qtd > 0) p.custo -= (p.custo / p.qtd) * q;
          p.qtd -= q; saiu += q * real;
          if (p.qtd < 1e-9) { p.qtd = 0; p.custo = 0; }
        }
      }
      if (!p.qtd) continue;
      inv += p.qtd * (m ?? p.custo / p.qtd); ap += p.custo;
    }
    for (const r of cart.rf) if (r.date <= d) {
      if (!rfVista.has(r)) { rfVista.add(r); entrou += r.valor; }
      inv += r.valor * fator(r.taxa, r.date, d, idx.cdi || {}, idx.ipca || {}, hoje); ap += r.valor;
    }
    while (ic < caixa.length && caixa[ic].ex <= d) prov += caixa[ic++].valor;
    const base = antes + entrou;
    const r = base > 0.01 ? (inv + saiu + prov) / base - 1 : 0;
    const ult = new Map();
    for (const o of outros) if (o.date <= d) ult.set(norm(o.nome), o.valor);
    const fora = soma([...ult.values()], (x) => x);
    out.push({ d, v: inv + fora, ap: ap + fora, inv, entrou, saiu, prov, r });
    antes = inv;
  }
  return out;
}

// Períodos --------------------------------------------------------------------------------------------------
export const PERIODOS = [['6m', '6 meses'], ['ano', 'Este ano'], ['12m', '12 meses'], ['tudo', 'Tudo']];
function comecoDe(per, hoje) {
  if (per === 'ano') return `${hoje.slice(0, 4)}-01-01`;
  if (per === '6m' || per === '12m') { const [a, m, d] = hoje.split('-').map(Number); return isoDate(new Date(a, m - 1 - (per === '6m' ? 6 : 12), d)); }
  return null;
}
// Os dias do período; o primeiro é a base (o último dia antes dele), de onde a conta parte.
export function recorte(dias, per, hoje) {
  const de = comecoDe(per, hoje);
  if (!de) return dias;
  const i = dias.findIndex((x) => x.d >= de);
  return i < 0 ? [] : dias.slice(Math.max(0, i - 1));
}

// Rendimento acumulado (%) da carteira, do CDI e do Ibovespa, todos partindo de 0 no mesmo dia; e a inflação do período.
export function comparar(dias, hist, idx = {}) {
  if (dias.length < 2) return null;
  const base = dias[0].d; const ibov = hist.series[IBOV];
  const ib0 = ibov ? ate(ibov.d, ibov.c, base) : null;
  let cart = 1; let cdi = 1; let ic = hist.cdi.findIndex(([d]) => d >= base);
  const linhas = { carteira: [], cdi: [], ibov: [] };
  dias.forEach((x, i) => {
    if (i) cart *= 1 + x.r;
    while (ic >= 0 && ic < hist.cdi.length && hist.cdi[ic][0] < x.d) cdi *= 1 + hist.cdi[ic++][1] / 100; // a taxa do dia rende até o seguinte
    linhas.carteira.push((cart - 1) * 100);
    linhas.cdi.push(hist.cdi.length ? (cdi - 1) * 100 : null);
    const p = ib0 ? ate(ibov.d, ibov.c, x.d) : null;
    linhas.ibov.push(p ? (p / ib0 - 1) * 100 : null);
  });
  const fim = dias[dias.length - 1].d;
  const ipca = idx.ipca && Object.keys(idx.ipca).length ? (fator({ idx: 'IPCA', taxa: 0 }, base, fim, {}, idx.ipca, '9999-12-31') - 1) * 100 : null;
  return { d: dias.map((x) => x.d), ...linhas, ipca };
}

// Rendimento por mês: [{ mes, pct, ganho (R$) }]. O primeiro dia do recorte é só a base.
export function porMes(dias) {
  const m = new Map();
  dias.forEach((x, i) => {
    const k = x.d.slice(0, 7);
    if (!i && dias.length > 1 && dias[1].d.slice(0, 7) !== k) return;
    const a = m.get(k) || { mes: k, f: 1, ganho: 0 };
    if (i) { a.f *= 1 + x.r; a.ganho += x.inv + x.saiu + x.prov - x.entrou - dias[i - 1].inv; }
    m.set(k, a);
  });
  return [...m.values()].map((a) => ({ mes: a.mes, pct: (a.f - 1) * 100, ganho: a.ganho }));
}

// Se cada aporte tivesse ido para o CDI no mesmo dia (e cada venda e provento saído de lá): quanto haveria hoje.
export function noCdi(dias, cdi) {
  if (!dias.length || !cdi.length) return null;
  let v = 0; let ic = 0;
  for (const x of dias) {
    while (ic < cdi.length && cdi[ic][0] < x.d) { if (v) v *= 1 + cdi[ic][1] / 100; ic++; }
    v += x.entrou - x.saiu - x.prov;
  }
  return v;
}

// O resultado inteiro ---------------------------------------------------------------------------------------
// v = valuate() da carteira ajustada. aberto = valorização do que ele tem; vendas = lucro ou prejuízo já realizado.
export function resultado(v, cart, provs) {
  const aberto = v.resultado;
  const vendas = soma(positions(cart.ops), (p) => p.realizado);
  const rec = soma(provs.filter((p) => p.estado === 'recebido'), (p) => p.valor);
  const falta = soma(provs.filter((p) => p.estado === 'a receber'), (p) => p.valor);
  const total = aberto + vendas + rec;
  return { aberto, vendas, proventos: rec, aReceber: falta, total, pct: v.custo ? (total / v.custo) * 100 : 0 };
}

// Proventos por mês de pagamento, nos últimos `n` meses até o de hoje, mais os meses à frente que já têm data.
export function proventosPorMes(provs, hoje, n = 12) {
  const [a, m] = hoje.split('-').map(Number);
  const de = isoDate(new Date(a, m - n, 1)).slice(0, 7);
  const out = new Map();
  for (let i = 0; i < n; i++) out.set(isoDate(new Date(a, m - n + i, 1)).slice(0, 7), { recebido: 0, aReceber: 0 });
  for (const p of provs) {
    const k = (p.pag || '').slice(0, 7);
    if (!k || k < de) continue;
    if (!out.has(k)) out.set(k, { recebido: 0, aReceber: 0 });
    out.get(k)[p.estado === 'recebido' ? 'recebido' : 'aReceber'] += p.valor;
  }
  return [...out].sort((x, y) => x[0].localeCompare(y[0])).map(([mes, x]) => ({ mes, ...x }));
}

// Junta tudo, para a aba guardar e só redesenhar.
export function analisar(cartNota, hist, { hoje, idx }) {
  const { cart, eventos } = ajustar(cartNota, hist);
  const provs = proventos(cart, hist, { hoje, ipca: (idx && idx.ipca) || {} });
  return { cart, eventos, provs, dias: evolucao(cart, hist, provs, { hoje, idx: idx || {} }) };
}
