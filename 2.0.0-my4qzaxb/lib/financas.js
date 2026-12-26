// Financeiro (1.25.0, pedido do Lucas: "aba de financeiro com meus gastos, que eu colocaria do jeito mais fácil
// possível no fim do mês, e meus investimentos sempre atualizados"). Funções puras (sem DOM nem rede), testadas
// por scripts/teste-financas.mjs. Tudo fica em Markdown no cofre, em Financeiro/ (formato em Financeiro/CLAUDE.md):
//
//   Financeiro/Gastos/AAAA-MM.md   um mês: "## Gastos" e "## Entradas", uma linha por lançamento
//       - 2026-12-03 · 45,90 · Mercado Extra · mercado
//       - 2026-12-10 · 50,00 · Posto Coqueira [cartão 4321, fatura 2027-01] · transporte     (1.43.0: compra no cartão)
//   Financeiro/Cartoes.md          fechamento de cada cartão:             - 4321 · fecha 2 · vence 10
//   Financeiro/Fixos.md            gastos de todo mês ("Lançar fixos"):   - dia 5 · 1.200,00 · Aluguel · moradia
//   Financeiro/Orcamento.md        limite por categoria:                  - mercado · 800,00
//   Financeiro/Regras.md           categoria aprendida:                   - uber → transporte
//   Financeiro/Carteira.md         "## Operações", "## Renda fixa", "## Tesouro", "## Outros"
//       - 2026-03-10 · compra · MXRF11 · 100 · 10,05          (compra | venda: quantidade · preço; + classe opcional)
//       - 2026-12-15 · provento · MXRF11 · 8,40               (valor recebido)
//       - 2026-01-02 · desdobramento · SLCE3 · 1,125        (cotas novas por cota antiga; 1 = não aplicar o do mercado)
//       - 2026-01-10 · CDB Itaú · 5.000,00 · 102% CDI · 2028-01-10
//       - 2026-02-01 · Tesouro IPCA+ 2035 · 0,42 · 1.500,00   (títulos · valor aplicado)
//       - 2026-12-01 · Previdência · 4.200,00                 (valor atualizado à mão na data)
//   Financeiro/Patrimonio.md       uma linha por dia (o app grava):       - 2026-12-19 · 24.300,55
//
// Inspirado em projetos parecidos: regras que aprendem a categoria (Firefly III, Actual Budget), alocação,
// proventos e evolução do patrimônio (Ghostfolio), dados em Markdown puro legíveis sem o app (Ledgr, Tare Money).

export const DIR = 'Financeiro';
export const GASTOS_DIR = `${DIR}/Gastos`;
export const FILES = {
  carteira: `${DIR}/Carteira.md`, fixos: `${DIR}/Fixos.md`, orcamento: `${DIR}/Orcamento.md`,
  regras: `${DIR}/Regras.md`, cartoes: `${DIR}/Cartoes.md`, patrimonio: `${DIR}/Patrimonio.md`,
  cotacoes: `${DIR}/Cotacoes.md`, // 1.27.2: gerada pelo AMOR do PC para o AMOR web (o navegador não busca cotações)
  historico: `${DIR}/Historico.md`, // 1.49.0: idem, com a história do mercado (proventos, CDI, Ibovespa)
};
export const monthPath = (mes) => `${GASTOS_DIR}/${mes}.md`;

// Categorias ------------------------------------------------------------------------------------------
export const CATEGORIAS = [
  { id: 'mercado', label: 'Mercado', cor: '#2F9E44', icone: '🛒' },
  { id: 'restaurante', label: 'Restaurante e delivery', cor: '#E8590C', icone: '🍔' },
  { id: 'transporte', label: 'Transporte', cor: '#F08C00', icone: '🚗' },
  { id: 'moradia', label: 'Moradia', cor: '#1971C2', icone: '🏠' },
  { id: 'contas', label: 'Contas da casa', cor: '#0B8584', icone: '💡' },
  { id: 'saude', label: 'Saúde', cor: '#E03131', icone: '💊' },
  { id: 'educacao', label: 'Educação', cor: '#7048E8', icone: '📚' },
  { id: 'lazer', label: 'Lazer', cor: '#C2457A', icone: '🎉' },
  { id: 'compras', label: 'Compras', cor: '#B7860B', icone: '🛍️' },
  { id: 'assinaturas', label: 'Assinaturas', cor: '#4C6EF5', icone: '📺' },
  { id: 'viagem', label: 'Viagem', cor: '#1098AD', icone: '✈️' },
  { id: 'cuidados', label: 'Cuidados pessoais', cor: '#D6336C', icone: '💇' },
  { id: 'presentes', label: 'Presentes', cor: '#AE3EC9', icone: '🎁' },
  { id: 'taxas', label: 'Taxas e impostos', cor: '#5C677D', icone: '🧾' },
  { id: 'outros', label: 'Outros', cor: '#868E96', icone: '•' },
];
export const ENTRADAS = [
  { id: 'salario', label: 'Salário e bolsa', cor: '#2F9E44', icone: '💼' },
  { id: 'rendimentos', label: 'Rendimentos', cor: '#0CA678', icone: '📈' },
  { id: 'extra', label: 'Outras entradas', cor: '#5C7CFA', icone: '➕' },
];
const CAT_MAP = new Map([...CATEGORIAS, ...ENTRADAS].map((c) => [c.id, c]));
export const catInfo = (id) => CAT_MAP.get(id) || CAT_MAP.get('outros');
export const isCat = (id) => CAT_MAP.has(id);

// Classes de investimento (alocação)
export const CLASSES = [
  { id: 'acao', label: 'Ações', cor: '#4C6EF5' },
  { id: 'fii', label: 'FIIs', cor: '#F08C00' },
  { id: 'etf', label: 'ETFs', cor: '#15AABF' },
  { id: 'bdr', label: 'BDRs', cor: '#7048E8' },
  { id: 'exterior', label: 'Exterior', cor: '#AE3EC9' },
  { id: 'cripto', label: 'Cripto', cor: '#E8590C' },
  { id: 'rendafixa', label: 'Renda fixa', cor: '#2F9E44' },
  { id: 'tesouro', label: 'Tesouro Direto', cor: '#0CA678' },
  { id: 'outros', label: 'Outros', cor: '#868E96' },
];
const CLASS_MAP = new Map(CLASSES.map((c) => [c.id, c]));
export const classInfo = (id) => CLASS_MAP.get(id) || CLASS_MAP.get('outros');
const CLASS_IDS = new Set(['acao', 'fii', 'etf', 'bdr', 'exterior', 'cripto']);

// Números e datas -------------------------------------------------------------------------------------
// "1.234,56", "1234.56", "R$ 45,90", "-45,90", "45" → número (ou null).
export function parseMoney(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  let t = String(s ?? '').trim().replace(/R\$|US\$|\s/g, '');
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (t.endsWith('-')) { neg = true; t = t.slice(0, -1); }
  if (t.startsWith('-')) { neg = !neg; t = t.slice(1); } else if (t.startsWith('+')) t = t.slice(1);
  if (!/^[\d.,]+$/.test(t)) return null;
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) t = t.replace(/,/g, '');
  else if (lastDot >= 0 && lastComma < 0) {
    // "1.234" (milhar) ou "12.5" (decimal): 3 dígitos depois do último ponto = milhar
    const parts = t.split('.');
    if (parts.length > 2 || parts[parts.length - 1].length === 3) t = t.replace(/\./g, '');
  }
  const v = Number(t);
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

