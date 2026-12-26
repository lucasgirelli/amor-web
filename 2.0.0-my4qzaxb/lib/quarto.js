// Aba Quarto: lê Quarto/Quarto.md (Normal) e Quarto/Quarto reformado.md (Reformado) do cofre e devolve o modelo do
// quarto em centímetros. A nota da reforma tem só o que muda; o resto vem do quarto atual.
// Funções puras (testes: `node.exe scripts/teste-quarto.mjs`). O formato está em Quarto/CLAUDE.md, no cofre.
// Eixos: x corre pela parede norte (da oeste para a leste), z pela parede oeste (da norte para a sul), y sobe do chão.
// Uma linha de tabela = um item: mudar um móvel no Obsidian é mudar só a linha dele.

export const QUARTO_PATH = 'Quarto/Quarto.md';
export const REFORMA_PATH = 'Quarto/Quarto reformado.md';
export const MODELOS_DIR = 'Quarto/modelos'; // 1.35.0: <tipo>.md = móvel desenhado por peças, sem mexer no código (lerModelo)
export const QUADROS_DIR = 'Quarto/quadros'; // 1.35.0: figuras da coluna "imagem" (svg, png, jpg, webp)
export const PAREDES = ['norte', 'sul', 'leste', 'oeste'];
export const SUPERFICIES = ['paredes', 'parede norte', 'parede sul', 'parede leste', 'parede oeste', 'teto', 'piso'];
export const MEDIDAS = ['medida', 'estimada', 'calculada'];
// Tipos de móvel que esta versão sabe desenhar (BUILD em quarto-cena.js, que confere esta lista ao abrir). Uma nota escrita
// para uma versão mais nova do AMOR (o cofre sincroniza entre dois PCs) vira aviso, nunca um móvel errado calado.
export const TIPOS = new Set(['cama', 'painel-madeira', 'painel-estofado', 'led', 'mesa', 'pc', 'monitor', 'teclado', 'garrafa', 'notebook',
  'cadeira-gamer', 'armario-espelho', 'armario-branco', 'nicho', 'cabeceira', 'painel', 'quadro', 'ar-condicionado', 'plafon', 'cortina',
  'sanca', 'cortineiro', 'bloco',
  // 1.32.0 (desenho em quarto-decor.js)
  'prateleira', 'colmeia', 'pegboard', 'poster', 'planta', 'bonsai', 'caixa-som', 'luminaria', 'relogio', 'livros', 'boneco',
  'led-baixo', // 1.33.0
  // 1.34.0 (desenho em quarto-enfeites.js)
  'tapete', 'colcha', 'manta', 'almofada', 'puxadores', 'triptico', 'quadro-redondo', 'arandela', 'pendente', 'abajur', 'cesto', 'miniatura']);

// "Fundo" com ou sem acento, maiúsculas etc. viram a mesma chave.
export const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// "2,5" ou "2.5" → 2.5; vazio ou texto → NaN.
export function numero(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

// Nota → Map(título da seção normalizado → linhas do corpo). Ignora o frontmatter.
export function secoes(text) {
  let t = String(text || '').replace(/\r\n/g, '\n');
  const fm = /^---\n[\s\S]*?\n---\n?/.exec(t);
  if (fm) t = t.slice(fm[0].length);
  const out = new Map();
  let cur = null;
  for (const line of t.split('\n')) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) { cur = []; out.set(chave(m[1]), cur); continue; }
    if (cur) cur.push(line);
  }
  return out;
}

// Linhas de uma seção → [{ coluna: valor }] da primeira tabela Markdown (cabeçalho normalizado).
export function tabela(linhas) {
  const rows = [];
  let head = null;
  for (const raw of linhas || []) {
    const line = raw.trim();
    if (!line.startsWith('|')) { if (head && rows.length) break; continue; }
    const cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (!head) { head = cells.map(chave); continue; }
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // |---|---|
    const row = {};
    head.forEach((k, i) => { row[k] = cells[i] ?? ''; });
    rows.push(row);
  }
  return rows;
}

