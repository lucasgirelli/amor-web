// Recursos que dá para ligar e desligar (1.29.0, pedido do Lucas: "qualquer coisa voltamos para a versão anterior").
// Cada novidade da versão tem uma chave em Configurações › Novidades: desligar tira só aquela peça, sem
// reinstalar. Guardado em config.recursos ({ id: false } = desligado); o que não está lá fica ligado.
// No site (AMOR web) ninguém chama carregar(): tudo fica ligado.
// O shell e as abas importam este mesmo arquivo (mesmo endereço = mesmo módulo), então o estado é um só.

export const RECURSOS = Object.freeze([
  { id: 'captura', titulo: 'Datas em português no campo de tarefa', texto: 'Escreva "pagar boleto sexta #financas !" e o AMOR entende o prazo, a categoria e a prioridade, com uma prévia embaixo do campo antes de criar.' },
  { id: 'desfazer', titulo: 'Desfazer', texto: 'Concluiu, apagou ou adiou uma tarefa sem querer? O aviso que aparece embaixo tem o botão Desfazer (por 8 segundos).' },
  { id: 'adiar', titulo: 'Adiar atrasadas no Hoje', texto: 'Nas tarefas atrasadas da aba Hoje aparece um botão para mandar para hoje, amanhã, a próxima segunda ou outra data.' },
  { id: 'amanha', titulo: 'Amanhã, à noite', texto: 'A partir das 18h, a aba Hoje mostra no fim os compromissos e as tarefas de amanhã, para fechar o dia já sabendo o que vem.' },
  { id: 'buscar', soSite: true, titulo: 'Buscar e criar', texto: 'A lupa no alto acha tarefas, compromissos, ideias e notas, vai para qualquer aba e cria tarefa ou ideia na hora.' },
  { id: 'colarLista', titulo: 'Colar lista na aba Tarefas', texto: 'Cole uma mensagem, ata ou lista bagunçada: o Claude separa em tarefas com prazo e categoria, e você confere antes de adicionar.' },
  { id: 'tarefaClaude', titulo: 'Pedir ajuda ao Claude numa tarefa', texto: 'No editor da tarefa, um botão manda a tarefa (com subtarefas e observações) para a aba Claude montar um plano ou já fazer o que der.' },
  { id: 'quadrados', titulo: 'Tarefas em quadrados', texto: 'Cada tarefa é um quadrado, em caixas separadas: Trabalho e Fora do trabalho, ou uma por categoria. Desligado, a aba Tarefas volta às três colunas de antes.' },
  { id: 'pesca', titulo: 'Pesca no Hoje', texto: 'O melhor horário para pescar em Vila Velha hoje e amanhã, com maré, vento, ondas e lua.' },
  { id: 'gemini', titulo: 'Gemini no chat', texto: 'Na aba Claude, escolha quem responde: Claude ou Gemini, na mesma conversa. Cada um lembra do que já falou com você, e o Claude fica sabendo o que o Gemini disse. A cota semanal do Gemini aparece no resumo ao lado dos limites do Claude.' },
  { id: 'nemotron', titulo: 'Nemotron no chat', texto: 'A IA da NVIDIA como terceira opção na aba Claude, de graça: 50 pedidos por dia. É a melhor para texto muito longo (um livro inteiro de uma vez) e para uma segunda opinião. O que você manda pode ser usado para treino: nada de trabalho, finanças ou saúde.' },
  { id: 'deepseek', titulo: 'DeepSeek no chat', texto: 'O DeepSeek V4.1 Flash na aba Claude, de graça e sem conta. Lê texto longo e imagem e, segundo o OpenCode, não guarda nem usa para treino o que você manda. É grátis por tempo limitado: se acabar, o chat avisa e nada é cobrado.' },
]);

let estado = {};
const subs = new Set();

export const ligado = (id) => estado[id] !== false;

function avisar() {
  for (const cb of subs) { try { cb(); } catch (err) { console.error('[recursos]', err); } }
}

export async function carregar(api) {
  try {
    const v = await api.config.get('recursos');
    estado = v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
  } catch { estado = {}; }
  avisar();
}

// Muda na hora (a tela já reage) e grava numa fila: cada gravação leva o estado inteiro mais novo, então ligar e
// desligar várias chaves depressa não perde nenhuma. Se a gravação falhar, a chave volta ao que era.
let fila = Promise.resolve();
export function mudar(api, id, on) {
  const antes = estado[id];
  estado = { ...estado, [id]: !!on };
  avisar();
  const gravar = () => api.config.set('recursos', estado);
  const vez = fila.then(gravar, gravar);
  fila = vez.catch(() => {});
  return vez.then(() => undefined, (err) => {
    estado = { ...estado };
    if (antes === undefined) delete estado[id]; else estado[id] = antes;
    avisar();
    throw err;
  });
}

// Avisa quem desenha algo que depende de um recurso (a aba se redesenha quando a chave muda).
export function assinar(cb) {
  subs.add(cb);
  return () => subs.delete(cb);
}