// Número com vírgula (como no cofre): 1234.5 → "1.234,50"; casas = 2 (ou até 8 para quantidades).
export function fmtNum(v, casas = 2, max = casas) {
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: max });
}
export const fmtQtd = (v) => fmtNum(v, 0, 8);
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtBRL = (v) => BRL.format(Number.isFinite(v) ? v : 0);
export function fmtPct(v, casas = 2) {
  if (!Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (iso) => iso.slice(0, 7);
export function addMonths(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (mes) => { const [a, m] = mes.split('-').map(Number); return `${MESES[m - 1]} de ${a}`; };
export const monthShort = (mes) => { const [a, m] = mes.split('-').map(Number); return `${MESES_CURTOS[m - 1]}/${String(a).slice(2)}`; };
export const daysInMonth = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cleanText = (s) => String(s ?? '').replace(/[·\r\n]+/g, '-').replace(/\s+/g, ' ').trim();

// Notas: seções e linhas -------------------------------------------------------------------------------
// Devolve [{ title, start, end }] (linhas do "## Título" até a próxima seção).
function sections(lines) {
  const out = [];
  lines.forEach((l, i) => {
    const m = /^##\s+(.+?)\s*$/.exec(l);
    if (m) { if (out.length) out[out.length - 1].end = i; out.push({ title: norm(m[1]), start: i, end: lines.length }); }
  });
  return out;
}
const findSection = (lines, names) => sections(lines).find((s) => names.some((n) => s.title.startsWith(n)));

// Acrescenta linhas no fim de uma seção (cria a seção se não existir), sem mexer no resto do arquivo.
export function appendToSection(text, title, newLines) {
  if (!newLines.length) return text;
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const sec = findSection(lines, [norm(title)]);
  if (!sec) {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push('', `## ${title}`, ...newLines, '');
    return lines.join('\n');
  }
  let at = sec.end;
  while (at > sec.start + 1 && lines[at - 1].trim() === '') at--;
  lines.splice(at, 0, ...newLines);
  return lines.join('\n');
}

// Troca (ou apaga, com null) a n-ésima ocorrência de uma linha exata.
export function replaceLine(text, raw, ordinal, next) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  let seen = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== raw) continue;
    if (seen++ !== ordinal) continue;
    if (next === null) lines.splice(i, 1); else lines[i] = next;
    return lines.join('\n');
  }
  throw new Error('[CONFLITO] A linha mudou por fora. Recarregue e tente de novo.');
}

// Itera as linhas "- ..." de uma seção, com a ocorrência (para editar a linha certa depois).
function sectionItems(lines, names) {
  const sec = findSection(lines, names);
  if (!sec) return [];
  const seen = new Map();
  const out = [];
  for (let i = sec.start + 1; i < sec.end; i++) {
    const raw = lines[i];
    if (!/^\s*[-*]\s+/.test(raw)) continue;
    const ord = seen.get(raw) || 0;
    seen.set(raw, ord + 1);
    out.push({ raw, ordinal: ord, body: raw.replace(/^\s*[-*]\s+/, '').trim() });
  }
  return out;
}
const fields = (body) => body.split(/\s+·\s+/).map((s) => s.trim());

// Mês de gastos ----------------------------------------------------------------------------------------
export function monthNote(mes) {
  return `---\ntipo: gastos\nmes: ${mes}\n---\n\n# Gastos de ${monthLabel(mes)}\n\n## Gastos\n\n## Entradas\n`;
}

export function lancLine(t) {
  return `- ${t.date} · ${fmtNum(Math.abs(t.valor))} · ${cleanText(t.desc) || 'Sem descrição'}${t.cartao ? ` [cartão ${t.cartao}${t.fatura ? `, fatura ${t.fatura}` : ''}]` : ''} · ${t.cat}`;
}

function parseLanc(item, tipo) {
  const f = fields(item.body);
  if (f.length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(f[0])) return null;
  const valor = parseMoney(f[1]);
  if (valor === null) return null;
  const cat = f.length >= 4 && /^[a-z0-9-]+$/.test(f[f.length - 1]) ? f[f.length - 1] : (tipo === 'entrada' ? 'extra' : 'outros');
  const desc = (f.length >= 4 && cat === f[f.length - 1] ? f.slice(2, -1) : f.slice(2)).join(' · ');
  const c = /^(.*?)\s*\[cart[aã]o ([^\],]+)(?:, fatura (\d{4}-\d{2}))?\]$/.exec(desc);
  return { date: f[0], valor: Math.abs(valor), desc: c ? c[1] : desc, cat, tipo, ...(c ? { cartao: c[2] } : {}), ...(c && c[3] ? { fatura: c[3] } : {}), raw: item.raw, ordinal: item.ordinal };
}

export function parseMonth(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const gastos = sectionItems(lines, ['gastos', 'despesas']).map((it) => parseLanc(it, 'gasto')).filter(Boolean);
  const entradas = sectionItems(lines, ['entradas', 'receitas']).map((it) => parseLanc(it, 'entrada')).filter(Boolean);
  return { gastos, entradas };
}

export function addLancs(text, mes, rows) {
  let t = text || monthNote(mes);
  const g = rows.filter((r) => r.tipo !== 'entrada').sort((a, b) => a.date.localeCompare(b.date)).map(lancLine);
  const e = rows.filter((r) => r.tipo === 'entrada').sort((a, b) => a.date.localeCompare(b.date)).map(lancLine);
  t = appendToSection(t, 'Gastos', g);
  t = appendToSection(t, 'Entradas', e);
  return t;
}

// Cartão e fatura (1.43.0) ---------------------------------------------------------------------------------
// fecha = último dia que entra na fatura; a fatura leva o nome do mês em que vence. O banco não informa o fechamento pelo Open
// Finance: sem o Lucas dizer, vale 8 dias antes do vencimento (conferido no centavo com o Mastercard dele: fecha 2, vence 10).
export function parseCartoes(text) {
  const out = {};
  for (const l of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*-\s+(\S+)\s+·\s+fecha\s+(\d{1,2})\s+·\s+vence\s+(\d{1,2})\s*$/.exec(l);
    if (m && +m[2] >= 1 && +m[2] <= 31 && +m[3] >= 1 && +m[3] <= 31) out[m[1]] = { fecha: +m[2], vence: +m[3] };
  }
  return out;
}
export const cartoesNote = (map) => `---\ntipo: cartoes\n---\n\n# Cartões\n\nÚltimo dia que entra na fatura e dia do vencimento de cada cartão (pelo final). A aba Financeiro usa para separar as faturas.\n\n## Cartões\n${Object.entries(map).map(([id, c]) => `- ${id} · fecha ${c.fecha} · vence ${c.vence}`).join('\n')}\n`;
export const cicloPadrao = (vence = 10) => ({ fecha: ((vence - 8 - 1 + 30) % 30) + 1, vence });
const diaNoMes = (mes, d) => `${mes}-${pad(Math.min(d, daysInMonth(mes)))}`;
// De que fatura (mês do vencimento) é a compra: o que o banco disse vale mais que a conta pelo dia.
export function faturaDe(t, ciclo) {
  if (t.fatura) return t.fatura;
  const mes = monthOf(t.date);
  const fecha = t.date <= diaNoMes(mes, ciclo.fecha) ? mes : addMonths(mes, 1);
  return ciclo.vence <= ciclo.fecha ? addMonths(fecha, 1) : fecha;
}
export function periodoDaFatura(mes, ciclo) {
  const fecha = ciclo.vence <= ciclo.fecha ? addMonths(mes, -1) : mes;
  const d = new Date(`${diaNoMes(addMonths(fecha, -1), ciclo.fecha)}T12:00:00`); d.setDate(d.getDate() + 1);
  return { de: isoDate(d), ate: diaNoMes(fecha, ciclo.fecha), vence: diaNoMes(mes, ciclo.vence) };
}
// Marca na nota do mês de que cartão (e fatura, quando o banco já disse) é cada compra que veio do banco. Só mexe na etiqueta.
export function marcarCartoes(text, vistos) {
  let out = text;
  const livres = parseMonth(text).gastos.map((g) => ({ g, usado: false }));
  const troca = [];
  for (const v of vistos || []) {
    if (!v.final || v.valor >= 0) continue;
    const nome = slug(limpaNome(v.desc)).slice(0, 5);
    const igual = (x) => !x.usado && x.g.date === v.date && Math.abs(x.g.valor + v.valor) < 0.005 && (!x.g.cartao || x.g.cartao === v.final) && slug(limpaNome(x.g.desc)).startsWith(nome);
    const x = livres.find(igual);
    if (!x) continue;
    x.usado = true;
    if (x.g.cartao !== v.final || (v.fatura && x.g.fatura !== v.fatura)) troca.push([x.g, { ...x.g, cartao: v.final, ...(v.fatura ? { fatura: v.fatura } : {}) }]);
  }
  for (const [de, para] of troca.sort((a, b) => b[0].ordinal - a[0].ordinal)) out = replaceLine(out, de.raw, de.ordinal, lancLine(para));
  return out;
}