// Cor em hexadecimal (#RGB ou #RRGGBB); vazio → '' (a cor padrão do desenho).
function lerCor(v, nome, avisos) {
  const c = String(v || '').trim();
  if (!c) return '';
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return c.toLowerCase();
  avisos.push(`${nome}: cor "${c}" precisa ser hexadecimal, como #D8CFC2.`);
  return '';
}

// As tabelas cruas de uma nota (linhas com texto), antes de virar modelo.
function tabelasDaNota(text) {
  const secs = secoes(text);
  const t = (nome) => tabela(secs.get(nome));
  return { quarto: t('quarto')[0] || {}, portas: t('portas'), moveis: t('moveis'), acabamentos: t('acabamentos'), sai: t('sai'), muda: t('muda'), entra: t('entra') };
}

// O que as notas pedem fora delas: tipos que o app não desenha sozinho (Quarto/modelos/) e figuras (Quarto/quadros/).
export function usados(...textos) {
  const tipos = new Set(), imagens = new Set();
  for (const texto of textos) {
    const t = tabelasDaNota(texto);
    for (const r of [...t.moveis, ...t.muda, ...t.entra]) {
      const tipo = chave(r.tipo), imagem = String(r.imagem || '').trim();
      if (tipo && !TIPOS.has(tipo)) tipos.add(tipo);
      if (imagem) imagens.add(imagem);
    }
  }
  return { tipos: [...tipos], imagens: [...imagens] };
}

