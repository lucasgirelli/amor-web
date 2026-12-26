// Aba Dieta e treino (1.27.0): lê as notas wiki/areas/Treino.md e wiki/areas/Plano alimentar.md do cofre.
// Funções puras (testes: `node.exe scripts/teste-dieta-treino.mjs`). As notas continuam livres: o que não
// tem formato conhecido vira texto (Markdown) na aba, então mudar a nota no Obsidian nunca quebra a tela.

export const TREINO_PATH = 'wiki/areas/Treino.md';
export const DIETA_PATH = 'wiki/areas/Plano alimentar.md';

const DOW = { dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6, 'sáb': 6 };

// [[caminho|Nome]] → Nome; [[caminho/Nome]] → Nome (a aba não navega entre notas).
export function semWikilinks(s) {
  return String(s || '').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, alvo, nome) => nome || alvo.split('/').pop());
}

// Nota → { titulo, intro (Markdown antes do 1º ##), secoes: [{ titulo, corpo }] }. Ignora o frontmatter.
export function secoes(text) {
  let t = String(text || '').replace(/\r\n/g, '\n');
  const fm = /^---\n[\s\S]*?\n---\n?/.exec(t);
  if (fm) t = t.slice(fm[0].length);
  let titulo = '';
  const intro = [];
  const out = [];
  let cur = null;
  for (const line of t.split('\n')) {
    const h1 = /^#\s+(.+)$/.exec(line);
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h1 && !cur && !titulo) { titulo = h1[1].trim(); continue; }
    if (h2) { cur = { titulo: h2[1].trim(), linhas: [] }; out.push(cur); continue; }
    (cur ? cur.linhas : intro).push(line);
  }
  const limpa = (ls) => ls.join('\n').replace(/^\n+|\n+$/g, '');
  return { titulo, intro: limpa(intro), secoes: out.map((s) => ({ titulo: s.titulo, corpo: limpa(s.linhas) })) };
}

const ehSeparador = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const celulas = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

// 1ª tabela do corpo → { cabeca, linhas, resto (Markdown sem a tabela) } ou null.
export function tabela(corpo) {
  const ls = String(corpo || '').split('\n');
  for (let i = 0; i + 1 < ls.length; i++) {
    if (!ls[i].includes('|') || !ehSeparador(ls[i + 1])) continue;
    const cabeca = celulas(ls[i]);
    let j = i + 2;
    const linhas = [];
    while (j < ls.length && ls[j].includes('|') && ls[j].trim()) { linhas.push(celulas(ls[j])); j++; }
    const resto = [...ls.slice(0, i), ...ls.slice(j)].join('\n').replace(/^\n+|\n+$/g, '');
    return { cabeca, linhas, resto };
  }
  return null;
}

// Itens de lista (- texto ou - [ ] texto) do corpo, na ordem.
export function itens(corpo) {
  const out = [];
  for (const l of String(corpo || '').split('\n')) {
    const m = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(l);
    if (m) out.push({ texto: m[2].trim(), marcado: m[1] ? m[1].toLowerCase() === 'x' : null });
  }
  return out;
}

const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// "Rotação externa na polia, 2×15 (aquecimento) **(novo)**" → { nome, detalhe, novo }.
// O detalhe começa na 1ª parte com séries (2×15, 3×20-30 s, 3 séries).
export function exercicio(texto) {
  let t = String(texto || '');
  const novo = /\*\*\(novo\)\*\*|\(novo\)/i.test(t);
  t = t.replace(/\s*\*\*\(novo\)\*\*|\s*\(novo\)/gi, '').trim();
  const partes = t.split(/,\s+/);
  const k = partes.findIndex((p, i) => i > 0 && /^(?:\d+\s*[×x]\s*\d|\d+\s+s[ée]ries\b)/i.test(p));
  if (k < 0) return { nome: t, detalhe: '', novo };
  return { nome: partes.slice(0, k).join(', '), detalhe: partes.slice(k).join(', '), novo };
}

// Treino: dias pelo título da seção ("A · Superior (seg)", "B · Inferior (ter): quadríceps e glúteo").
export function lerTreino(text) {
  const nota = secoes(text);
  const dias = [];
  const outras = [];
  for (const s of nota.secoes) {
    const m = /^([A-Z])\s*[·\-–:]\s*(.+?)\s*\(([a-záç]{3})[a-záç]*\)\s*:?\s*(.*)$/i.exec(s.titulo);
    const dow = m ? DOW[semAcento(m[3].toLowerCase())] ?? DOW[m[3].toLowerCase()] : undefined;
    if (m && dow !== undefined) {
      dias.push({ letra: m[1].toUpperCase(), nome: m[2].trim(), foco: m[4].trim(), dow, titulo: s.titulo, exercicios: itens(s.corpo).map((i) => exercicio(i.texto)) });
    } else outras.push(s);
  }
  const horario = /(\d{1,2}[:h]\d{2})/.exec(nota.intro);
  const app = /(https?:\/\/[^\s)*]+)/.exec(nota.intro);
  const versao = /vers[ãa]o\s+(\d+)/i.exec(nota.intro);
  return {
    titulo: nota.titulo || 'Treino', intro: nota.intro, dias, outras,
    horario: horario ? horario[1].replace('h', ':') : null, app: app ? app[1] : null, versao: versao ? versao[1] : null,
  };
}