// Nome da loja como o Itaú manda → como se lê: "MOBY DICKVILA VELHABRA" → "Moby Dick" · "PG *TEMBICISAO PAULOBR" → "Tembici".
// A cidade vem colada e às vezes cortada; só sai a que está na lista, para não comer o nome da loja.
const CIDADES = ['VILA VELHA', 'VITORIA', 'SERRA', 'CARIACICA', 'GUARAPARI', 'ANCHIETA', 'VIANA', 'LINHARES', 'COLATINA', 'ARACRUZ', 'DOMINGOS MARTINS', 'CACHOEIRO DE I', 'RIO DE JANEIRO', 'NITEROI', 'SAO PAULO', 'OSASCO', 'BARUERI', 'CAMPINAS',
  'GUARULHOS', 'BIRIGUI', 'CONTAGEM', 'BELO HORIZONTE', 'NOVA LIMA', 'BETIM', 'CURITIBA', 'PORTO ALEGRE', 'FLORIANOPOLIS', 'BRASILIA', 'GOIANIA', 'SALVADOR', 'RECIFE', 'FORTALEZA', 'PORTO SEGURO', 'SAN FRANCISCO', 'NEW YORK', 'SEATTLE', 'DUBLIN'];
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'com', 'para']);
const titulo = (s) => s.split(' ').map((w, i) => {
  if (/[a-z]/.test(w) || !/[AEIOUÁÉÍÓÚÂÊÔÃÕ]/.test(w)) return i && MINUSCULAS.has(w.toLowerCase()) ? w.toLowerCase() : w; // já tem minúscula, ou é sigla
  const l = w.toLowerCase();
  return i && MINUSCULAS.has(l) ? l : l.replace(/^[^a-zà-ú]*[a-zà-ú]/, (x) => x.toUpperCase());
}).join(' ');
export function limpaNome(desc) {
  let s = cleanText(desc);
  const iof = /^IOF INTERNACIONAL - /i.exec(s);
  if (iof) return `IOF ${limpaNome(s.slice(iof[0].length))}`;
  if (/^IOF /.test(s)) return s;
  const pix = /^Pagamento de Pix QR Code /i.exec(s);
  if (pix) return `${titulo(s.slice(pix[0].length).replace(/\s+(LTDA\.?|S\.?\/?A\.?)$/i, ''))} (Pix)`;
  if (/^(pix (enviado|recebido)|compra d[eé]bito) /i.test(s)) return titulo(s);
  if (/^(sa[ií]da|entrada) cor |^d[eé]bito autom|^sal[aá]rio |^pagamento /i.test(s)) return s;
  let parcela = '';
  const p = /\s*-?\s*(\d{1,2}\/\d{1,2})$/.exec(s);
  if (p) { parcela = ` ${p[1]}`; s = s.slice(0, p.index); }
  const pais = /(BRA|BR|USA|IRL)$/i.exec(s);
  if (pais || (p && s.length >= 17)) {
    const corpo = pais ? s.slice(0, pais.index) : s;
    const alto = corpo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    // com o país, a cidade perde no máximo as últimas letras; na compra parcelada pode sobrar só o começo dela
    let corte = 0;
    for (const c of CIDADES) for (let n = c.length; n >= (pais ? Math.min(c.length, 11) : 5) && n > corte; n--) if (alto.endsWith(c.slice(0, n)) && alto.length - n >= 3) { corte = n; break; }
    if (corte) s = corpo.slice(0, corpo.length - corte);
  }
  s = s.replace(/^AMAZONMKTPLC\*?/i, 'Amazon ').replace(/^(MP|PG|PAG|DL|ZP|ZIG|EC|IFD|COMPROP|SUMUP)\s*\*\s*/i, '').replace(/\*/g, ' ')
    .replace(/^\d{2,}\s*-\s*/, '').replace(/^\d{5,}(?=\D)/, '').replace(/(\D)\d{4,}$/, '$1')
    .replace(/([a-zà-ú])([A-Z])/g, '$1 $2').replace(/Tik Tok/, 'TikTok').replace(/\s+(LTDA|LTD|LT|ME|EIRELI|S\/?A)\.?$/i, '').replace(/[\s-]+$/, '').replace(/\s+/g, ' ').trim();
  return s.length < 2 ? cleanText(desc) : `${titulo(s)}${parcela}`;
}

// Resumo do mês: totais, por categoria (maior primeiro), por dia.
export function summarize(month) {
  const total = month.gastos.reduce((s, g) => s + g.valor, 0);
  const entradas = month.entradas.reduce((s, g) => s + g.valor, 0);
  const byCat = new Map();
  for (const g of month.gastos) byCat.set(g.cat, (byCat.get(g.cat) || 0) + g.valor);
  const cats = [...byCat].map(([id, valor]) => ({ id, valor, pct: total ? (valor / total) * 100 : 0 })).sort((a, b) => b.valor - a.valor);
  return { total, entradas, saldo: entradas - total, cats, count: month.gastos.length };
}

// Fixos, orçamento e regras ------------------------------------------------------------------------------
export function parseFixos(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const items = sectionItems(lines, ['fixos', 'gastos fixos', 'todo mes']);
  const list = items.length ? items : lines.filter((l) => /^\s*-\s+/.test(l)).map((raw) => ({ raw, ordinal: 0, body: raw.replace(/^\s*-\s+/, '').trim() }));
  return list.map((it) => {
    const f = fields(it.body);
    let dia = 1;
    if (/^dia\s+\d{1,2}$/i.test(f[0])) dia = Number(f.shift().replace(/\D/g, ''));
    const valor = parseMoney(f[0]);
    if (valor === null || f.length < 2) return null;
    const last = f[f.length - 1];
    const hasCat = f.length >= 3 && /^[a-z0-9-]+$/.test(last);
    const cat = hasCat ? last : 'outros';
    const desc = (hasCat ? f.slice(1, -1) : f.slice(1)).join(' · ');
    return { dia: Math.min(Math.max(dia, 1), 31), valor: Math.abs(valor), desc, cat, tipo: ENTRADAS.some((e) => e.id === cat) ? 'entrada' : 'gasto' };
  }).filter(Boolean);
}
export function fixosNote(list) {
  return `---\ntipo: gastos-fixos\n---\n\n# Gastos fixos\n\nTodo mês, o botão "Lançar fixos" da aba Financeiro copia estas linhas para o mês (dia · valor · descrição · categoria).\n\n## Fixos\n${list.map((f) => `- dia ${f.dia} · ${fmtNum(f.valor)} · ${cleanText(f.desc)} · ${f.cat}`).join('\n')}\n`;
}

export function parseOrcamento(text) {
  const out = {};
  for (const l of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*-\s+([a-z0-9-]+)\s+·\s+(.+?)\s*$/.exec(l);
    if (!m) continue;
    const v = parseMoney(m[2]);
    if (v !== null && v > 0) out[m[1]] = v;
  }
  return out;
}
export function orcamentoNote(map) {
  const rows = Object.entries(map).filter(([, v]) => v > 0).map(([id, v]) => `- ${id} · ${fmtNum(v)}`);
  return `---\ntipo: orcamento\n---\n\n# Orçamento por categoria (limite do mês)\n\n## Orçamento\n${rows.join('\n')}\n`;
}

export function parseRegras(text) {
  const out = [];
  for (const l of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*-\s+(.+?)\s+(?:→|->)\s+([a-z0-9-]+)\s*$/.exec(l);
    if (m && norm(m[1]).trim().length >= 2) out.push({ key: norm(m[1]).trim(), cat: m[2] });
  }
  return out;
}
export const regraLine = (key, cat) => `- ${key} → ${cat}`;
export const regrasNote = () => '---\ntipo: regras-gastos\n---\n\n# Regras de categoria\n\nQuando a descrição de um gasto contém o texto da esquerda, ele entra na categoria da direita. A aba Financeiro acrescenta uma regra sempre que você troca a categoria de um gasto importado.\n\n## Regras\n';