// Linhas cruas → modelo. Nunca lança: o que estiver errado vira aviso e o item fica de fora (ou com o valor padrão).
// extras = { modelos: Map(tipo → lerModelo), imagens: Map(arquivo → figura) }, o que a aba leu do cofre (ver usados).
function montar(t, avisos = [], extras = {}) {
  const modelos = extras.modelos || new Map(), imagens = extras.imagens || new Map(), avisado = new Set();
  const sala = t.quarto;
  const quarto = {
    largura: numero(sala.largura),
    comprimento: numero(sala.comprimento),
    altura: numero(sala.altura),
    parede: numero(sala.parede),
  };
  if (!(quarto.largura > 0 && quarto.comprimento > 0 && quarto.altura > 0)) {
    return { ok: false, erro: 'A seção "## Quarto" precisa de uma tabela com largura, comprimento e altura (em cm).', avisos, quarto, portas: [], moveis: [], acabamentos: {} };
  }
  if (!(quarto.parede > 0)) quarto.parede = 12;

  const portas = [];
  for (const r of t.portas) {
    const p = {
      id: r.id || `porta-${portas.length + 1}`,
      nome: r.nome || r.id || 'Porta',
      parede: chave(r.parede),
      inicio: numero(r.inicio),
      largura: numero(r.largura),
      altura: numero(r.altura),
      peitoril: numero(r.peitoril) || 0,
      tipo: chave(r.tipo) || 'correr-madeira',
      medida: MEDIDAS.includes(chave(r.medida)) ? chave(r.medida) : 'estimada',
      cor: lerCor(r.cor, r.nome || r.id, avisos),
      reforma: r.reforma || '',
    };
    if (!PAREDES.includes(p.parede)) { avisos.push(`${p.nome}: parede "${r.parede}" não existe (use norte, sul, leste ou oeste).`); continue; }
    if (!(p.inicio >= 0 && p.largura > 0 && p.altura > 0)) { avisos.push(`${p.nome}: início, largura e altura precisam ser números.`); continue; }
    const comp = p.parede === 'norte' || p.parede === 'sul' ? quarto.largura : quarto.comprimento;
    if (p.inicio + p.largura > comp + 0.5) avisos.push(`${p.nome}: passa do fim da parede ${p.parede} (${comp} cm).`);
    if (p.peitoril + p.altura > quarto.altura) avisos.push(`${p.nome}: mais alta que o pé-direito.`);
    portas.push(p);
  }

  const moveis = [];
  const ids = new Set();
  for (const r of t.moveis) {
    const m = {
      id: r.id || `item-${moveis.length + 1}`,
      nome: r.nome || r.id || 'Item',
      tipo: chave(r.tipo) || 'bloco',
      x: numero(r.x),
      z: numero(r.z),
      y: numero(r.y) || 0,
      largura: numero(r.largura),
      fundo: numero(r.fundo),
      altura: numero(r.altura),
      frente: PAREDES.includes(chave(r.frente)) ? chave(r.frente) : 'sul',
      medida: MEDIDAS.includes(chave(r.medida)) ? chave(r.medida) : 'estimada',
      cor: lerCor(r.cor, r.nome || r.id, avisos),
      imagem: String(r.imagem || '').trim(),
      reforma: r.reforma || '',
    };
    if (ids.has(m.id)) { avisos.push(`Móvel "${m.id}" aparece duas vezes; fica só o primeiro.`); continue; }
    if (!(Number.isFinite(m.x) && Number.isFinite(m.z) && m.largura > 0 && m.fundo > 0 && m.altura > 0)) {
      avisos.push(`${m.nome}: x, z, largura, fundo e altura precisam ser números.`);
      continue;
    }
    const fora = m.x < -0.5 || m.z < -0.5 || m.x + m.largura > quarto.largura + 0.5 || m.z + m.fundo > quarto.comprimento + 0.5
      || m.y + m.altura > quarto.altura + 0.5;
    if (fora) avisos.push(`${m.nome}: passa dos limites do quarto.`);
    if (!TIPOS.has(m.tipo) && !avisado.has(m.tipo)) {
      const mod = modelos.get(m.tipo);
      if (!mod) avisos.push(`${m.nome}: este AMOR não conhece o tipo "${m.tipo}" nem achou ${MODELOS_DIR}/${m.tipo}.md; desenhou uma caixa cinza.`);
      else avisos.push(...(mod.ok ? mod.avisos : [mod.erro]).map((a) => `${MODELOS_DIR}/${m.tipo}.md: ${a}`));
      avisado.add(m.tipo);
    }
    if (m.imagem && !imagens.has(m.imagem)) avisos.push(`${m.nome}: não abri a figura ${QUADROS_DIR}/${m.imagem}.`);
    ids.add(m.id);
    moveis.push(m);
  }

  const acabamentos = {};
  for (const r of t.acabamentos) {
    const onde = chave(r.onde) === 'parede' ? 'paredes' : chave(r.onde);
    if (!SUPERFICIES.includes(onde)) { avisos.push(`Acabamento "${r.onde}" não existe (use ${SUPERFICIES.join(', ')}).`); continue; }
    const cor = lerCor(r.cor, r.onde, avisos);
    if (cor) acabamentos[onde] = cor;
  }
  return { ok: true, erro: '', avisos, quarto, portas, moveis, acabamentos, modelos, imagens };
}

// Quarto atual: a nota inteira.
export function lerQuarto(text, extras) {
  return montar(tabelasDaNota(text), [], extras);
}

// Só as células preenchidas da linha nova entram; vazio = fica como está.
const CAMPOS = ['nome', 'tipo', 'parede', 'inicio', 'x', 'z', 'y', 'largura', 'fundo', 'altura', 'peitoril', 'frente', 'cor', 'imagem', 'medida'];
function porCima(base, nova) {
  const out = { ...base };
  for (const k of CAMPOS) if (String(nova[k] ?? '').trim()) out[k] = nova[k];
  return out;
}

// O que mudou numa linha, em palavras: "largura 88 → 138 cm · mudou de lugar".
function resumoMuda(antes, nova) {
  const partes = [];
  for (const k of ['largura', 'fundo', 'altura']) {
    const v = String(nova[k] ?? '').trim();
    if (v && v !== String(antes[k] ?? '').trim()) partes.push(`${k} ${antes[k] || '?'} → ${v} cm`);
  }
  if (['x', 'z', 'y', 'inicio', 'parede'].some((k) => String(nova[k] ?? '').trim() && chave(nova[k]) !== chave(antes[k]))) partes.push('mudou de lugar');
  if (String(nova.frente ?? '').trim() && chave(nova.frente) !== chave(antes.frente)) partes.push('virou de lado');
  if (String(nova.tipo ?? '').trim() && chave(nova.tipo) !== chave(antes.tipo)) partes.push('outro modelo');
  if (String(nova.cor ?? '').trim()) partes.push('cor nova');
  if (String(nova.imagem ?? '').trim()) partes.push('outra figura');
  return partes.join(' · ');
}

