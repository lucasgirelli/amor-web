// Pesca de praia em Vila Velha para a aba Hoje (1.40.0): maré, vento, ondas e lua, e o melhor horário de hoje e de amanhã.
// Dados: Open-Meteo (grátis, sem chave). calcular() é pura: `node.exe scripts/teste-pesca.mjs`.
//
// MARÉ: o modelo da Open-Meteo sai adiantado e com outro zero. Comparado em 2026-12-24 com 12 marés publicadas como dados da
// Marinha para o Porto de Vitória (24 a 26/12, lua cheia), o atraso médio foi de 47 min (32 a 55) e a altura, +0,83 m.
// Com a correção, o horário fica a menos de 15 min da tábua. Não serve para navegação.
// NOTA: é um critério de pescador, não uma medida. Pesos em pontos(): maré 4, luz 3, vento 2, ondas 1.
import { moonPhase } from './lua.js';

export const LOCAL = Object.freeze({ nome: 'Vila Velha', lat: -20.35, lon: -40.29, marLon: -40.27 });
const ATRASO_MIN = 47;
const ALTURA_M = 0.83;
const MAX_AGE = 60 * 60 * 1000;
const CACHE_KEY = 'amor-pesca';
const JANELA = 180;          // minutos do melhor horário
const DE = 4 * 60;           // só entre 04:00 e 22:00
const ATE = 22 * 60;
const DIA = 1440;