// Regras de fábrica (comércios comuns no Brasil). As do Lucas (Regras.md) vêm antes.
const BUILTIN = [
  ['ifood', 'restaurante'], ['rappi', 'restaurante'], ['ze delivery', 'restaurante'], ['zé delivery', 'restaurante'], ['mcdonald', 'restaurante'], ['burger king', 'restaurante'],
  ['bk ', 'restaurante'], ['subway', 'restaurante'], ['restaurante', 'restaurante'], ['burger', 'restaurante'], ['burguer', 'restaurante'], ['pizza', 'restaurante'], ['sushi', 'restaurante'], ['grill', 'restaurante'], ['quiosque', 'restaurante'], ['boteco', 'restaurante'], ['botequim', 'restaurante'], ['sorvete', 'restaurante'], ['sucos', 'restaurante'], ['churrasc', 'restaurante'], ['hamburg', 'restaurante'], ['confeitaria', 'restaurante'], ['lanchonete', 'restaurante'], ['pizzaria', 'restaurante'], ['padaria', 'restaurante'],
  ['cafe', 'restaurante'], ['bar ', 'restaurante'], ['outback', 'restaurante'], ['coco bambu', 'restaurante'], ['habib', 'restaurante'], ['starbucks', 'restaurante'], ['sorveteria', 'restaurante'], ['acai', 'restaurante'],
  ['supermerc', 'mercado'], ['mercado', 'mercado'], ['atacad', 'mercado'], ['assai', 'mercado'], ['carrefour', 'mercado'], ['extra ', 'mercado'], ['pao de acucar', 'mercado'],
  ['hortifruti', 'mercado'], ['casafruti', 'mercado'], ['mercearia', 'mercado'], ['sacolao', 'mercado'], ['epa ', 'mercado'], ['perim', 'mercado'], ['casagrande', 'mercado'], ['ok superm', 'mercado'], ['acougue', 'mercado'],
  ['uber', 'transporte'], ['tembici', 'transporte'], ['99app', 'transporte'], ['99 tecnologia', 'transporte'], ['99pop', 'transporte'], ['cabify', 'transporte'], ['posto', 'transporte'], ['combust', 'transporte'],
  ['shell', 'transporte'], ['ipiranga', 'transporte'], ['petrobras', 'transporte'], ['estacion', 'transporte'], ['sem parar', 'transporte'], ['conectcar', 'transporte'], ['veloe', 'transporte'],
  ['pedagio', 'transporte'], ['onibus', 'transporte'], ['transcol', 'transporte'], ['metro', 'transporte'], ['detran', 'taxas'], ['ipva', 'taxas'],
  ['aluguel', 'moradia'], ['condominio', 'moradia'], ['iptu', 'taxas'], ['imobiliaria', 'moradia'],
  ['edp', 'contas'], ['energia', 'contas'], ['cesan', 'contas'], ['sabesp', 'contas'], ['agua', 'contas'], ['claro', 'contas'], ['vivo', 'contas'], ['tim ', 'contas'], ['oi ', 'contas'],
  ['net servicos', 'contas'], ['internet', 'contas'], ['gas ', 'contas'], ['ultragaz', 'contas'], ['liquigas', 'contas'],
  ['netflix', 'assinaturas'], ['spotify', 'assinaturas'], ['disney', 'assinaturas'], ['hbo', 'assinaturas'], ['max.com', 'assinaturas'], ['prime video', 'assinaturas'], ['amazon prime', 'assinaturas'],
  ['youtube', 'assinaturas'], ['google one', 'assinaturas'], ['apple.com', 'assinaturas'], ['icloud', 'assinaturas'], ['deezer', 'assinaturas'], ['globoplay', 'assinaturas'], ['claude', 'assinaturas'],
  ['anthropic', 'assinaturas'], ['openai', 'assinaturas'], ['chatgpt', 'assinaturas'], ['github', 'assinaturas'], ['microsoft', 'assinaturas'], ['xbox', 'lazer'], ['playstation', 'lazer'], ['steam', 'lazer'],
  ['nintendo', 'lazer'], ['cinema', 'lazer'], ['cinemark', 'lazer'], ['ingresso', 'lazer'], ['sympla', 'lazer'], ['eventim', 'lazer'], ['show', 'lazer'],
  ['farmacia', 'saude'], ['drogaria', 'saude'], ['droga', 'saude'], ['raia', 'saude'], ['drogasil', 'saude'], ['pague menos', 'saude'], ['pacheco', 'saude'], ['laborat', 'saude'],
  ['clinica', 'saude'], ['hospital', 'saude'], ['unimed', 'saude'], ['odonto', 'saude'], ['medic', 'saude'], ['academia', 'saude'], ['smart fit', 'saude'], ['smartfit', 'saude'], ['gympass', 'saude'], ['wellhub', 'saude'],
  ['universidade', 'educacao'], ['faculdade', 'educacao'], ['curso', 'educacao'], ['udemy', 'educacao'], ['alura', 'educacao'], ['livraria', 'educacao'], ['escola', 'educacao'],
  ['amazon', 'compras'], ['mercadolivre', 'compras'], ['mercado livre', 'compras'], ['shopee', 'compras'], ['aliexpress', 'compras'], ['shein', 'compras'], ['magalu', 'compras'], ['magazine', 'compras'],
  ['americanas', 'compras'], ['renner', 'compras'], ['riachuelo', 'compras'], ['c&a', 'compras'], ['zara', 'compras'], ['centauro', 'compras'], ['decathlon', 'compras'], ['kabum', 'compras'], ['tiktok', 'compras'],
  ['airbnb', 'viagem'], ['booking', 'viagem'], ['hotel', 'viagem'], ['latam', 'viagem'], ['gol linhas', 'viagem'], ['azul linhas', 'viagem'], ['decolar', 'viagem'], ['123milhas', 'viagem'],
  ['barbearia', 'cuidados'], ['salao', 'cuidados'], ['cabeleire', 'cuidados'], ['boticario', 'cuidados'], ['natura', 'cuidados'], ['sephora', 'cuidados'],
  ['tarifa', 'taxas'], ['irrf', 'taxas'], ['seguro', 'taxas'], ['joias', 'compras'], ['pichau', 'compras'], ['anuidade', 'taxas'], ['iof', 'taxas'], ['juros', 'taxas'], ['multa', 'taxas'], ['imposto', 'taxas'], ['darf', 'taxas'],
];
const BUILTIN_ENTRADA = [['salario', 'salario'], ['bolsa', 'salario'], ['estagio', 'salario'], ['remuneracao', 'salario'], ['folha', 'salario'], ['pro labore', 'salario'],
  ['rendimento', 'rendimentos'], ['jscp', 'rendimentos'], ['juros td', 'rendimentos'], ['dividend', 'rendimentos'], ['juros s/ capital', 'rendimentos'], ['jcp', 'rendimentos']];

// Categoria pela descrição: regras do Lucas primeiro (a mais longa vence), depois as de fábrica.
export function guessCat(desc, regras = [], tipo = 'gasto') {
  const d = ` ${norm(desc).replace(/[^a-z0-9&.%]+/g, ' ')} `;
  const mine = regras.filter((r) => d.includes(` ${r.key}`) || d.includes(r.key)).sort((a, b) => b.key.length - a.key.length)[0];
  if (mine && (tipo !== 'entrada' || ENTRADAS.some((e) => e.id === mine.cat))) return { cat: mine.cat, sure: true };
  const list = tipo === 'entrada' ? BUILTIN_ENTRADA : BUILTIN;
  // De fábrica: a palavra tem que começar ali ("uber" acha "UBER *TRIP", "bar " não acha "barbearia").
  for (const [k, c] of list) if (d.includes(` ${norm(k)}`)) return { cat: c, sure: true };
  return { cat: tipo === 'entrada' ? 'extra' : 'outros', sure: false };
}