// Quarto reformado = quarto atual + a nota da reforma (## Sai, ## Muda, ## Entra, ## Acabamentos e, se precisar, ## Quarto).
// Devolve os dois modelos (antes e depois) e a lista do que muda, na ordem da nota.
export function lerReforma(textBase, textReforma, extras) {
  const antes = lerQuarto(textBase, extras);
  if (!antes.ok) return { ok: false, erro: antes.erro, avisos: antes.avisos, antes, depois: antes, mudancas: [] };
  const base = tabelasDaNota(textBase);
  const nova = tabelasDaNota(textReforma);
  const avisos = [];
  const mudancas = [];
  let portas = base.portas.map((r) => ({ ...r }));
  let moveis = base.moveis.map((r) => ({ ...r }));

  for (const r of nova.sai) {
    const lista = String(r.id || '').split(',').map((x) => x.trim()).filter(Boolean); // uma peça pode ter várias partes
    const nomes = [];
    for (const id of lista) {
      const achou = [...portas, ...moveis].find((x) => x.id === id);
      if (!achou) { avisos.push(`Sai: "${id}" não existe no quarto atual.`); continue; }
      nomes.push(achou.nome || id);
      portas = portas.filter((x) => x.id !== id);
      moveis = moveis.filter((x) => x.id !== id);
    }
    if (nomes.length) mudancas.push({ tipo: 'sai', nome: r.nome || nomes.join(', '), texto: r.nota || '' });
  }
  for (const r of nova.muda) {
    const lista = portas.some((x) => x.id === r.id) ? portas : moveis;
    const i = lista.findIndex((x) => x.id === r.id);
    if (i < 0) { avisos.push(`Muda: "${r.id || '(sem id)'}" não existe no quarto atual (ou já saiu).`); continue; }
    mudancas.push({ tipo: 'muda', id: r.id, nome: r.nome || lista[i].nome || r.id, texto: r.nota || resumoMuda(lista[i], r), cor: r.cor || '' });
    lista[i] = { ...porCima(lista[i], r), reforma: 'muda' };
  }
  for (const r of nova.entra) {
    if (moveis.some((x) => x.id === r.id) || portas.some((x) => x.id === r.id)) { avisos.push(`Entra: já existe um item "${r.id}"; use outro id.`); continue; }
    moveis.push({ ...r, reforma: 'entra' });
    const n = (k) => numero(r[k]);
    const tam = n('largura') > 0 && n('fundo') > 0 && n('altura') > 0 ? medidasTexto({ largura: n('largura'), fundo: n('fundo'), altura: n('altura') }) : '';
    mudancas.push({ tipo: 'entra', id: r.id, nome: r.nome || r.id, texto: r.nota || tam, cor: r.cor || '' });
  }
  for (const r of nova.acabamentos) {
    if (!String(r.cor || '').trim()) continue;
    mudancas.push({ tipo: 'acabamento', nome: String(r.onde || '').replace(/^./, (c) => c.toUpperCase()), texto: r.nota || '', cor: r.cor });
  }
  const depois = montar({
    quarto: porSala(base.quarto, nova.quarto), portas, moveis, acabamentos: [...base.acabamentos, ...nova.acabamentos],
  }, avisos, extras);
  return { ok: depois.ok, erro: depois.erro, avisos: depois.avisos, antes, depois, mudancas };
}
function porSala(base, nova) {
  const out = { ...base };
  for (const k of ['largura', 'comprimento', 'altura', 'parede']) if (String(nova[k] ?? '').trim()) out[k] = nova[k];
  return out;
}

