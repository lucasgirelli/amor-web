// Quadro da aba Tarefas (1.39.0, pedido do Lucas: "só quero uma separação formada por quadrados, não precisa simular realmente um
// quadro"): caixas (Trabalho | Fora do trabalho, ou uma por categoria) com as tarefas em quadrados do mesmo tamanho.
// Funções puras: como o quadro se divide, que categoria a tarefa ganha ao mudar de caixa, o tamanho dos quadrados e em que lugar
// da grade um deles cai. Testes: node.exe scripts/teste-quadro.mjs
// Nada disso vai para o arquivo: a divisão sai da #categoria que a tarefa já tem.
import { CATEGORIES, categoryLabel } from './organizador.js';

export const MODOS = [
  ['trabalho', 'Trabalho e resto', 'Duas caixas: as tarefas do estágio e todas as outras'],
  ['categoria', 'Por categoria', 'Uma caixa para cada categoria que tem tarefa aberta'],
  ['junto', 'Tudo junto', 'Uma caixa só, sem separar'],
];
export const MODO_PADRAO = 'trabalho';
export const ehModo = (v) => MODOS.some(([id]) => id === v);

export const TRABALHO = 'estagio'; // a categoria que conta como trabalho
const doTrabalho = (t) => t.category === TRABALHO;

// Caixas do quadro, na ordem. Cada uma: { id, titulo, cor, tem(tarefa), nova, aoSoltar }
//   cor = categoria do ponto no título · nova = categoria da tarefa escrita ali · aoSoltar = categoria de quem vem de outra caixa
// `filtro` = categorias escolhidas nos chips (null = sem categoria; vazio = todas): a caixa que não pode ter nada sai.
export function partesDoQuadro(modo, tarefas, filtro = []) {
  if (modo === 'trabalho') {
    const duas = [
      { id: 'trabalho', titulo: 'Trabalho', cor: null, tem: doTrabalho, nova: TRABALHO, aoSoltar: TRABALHO },
      { id: 'resto', titulo: 'Fora do trabalho', cor: null, tem: (t) => !doTrabalho(t), nova: null, aoSoltar: 'pessoal' },
    ];
    return filtro.length ? duas.filter((p) => filtro.some((c) => p.tem({ category: c }))) : duas;
  }
  if (modo === 'categoria') {
    const abertas = new Set(tarefas.filter((t) => !t.done).map((t) => t.category || null));
    const ordem = [TRABALHO, ...CATEGORIES.map((c) => c.id).filter((c) => c !== TRABALHO), null]; // trabalho primeiro
    const partes = ordem.filter((c) => abertas.has(c)).map((c) => ({
      id: c || 'sem', titulo: c ? categoryLabel(c) : 'Sem categoria', cor: c, tem: (t) => (t.category || null) === c, nova: c, aoSoltar: c,
    }));
    if (partes.length) return partes;
  }
  return [{ id: 'junto', titulo: 'Abertas', cor: null, tem: () => true, nova: null, aoSoltar: undefined }];
}

// Categoria ao soltar numa caixa: undefined = não muda (a tarefa já é dali).
export const categoriaAoSoltar = (parte, tarefa) => (parte.tem(tarefa) ? undefined : parte.aoSoltar);

// Subtarefas que ainda faltam: as com prazo primeiro (a mais perto no alto), depois as outras na ordem do arquivo. O quadrado
// mostra as que couberem; `i` = posição no arquivo, para marcar a certa.
export function queFaltam(subtarefas) {
  return subtarefas.map((s, i) => ({ ...s, i })).filter((s) => !s.done)
    .sort((a, b) => (a.due && b.due ? a.due.localeCompare(b.due) : a.due ? -1 : b.due ? 1 : 0) || a.i - b.i);
}

// Tamanho dos quadrados --------------------------------------------------------------------------------------------------
export const VAO = 10; // px entre um quadrado e outro
export const ENTRE = 12; // px entre uma caixa e outra
export const BEIRA = 13; // px da borda da caixa até os quadrados, com a linha
const TITULO = 34; // px do título da caixa, com o vão embaixo
const MINIMO = [156, 184]; // o menor lado que vale: no painel e na janela completa

// Lado do quadrado quando `partes` caixas dividem uma fileira de `colunas` quadrados ao todo (em 1/64 de px, para fechar na borda).
const ladoDe = (largura, colunas, partes) => Math.floor(((largura - (colunas - partes) * VAO - partes * 2 * BEIRA - (partes - 1) * ENTRE) / colunas) * 64) / 64;