// Treino do dia (dow 0–6) e o próximo dia com treino depois dele.
export function treinoDoDia(treino, dow) {
  const hoje = treino.dias.find((d) => d.dow === dow) || null;
  let proximo = null;
  for (let i = 1; i <= 7 && !proximo; i++) proximo = treino.dias.find((d) => d.dow === (dow + i) % 7) || null;
  return { hoje, proximo };
}

const num = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));

// Plano alimentar: refeições (tabela Hora | Refeição | O que comer | kcal), jantas da semana e a meta.
export function lerDieta(text) {
  const nota = secoes(text);
  const achar = (re) => nota.secoes.find((s) => re.test(semAcento(s.titulo.toLowerCase())));
  const secDia = achar(/^dia padrao|refei/);
  const secJantas = achar(/^jantas?/);
  const secMeta = achar(/^meta/);
  const usadas = new Set([secDia, secJantas, secMeta].filter(Boolean));

  let refeicoes = [];
  let notasDia = '';
  const tDia = secDia && tabela(secDia.corpo);
  if (tDia) {
    const col = (re) => tDia.cabeca.findIndex((c) => re.test(semAcento(c.toLowerCase())));
    const cHora = col(/hora/); const cNome = col(/refei/); const cOque = col(/comer|o que|card/); const cKcal = col(/kcal|calor/);
    refeicoes = tDia.linhas.map((l) => ({
      hora: cHora >= 0 ? (/(\d{1,2}:\d{2})/.exec(l[cHora]) || [])[1] || l[cHora] : '',
      nome: cNome >= 0 ? l[cNome] : l[1] || '',
      oque: cOque >= 0 ? l[cOque] : '',
      kcal: cKcal >= 0 ? l[cKcal] : '',
    })).filter((r) => r.nome || r.oque);
    notasDia = tDia.resto;
  } else if (secDia) notasDia = secDia.corpo;

  let jantas = [];
  let notasJantas = '';
  const tJ = secJantas && tabela(secJantas.corpo);
  if (tJ) {
    jantas = tJ.linhas.map((l) => {
      const dia = l[0] || '';
      return { dia, dow: DOW[semAcento(dia.toLowerCase()).slice(0, 3)] ?? null, janta: l[1] || '', quem: l[2] || '' };
    });
    notasJantas = tJ.resto;
  } else if (secJantas) notasJantas = secJantas.corpo;

  const metaTxt = secMeta ? secMeta.corpo : '';
  const pega = (re) => { const m = re.exec(metaTxt); return m ? num(m[1]) : null; };
  const meta = {
    pesoAtual: pega(/partida[^\d]*(\d+(?:[.,]\d+)?)\s*kg/i),
    pesoMeta: pega(/meta[^\d\n]*?(\d+(?:[.,]\d+)?)\s*kg/i),
    kcal: pega(/(\d{1,2}\.?\d{3})\s*kcal/i),
    proteina: pega(/(\d+)\s*g\s+de\s+prote/i),
    carbo: pega(/(\d+)\s*g\s+de\s+carbo/i),
    gordura: pega(/(\d+)\s*g\s+de\s+gord/i),
    texto: metaTxt,
  };
  const versao = /vers[ãa]o\s+(\d+)/i.exec(nota.intro);
  return {
    titulo: nota.titulo || 'Plano alimentar', intro: nota.intro, versao: versao ? versao[1] : null,
    refeicoes, notasDia, jantas, notasJantas, meta, outras: nota.secoes.filter((s) => !usadas.has(s)),
  };
}

// Minutos desde 0h de "08:30" (null se não for hora).
export function minutos(hora) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hora || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Índice da refeição "agora": a última que já começou há menos de 90 min; senão a próxima; null = o dia acabou.
export function refeicaoAgora(refeicoes, agoraMin) {
  let atual = null;
  let prox = null;
  refeicoes.forEach((r, i) => {
    const m = minutos(r.hora);
    if (m == null || r.situacao) return; // 1.36.0: pulada ou já feita não é a da vez
    if (m <= agoraMin && agoraMin - m < 90) atual = i;
    if (m > agoraMin && prox == null) prox = i;
  });
  return { atual, proxima: prox };
}

// Soma das kcal ("735 a 830" conta a média). Sem número = fica de fora; pulada (1.36.0) também.
export function somaKcal(refeicoes) {
  let total = 0;
  for (const r of refeicoes) {
    if (r.situacao === 'pulada') continue;
    const ns = String(r.kcal || '').match(/\d[\d.]*/g);
    if (!ns) continue;
    const vals = ns.map(num).filter(Number.isFinite);
    total += vals.reduce((a, b) => a + b, 0) / vals.length;
  }
  return Math.round(total);
}

