// Quanto dá para gastar por dia até o limite da semana virar (1.50.0, pedido do Lucas). Em % da semana: o plano não diz o total em
// tokens. Teste: node.exe scripts/teste-limites.mjs
const DIA = 864e5;

// w = { utilization 0 a 1, resetsAt em segundos }; de = utilization no começo do dia (chat.js, inicioDoDia).
// Devolve frações da semana: cota de hoje, o que já foi hoje, o que resta hoje e a média dos dias seguintes se ele parar agora
// (null quando a semana vira hoje).
export function porDia(w, de, agora = Date.now()) {
  const fim = w.resetsAt * 1000;
  if (!(fim > agora)) return null;
  const meiaNoite = new Date(agora); meiaNoite.setHours(0, 0, 0, 0);
  const amanha = new Date(meiaNoite); amanha.setDate(amanha.getDate() + 1);
  const resta = Math.max(0, 1 - w.utilization);
  const inicio = Math.max(+meiaNoite, fim - 7 * DIA); // a semana pode ter virado hoje
  const cota = Math.max(0, 1 - de) / Math.max(1, (fim - inicio) / DIA);
  const usado = Math.max(0, w.utilization - de);
  return { cota, usado, hoje: Math.min(resta, Math.max(0, cota - usado)), depois: fim > +amanha ? resta / Math.max(1, (fim - amanha) / DIA) : null };
}