// Quantas colunas cada caixa ganha e o lado do quadrado (px), igual em todas. `quantas` = tarefas de cada caixa, na ordem.
// `cresce` = a caixa pode esticar uns px para a fileira fechar na borda (a que sobra muito espaço fica do tamanho dela).
//   trabalho: as duas lado a lado, divididas para dar o menor número de fileiras (estreito demais: uma embaixo da outra)
//   categoria: uma caixa depois da outra, no arranjo que ocupa menos altura
export function repartir(largura, quantas, modo) {
  const min = Math.min(MINIMO[1], Math.max(MINIMO[0], largura * 0.11));
  const cabem = (partes) => { let c = partes; while (ladoDe(largura, c + 1, partes) >= min) c += 1; return c; };
  const inteira = Math.max(2, cabem(1)); // uma caixa sozinha na largura toda; no celular, sempre duas colunas
  const sozinha = ladoDe(largura, inteira, 1);
  let melhor = null;
  if (modo === 'categoria' && quantas.length > 1) {
    for (let f = 1; f <= Math.max(1, ...quantas); f += 1) { // f = fileiras de quadrados que uma caixa pode ter
      const colunas = quantas.map((n) => Math.min(inteira, Math.max(1, Math.ceil(n / f))));
      const filas = [];
      let lado = sozinha * 1.15; // podem ser um pouco maiores que nas outras divisões, se assim a fileira fecha na borda
      colunas.forEach((k, i) => {
        let fila = filas[filas.length - 1];
        if (!fila || ladoDe(largura, fila.soma + k, fila.partes + 1) < min) { fila = { soma: 0, partes: 0, alto: 1 }; filas.push(fila); } // não cabe: próxima fileira
        fila.soma += k; fila.partes += 1; fila.alto = Math.max(fila.alto, Math.ceil(quantas[i] / k));
        lado = Math.min(lado, ladoDe(largura, fila.soma, fila.partes));
      });
      const altura = filas.reduce((a, fila) => a + fila.alto * (lado + VAO) - VAO + TITULO + 2 * BEIRA + ENTRE, 0);
      if (!melhor || altura < melhor.altura) melhor = { lado, colunas, altura, filas };
    }
    const { lado, colunas, filas } = melhor;
    return { lado, colunas, cresce: filas.flatMap((fila) => Array(fila.partes).fill(ladoDe(largura, fila.soma, fila.partes) < lado * 1.1)) };
  }
  const total = cabem(2);
  if (quantas.length !== 2 || total < 3) return { lado: sozinha, colunas: quantas.map(() => inteira), cresce: quantas.map(() => true) };
  for (let a = 1; a < total; a += 1) {
    const fileiras = Math.max(1, Math.ceil(quantas[0] / a), Math.ceil(quantas[1] / (total - a)));
    const menor = Math.min(a, total - a); // empate: a divisão mais equilibrada
    if (!melhor || fileiras < melhor.fileiras || (fileiras === melhor.fileiras && menor > melhor.menor)) melhor = { colunas: [a, total - a], fileiras, menor };
  }
  return { lado: ladoDe(largura, total, 2), colunas: melhor.colunas, cresce: [true, true] };
}

// Onde o quadrado cai ------------------------------------------------------------------------------------------------------
// Dentro da caixa os quadrados vão por etapa: o que está sendo feito, o que falta fazer (com o que está sendo escrito no fim) e o
// que espera. Arrastando, um quadrado só anda entre os da mesma etapa; para mudar de etapa há a barra que aparece embaixo.
export const ETAPAS = ['fazendo', 'para-fazer', 'escrevendo', 'em-espera'];

// Lugares possíveis: do primeiro ao último da etapa, mais o seguinte. `etapas` = a de cada quadrado da caixa, na ordem.
export function faixaDaEtapa(etapas, etapa) {
  const n = ETAPAS.indexOf(etapa);
  const de = etapas.filter((e) => ETAPAS.indexOf(e) < n).length;
  return { de, ate: de + etapas.filter((e) => e === etapa).length };
}

// O lugar da faixa mais perto do quadrado que está na mão (x, y = centro dele, a partir do canto da grade). Os lugares não mudam
// enquanto os vizinhos deslizam, então ele não fica pulando de um lado para o outro.
export function lugarMaisPerto({ de, ate }, colunas, lado, x, y) {
  let melhor = de;
  let menor = Infinity;
  for (let i = de; i <= ate; i += 1) {
    const d = Math.hypot((i % colunas) * (lado + VAO) + lado / 2 - x, Math.floor(i / colunas) * (lado + VAO) + lado / 2 - y);
    if (d < menor - 0.5) { menor = d; melhor = i; }
  }
  return melhor;
}