// Paredes em que o item encosta (até 6 cm de folga). Portas: a parede delas.
export function encostado(it, q) {
  if (it.parede) return [it.parede];
  const out = [];
  if (it.z <= 6) out.push('norte');
  if (it.z + it.fundo >= q.comprimento - 6) out.push('sul');
  if (it.x + it.largura >= q.largura - 6) out.push('leste');
  if (it.x <= 6) out.push('oeste');
  return out;
}

// O enfeite fica em cima desta prateleira? O meio dele cai nela; as do nicho avançam 22 cm do painel.
export function emCima(it, p) {
  if ((p.tipo !== 'nicho' && p.tipo !== 'prateleira') || p.frente !== it.frente) return false;
  const x = it.x + it.largura / 2, z = it.z + it.fundo / 2, a = p.tipo === 'nicho' ? 24 : 0;
  return x >= p.x - a && x <= p.x + p.largura + a && z >= p.z - a && z <= p.z + p.fundo + a;
}

// Onde dois modelos diferem: a parede com mais diferenças e o canto de onde a vista 3D não corta essas paredes.
// null = iguais. É para a aba reformada abrir virada para a mudança.
const CANTOS = { noroeste: ['norte', 'oeste'], sudeste: ['sul', 'leste'], sudoeste: ['sul', 'oeste'], nordeste: ['norte', 'leste'] };
const TRAS = { sul: 'norte', norte: 'sul', leste: 'oeste', oeste: 'leste' };
export function ondeMuda(a, b) {
  const itens = (m) => new Map([...m.portas, ...m.moveis].map((x) => [x.id, x]));
  const A = itens(a), B = itens(b), conta = { norte: 0, sul: 0, leste: 0, oeste: 0 };
  let n = 0;
  const marca = (it) => {
    n += 1;
    const lados = encostado(it, b.quarto), tras = TRAS[it.frente];
    const lado = lados.includes(tras) ? tras : lados[0];
    if (lado) conta[lado] += 1;
  };
  for (const [id, x] of A) if (!B.has(id)) marca(x);
  for (const [id, x] of B) if (!A.has(id) || JSON.stringify({ ...A.get(id), reforma: '' }) !== JSON.stringify({ ...x, reforma: '' })) marca(x);
  for (const onde of SUPERFICIES) {
    if ((a.acabamentos[onde] || '') === (b.acabamentos[onde] || '')) continue;
    n += 1;
    const lado = onde.replace('parede ', '');
    if (lado in conta) conta[lado] += 1;
  }
  if (!n && JSON.stringify(a.quarto) === JSON.stringify(b.quarto)) return null;
  const parede = PAREDES.reduce((m, x) => (conta[x] > conta[m] ? x : m), 'oeste');
  const custo = (c) => CANTOS[c].reduce((t, x) => t + conta[x], 0);
  const canto = Object.keys(CANTOS).reduce((m, c) => (custo(c) < custo(m) ? c : m), 'noroeste');
  return { parede, canto };
}

// Móvel desenhado por peças (1.35.0): Quarto/modelos/<tipo>.md, em centímetros. O meio da base é a origem: x vai para a direita
// de quem olha de frente, z vem para a frente e y sobe; x e z são o meio da peça e y é o ponto mais baixo dela.
//   ## Medida: largura | fundo | altura (o tamanho em que as peças foram pensadas; na nota do quarto, outro tamanho só muda a escala)
//   ## Peças:  forma | material | x | z | y | largura | fundo | altura | extra | nota
// extra = opções separadas por ";": canto 1 · eixo x · topo 3 · furo 5 · giro x -30 · par (par z, quatro) · repete 5 y 2 · reto · pontos …
export const FORMAS = ['caixa', 'cilindro', 'esfera', 'anel', 'tubo', 'torno', 'recorte', 'luz'];
const EIXOS = ['x', 'y', 'z'];
const MAX_PECAS = 400; // já com par e repete