// Chave da regra aprendida: as duas primeiras palavras "de verdade" da descrição.
export function ruleKey(desc) {
  const words = norm(desc)
    .replace(/\b(pag|pagto|pgto|mp|pg|ec|compra|cartao|deb|debito|credito|enviado|recebido|pix|ted|doc|transf|parc\w*|\d+\/\d+)\b\*?/g, ' ')
    .replace(/[^a-z& ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
  return words.slice(0, 2).join(' ');
}

// Importação: extrato, fatura e texto colado -------------------------------------------------------------
// Linhas que não são gasto nem entrada (saldo, pagamento da própria fatura, aplicação automática).
const SKIP = /\b(saldo|s a l d o|debito automatico (de |da )?fatura|pagamento (de )?fatura|pagto fatura|pag fatura|pagamento recebido|pagamento efetuado|fatura paga|credito de pagamento|apl(ic)?\.? ?aplic aut|res(g)?\.? ?aplic aut|rend pago aplic|aplicacao automatica|resgate automatico|total (da fatura|de lancamentos)|limite)\b/;

function isoFrom(dd, mm, yyyy, fallbackYear) {
  let y = yyyy ? Number(yyyy) : fallbackYear;
  if (y < 100) y += 2000;
  const d = Number(dd); const m = Number(mm);
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
const MES_IDX = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

// OFX (extrato do Itaú, Nubank, Inter…): blocos <STMTTRN> com DTPOSTED, TRNAMT e MEMO/NAME.
export function parseOFX(text) {
  const out = [];
  const blocks = String(text).split(/<STMTTRN>/i).slice(1);
  for (const b of blocks) {
    const tag = (n) => { const m = new RegExp(`<${n}>([^<\\r\\n]*)`, 'i').exec(b); return m ? m[1].trim() : ''; };
    const dt = tag('DTPOSTED');
    const v = parseMoney(tag('TRNAMT').replace(',', '.'));
    if (!/^\d{8}/.test(dt) || v === null) continue;
    const desc = [tag('MEMO'), tag('NAME')].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' ') || tag('PAYEE');
    out.push({ date: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`, valor: v, desc });
  }
  return out;
}

function splitCsvLine(line, sep) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

// CSV/planilha colada (Itaú, Nubank, Inter, Excel): acha o cabeçalho com data, descrição e valor.
export function parseCSV(text, year) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return null;
  const sample = lines.slice(0, 5).join('\n');
  const sep = ['\t', ';', ','].map((s) => [s, (sample.match(new RegExp(s === '\t' ? '\t' : `\\${s}`, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const hi = lines.findIndex((l) => { const n = norm(l); return /\bdat[ae]\b|^date|\bdate\b/.test(n) && /valor|amount|quantia|value/.test(n); });
  if (hi < 0) return null;
  const head = splitCsvLine(lines[hi], sep).map(norm);
  const col = (re) => head.findIndex((h) => re.test(h));
  const cDate = col(/^dat|date/);
  const cDesc = col(/descri|lancamento|historico|title|titulo|estabelecimento|memo|identifica/);
  const cVal = col(/^valor|amount|quantia|value/);
  if (cDate < 0 || cVal < 0) return null;
  const out = [];
  for (const l of lines.slice(hi + 1)) {
    const c = splitCsvLine(l, sep);
    const date = parseDateLoose(c[cDate], year);
    const v = parseMoney(c[cVal]);
    if (!date || v === null) continue;
    out.push({ date, valor: v, desc: cDesc >= 0 ? c[cDesc] : '' });
  }
  return out;
}

export function parseDateLoose(s, year) {
  const t = String(s ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(t);
  if (m) return isoFrom(m[1], m[2], m[3], year);
  m = /^(\d{1,2})\s*(?:de\s+)?([a-zç]{3})[a-zç]*\.?(?:\s*(?:de\s+)?(\d{4}))?/i.exec(norm(t));
  if (m && MES_IDX[m[2]]) return isoFrom(m[1], MES_IDX[m[2]], m[3], year);
  return null;
}

// Texto colado do internet banking, do app ou do PDF da fatura: "03/12 MERCADO EXTRA 45,90".
const MONEY_RE = /(-\s*)?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d+\.\d{2})(\s*-|\s*[DC]\b)?/g;
export function parseText(text, year) {
  const out = [];
  let lastDate = null;
  for (const raw of String(text).replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const dm = /^(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}\s*(?:de\s+)?[A-Za-zç]{3}[a-zç]*\.?(?:\s+\d{4})?)\b\s*(.*)$/i.exec(line);
    let rest = line;
    let date = null;
    if (dm) { date = parseDateLoose(dm[1], year); rest = dm[2]; }
    const monies = [...rest.matchAll(MONEY_RE)];
    if (!monies.length) { if (date) lastDate = date; continue; }
    // Extrato com saldo na última coluna: o valor do lançamento é o penúltimo.
    const mm = monies.length >= 2 && /saldo/i.test(text.slice(0, 400)) ? monies[monies.length - 2] : monies[monies.length - 1];
    let v = parseMoney(mm[2]);
    if (v === null) continue;
    if (mm[1] || (mm[3] && /-|D/.test(mm[3]))) v = -v;
    const desc = rest.slice(0, mm.index).replace(/R\$\s*$/, '').replace(/\s+/g, ' ').trim() || rest.slice(mm.index + mm[0].length).trim();
    date = date || lastDate;
    if (!date || !desc) continue;
    lastDate = date;
    out.push({ date, valor: v, desc, signed: !!(mm[1] || mm[3]) });
  }
  return out;
}

// Junta tudo: escolhe o leitor, decide gasto/entrada, ignora o que não é lançamento, sugere a categoria,
// marca o que já está no mês. fatura = true: valores positivos são gastos (fatura de cartão).
export function importRows(text, { year, regras = [], existing = [], fatura = null } = {}) {
  const t = String(text ?? '');
  let rows = /<STMTTRN>/i.test(t) ? parseOFX(t) : null;
  let kind = rows ? 'ofx' : null;
  if (!rows) { rows = parseCSV(t, year); if (rows && rows.length) kind = 'planilha'; else rows = null; }
  if (!rows) { rows = parseText(t, year); kind = 'texto'; }
  // Sem sinal nenhum (fatura copiada do PDF ou do app), todo valor é gasto.
  const anySigned = rows.some((r) => r.valor < 0);
  const isFatura = fatura === null ? (kind === 'texto' && !anySigned) || /fatura|cart[aã]o de cr/i.test(t.slice(0, 600)) : fatura;
  const isDup = dupFinder(existing);
  return {
    kind,
    fatura: isFatura,
    rows: rows.map((r) => {
      const n = norm(r.desc);
      let tipo; let valor = Math.abs(r.valor);
      if (isFatura) tipo = r.valor < 0 ? 'estorno' : 'gasto';
      else tipo = r.valor < 0 ? 'gasto' : 'entrada';
      const skip = SKIP.test(n) || tipo === 'estorno' || valor === 0;
      const g = guessCat(r.desc, regras, tipo === 'entrada' ? 'entrada' : 'gasto');
      const row = { date: r.date, valor, desc: cleanText(r.desc).replace(/\s{2,}/g, ' '), tipo: tipo === 'estorno' ? 'gasto' : tipo, cat: g.cat, sure: g.sure };
      const dup = isDup(row);
      return { ...row, skip, dup, on: !skip && !dup };
    }),
  };
}
// Lançamentos vindos do banco (1.42.0, src/main/bancos.js) → as linhas da tela "Confira e salve". valor negativo = gasto.
// Fora por padrão: dinheiro que só muda de lugar (fatura, aplicação, transferência entre contas próprias) e estorno do cartão.
// Compra com data futura não entra na lista: volta quando chegar a vez. O mesmo para as parcelas seguintes quando o banco manda todas
// com o dia da compra (o Itaú manda cada uma no dia em que cai na fatura).
const SO_MUDA_DE_LUGAR = /\b(aplicacao|resgate|transferencia entre contas|mesma titularidade|pagamento (de |do |da )?(fatura|cartao)|(compra|venda) de (fii|acoes|acao|bdr|etf|tesouro|titulo)|dinheiro (guardado|resgatado)|caixinha|cofrinho|itaucor|(compra|venda|resgate|vencimento) td|saida cor (?!irrf|taxa|tarifa|corretagem)\w+)\b/; // "COR" = corretora do Itaú
export function bankRows(lancs, { regras = [], existing = [], hoje }) {
  const isDup = dupFinder(existing);
  const compra = (l) => `${l.conta}|${l.date}|${l.parcela[1]}|${slug(l.desc).replace(/\d+$/, '')}`;
  const primeira = new Map();
  for (const l of lancs || []) if (l.parcela) primeira.set(compra(l), Math.min(l.parcela[0], primeira.get(compra(l)) ?? 99));
  return (lancs || []).filter((l) => l.date <= hoje && !(l.pendente && l.parcela && l.parcela[0] > primeira.get(compra(l)))).map((l) => {
    const cartao = l.tipo === 'cartao';
    const tipo = l.valor < 0 || cartao ? 'gasto' : 'entrada';
    const desc = `${limpaNome(l.desc) || (tipo === 'gasto' ? 'Gasto' : 'Entrada')}${l.parcela && !/\d+\/\d+/.test(l.desc) ? ` ${l.parcela[0]}/${l.parcela[1]}` : ''}`;
    const n = `${norm(l.desc)} ${norm(desc)}`;
    const skip = SKIP.test(n) || SO_MUDA_DE_LUGAR.test(n) || !!l.proprio || l.valor === 0 || (cartao && l.valor > 0);
    const g = guessCat(desc, regras, tipo);
    const row = { id: l.id, date: l.date, valor: Math.abs(l.valor), desc, tipo, cat: g.cat, sure: g.sure, origem: `${l.banco}${cartao ? ' cartão' : ''}`, ...(cartao ? { cartao: l.final || l.banco, ...(l.fatura ? { fatura: l.fatura } : {}) } : {}) };
    const dup = isDup(row);
    return { ...row, skip, dup, on: !skip && !dup };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

// Conferência da carteira com a posição do banco. Ativos de bolsa pelo código; o resto (Tesouro, renda fixa, fundos) só listado,
// porque o banco usa outros nomes. faltaNoBanco não é erro: o papel pode estar em outra corretora.
export function bankPositions(posicoes, positionsList) {
  const banco = new Map(); const resto = [];
  for (const p of posicoes || []) {
    if (p.ticker && p.qtd !== null) { const x = banco.get(p.ticker) || { qtd: 0, valor: 0 }; x.qtd += p.qtd; x.valor += p.valor; banco.set(p.ticker, x); } else resto.push(p);
  }
  const nota = new Map(positionsList.filter((p) => p.qtd > 0).map((p) => [p.ticker.replace(/F$/, ''), p.qtd]));
  const difs = []; let iguais = 0;
  for (const [ticker, b] of banco) { const q = nota.get(ticker) || 0; if (Math.abs(q - b.qtd) < 1e-6) iguais++; else difs.push({ ticker, nota: q, banco: b.qtd }); }
  const faltaNoBanco = banco.size ? [...nota.keys()].filter((t) => isB3(t) && !banco.has(t)) : [];
  return { iguais, difs: difs.sort((a, b) => a.ticker.localeCompare(b.ticker)), faltaNoBanco, resto: resto.sort((a, b) => b.valor - a.valor), total: (posicoes || []).reduce((s, p) => s + p.valor, 0) };
}

// Já lançado: mesmo dia, mesmo valor e descrição parecida ("NETFLIX.COM" = "Netflix", "UBER *TRIP" = "Uber").
const slug = (s) => norm(s).replace(/[^a-z0-9]/g, '');
export function dupFinder(existing) {
  const by = new Map();
  for (const e of existing) { const k = `${e.date}|${Number(e.valor).toFixed(2)}`; if (!by.has(k)) by.set(k, []); by.get(k).push(slug(e.desc)); }
  return (r) => {
    const list = by.get(`${r.date}|${Number(r.valor).toFixed(2)}`);
    if (!list) return false;
    const a = slug(r.desc);
    return list.some((b) => !a || !b || a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5)));
  };
}

// Lançamento rápido: "45,90 mercado", "uber 23", "ontem ifood 52,30", "12/12 farmácia 30", "+1800 bolsa".
export function parseQuick(text, todayIso, regras = []) {
  let t = String(text ?? '').trim();
  if (!t) return null;
  let date = todayIso;
  const today = new Date(`${todayIso}T12:00:00`);
  const rel = /^(hoje|ontem|anteontem)\b\s*/i.exec(t);
  if (rel) {
    const back = { hoje: 0, ontem: 1, anteontem: 2 }[norm(rel[1])];
    const d = new Date(today); d.setDate(d.getDate() - back); date = isoDate(d); t = t.slice(rel[0].length);
  } else {
    const dm = /^(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)\s+/.exec(t);
    if (dm) { date = parseDateLoose(dm[1], today.getFullYear()) || date; t = t.slice(dm[0].length); }
  }
  const m = /(^|\s)([+-]?)\s*(?:R\$\s*)?(\d[\d.]*(?:,\d{1,2})?|\d+\.\d{1,2})(?=\s|$)/.exec(t);
  if (!m) return null;
  const valor = parseMoney(m[3]);
  if (!valor) return null;
  const desc = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  const tipo = m[2] === '+' ? 'entrada' : 'gasto';
  // "#categoria" no fim escolhe a categoria
  const tag = /#([a-z0-9-]+)\s*$/i.exec(desc);
  const clean = tag ? desc.slice(0, tag.index).trim() : desc;
  const cat = tag && isCat(norm(tag[1])) ? norm(tag[1]) : guessCat(clean, regras, tipo).cat;
  return { date, valor, desc: clean || (tipo === 'entrada' ? 'Entrada' : 'Gasto'), tipo, cat };
}

// Carteira ----------------------------------------------------------------------------------------------
export function carteiraNote() {
  return `---\ntipo: carteira\n---\n\n# Carteira de investimentos\n\nFormato em Financeiro/CLAUDE.md. A aba Financeiro do AMOR lê e grava este arquivo e busca as cotações sozinha.\n\n## Operações\n\n## Renda fixa\n\n## Tesouro\n\n## Outros\n`;
}

const CRYPTO = new Set(['BTC', 'ETH', 'SOL', 'ADA', 'XRP', 'DOGE', 'BNB', 'USDT', 'USDC', 'DOT', 'AVAX', 'MATIC', 'LTC', 'LINK', 'TRX', 'SHIB', 'TON', 'ATOM', 'UNI', 'XLM']);
export const isB3 = (t) => /^[A-Z]{4}\d{1,2}F?$/.test(t);
export function yahooSymbol(ticker, classe) {
  const t = String(ticker).toUpperCase();
  if (classe === 'cripto' || CRYPTO.has(t)) return `${t}-USD`;
  if (isB3(t)) return `${t.replace(/F$/, '')}.SA`;
  return t;
}
export function guessClass(ticker, name = '') {
  const t = String(ticker).toUpperCase();
  const n = norm(name);
  if (CRYPTO.has(t)) return 'cripto';
  if (!isB3(t)) return 'exterior';
  if (/(32|33|34|35|39)$/.test(t.replace(/F$/, '')) && !/fii|imobili/.test(n)) return 'bdr';
  if (/fii|fundo de investimento imobili|imobiliar|fiagro/.test(n)) return 'fii';
  if (/\betf\b|indice|ishares|it now|trend|bdr etf|investo|hashdex|classe de indice/.test(n)) return 'etf';
  return 'acao';
}

export function parseCarteira(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
  const ops = [];
  for (const it of sectionItems(lines, ['operacoes', 'acoes', 'compras'])) {
    const f = fields(it.body);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f[0])) continue;
    const tipo = norm(f[1]);
    const ticker = String(f[2] || '').toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9.\-^=]{2,15}$/.test(ticker)) continue;
    if (tipo === 'provento' || tipo === 'dividendo' || tipo === 'rendimento' || tipo === 'jcp') {
      const valor = parseMoney(f[3]);
      if (valor !== null) ops.push({ date: f[0], tipo: 'provento', ticker, valor: Math.abs(valor), raw: it.raw, ordinal: it.ordinal });
      continue;
    }
    if (/^(desdobramento|bonificacao|grupamento)$/.test(tipo)) { // 1.41.0
      const fat = Number(String(f[3] || '').replace(',', '.'));
      if (fat > 0) ops.push({ date: f[0], tipo: 'desdobramento', ticker, fator: fat, raw: it.raw, ordinal: it.ordinal });
      continue;
    }
    if (tipo !== 'compra' && tipo !== 'venda') continue;
    const qtd = parseMoney(f[3]);
    const preco = parseMoney(f[4]);
    if (!qtd || preco === null) continue;
    const classe = f[5] && CLASS_IDS.has(norm(f[5])) ? norm(f[5]) : null;
    ops.push({ date: f[0], tipo, ticker, qtd: Math.abs(qtd), preco: Math.abs(preco), classe, raw: it.raw, ordinal: it.ordinal });
  }
  const rf = [];
  for (const it of sectionItems(lines, ['renda fixa'])) {
    const f = fields(it.body);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f[0])) continue;
    const valor = parseMoney(f[2]);
    const taxa = parseTaxa(f[3] || '');
    if (valor === null || !taxa) continue;
    const venc = f.find((x, i) => i > 3 && /^\d{4}-\d{2}-\d{2}$/.test(x)) || null;
    rf.push({ date: f[0], nome: f[1], valor: Math.abs(valor), taxa, taxaText: f[3], vencimento: venc, raw: it.raw, ordinal: it.ordinal });
  }
  const tesouro = [];
  for (const it of sectionItems(lines, ['tesouro'])) {
    const f = fields(it.body);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f[0])) continue;
    const m = /^(tesouro\s.+?)\s+(\d{4})$/i.exec(f[1] || '');
    const qtd = parseMoney(f[2]);
    if (!m || !qtd) continue;
    tesouro.push({ date: f[0], nome: f[1], tipo: m[1], ano: Number(m[2]), qtd: Math.abs(qtd), aplicado: parseMoney(f[3]) || null, raw: it.raw, ordinal: it.ordinal });
  }
  const outros = [];
  for (const it of sectionItems(lines, ['outros'])) {
    const f = fields(it.body);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f[0])) continue;
    const valor = parseMoney(f[2]);
    if (valor === null) continue;
    outros.push({ date: f[0], nome: f[1], valor: Math.abs(valor), raw: it.raw, ordinal: it.ordinal });
  }
  return { ops, rf, tesouro, outros };
}