const pad = (n) => String(n).padStart(2, '0');
export const hora = (min) => { const m = ((Math.round(min) % DIA) + DIA) % DIA; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
const minutos = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

// Interpola numa lista de pontos [x, y] em ordem de x; fora dela, repete a ponta.
function curva(pontos, x) {
  if (x <= pontos[0][0]) return pontos[0][1];
  for (let i = 1; i < pontos.length; i++) {
    const [x0, y0] = pontos[i - 1];
    const [x1, y1] = pontos[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pontos[pontos.length - 1][1];
}

// Marés cheias e secas: vértice da parábola pelos três pontos em volta de cada pico (os dados vêm de hora em hora).
export function extremos(serie) {
  const out = [];
  for (let i = 1; i < serie.length - 1; i++) {
    const [a, b, c] = [serie[i - 1][1], serie[i][1], serie[i + 1][1]];
    if (b === a || (b - a) * (c - b) > 0) continue;
    const d = (a - c) / (2 * (a - 2 * b + c));
    out.push({ min: serie[i][0] + d * 60, altura: b - ((a - c) * d) / 4, tipo: b > a ? 'cheia' : 'seca' });
  }
  return out;
}

const MARE = [[-360, 0.5], [-240, 1.5], [-120, 4], [60, 4], [180, 2], [360, 0.5]]; // minutos até/depois da cheia mais próxima
const VENTO = [[15, 2], [25, 1], [35, 0]];
const ONDAS = [[0.2, 0.5], [0.4, 1], [1.5, 1], [2, 0.3], [2.5, 0]];

const maisPerto = (lista, m) => lista.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));

function pontos(m, d) {
  const cheia = maisPerto(d.cheias, m);
  const sol = Math.min(Math.abs(m - d.nasce), Math.abs(m - d.poe));
  const noite = m < d.nasce || m > d.poe;
  const vento = d.vento(m);
  const forca = Math.max(vento, d.rajada(m) * 0.55); // rajada forte atrapalha mesmo com vento médio baixo
  const onda = d.onda(m);
  const raio = d.raio(m);
  let nota = curva(MARE, m - cheia) + curva([[60, 3], [180, noite ? 1.8 : 1]], sol) + curva(VENTO, forca) + curva(ONDAS, onda);
  if (d.chuva(m) >= 2) nota -= 1;
  if (forca > 38 || onda >= 2.5) nota = Math.min(nota, 3);
  if (raio) nota = 0;
  return { nota, vento, forca, onda, raio };
}

function rotulo(nota, raio, onda) {
  if (raio) return { texto: 'Raios na previsão', tom: 'ruim' };
  if (onda >= 2.5) return { texto: 'Mar muito alto', tom: 'ruim' };
  if (nota >= 7.5) return { texto: 'Bom', tom: 'bom' };
  return nota >= 5 ? { texto: 'Razoável', tom: 'medio' } : { texto: 'Fraco', tom: 'ruim' };
}

const RUMOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
const rumo = (g) => RUMOS[Math.round(g / 45) % 8];

// Melhor janela a partir de `desde` (minutos do dia), de 30 em 30 min; null se não cabe mais.
function melhorJanela(d, desde) {
  let melhor = null;
  for (let ini = Math.max(DE, Math.ceil(desde / 30) * 30); ini + JANELA <= ATE; ini += 30) {
    const ps = [];
    for (let m = ini; m <= ini + JANELA; m += 30) ps.push(pontos(m, d));
    const media = (k) => ps.reduce((s, p) => s + p[k], 0) / ps.length;
    const raio = ps.some((p) => p.raio);
    const nota = raio ? 0 : media('nota');
    if (!melhor || nota > melhor.nota + 1e-9) melhor = { ini, fim: ini + JANELA, nota, raio, vento: media('vento'), forca: media('forca'), onda: Math.max(...ps.map((p) => p.onda)) };
  }
  return melhor;
}

function motivos(j, d) {
  const meio = (j.ini + j.fim) / 2;
  const cheia = maisPerto(d.cheias, meio);
  const seca = maisPerto(d.secas, meio);
  const out = [];
  if (cheia >= j.ini && cheia <= j.fim) out.push(`maré cheia às ${hora(cheia)}`);
  else if (seca >= j.ini && seca <= j.fim) out.push(`maré seca às ${hora(seca)}`);
  else out.push(cheia > meio ? 'maré enchendo' : 'maré vazando');
  if (d.nasce >= j.ini && d.nasce <= j.fim) out.push('pega o amanhecer');
  else if (d.poe >= j.ini && d.poe <= j.fim) out.push('pega o pôr do sol');
  else if (j.ini > d.poe) out.push('à noite');
  out.push(j.forca <= 16 ? 'vento fraco' : j.forca <= 27 ? 'vento moderado' : j.vento <= 27 ? 'rajadas fortes' : 'vento forte');
  if (j.onda >= 2) out.push('mar alto');
  return out;
}

// mar e tempo = respostas da Open-Meteo; agora = { dia: 'AAAA-MM-DD', min }. Devolve [hoje, amanhã].
export function calcular(mar, tempo, agora) {
  const dias = tempo.daily.time;
  const iHoje = dias.indexOf(agora.dia);
  if (iHoje < 0) throw new Error('Previsão de outro dia.');
  return [iHoje, iHoje + 1].filter((i) => dias[i]).map((i) => {
    const dia = dias[i];
    const base = Date.parse(`${dia}T00:00Z`);
    const rel = (iso) => (Date.parse(`${iso}Z`) - base) / 60000; // minutos desde 00:00 deste dia (os dias vizinhos também contam)
    const serie = (j, campo) => j.hourly.time.map((t, k) => [rel(t), j.hourly[campo][k]]).filter(([, v]) => Number.isFinite(v));
    const mare = serie(mar, 'sea_level_height_msl').map(([m, v]) => [m + ATRASO_MIN, v + ALTURA_M]);
    const s = { onda: serie(mar, 'wave_height'), vento: serie(tempo, 'wind_speed_10m'), rajada: serie(tempo, 'wind_gusts_10m'), chuva: serie(tempo, 'precipitation') };
    if (mare.length < 24 || Object.values(s).some((x) => !x.length)) throw new Error('A previsão do mar veio incompleta.');
    const ext = extremos(mare);
    const codigos = serie(tempo, 'weather_code');
    const d = {
      nasce: minutos(tempo.daily.sunrise[i]), poe: minutos(tempo.daily.sunset[i]),
      cheias: ext.filter((e) => e.tipo === 'cheia').map((e) => e.min), secas: ext.filter((e) => e.tipo === 'seca').map((e) => e.min),
      onda: (m) => curva(s.onda, m), vento: (m) => curva(s.vento, m), rajada: (m) => curva(s.rajada, m), chuva: (m) => curva(s.chuva, m),
      raio: (m) => codigos.some(([t, c]) => c >= 95 && Math.abs(t - m) <= 60),
    };
    if (!d.cheias.length || !d.secas.length) throw new Error('A previsão da maré veio incompleta.');
    const janela = melhorJanela(d, dia === agora.dia ? agora.min : 0);
    // O vento e as ondas mostrados são os do melhor horário; sem horário, os da hora atual.
    const ref = janela ? (janela.ini + janela.fim) / 2 : Math.min(agora.min, DIA - 1);
    const direcao = tempo.hourly.wind_direction_10m[tempo.hourly.time.indexOf(`${dia}T${pad(Math.floor(ref / 60))}:00`)];
    const agua = serie(mar, 'sea_surface_temperature');
    return {
      dia,
      hoje: dia === agora.dia,
      janela: janela && { ini: janela.ini, fim: janela.fim, nota: janela.nota, ...rotulo(janela.nota, janela.raio, janela.onda), motivos: motivos(janela, d) },
      mares: ext.filter((e) => e.min >= 0 && e.min < DIA).map((e) => ({ min: Math.round(e.min), altura: e.altura, tipo: e.tipo })),
      curva: Array.from({ length: 49 }, (_, k) => [k * 30, curva(mare, k * 30)]),
      vento: Math.round(d.vento(ref)), rajada: Math.round(d.rajada(ref)), rumo: Number.isFinite(direcao) ? rumo(direcao) : '',
      onda: d.onda(ref), agua: agua.length ? Math.round(curva(agua, ref)) : null,
      lua: moonPhase(new Date(`${dia}T12:00`)).name,
    };
  });
}

// Busca e cache (como lib/clima.js): guarda as respostas, e a conta é refeita a cada desenho (a janela de hoje anda com a hora).
let memo;
let inflight = null;

function entrada() {
  if (memo === undefined) { try { memo = JSON.parse(localStorage.getItem(CACHE_KEY)) || null; } catch { memo = null; } }
  return memo;
}

export const velho = () => { const e = entrada(); return !e || Date.now() - e.at > MAX_AGE; };

// { at, dias } com o que está guardado, ou null (nada guardado, ou guardado de outro dia).
export function guardado(agora) {
  const e = entrada();
  if (!e) return null;
  try { return { at: e.at, dias: calcular(e.mar, e.tempo, agora) }; } catch { return null; }
}

async function pedir(url, q) {
  const res = await fetch(`${url}?${new URLSearchParams({ timezone: 'America/Sao_Paulo', past_days: '1', forecast_days: '3', ...q })}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Open-Meteo respondeu ${res.status}`);
  return res.json();
}

export function buscar() {
  if (inflight) return inflight;
  inflight = Promise.all([
    pedir('https://marine-api.open-meteo.com/v1/marine', { latitude: LOCAL.lat, longitude: LOCAL.marLon, hourly: 'sea_level_height_msl,wave_height,sea_surface_temperature' }),
    pedir('https://api.open-meteo.com/v1/forecast', { latitude: LOCAL.lat, longitude: LOCAL.lon, hourly: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,weather_code', daily: 'sunrise,sunset' }),
  ]).then(([mar, tempo]) => {
    memo = { at: Date.now(), mar, tempo };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(memo)); } catch { /* sem localStorage */ }
  }).finally(() => { inflight = null; });
  return inflight;
}
