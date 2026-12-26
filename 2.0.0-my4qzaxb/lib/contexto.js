// 1.26.0 (do IRON 0.20.7, M57) · Decisões do medidor de contexto na tela (puras, testáveis).
// O número vem do main (src/main/contexto.js); aqui só: texto, tom e quando mostrar o aviso.

export const AVISO_PADRAO = 70;
export const AVISO_OPCOES = [0, 50, 60, 70, 80, 90];

export const validLimite = (v) => AVISO_OPCOES.includes(v);

// "contexto 42%" ou '' (sem dado).
export function label(c) {
  return c && Number.isFinite(c.pct) ? `contexto ${c.pct}%` : '';
}

// Tom do chip: ok · warm (passou do limite) · hot (≥ 90%).
export function tone(c, limite = AVISO_PADRAO) {
  if (!c || !Number.isFinite(c.pct)) return 'ok';
  if (c.pct >= 90) return 'hot';
  if (limite > 0 && c.pct >= limite) return 'warm';
  return 'ok';
}

// Chave da conversa para "uma vez por conversa": conta + sessão + nº de compactações (compactar rearma o aviso).
export function warnKey(account, sessionId, c) {
  if (!sessionId) return null;
  return `${account || ''}:${sessionId}:${(c && c.compactions) || 0}`;
}

// Mostrar o aviso agora? Só no fim de uma resposta (final, janela confirmada), acima do limite e uma vez por chave.
export function shouldWarn(c, limite, key, shown) {
  if (!c || !c.final || !Number.isFinite(c.pct) || !key) return false;
  if (!(limite > 0) || c.pct < limite) return false;
  return !(shown && shown.has(key));
}

// Tokens em texto curto: 84 mil, 1,2 mi.
export function fmtTok(n) {
  if (!Number.isFinite(n)) return '?';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',').replace(',0', '')} mi`;
  if (n >= 1000) return `${Math.round(n / 1000)} mil`;
  return String(n);
}