export const opLine = (o) => (o.tipo === 'desdobramento' ? `- ${o.date} · desdobramento · ${o.ticker} · ${String(Math.round(o.fator * 1e6) / 1e6).replace('.', ',')}` : o.tipo === 'provento'
  ? `- ${o.date} · provento · ${o.ticker} · ${fmtNum(o.valor)}`
  : `- ${o.date} · ${o.tipo} · ${o.ticker} · ${fmtQtd(o.qtd)} · ${fmtNum(o.preco, 2, 8)}${o.classe ? ` · ${o.classe}` : ''}`);
export const rfLine = (r) => `- ${r.date} · ${cleanText(r.nome)} · ${fmtNum(r.valor)} · ${cleanText(r.taxaText)}${r.vencimento ? ` · ${r.vencimento}` : ''}`;
export const tesouroLine = (t) => `- ${t.date} · ${cleanText(t.nome)} · ${fmtQtd(t.qtd)}${t.aplicado ? ` · ${fmtNum(t.aplicado)}` : ''}`;
export const outroLine = (o) => `- ${o.date} · ${cleanText(o.nome)} · ${fmtNum(o.valor)}`;

// "102% CDI", "CDI 102", "100% do CDI", "CDI + 1,5" (não suportado: vira 100%), "12,5% pré", "IPCA + 6%", "Selic".
export function parseTaxa(s) {
  const t = norm(s).replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const n = (x) => parseMoney(String(x).replace('%', ''));
  let m = /(ipca)\s*\+\s*([\d.,]+)/.exec(t);
  if (m) return { idx: 'IPCA', taxa: n(m[2]) };
  m = /([\d.,]+)\s*%?\s*(?:do\s+)?(cdi|selic|di)\b/.exec(t) || /(?:cdi|selic|di)\s*([\d.,]+)\s*%?/.exec(t);
  if (m) { const v = n(m[1]); return v ? { idx: 'CDI', taxa: v } : null; }
  if (/\b(cdi|selic)\b/.test(t)) return { idx: 'CDI', taxa: 100 };
  m = /([\d.,]+)\s*%?\s*(?:a\.?a\.?\s*)?(?:pre|prefixad)/.exec(t) || /(?:pre|prefixad\w*)\s*([\d.,]+)/.exec(t);
  if (m) return { idx: 'PRE', taxa: n(m[1]) };
  return null;
}