function lerExtra(txt, erro) {
  const o = { canto: 0, eixo: '', topo: null, furo: 0, giro: { x: 0, y: 0, z: 0 }, par: '', repete: [], reto: false, pontos: [], forca: 0.5, alcance: 2.4 };
  for (const parte of String(txt || '').split(';')) {
    const [k, ...resto] = chave(parte).split(/\s+/);
    const n = numero(resto[0]);
    if (!k) continue;
    if (k === 'eixo' && EIXOS.includes(resto[0])) o.eixo = resto[0];
    else if (['canto', 'topo', 'furo', 'forca', 'alcance'].includes(k) && n >= 0) o[k] = n;
    else if (k === 'giro' && EIXOS.includes(resto[0]) && Number.isFinite(numero(resto[1]))) o.giro[resto[0]] = numero(resto[1]);
    else if (k === 'par') o.par = resto[0] === 'z' ? 'z' : 'x';
    else if (k === 'quatro') o.par = 'xz';
    else if (k === 'reto') o.reto = true;
    else if (k === 'repete' && n >= 1 && EIXOS.includes(resto[1]) && Number.isFinite(numero(resto[2]))) o.repete.push({ n: Math.round(n), eixo: resto[1], passo: numero(resto[2]) });
    else if (k === 'pontos') o.pontos = resto.join(' ').split('/').map((p) => p.trim().split(/\s+/).map(numero));
    else erro(`não entendi "${parte.trim()}".`);
  }
  return o;
}

export function lerModelo(text) {
  const secs = secoes(text), avisos = [], m = tabela(secs.get('medida'))[0] || {};
  const versao = [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7); // mudou o arquivo, a peça é refeita
  const medida = { largura: numero(m.largura), fundo: numero(m.fundo), altura: numero(m.altura) };
  const falha = (erro) => ({ ok: false, erro, avisos, versao, medida, pecas: [] });
  if (!(medida.largura > 0 && medida.fundo > 0 && medida.altura > 0)) return falha('falta a tabela "## Medida" com largura, fundo e altura (cm).');
  const PONTOS = { tubo: [2, 3, 'x z y'], torno: [2, 2, 'raio y'], recorte: [3, 2, 'x y'] }; // mínimo, números por ponto, ordem
  const pecas = [];
  let total = 0, cheio = false;
  tabela(secs.get('pecas')).forEach((r, i) => {
    const erro = (e) => avisos.push(`peça ${i + 1}${r.nota ? ` (${r.nota})` : ''}: ${e}`);
    const forma = chave(r.forma);
    if (!FORMAS.includes(forma)) { erro(`forma "${r.forma}" não existe (use ${FORMAS.join(', ')}).`); return; }
    const n = (k, padrao) => { const v = numero(r[k]); return Number.isFinite(v) ? v : padrao; };
    const largura = n('largura', 0);
    const p = { forma, material: String(r.material || '').trim() || 'cinza', x: n('x', 0), z: n('z', 0), y: n('y', 0), largura, fundo: n('fundo', largura), altura: n('altura', largura), ...lerExtra(r.extra, erro) };
    const [minimo, por, ordem] = PONTOS[forma] || [0];
    if (minimo && (p.pontos.length < minimo || p.pontos.some((q) => q.length !== por || q.some((v) => !Number.isFinite(v))))) { erro(`precisa de ${minimo} ou mais "pontos ${ordem} / ${ordem}".`); return; }
    if (forma === 'recorte' ? !(p.fundo > 0) : forma !== 'torno' && forma !== 'luz' && !(p.largura > 0)) { erro(`falta ${forma === 'recorte' ? 'o fundo' : 'a largura'}.`); return; }
    total += p.repete.reduce((s, q) => s * q.n, 1) * (p.par === 'xz' ? 4 : p.par ? 2 : 1);
    if (total > MAX_PECAS) { if (!cheio) avisos.push(`passou de ${MAX_PECAS} peças; as últimas ficaram de fora.`); cheio = true; return; }
    pecas.push(p);
  });
  if (!pecas.length) return falha('falta a tabela "## Peças" (forma, material, x, z, y, largura, fundo, altura, extra).');
  return { ok: true, erro: '', avisos, versao, medida, pecas };
}

// Texto curto das medidas de um item, para o cartão da aba: "88 × 188 × 50 cm".
export function medidasTexto(item) {
  const f = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
  return `${f(item.largura)} × ${f(item.fundo)} × ${f(item.altura)} cm`;
}