// Dieta do dia (1.36.0) -----------------------------------------------------------------------------------
// O chat da aba grava a dieta ajustada numa nota por dia, sem tocar no Plano alimentar:
//   ## Refeições  tabela Hora | Refeição | O que comer | kcal | Proteína (g) | Situação ("pulada", "feita" ou vazio)
//   ## Conversa   - **Lucas (11:20):** texto   (quem: Lucas, Claude ou AMOR)
// Sem a seção Refeições, vale o plano de sempre. Só essas duas seções são regravadas; o resto da nota fica como está.
export const DIA_DIR = 'Organizador/Dieta';
export const diaPath = (iso) => `${DIA_DIR}/${iso}.md`;
export const notaDia = (iso) => `---\ntipo: dieta-do-dia\ndata: ${iso}\n---\n\n# Dieta de ${iso}\n\nFeita pelo chat da aba Dieta e treino do AMOR. Vale só para este dia; o plano de sempre é o [[Plano alimentar]].\n`;

const SITUACOES = ['pulada', 'feita'];
const umaLinha = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const celula = (s) => umaLinha(s).replace(/\|/g, '/');

// Nota do dia → { refeicoes: [...] ou null (plano de sempre), conversa: [{ quem, hora, texto }] }.
export function lerDia(text) {
  const nota = secoes(text);
  const achar = (re) => nota.secoes.find((s) => re.test(semAcento(s.titulo.toLowerCase())));
  const sr = achar(/^refeic/);
  const sc = achar(/^conversa/);
  const t = sr && tabela(sr.corpo);
  const refeicoes = t ? t.linhas.map((l) => {
    const sit = semAcento((l[5] || '').toLowerCase());
    return { hora: l[0] || '', nome: l[1] || '', oque: l[2] || '', kcal: l[3] || '', proteina: l[4] || '', situacao: SITUACOES.includes(sit) ? sit : '' };
  }).filter((r) => r.nome) : [];
  const conversa = [];
  for (const i of itens(sc ? sc.corpo : '')) {
    const m = /^\*\*(Lucas|Claude|AMOR) \((\d{1,2}:\d{2})\):\*\*\s+(.+)$/.exec(i.texto);
    if (m) conversa.push({ quem: m[1], hora: m[2], texto: m[3] });
  }
  return { refeicoes: refeicoes.length ? refeicoes : null, conversa };
}

// Troca (ou cria, ou tira com corpo null) uma seção "## titulo" sem mexer no resto da nota. Nova: antes de `antesDe` ou no fim.
function comSecao(text, titulo, corpo, antesDe = '') {
  const ls = String(text).replace(/\r\n/g, '\n').split('\n');
  const linhaDe = (nome) => ls.findIndex((l) => /^##\s+/.test(l) && semAcento(l.replace(/^##\s+/, '').trim().toLowerCase()) === semAcento(nome.toLowerCase()));
  const i = linhaDe(titulo);
  const j = i < 0 && antesDe ? linhaDe(antesDe) : -1;
  let f = i;
  if (i >= 0) { f = i + 1; while (f < ls.length && !/^##\s+/.test(ls[f])) f++; }
  const bloco = corpo === null ? [] : [`## ${titulo}`, '', ...corpo, ''];
  if (i >= 0) ls.splice(i, f - i, ...bloco);
  else if (j >= 0) ls.splice(j, 0, ...bloco);
  else if (bloco.length) { while (ls.length && !ls[ls.length - 1].trim()) ls.pop(); ls.push('', ...bloco); }
  return `${ls.join('\n').replace(/\n+$/, '')}\n`;
}

// refeicoes null = volta ao plano de sempre (a conversa continua na nota).
export function comRefeicoes(text, refeicoes) {
  return comSecao(text, 'Refeições', refeicoes && [
    '| Hora | Refeição | O que comer | kcal | Proteína (g) | Situação |', '|---|---|---|---|---|---|',
    ...refeicoes.map((r) => `| ${[r.hora, r.nome, r.oque, r.kcal, r.proteina, r.situacao].map(celula).join(' | ')} |`),
  ], 'Conversa');
}

export function comConversa(text, novas) {
  const linhas = [...lerDia(text).conversa, ...novas].map((m) => `- **${m.quem} (${m.hora}):** ${umaLinha(m.texto)}`);
  return comSecao(text, 'Conversa', linhas);
}

export const somaProteina = (refeicoes) => refeicoes.reduce((t, r) => t + (r.situacao === 'pulada' ? 0 : Number(r.proteina) || 0), 0);

// A refeição de hoje é diferente da do plano de sempre? (hora, nome ou o que comer)
export function mudou(r, padrao) {
  const k = (x) => [x.hora, x.nome, x.oque].map((s) => celula(s).toLowerCase()).join('|');
  return !padrao.some((p) => k(p) === k(r));
}