// Posições a partir das operações (preço médio ponderado; venda baixa pelo preço médio).
export function positions(ops) {
  const map = new Map();
  for (const o of [...ops].sort((a, b) => a.date.localeCompare(b.date))) {
    if (o.tipo === 'desdobramento') continue; // quem aplica é lib/carteira.js (ajustar)
    let p = map.get(o.ticker);
    if (!p) { p = { ticker: o.ticker, qtd: 0, custo: 0, realizado: 0, proventos: 0, classe: null, desde: o.date, ops: 0 }; map.set(o.ticker, p); }
    p.ops++;
    if (o.classe) p.classe = o.classe;
    if (o.tipo === 'compra') { p.qtd += o.qtd; p.custo += o.qtd * o.preco; } else if (o.tipo === 'venda') {
      const pm = p.qtd ? p.custo / p.qtd : 0;
      const q = Math.min(o.qtd, p.qtd);
      p.realizado += q * (o.preco - pm);
      p.custo -= q * pm; p.qtd -= q;
      if (p.qtd < 1e-9) { p.qtd = 0; p.custo = 0; }
    } else if (o.tipo === 'provento') p.proventos += o.valor;
  }
  return [...map.values()].map((p) => ({ ...p, pm: p.qtd ? p.custo / p.qtd : 0 }));
}

