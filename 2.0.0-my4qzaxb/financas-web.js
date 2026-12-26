// AMOR web 1.4.0 · api.finance da aba Financeiro no navegador (no PC ela vem do main, src/main/financas.js).
// A Yahoo (cotações e busca de código) e o Tesouro Transparente não respondem a sites (CORS): as cotações vêm
// da nota Financeiro/Cotacoes.md, que o AMOR do PC grava junto com o patrimônio do dia, e a história do mercado
// (2.0.0: proventos, CDI e Ibovespa), da Historico.md. CDI e IPCA vêm direto
// do Ipeadata (ele libera sites), com a nota como reserva. Categorizar com o Claude fica só no PC.
import * as F from './lib/financas.js';

const IDX_KEY = 'amor-web-indices';
const SERIES = { cdi: 'BM12_TJCDI12', ipca: 'PRECOS12_IPCAG12' };

export function createFinance(vault, onVaultChange) {
  let snap = null; // { at, quotes, fx, idx, tes }
  let loading = null;
  const load = (fresh = false) => {
    if (loading && !fresh) return loading;
    loading = vault.read(F.FILES.cotacoes).then((r) => { snap = F.parseCotacoes(r.text); return snap; }).catch(() => { snap = null; return null; });
    return loading;
  };

  async function quotes(symbols) {
    const s = await load();
    const out = {}; const errors = {};
    for (const sym of symbols || []) {
      if (s && s.quotes && s.quotes[sym]) out[sym] = s.quotes[sym];
      else errors[sym] = s ? 'sem cotação guardada pelo PC' : 'o PC ainda não guardou cotações';
    }
    return { quotes: out, fx: s ? s.fx : null, errors, at: s ? s.at : 0, open: false };
  }

  async function indices({ force = false } = {}) {
    try {
      const cached = JSON.parse(localStorage.getItem(IDX_KEY) || 'null');
      if (!force && cached && Date.now() - cached.at < 12 * 3600e3) return cached;
    } catch { /* sem cache */ }
    try {
      const out = { at: Date.now() };
      for (const [k, code] of Object.entries(SERIES)) {
        const r = await fetch(`https://www.ipeadata.gov.br/api/odata4/ValoresSerie(SERCODIGO='${code}')`, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(`o Ipeadata respondeu ${r.status}`);
        const serie = {};
        for (const v of (await r.json()).value || []) if (v.VALDATA && v.VALVALOR != null) serie[v.VALDATA.slice(0, 7)] = v.VALVALOR;
        out[k] = serie;
      }
      try { localStorage.setItem(IDX_KEY, JSON.stringify(out)); } catch { /* cheio */ }
      return out;
    } catch {
      const s = await load();
      return (s && s.idx) || { at: 0, cdi: {}, ipca: {} };
    }
  }

  async function tesouro() {
    const s = await load();
    return (s && s.tes) || { atuais: [], anteriores: [], at: 0, error: 'o PC ainda não guardou os preços do Tesouro' };
  }

  // null = o PC ainda não gravou: a aba mostra o resumo sem a análise.
  const history = () => vault.read(F.FILES.historico).then((r) => F.parseHistorico(r.text)).catch(() => null);

  // Extrato ou fatura (OFX, CSV, TXT): o seletor do próprio celular. UTF-8 ou, se não for, Windows-1252 (OFX do Itaú).
  function pickFile() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.ofx,.csv,.txt,.tsv,text/plain,text/csv';
      input.addEventListener('change', async () => {
        const f = input.files && input.files[0];
        if (!f) { resolve(null); return; }
        if (f.size > 5 * 1024 * 1024) { resolve(null); return; }
        const buf = await f.arrayBuffer();
        let text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
        resolve({ name: f.name, text });
      }, { once: true });
      input.click();
    });
  }

  return Object.freeze({
    doCofre: true, // a aba não grava a nota de cotações daqui (quem grava é o PC)
    quotes, indices, tesouro, history, pickFile,
    search: async () => [], // a busca da Yahoo não responde a sites: digite o código
    categorize: async () => { throw new Error('No celular a categoria fica no chute ou à mão; o Claude categoriza pelo AMOR do PC.'); },
    onUpdated: (cb) => onVaultChange(async (paths) => {
      if (!paths.includes(F.FILES.cotacoes)) return;
      const s = await load(true);
      if (s) cb({ type: 'quotes', quotes: s.quotes, fx: s.fx, open: false });
    }),
  });
}