// Renda fixa: fator de correção (portado do Atlas Invest web, lib/rendaFixa.ts) ---------------------------
const diasEntre = (a, b) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000);
function ymd(s) { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; }
const proxMes = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${pad(m + 1)}`; };
function diaAnterior(dia) { const x = new Date(Date.UTC(...ymd(dia)) - 86400000); return x.toISOString().slice(0, 10); }

// séries mensais { "AAAA-MM": % ao mês }. O mês corrente do CDI vem acumulado só até hoje.
export function fator(taxa, inicio, fim, cdi = {}, ipca = {}, hoje = fim) {
  if (!taxa || fim <= inicio) return 1;
  const anos = diasEntre(inicio, fim) / 365;
  if (taxa.idx === 'PRE') return (1 + taxa.taxa / 100) ** anos;
  if (taxa.idx === 'CDI') return produtoMensal(inicio, fim, cdi, hoje, (t) => (t * taxa.taxa) / 100);
  if (taxa.idx === 'IPCA') return produtoMensal(inicio, fim, ipca, hoje, (t) => t) * (1 + taxa.taxa / 100) ** anos;
  return 1;
}
function produtoMensal(inicio, fim, serie, hoje, efetiva) {
  const chaves = Object.keys(serie).sort();
  const ultima = chaves.length ? serie[chaves[chaves.length - 1]] : 0;
  const mesAtual = hoje.slice(0, 7);
  const ultimoMes = diaAnterior(fim).slice(0, 7);
  let r = 1;
  for (let mes = inicio.slice(0, 7); mes <= ultimoMes; mes = proxMes(mes)) {
    const primeiro = `${mes}-01`;
    const prox = `${proxMes(mes)}-01`;
    const de = inicio > primeiro ? inicio : primeiro;
    const ate = fim < prox ? fim : prox;
    const cobertos = diasEntre(de, ate);
    const diasDaTaxa = mes === mesAtual && mes in serie ? Math.max(1, diasEntre(primeiro, hoje)) : diasEntre(primeiro, prox);
    r *= (1 + efetiva(serie[mes] ?? ultima) / 100) ** (cobertos / diasDaTaxa);
  }
  return r;
}

// Tesouro: acha o título no CSV do Tesouro Transparente (nome + ano de vencimento).
export function findTitulo(list, tipo, ano) {
  const n = norm(tipo).replace(/\s+/g, ' ').trim();
  return (list || []).find((t) => norm(t.nome).replace(/\s+/g, ' ').trim() === n && Number(t.vencimento.slice(0, 4)) === ano) || null;
}

// Avaliação da carteira: junta posições, cotações, renda fixa, Tesouro e outros.
// quotes: { SIMBOLO: { price, prev, currency, name } } · fx: USD→BRL · idx: { cdi, ipca } · tes: { atuais, anteriores }
export function valuate(cart, { quotes = {}, fx = null, idx = {}, tes = null, hoje }) {
  const items = [];
  for (const p of positions(cart.ops)) {
    if (p.qtd <= 0) continue;
    const sym = yahooSymbol(p.ticker, p.classe);
    const q = quotes[sym];
    const usd = q && q.currency === 'USD';
    const conv = usd ? (fx || 0) : 1;
    const price = q && Number.isFinite(q.price) ? q.price * conv : null;
    const prev = q && Number.isFinite(q.prev) ? q.prev * conv : null;
    const classe = p.classe || guessClass(p.ticker, q && q.name);
    const valor = price !== null ? price * p.qtd : p.custo;
    items.push({
      kind: 'ativo', id: p.ticker, nome: p.ticker, longName: q && q.name, classe, qtd: p.qtd, pm: p.pm, custo: p.custo,
      price, valor, dia: price !== null && prev ? (price - prev) * p.qtd : 0, diaPct: price !== null && prev ? ((price - prev) / prev) * 100 : null,
      resultado: valor - p.custo, resultadoPct: p.custo ? ((valor - p.custo) / p.custo) * 100 : null, proventos: p.proventos, sym, stale: price === null,
      divs12: q && q.divs12 ? q.divs12 * p.qtd * conv : 0,
    });
  }
  for (const r of cart.rf) {
    const f = fator(r.taxa, r.date, hoje, idx.cdi || {}, idx.ipca || {}, hoje);
    const valor = r.valor * f;
    items.push({ kind: 'rf', id: `${r.nome}|${r.date}`, nome: r.nome, classe: 'rendafixa', custo: r.valor, valor, resultado: valor - r.valor, resultadoPct: (f - 1) * 100, taxaText: r.taxaText, vencimento: r.vencimento, desde: r.date, dia: 0, stale: !(idx.cdi && Object.keys(idx.cdi).length) && r.taxa.idx !== 'PRE' });
  }
  for (const t of cart.tesouro) {
    const at = tes && findTitulo(tes.atuais, t.tipo, t.ano);
    const an = tes && findTitulo(tes.anteriores, t.tipo, t.ano);
    const pu = at ? (at.puVenda || at.puCompra) : null;
    const puAnt = an ? (an.puVenda || an.puCompra) : null;
    const custo = t.aplicado || (pu ? pu * t.qtd : 0);
    const valor = pu ? pu * t.qtd : custo;
    items.push({ kind: 'tesouro', id: `${t.nome}|${t.date}`, nome: t.nome, classe: 'tesouro', qtd: t.qtd, price: pu, custo, valor, resultado: valor - custo, resultadoPct: custo ? ((valor - custo) / custo) * 100 : null, dia: pu && puAnt ? (pu - puAnt) * t.qtd : 0, taxaCompra: at ? at.taxaCompra : null, vencimento: at ? at.vencimento : String(t.ano), stale: !pu });
  }
  // Outros: vale o valor mais recente de cada nome.
  const latest = new Map();
  for (const o of cart.outros) { const k = norm(o.nome); if (!latest.has(k) || latest.get(k).date <= o.date) latest.set(k, o); }
  for (const o of latest.values()) items.push({ kind: 'outro', id: o.nome, nome: o.nome, classe: 'outros', custo: o.valor, valor: o.valor, resultado: 0, dia: 0, desde: o.date });

  const total = items.reduce((s, i) => s + i.valor, 0);
  const custo = items.reduce((s, i) => s + (i.custo || 0), 0);
  const dia = items.reduce((s, i) => s + (i.dia || 0), 0);
  const byClass = new Map();
  for (const i of items) byClass.set(i.classe, (byClass.get(i.classe) || 0) + i.valor);
  const alloc = [...byClass].map(([id, valor]) => ({ id, valor, pct: total ? (valor / total) * 100 : 0 })).sort((a, b) => b.valor - a.valor);
  const proventos = cart.ops.filter((o) => o.tipo === 'provento');
  const divs12 = items.reduce((s, i) => s + (i.divs12 || 0), 0);
  return { items, total, custo, dia, diaPct: total - dia ? (dia / (total - dia)) * 100 : 0, resultado: total - custo, alloc, proventos, divs12 };
}

// Patrimônio por dia -----------------------------------------------------------------------------------
export function parsePatrimonio(text) {
  const out = [];
  for (const l of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*-\s+(\d{4}-\d{2}-\d{2})\s+·\s+(.+?)\s*$/.exec(l);
    if (!m) continue;
    const v = parseMoney(m[2]);
    if (v !== null) out.push({ date: m[1], valor: v, raw: l });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export const patrimonioNote = () => '---\ntipo: patrimonio\n---\n\n# Evolução do patrimônio\n\nUma linha por dia, gravada pela aba Financeiro do AMOR quando as cotações estão em dia.\n\n## Dias\n';
export const patrimonioLine = (date, valor) => `- ${date} · ${fmtNum(valor)}`;

// Colado da B3 (Área do Investidor > Extratos > Negociação ou Posição) ou de uma planilha.
// Negociação: data, compra/venda, código, quantidade, preço → operações.
// Posição: código, quantidade, (preço médio/fechamento) → compras na data de hoje.
export function importB3(text, todayIso) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return { kind: null, ops: [] };
  const sep = lines[0].includes('\t') ? '\t' : (lines[0].split(';').length > lines[0].split(',').length ? ';' : ',');
  const hi = lines.findIndex((l) => /codigo|ticker|ativo|produto/.test(norm(l)) && /quantidade|qtd|qtde/.test(norm(l)));
  if (hi < 0) return { kind: null, ops: [] };
  const head = splitCsvLine(lines[hi], sep).map(norm);
  const col = (re) => head.findIndex((x) => re.test(x));
  const cCode = (() => { const a = col(/codigo de negociacao|^codigo|ticker/); return a >= 0 ? a : col(/produto|ativo/); })();
  const cQtd = col(/quantidade|qtd|qtde/);
  const cDate = col(/data do negocio|^data/);
  const cTipo = col(/tipo de movimentacao|movimentacao|compra\/venda|^tipo|c\/v|natureza/);
  const cPreco = col(/^preco$|preco unitario|preco medio|^preco/);
  const ops = [];
  for (const l of lines.slice(hi + 1)) {
    const c = splitCsvLine(l, sep);
    let code = String(c[cCode] || '').toUpperCase();
    const mm = /\b([A-Z]{4}\d{1,2})F?\b/.exec(code);
    if (mm) code = mm[1];
    if (!/^[A-Z0-9.\-]{2,12}$/.test(code)) continue;
    const qtd = parseMoney(c[cQtd]);
    if (!qtd) continue;
    const preco = cPreco >= 0 ? parseMoney(c[cPreco]) : null;
    if (cDate >= 0 && cTipo >= 0) {
      const date = parseDateLoose(c[cDate]);
      const t = norm(c[cTipo]);
      const tipo = /venda|^v$/.test(t) ? 'venda' : /compra|^c$/.test(t) ? 'compra' : null;
      if (!date || !tipo || preco === null) continue;
      ops.push({ date, tipo, ticker: code, qtd: Math.abs(qtd), preco: Math.abs(preco) });
    } else {
      ops.push({ date: todayIso, tipo: 'compra', ticker: code, qtd: Math.abs(qtd), preco: preco !== null ? Math.abs(preco) : 0 });
    }
  }
  return { kind: cDate >= 0 && cTipo >= 0 ? 'negociacao' : 'posicao', ops };
}

// Cotações para o AMOR web (1.27.2) -------------------------------------------------------------------------
// A Yahoo e o Tesouro Transparente não respondem a sites (CORS); o celular lê as últimas cotações que o AMOR do
// PC guardou no cofre, junto com o patrimônio do dia (no máx. a cada 2 h). Nota gerada: o texto todo é trocado.
// market: { quotes: { SIMB: {...} }, fx, idx: { cdi, ipca }, tes: { atuais, anteriores, dataBase } }.
// desde = 'AAAA-MM': CDI e IPCA só a partir dele (a série inteira começa nos anos 80 e é a maior parte da nota).
export function cotacoesNote(market, quando = new Date(), desde = null) {
  const corta = (serie) => (desde && serie ? Object.fromEntries(Object.entries(serie).filter(([k]) => k >= desde)) : serie || {});
  const idx = market.idx ? { ...market.idx, cdi: corta(market.idx.cdi), ipca: corta(market.idx.ipca) } : null;
  const data = { at: quando.getTime(), quotes: market.quotes || {}, fx: market.fx ?? null, idx, tes: market.tes || null };
  const iso = `${isoDate(quando)}T${String(quando.getHours()).padStart(2, '0')}:${String(quando.getMinutes()).padStart(2, '0')}`;
  return [
    '---', 'tipo: cotacoes', `gerado: ${iso}`, '---', '# Cotações (automático)', '',
    'Gravada pelo AMOR do PC junto com o patrimônio do dia, para o AMOR web ler no celular (o navegador não consegue buscar cotações). Não edite: a próxima gravação troca tudo.',
    '', '```json', JSON.stringify(data), '```', '',
  ].join('\n');
}

export function parseCotacoes(text) {
  const m = /```json\s*\n([\s\S]*?)\n```/.exec(String(text ?? ''));
  if (!m) return null;
  try {
    const d = JSON.parse(m[1]);
    return d && typeof d === 'object' ? { at: Number(d.at) || 0, quotes: d.quotes || {}, fx: d.fx ?? null, idx: d.idx || null, tes: d.tes || null } : null;
  } catch { return null; }
}

// 1.49.0 · A história do mercado (api.finance.history) para o AMOR web. As datas de todas as séries viram um eixo só (cada série
// repetia as suas: 180 KB viram uns 80). Sem a hora em que foi gravada: sem dia novo, o texto fica igual e nada é gravado.
export function historicoNote(hist) {
  const dias = [...new Set(Object.values(hist.series).flatMap((s) => s.d))].sort();
  const lugar = new Map(dias.map((d, i) => [d, i]));
  const series = Object.fromEntries(Object.entries(hist.series).map(([sym, { d, c, ...resto }]) => {
    const de = d.length ? lugar.get(d[0]) : 0;
    const v = d.length ? new Array(lugar.get(d[d.length - 1]) - de + 1).fill(null) : [];
    d.forEach((dia, i) => { v[lugar.get(dia) - de] = c[i]; });
    return [sym, { de, v, ...resto }];
  }));
  return [
    '---', 'tipo: historico', `ate: ${dias[dias.length - 1] || ''}`, '---', '# Histórico do mercado (automático)', '',
    'Gravada pelo AMOR do PC para o AMOR web calcular o resultado com proventos e a comparação com o CDI e o Ibovespa. Não edite: a próxima gravação troca tudo.',
    '', '```json', JSON.stringify({ dias, series, cdi: hist.cdi || [], tes: hist.tes || {} }), '```', '',
  ].join('\n');
}

export function parseHistorico(text) {
  const m = /```json\s*\n([\s\S]*?)\n```/.exec(String(text ?? ''));
  if (!m) return null;
  try {
    const { dias, series, cdi, tes } = JSON.parse(m[1]);
    const abre = ({ de, v, ...resto }) => {
      const com = v.map((c, i) => [dias[de + i], c]).filter(([, c]) => c !== null);
      return { d: com.map(([d]) => d), c: com.map(([, c]) => c), ...resto };
    };
    return { series: Object.fromEntries(Object.entries(series).map(([k, s]) => [k, abre(s)])), cdi, tes, errors: {} };
  } catch { return null; }
}
