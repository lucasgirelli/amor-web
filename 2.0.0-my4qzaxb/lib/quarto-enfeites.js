// Enfeites do resto do quarto (1.34.0): tapete, roupa de cama, quadros, luzes, cesto e a coleção do Lucas (miniaturas). Mesmo contrato de quarto-decor.js: (k, W, D, H, item) em metros, frente para +Z local, centro da
// base na origem. Onde há mais de um modelo, quem escolhe é o nome do item na nota ("Tapete de sisal", "Kombi azul").
import * as THREE from '../vendor/three/build/three.module.js';

// Material que a coluna "cor" da nota pinta em cada tipo (soma ao PRINCIPAL de quarto-cena.js).
export const PRINCIPAL_ENFEITES = {
  tapete: 'tapeteChao', colcha: 'matelasse', manta: 'trico', almofada: 'almofada', puxadores: 'metalPreto', triptico: 'preto', 'quadro-redondo': 'preto', arandela: 'metalPreto',
  pendente: 'papelLuz', abajur: 'cupula', cesto: 'palha', miniatura: 'miniatura',
};
// Presos na parede (ou na porta do armário encostado nela): somem junto com ela no corte.
export const ENFEITES_NA_PAREDE = ['triptico', 'quadro-redondo', 'arandela', 'puxadores'];
// Texturas quase brancas, que só dão o relevo: continuam no lugar quando a nota pede outra cor.
export const MANTEM_TEXTURA = new Set(['tapeteChao', 'matelasse', 'trico', 'almofada', 'papelLuz', 'cupula', 'palha']);

export const nomeDe = (it) => String((it && it.nome) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Texturas -----------------------------------------------------------------------------------------------------------

// Trama de linho. Ladrilho de 16 cm.
function drawTrama(canvas, rng) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), r = rng(71);
  g.fillStyle = '#f6f4f0'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 2) {
    g.fillStyle = `rgba(84,72,56,${0.03 + r() * 0.13})`; g.fillRect(i, 0, 1, S);
    g.fillStyle = `rgba(84,72,56,${0.03 + r() * 0.13})`; g.fillRect(0, i, S, 1);
  }
  for (let i = 0; i < 60; i++) { // fios mais grossos, como no linho de verdade
    const x = r() * S, y = r() * S, l = 10 + r() * 34;
    g.fillStyle = `rgba(110,94,72,${0.06 + r() * 0.1})`;
    if (r() < 0.5) g.fillRect(x, y, l, 2); else g.fillRect(x, y, 2, l);
  }
  return c;
}

// Colcha matelassê: um quadrado fofo de 12 cm com a costura em volta.
function drawMatelasse(canvas, rng) {
  const S = 256, c = drawTrama(canvas, rng), g = c.getContext('2d');
  const gr = g.createRadialGradient(S * 0.46, S * 0.42, S * 0.08, S / 2, S / 2, S * 0.74);
  gr.addColorStop(0, 'rgba(255,255,250,.34)'); gr.addColorStop(0.55, 'rgba(255,255,250,0)'); gr.addColorStop(1, 'rgba(60,56,44,.38)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(52,50,40,.5)'; g.fillRect(0, 0, S, 3); g.fillRect(0, 0, 3, S);
  g.fillStyle = 'rgba(250,248,238,.55)'; for (let i = 4; i < S; i += 12) { g.fillRect(i, 0, 7, 2); g.fillRect(0, i, 2, 7); }
  return c;
}
// Fronha creme com listras finas a cada 4 cm. Ladrilho de 16 cm.
function drawFronha(canvas, rng) {
  const c = drawTrama(canvas, rng), g = c.getContext('2d');
  for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(74,68,61,.8)'; g.fillRect(i * 64 + 30, 0, 3, 256); }
  return c;
}
// Almofada escura com duas listras da cor da cadeira (a frente inteira).
function drawListras(canvas, rng) {
  const c = drawTrama(canvas, rng), g = c.getContext('2d');
  g.fillStyle = 'rgba(36,33,31,.93)'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(214,160,52,.95)'; g.fillRect(166, 0, 15, 256); g.fillRect(192, 0, 6, 256);
  return c;
}

// Tricô grosso: colunas de "V". Ladrilho de 16 cm.
function drawTrico(canvas) {
  const S = 256, n = 8, p = S / n, c = canvas(S, S), g = c.getContext('2d');
  g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = -1; j <= n; j++) for (const s of [-1, 1]) {
    g.save();
    g.translate((i + 0.5) * p + s * p * 0.24, (j + 0.5) * p);
    g.rotate(s * -0.42);
    const gr = g.createLinearGradient(-p * 0.22, 0, p * 0.22, 0);
    gr.addColorStop(0, '#d8d2c7'); gr.addColorStop(0.45, '#fbf9f5'); gr.addColorStop(1, '#cbc4b8');
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(0, 0, p * 0.21, p * 0.62, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  return c;
}

// Palha trançada. Ladrilho de 8 cm.
function drawPalha(canvas, rng) {
  const S = 256, n = 8, p = S / n, c = canvas(S, S), g = c.getContext('2d'), r = rng(77);
  g.fillStyle = '#8c6b42'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const deitado = (i + j) % 2 === 0, l = 200 + Math.floor(r() * 40), x = i * p, y = j * p;
    const gr = deitado ? g.createLinearGradient(0, y, 0, y + p) : g.createLinearGradient(x, 0, x + p, 0);
    gr.addColorStop(0, `rgb(${l - 60},${l - 92},${l - 134})`); gr.addColorStop(0.5, `rgb(${l},${l - 28},${l - 74})`); gr.addColorStop(1, `rgb(${l - 66},${l - 98},${l - 140})`);
    g.fillStyle = gr;
    if (deitado) g.fillRect(x - 1, y + 2, p + 2, p - 4); else g.fillRect(x + 2, y - 1, p - 4, p + 2);
  }
  return c;
}

// Esteira de sisal em espinha: fio claro e grosso sobre a base escura. Ladrilho de 12 cm.
function drawSisal(canvas, rng) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), r = rng(53), n = 16, p = S / n;
  g.fillStyle = '#8d7657'; g.fillRect(0, 0, S, S);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = 214 + Math.floor(r() * 34), sobe = i % 8 < 4 ? 1 : -1;
    g.fillStyle = `rgb(${v},${v - 9},${v - 28})`;
    for (const volta of [-S, 0, S]) { // repete nas bordas: o ladrilho emenda sem marca
      g.save(); g.translate((i + 0.5) * p, (j + 0.5 + sobe * (i % 4) * 0.25) * p + volta); g.rotate(sobe * 0.55);
      g.beginPath(); g.roundRect(-p * 0.31, -p * 0.47, p * 0.62, p * 0.94, 3); g.fill(); g.restore();
    }
  }
  return c;
}
// Tapete claro com losangos finos riscados à mão (proporção 2 × 3).
function drawTapete(canvas, rng) {
  const w = 768, h = 1152, c = canvas(w, h), g = c.getContext('2d'), r = rng(83);
  g.fillStyle = '#efe7d8'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) { g.fillStyle = r() < 0.5 ? `rgba(120,98,70,${r() * 0.12})` : `rgba(255,252,244,${r() * 0.3})`; g.fillRect(0, y, w, 1.5); }
  const nx = 4, ny = 6, px = w / nx, py = h / ny;
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [cor, larg, dx, dy] of [['rgba(70,54,42,.35)', 10, 1.5, 2], ['#4a3a2f', 6, 0, 0]]) {
    const q = rng(91); // o mesmo tremido nas duas passadas
    g.strokeStyle = cor; g.lineWidth = larg;
    for (let j = 0; j <= ny; j++) for (const s of [-1, 1]) {
      g.beginPath();
      for (let i = 0; i <= nx * 2; i++) {
        const x = (i * px) / 2 + (q() - 0.5) * 7 + dx, y = j * py + s * (i % 2 ? py / 2 : 0) + (q() - 0.5) * 9 + dy;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
  }
  return c;
}

// Quadro redondo do nicho: lua cheia atrás de um galho de bordo (desenho próprio, no clima do TONBO).
const VERMELHO = '#c8372f';
function drawLua(canvas, rng) {
  const w = 640, c = canvas(w, w), g = c.getContext('2d'), r = rng(61);
  const ceu = g.createLinearGradient(0, 0, 0, w); ceu.addColorStop(0, '#1d3836'); ceu.addColorStop(1, '#35594c');
  g.fillStyle = ceu; g.fillRect(0, 0, w, w);
  g.fillStyle = '#f3dfae'; g.beginPath(); g.arc(346, 286, 172, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(196,156,98,.3)'; for (const [x, y, q] of [[290, 210, 30], [410, 330, 38], [320, 372, 20], [404, 200, 16], [262, 300, 14]]) { g.beginPath(); g.arc(x, y, q, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#1b1210'; g.lineCap = 'round';
  const galho = (larg, a, b, c2, d) => { g.lineWidth = larg; g.beginPath(); g.moveTo(...a); g.bezierCurveTo(...b, ...c2, ...d); g.stroke(); };
  galho(17, [-10, 560], [120, 500], [200, 470], [330, 380]); galho(9, [330, 380], [410, 330], [470, 318], [570, 268]);
  galho(8, [190, 482], [270, 500], [380, 492], [480, 440]); galho(6, [276, 420], [282, 350], [244, 310], [204, 262]); galho(5, [440, 326], [470, 280], [474, 240], [462, 196]);
  const folha = (x, y, t, cor) => { // folha de bordo: cinco pontas
    g.save(); g.translate(x, y); g.rotate(r() * 6.3); g.fillStyle = cor; g.beginPath();
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.62 - Math.PI / 2, l = t * (1 - Math.abs(i - 2) * 0.16); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a - 0.34) * l * 0.6, Math.sin(a - 0.34) * l * 0.6, Math.cos(a) * l, Math.sin(a) * l); g.quadraticCurveTo(Math.cos(a + 0.34) * l * 0.6, Math.sin(a + 0.34) * l * 0.6, 0, 0); }
    g.fill(); g.restore();
  };
  const cores = ['#c8372f', '#b5452b', '#d9772f', '#a32a26'];
  for (const [x, y] of [[570, 268], [530, 286], [486, 312], [446, 322], [404, 336], [480, 440], [440, 462], [396, 482], [344, 496], [296, 500], [204, 262], [226, 292], [252, 326], [274, 368], [462, 196], [474, 236], [468, 272], [140, 502], [92, 528], [330, 384], [380, 350]]) for (let k = 0; k < 2; k++) folha(x + (r() - 0.5) * 34, y + (r() - 0.5) * 30, 24 + r() * 16, cores[Math.floor(r() * 4)]);
  return c;
}

// Tríptico: uma serra na névoa que atravessa os três quadros (132 × 60 cm; 15 px por cm), nas cores do TONBO.
function drawSerra(canvas, rng) {
  const e = 15, w = 132 * e, h = 60 * e, c = canvas(w, h), g = c.getContext('2d'), r = rng(47), X = (u) => u * e, Y = (v) => h - v * e;
  const ceu = g.createLinearGradient(0, 0, 0, h);
  ceu.addColorStop(0, '#f1e7d1'); ceu.addColorStop(0.6, '#ecd9b8'); ceu.addColorStop(1, '#e3be94');
  g.fillStyle = ceu; g.fillRect(0, 0, w, h);
  g.fillStyle = VERMELHO; g.beginPath(); g.arc(X(60), Y(38), 10 * e, 0, Math.PI * 2); g.fill();
  // crista lisa pelos pontos; a cor some na névoa conforme desce
  const crista = (pts) => { g.beginPath(); g.moveTo(X(pts[0][0]), Y(pts[0][1])); for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(X(pts[i][0]), Y(pts[i][1]), X((pts[i][0] + pts[i + 1][0]) / 2), Y((pts[i][1] + pts[i + 1][1]) / 2)); const f = pts[pts.length - 1]; g.lineTo(X(f[0]), Y(f[1])); g.lineTo(X(f[0]), h + 4); g.lineTo(X(pts[0][0]), h + 4); g.closePath(); };
  const serra = (pts, cor, nevoa, alto, some) => { const gr = g.createLinearGradient(0, Y(alto), 0, Y(some)); gr.addColorStop(0, cor); gr.addColorStop(0.45, cor); gr.addColorStop(1, nevoa); g.fillStyle = gr; crista(pts); g.fill(); };
  const longe = [[-4, 19], [10, 26], [20, 30], [30, 24], [40, 21], [54, 27], [66, 32], [80, 26], [92, 23], [101, 34], [109, 47], [113, 49], [118, 43], [127, 29], [136, 26]];
  serra(longe, '#a9b097', '#e6d6b6', 46, 12);
  g.save(); crista(longe); g.clip(); // neve só no pico alto
  g.fillStyle = '#f5edde'; g.beginPath(); g.moveTo(X(98), Y(52)); g.lineTo(X(124), Y(52)); [[121, 39], [118.5, 41], [116.5, 37], [114, 40.5], [112, 36.5], [109.5, 40], [107.5, 37.5], [105, 40], [102, 38]].forEach(([u, v]) => g.lineTo(X(u), Y(v))); g.closePath(); g.fill();
  g.restore();
  const nuvem = (u, v, l, a) => { // faixa de névoa: três camadas compridas que somem nas pontas
    for (const [du, dv, k, h1] of [[0, 0, 1, 1.5], [-0.12, -1.1, 0.8, 1], [0.16, 1, 0.66, 0.9]]) {
      g.save(); g.translate(X(u + l * (0.5 + du)), Y(v + dv)); g.scale(l * k * e * 0.62, h1 * e);
      const n = g.createRadialGradient(0, 0, 0, 0, 0, 1); n.addColorStop(0, `rgba(249,242,229,${a})`); n.addColorStop(0.55, `rgba(249,242,229,${a * 0.72})`); n.addColorStop(1, 'rgba(249,242,229,0)');
      g.fillStyle = n; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
    }
  };
  nuvem(4, 20, 36, 0.8); nuvem(48, 22.5, 36, 0.85); nuvem(92, 26, 36, 0.9);
  serra([[-4, 13], [8, 18], [17, 20], [28, 15], [40, 13], [52, 18], [62, 22], [74, 17], [84, 15], [95, 20], [104, 23], [118, 18], [136, 15]], '#6e8a6c', '#cfcfae', 22, 4);
  nuvem(18, 12.5, 40, 0.75); nuvem(74, 13.5, 36, 0.75);
  serra([[-4, 7], [12, 11], [24, 13], [38, 9], [50, 7], [66, 11], [80, 13], [95, 10], [108, 8], [122, 12], [136, 13]], '#3f6a4c', '#34573f', 13, 0);
  const pinho = (u, v, a) => { g.fillStyle = r() < 0.5 ? '#2c4a37' : '#355842'; for (let k = 0; k < 3; k++) { const y = Y(v) - k * a * 0.27 * e, l = a * (0.3 - k * 0.075) * e; g.beginPath(); g.moveTo(X(u) - l, y); g.lineTo(X(u), y - a * 0.46 * e); g.lineTo(X(u) + l, y); g.closePath(); g.fill(); } };
  for (const [u0, u1, n, v] of [[4, 34, 13, 9.4], [62, 92, 14, 9.8], [116, 131, 7, 9.8]]) for (let i = 0; i < n; i++) pinho(u0 + ((u1 - u0) * (i + r() * 0.7)) / n, v - r() * 4.2, 3.2 + r() * 3.4);
  // dois grous voando
  for (const [u, v, s] of [[16, 45, 1], [26, 39.5, 0.78]]) {
    g.save(); g.translate(X(u), Y(v)); g.scale(s, s); g.rotate(-0.12); g.fillStyle = '#3a3530'; g.strokeStyle = '#3a3530'; g.lineCap = 'round';
    g.beginPath(); g.ellipse(0, 0, 3.4 * e, 0.62 * e, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.34 * e; g.beginPath(); g.moveTo(3 * e, -0.1 * e); g.quadraticCurveTo(5 * e, -0.6 * e, 7 * e, -0.5 * e); g.moveTo(-3 * e, 0); g.lineTo(-6.4 * e, 0.5 * e); g.stroke();
    g.beginPath(); g.moveTo(1.8 * e, -0.2 * e); g.quadraticCurveTo(0.6 * e, -3.4 * e, -2.6 * e, -5.4 * e); g.quadraticCurveTo(-2.6 * e, -2.2 * e, -1.6 * e, 0); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(1.6 * e, 0.1 * e); g.quadraticCurveTo(0.2 * e, 2.2 * e, -3.4 * e, 3 * e); g.quadraticCurveTo(-2.4 * e, 1.2 * e, -1.4 * e, 0.2 * e); g.closePath(); g.fill();
    g.restore();
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '96,72,44' : '255,250,238'},${r() * 0.1})`; g.fillRect(r() * w, r() * h, 6 + r() * 40, 1.2); } // fibra do papel
  return c;
}

// Corpo do robô-bola: branco com discos laranja (mapa do globo).
function drawRoboBola(canvas) {
  const w = 1024, h = 512, c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#f2eee6'; g.fillRect(0, 0, w, h);
  const disco = (u, v, R) => {
    for (const du of [-1, 0, 1]) {
      const x = (u + du) * w, y = v * h, ex = 1 / Math.cos((0.5 - v) * Math.PI);
      const arco = (rr, cor) => { g.fillStyle = cor; g.beginPath(); g.ellipse(x, y, rr * ex, rr, 0, 0, Math.PI * 2); g.fill(); };
      arco(R, '#d9702a'); arco(R * 0.78, '#f2eee6'); arco(R * 0.62, '#c9c6be'); arco(R * 0.5, '#f2eee6');
      g.fillStyle = '#d9702a'; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; g.beginPath(); g.ellipse(x + Math.cos(a) * R * 0.7 * ex, y + Math.sin(a) * R * 0.7, R * 0.16 * ex, R * 0.16, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#8f9296'; g.fillRect(x - R * 0.26 * ex, y - R * 0.12, R * 0.52 * ex, R * 0.24);
    }
  };
  disco(0.29, 0.5, 92); disco(0.03, 0.4, 84); disco(0.06, 0.8, 74); disco(0.56, 0.44, 88); disco(0.8, 0.55, 92); disco(0.42, 0.85, 66);
  return c;
}

// Cubo mágico embaralhado: seis faces num mapa de 3 × 2.
function drawCubo(canvas, rng) {
  const p = 64, c = canvas(p * 9, p * 6), g = c.getContext('2d'), r = rng(29), cores = ['#d8352a', '#2b9a4a', '#f2f0ea', '#f3c623', '#e8742c', '#2456a8'];
  g.fillStyle = '#141414'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { g.fillStyle = cores[Math.floor(r() * 6)]; g.beginPath(); g.roundRect(i * p + 5, j * p + 5, p - 10, p - 10, 9); g.fill(); }
  return c;
}

// Papel de arroz com os aros da luminária.
function drawPapel(canvas, rng) {
  const w = 256, h = 512, c = canvas(w, h), g = c.getContext('2d'), r = rng(37), n = 17;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(150,120,80,${0.03 + r() * 0.07})`; g.lineWidth = 0.6 + r(); const x = r() * w, y = r() * h, a = r() * 6.3, l = 8 + r() * 26; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (let i = 0; i <= n; i++) { const y = (i / n) * h; const gr = g.createLinearGradient(0, y - 9, 0, y + 9); gr.addColorStop(0, 'rgba(110,84,52,0)'); gr.addColorStop(0.5, 'rgba(110,84,52,.27)'); gr.addColorStop(1, 'rgba(110,84,52,0)'); g.fillStyle = gr; g.fillRect(0, y - 9, w, 18); }
  return c;
}

export function texturasEnfeites({ canvas, rng, tex, aniso }) {
  const rep = (c, m) => tex(c, { repeat: [1 / m, 1 / m], aniso });
  return { // receitas: cada textura só nasce quando algum móvel usa (quarto-moveis.js)
    linho: () => rep(drawTrama(canvas, rng), 0.16), trico: () => rep(drawTrico(canvas), 0.16), palha: () => rep(drawPalha(canvas, rng), 0.08),
    matelasse: () => rep(drawMatelasse(canvas, rng), 0.12), fronha: () => rep(drawFronha(canvas, rng), 0.16), sisal: () => rep(drawSisal(canvas, rng), 0.12),
    listras: () => tex(drawListras(canvas, rng), { aniso }), serra: () => tex(drawSerra(canvas, rng), { aniso }), tapete: () => tex(drawTapete(canvas, rng), { aniso }),
    lua: () => tex(drawLua(canvas, rng), { aniso }), roboBola: () => tex(drawRoboBola(canvas), { aniso }), cubo: () => tex(drawCubo(canvas, rng), { aniso }), papelArroz: () => tex(drawPapel(canvas, rng), { aniso }),
  };
}

export function materiaisEnfeites(T) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const aceso = (m, dia, noite) => { m.userData.aceso = [dia, noite]; return m; }; // brilho próprio de dia e de noite
  const dois = THREE.DoubleSide;
  return {
    linho: () => std({ map: T.linho, color: 0xf3ede2, roughness: 0.95, side: dois }),
    matelasse: () => std({ map: T.matelasse, color: 0x8c9079, roughness: 0.95, side: dois }),
    fronha: () => std({ map: T.fronha, color: 0xf3ead9, roughness: 0.95 }),
    listras: () => std({ map: T.listras, roughness: 0.95 }),
    serra: () => std({ map: T.serra, roughness: 0.85 }),
    latao: () => aceso(std({ color: 0xe8c58a, emissive: 0xffb86a, emissiveIntensity: 0, roughness: 0.5, side: THREE.BackSide }), 0, 0.9), // por dentro da cúpula
    trico: () => std({ map: T.trico, bumpMap: T.trico, bumpScale: 1.2, color: 0x94432c, roughness: 1, side: dois }),
    almofada: () => std({ map: T.linho, color: 0x3f5a48, roughness: 0.95 }),
    tapeteChao: () => std({ map: T.tapete, roughness: 1 }),
    tapeteBorda: () => std({ color: 0xd9ceba, roughness: 1 }),
    palha: () => std({ map: T.palha, bumpMap: T.palha, bumpScale: 1.5, roughness: 0.9, side: dois }),
    lua: () => std({ map: T.lua, roughness: 0.75 }),
    sisal: () => std({ map: T.sisal, bumpMap: T.sisal, bumpScale: 0.8, color: 0xe2d2b4, roughness: 1 }),
    tapeteEscuro: () => std({ color: 0x3a2a22, roughness: 0.95 }),
    asfalto: () => std({ color: 0x232427, roughness: 0.95 }),
    carroVermelho: () => std({ color: 0xb52a20, roughness: 0.3 }),
    carroPreto: () => std({ color: 0x24262b, roughness: 0.25, metalness: 0.2 }),
    papelLuz: () => aceso(std({ map: T.papelArroz, color: 0xf7efe0, emissive: 0xffc98a, emissiveMap: T.papelArroz, emissiveIntensity: 0, roughness: 0.95, side: dois }), 0.06, 1.15),
    cupula: () => aceso(std({ map: T.linho, color: 0xf0e4cf, emissive: 0xffb468, emissiveMap: T.linho, emissiveIntensity: 0, roughness: 0.95, side: dois }), 0.05, 1.25),
    lampada: () => aceso(std({ color: 0xfff0d8, emissive: 0xffb060, emissiveIntensity: 0 }), 0.2, 6),
    miniatura: () => std({ color: 0x1f4f80, roughness: 0.35 }),
    creme: () => std({ color: 0xf1e9d8, roughness: 0.4 }),
    amareloBonde: () => std({ color: 0xe9b41f, roughness: 0.4 }),
    vidroEscuro: () => std({ color: 0x15191e, roughness: 0.15, metalness: 0.2 }),
    borracha: () => std({ color: 0x17171a, roughness: 0.9 }),
    roboBola: () => std({ map: T.roboBola, roughness: 0.45 }),
    laranja: () => std({ color: 0xd9702a, roughness: 0.5 }),
    cubo: () => std({ map: T.cubo, roughness: 0.4 }),
    coruja: () => std({ color: 0x5b3a26, roughness: 0.6 }),
    corujaClara: () => std({ color: 0xd9bf98, roughness: 0.7 }),
    cortica: () => std({ color: 0xb98a58, roughness: 0.95 }),
    vidroGarrafa: () => new THREE.MeshPhysicalMaterial({ color: 0xcfe2db, roughness: 0.06, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 1.6 }),
  };
}

export function criarEnfeites({ box, rbox, cyl, mesh, add, rng }) {
  const TAU = Math.PI * 2;
  const semente = (it) => [...String((it && it.id) || 'x')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
  const bola = (r, mat, x = 0, y = 0, z = 0, o) => { const m = mesh(new THREE.SphereGeometry(r, 28, 20), mat, o); m.position.set(x, y, z); return m; };

  // Tecidos ----------------------------------------------------------------------------------------------------------

  // Pano estendido em cima de um retângulo e caindo pelas bordas abertas: (a, b) anda no pano, em metros; o que passa da
  // borda (x1 à direita, x0 à esquerda, z1 no pé) dobra e desce. No canto, cai em leque, como tecido de verdade.
  // Com pe = false não cai no pé (a dobra do lençol): a beirada de baixo só pousa no que está embaixo.
  function geoCaido({ x0, x1, z0, z1, esq, topo, queda, r, fofo = 0, passo = 0.12, onda = 0.012, fase = 0, pe = true }) {
    const desce = r * Math.PI / 2 + Math.max(0, queda - r), a0 = esq ? x0 - desce : x0, a1 = x1 + desce, b1 = pe ? z1 + desce : z1;
    const passoZ = pe ? 0.022 : 0.01, nx = Math.round((a1 - a0) / 0.022), nz = Math.round((b1 - z0) / passoZ);
    const geo = new THREE.PlaneGeometry(1, 1, nx, nz), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const a = a0 + (p.getX(i) + 0.5) * (a1 - a0), b = z0 + (0.5 - p.getY(i)) * (b1 - z0);
      const ox = a > x1 ? a - x1 : a < x0 ? a - x0 : 0, oz = Math.max(0, b - z1), o = Math.min(desce, Math.hypot(ox, oz));
      const bx = Math.min(x1, Math.max(x0, a)), bz = Math.min(z1, b);
      let x = bx, y = topo, z = bz;
      const pousa = pe ? 0 : 0.012 * Math.max(0, 1 - (z1 - b) / 0.02);
      // gomos da colcha (na mesma malha da costura desenhada) e rugas leves
      const gomo = fofo * (Math.abs(Math.sin((a - x0) * Math.PI / passo)) ** 0.5) * (Math.abs(Math.sin((b - z0) * Math.PI / passo)) ** 0.5);
      const ruga = 0.0016 * (2 + Math.sin(a * 31 + b * 11 + fase) + Math.sin(a * 13 - b * 27 + fase * 2));
      if (o > 0) {
        const cx = ox / (Math.hypot(ox, oz) || 1), cz = oz / (Math.hypot(ox, oz) || 1), t = Math.min(Math.PI / 2, o / r);
        const fora = Math.sin(t) * r, baixo = o <= r * Math.PI / 2 ? r - Math.cos(t) * r : r + (o - r * Math.PI / 2);
        const solto = Math.min(1, baixo / 0.25), dobra = onda * solto * (Math.sin((oz ? a : b) * TAU / 0.21 + fase) + 0.5 * Math.sin((oz ? a : b) * TAU / 0.13 + fase * 3));
        const f = fora + dobra + gomo * Math.sin(t) + onda * solto - pousa * Math.sin(t);
        x += cx * f; z += cz * f; y -= baixo; y += (gomo + ruga - pousa) * Math.cos(t);
      } else y += gomo + ruga - pousa;
      p.setXYZ(i, x, y, z);
      uv.setXY(i, a - x0, b - z0);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Almofada em pé no plano x-y: cheia no meio, fina na costura, com os quatro cantos puxados.
  function geoAlmofada(W, H, E, inteira = false, n = 20) {
    const geo = new THREE.BoxGeometry(1, 1, 1, n, n, 2), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, v = p.getY(i) * 2, s = p.getZ(i) * 2;
      const x = (W / 2) * u * (1 - 0.075 * (1 - v * v) * u * u), y = (H / 2) * v * (1 - 0.075 * (1 - u * u) * v * v);
      const cheio = (Math.max(0, 1 - Math.abs(u) ** 2.4) * Math.max(0, 1 - Math.abs(v) ** 2.4)) ** 0.5;
      p.setXYZ(i, x, y, s * (E / 2) * cheio + 0.0018 * Math.sin(u * 9 + v * 5) * cheio);
      uv.setXY(i, inteira ? x / W + 0.5 : x, inteira ? y / H + 0.5 : y);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Franja: fios curtos pendurados ou deitados numa borda. fn(i, t) → [x, y, z]; eixo: 'y' (pendurado) ou 'z' (deitado).
  function franja(n, comp, mat, eixo, fn, r) {
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0016, 0.0024, comp, 5), mat, n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      o.position.set(...fn(i, n > 1 ? i / (n - 1) : 0.5));
      o.rotation.set((eixo === 'z' ? Math.PI / 2 : 0) + (r() - 0.5) * 0.14, 0, (r() - 0.5) * 0.22);
      o.scale.set(1, 0.85 + r() * 0.3, 1);
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    }
    m.castShadow = eixo === 'y'; m.receiveShadow = true;
    return m;
  }

  // Coleção ----------------------------------------------------------------------------------------------------------

  // Silhueta de lado [x, y] com os cantos arredondados (raio por ponto), extrudada na largura do brinquedo.
  function perfil(pts, prof, mat, bisel = 0.0015) {
    const s = new THREE.Shape(), n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x, y, r = 0] = pts[i], [ax, ay] = pts[(i + n - 1) % n], [bx, by] = pts[(i + 1) % n];
      const la = Math.hypot(ax - x, ay - y), lb = Math.hypot(bx - x, by - y), ra = Math.min(r, la / 2), rb = Math.min(r, lb / 2);
      const p0 = [x + ((ax - x) / la) * ra, y + ((ay - y) / la) * ra], p1 = [x + ((bx - x) / lb) * rb, y + ((by - y) / lb) * rb];
      s[i ? 'lineTo' : 'moveTo'](...p0);
      if (r) s.quadraticCurveTo(x, y, ...p1);
    }
    s.closePath();
    const m = mesh(new THREE.ExtrudeGeometry(s, { depth: prof - 2 * bisel, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel, bevelSegments: 2, curveSegments: 8 }), mat);
    m.position.z = -(prof / 2 - bisel);
    return m;
  }
  const roda = (r, larg, mat, calota, x, z) => {
    const g = new THREE.Group(), a = cyl(r, r, larg, mat, 0, 0, 0, 20), b = cyl(r * 0.55, r * 0.55, larg * 1.08, calota, 0, 0, 0, 16);
    a.rotation.x = b.rotation.x = Math.PI / 2;
    g.position.set(x, r, z);
    return add(g, a, b);
  };

  const MINI = {
    // Kombi de frente para −X (como na foto), azul embaixo e creme em cima, com pranchas no teto.
    kombi({ M }, W, D, H, cor) {
      const g = new THREE.Group(), h = H * 0.93, d = D * 0.94, corpo = cor || M.miniatura, t = 0.001;
      const y = (f) => f * h, x = (f) => f * W;
      add(g,
        perfil([[x(-0.485), y(0.15), y(0.08)], [x(0.485), y(0.15), y(0.08)], [x(0.49), y(0.57)], [x(-0.49), y(0.57)]], d, corpo),
        perfil([[x(-0.485), y(0.56)], [x(0.485), y(0.56)], [x(0.455), y(0.95), y(0.16)], [x(-0.385), y(0.95), y(0.16)]], d * 0.96, M.creme),
        box(W * 0.975, y(0.022), d + 0.0016, M.creme, 0, y(0.565), 0));
      for (let i = 0; i < 5; i++) add(g, rbox(W * 0.125, y(0.19), d * 0.96 + 0.0022, 0.002, M.vidroEscuro, x(-0.255 + i * 0.158), y(0.735), 0));
      const inc = Math.atan2(x(0.1), y(0.39));
      for (const s of [-1, 1]) {
        const vid = rbox(0.0022, y(0.22), d * 0.4, 0.001, M.vidroEscuro, x(-0.4425), y(0.735), s * d * 0.215); vid.rotation.z = -inc; g.add(vid);
        const v = box(t, y(0.44), y(0.045), M.creme, x(-0.4925) - t, y(0.36), s * d * 0.2); v.rotation.x = s * 0.62; g.add(v);
        const farol = cyl(y(0.062), y(0.062), 0.004, M.creme, x(-0.4925), y(0.34), s * d * 0.33, 18); farol.rotation.z = Math.PI / 2; g.add(farol);
        add(g, rbox(W * 0.02, y(0.055), d * 1.02, 0.0015, M.creme, s * W * 0.497, y(0.17), 0));
        for (const e of [-1, 1]) g.add(roda(y(0.145), D * 0.13, M.borracha, M.creme, s * W * 0.295 - W * 0.01, e * (d / 2 - D * 0.05)));
      }
      const emb = mesh(new THREE.TorusGeometry(y(0.075), y(0.012), 8, 20), M.creme); emb.rotation.y = Math.PI / 2; emb.position.set(x(-0.4945), y(0.47), 0); g.add(emb);
      for (const s of [-0.24, 0.2]) add(g, box(0.0016, 0.0016, d * 0.9, M.cromo, x(s), y(0.985), 0));
      for (const [s, m] of [[-1, M.amareloBonde], [1, M.brancoFosco]]) { const pr = bola(1, m, x(0.0), y(1.01), s * d * 0.2); pr.scale.set(W * 0.31, H * 0.022, d * 0.15); g.add(pr); }
      return g;
    },
    // Bondinho amarelo e creme.
    bonde({ M }, W, D, H, cor) {
      const g = new THREE.Group(), y = (f) => f * H, d = D * 0.92, corpo = cor || M.amareloBonde;
      add(g, box(W * 0.62, y(0.09), d * 0.7, M.borracha, 0, y(0.1), 0),
        perfil([[-W * 0.48, y(0.13), y(0.04)], [W * 0.48, y(0.13), y(0.04)], [W * 0.49, y(0.47)], [-W * 0.49, y(0.47)]], d, corpo),
        perfil([[-W * 0.485, y(0.46)], [W * 0.485, y(0.46)], [W * 0.47, y(0.84), y(0.05)], [-W * 0.47, y(0.84), y(0.05)]], d * 0.98, M.creme),
        rbox(W, y(0.045), D, 0.002, M.creme, 0, y(0.85), 0), rbox(W * 0.72, y(0.075), D * 0.55, 0.002, M.creme, 0, y(0.905), 0));
      for (let i = 0; i < 8; i++) add(g, rbox(W * 0.082, y(0.25), d * 0.98 + 0.002, 0.0015, M.vidroEscuro, (i - 3.5) * W * 0.112, y(0.655), 0));
      for (const s of [-1, 1]) {
        for (const e of [-0.28, 0, 0.28]) add(g, box(0.002, y(0.24), d * 0.24, M.vidroEscuro, s * W * 0.4785, y(0.655), e * d));
        const f = cyl(y(0.05), y(0.05), 0.004, M.creme, s * W * 0.487, y(0.33), 0, 16); f.rotation.z = Math.PI / 2; g.add(f);
        for (const e of [-1, 1]) g.add(roda(y(0.085), D * 0.1, M.borracha, M.cromo, s * W * 0.2, e * d * 0.34));
      }
      const vara = cyl(0.0008, 0.0008, W * 0.34, M.metalPreto, W * 0.06, y(0.965), 0, 6); vara.rotation.z = Math.PI / 2 - 0.12;
      return add(g, vara);
    },
    // Robô-bola branco e laranja (o maior da coleção).
    robo({ M }, W, D, H) {
      const g = new THREE.Group(), R = Math.min(W / 2, H * 0.36), yc = R, topo = R * 2;
      const corpo = bola(R, M.roboBola, 0, yc, 0);
      const cab = mesh(new THREE.SphereGeometry(R * 0.6, 32, 16, 0, TAU, 0, Math.PI / 2), M.creme); cab.position.y = topo + R * 0.02;
      add(g, corpo, cyl(R * 0.6, R * 0.5, R * 0.14, M.creme, 0, topo - R * 0.05, 0, 32), cab);
      const anel = (yy, rr, m) => { const a = mesh(new THREE.TorusGeometry(rr, R * 0.022, 8, 40), m); a.rotation.x = Math.PI / 2; a.position.y = yy; return a; };
      add(g, anel(topo + R * 0.05, R * 0.6, M.laranja), anel(topo + R * 0.44, R * 0.44, M.laranja), anel(topo + R * 0.36, R * 0.5, M.cinzaEscuro));
      const olho = bola(R * 0.13, M.vidroEscuro, R * 0.1, topo + R * 0.3, R * 0.5), olhinho = bola(R * 0.055, M.vidroEscuro, R * 0.32, topo + R * 0.2, R * 0.49);
      add(g, olho, olhinho, cyl(0.0008, 0.0008, R * 0.42, M.cromo, -R * 0.12, topo + R * 0.78, 0, 6), cyl(0.0008, 0.0008, R * 0.26, M.cinzaEscuro, R * 0.06, topo + R * 0.72, -R * 0.05, 6));
      g.children.slice(1).forEach((c) => { c.position.x += R * 0.05; });
      return g;
    },
    cubo({ M }, W, D, H) {
      const l = Math.min(W, D, H) * 0.98, geo = new THREE.BoxGeometry(l, l, l), uv = geo.attributes.uv;
      for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, ((f % 3) + uv.getX(i)) / 3, (Math.floor(f / 3) + uv.getY(i)) / 2);
      const m = mesh(geo, M.cubo); m.position.y = l / 2; m.rotation.y = 0.5;
      return add(new THREE.Group(), m);
    },
    coruja({ M }, W, D, H) {
      const g = new THREE.Group(), esc = (m, sx, sy, sz) => { m.scale.set(sx, sy, sz); return m; };
      add(g, esc(bola(1, M.coruja, 0, H * 0.47, 0), W * 0.48, H * 0.47, D * 0.46), esc(bola(1, M.corujaClara, 0, H * 0.4, D * 0.14), W * 0.34, H * 0.32, D * 0.36));
      for (const s of [-1, 1]) {
        const asa = esc(bola(1, M.coruja, s * W * 0.42, H * 0.42, 0), W * 0.12, H * 0.3, D * 0.32); asa.rotation.z = s * 0.16;
        const orelha = mesh(new THREE.ConeGeometry(W * 0.1, H * 0.16, 12), M.coruja); orelha.position.set(s * W * 0.26, H * 0.92, 0); orelha.rotation.z = -s * 0.35;
        add(g, asa, orelha, esc(bola(1, M.creme, s * W * 0.17, H * 0.7, D * 0.34), W * 0.17, W * 0.17, D * 0.1), esc(bola(1, M.vidroEscuro, s * W * 0.16, H * 0.7, D * 0.42), W * 0.075, W * 0.075, D * 0.05));
      }
      const bico = mesh(new THREE.ConeGeometry(W * 0.06, H * 0.1, 10), M.laranja); bico.position.set(0, H * 0.6, D * 0.45); bico.rotation.x = Math.PI * 0.9;
      return add(g, bico);
    },
    carro({ M }, W, D, H, cor, nome) {
      const g = new THREE.Group(), y = (f) => f * H, corpo = cor || (/vermelh/.test(nome) ? M.carroVermelho : /pret/.test(nome) ? M.carroPreto : M.miniatura), d = D * 0.92;
      add(g, perfil([[-W * 0.48, y(0.2), y(0.08)], [W * 0.48, y(0.2), y(0.08)], [W * 0.48, y(0.56), y(0.12)], [-W * 0.48, y(0.5), y(0.14)]], d, corpo),
        perfil([[-W * 0.24, y(0.52)], [W * 0.36, y(0.52)], [W * 0.2, y(0.98), y(0.14)], [-W * 0.08, y(0.98), y(0.14)]], d * 0.86, M.vidroEscuro),
        perfil([[-W * 0.1, y(0.92), y(0.04)], [W * 0.22, y(0.92), y(0.04)], [W * 0.18, y(1.0), y(0.04)], [-W * 0.06, y(1.0), y(0.04)]], d * 0.84, corpo));
      for (const s of [-1, 1]) for (const e of [-1, 1]) g.add(roda(y(0.22), D * 0.16, M.borracha, M.cromo, s * W * 0.29, e * (d / 2 - D * 0.05)));
      return g;
    },
    // Base preta com a faixa tracejada: junta o bondinho e os carrinhos numa cena só.
    rua({ M }, W, D, H) {
      const g = add(new THREE.Group(), rbox(W, H, D, 0.002, M.asfalto, 0, H / 2, 0)), n = Math.max(3, Math.round(W / 0.05));
      for (let i = 0; i < n; i++) g.add(box(W / n * 0.5, 0.0006, 0.004, M.creme, (i + 0.5) * W / n - W / 2, H + 0.0003, D * 0.16, { cast: false }));
      return g;
    },
    caixa({ M }, W, D, H) {
      return add(new THREE.Group(), rbox(W, H * 0.74, D, 0.002, M.brancoFosco, 0, H * 0.37, 0), rbox(W + 0.002, H * 0.27, D + 0.002, 0.002, M.brancoFosco, 0, H * 0.865, 0));
    },
    // Barquinho dentro da garrafa deitada, num apoio de madeira.
    garrafa({ M }, W, D, H) {
      const g = new THREE.Group(), R = Math.min(D, H * 0.86) / 2, yc = H * 0.14 + R;
      const pts = [[0, 0], [R * 0.9, 0], [R, R * 0.15], [R, W * 0.56], [R * 0.86, W * 0.64], [R * 0.34, W * 0.74], [R * 0.3, W * 0.9], [R * 0.38, W * 0.92], [R * 0.38, W * 0.94]].map(([a, b]) => new THREE.Vector2(a, b));
      const vid = mesh(new THREE.LatheGeometry(pts, 32), M.vidroGarrafa, { cast: false, receive: false }); vid.rotation.z = -Math.PI / 2; vid.position.set(-W / 2, yc, 0); vid.renderOrder = 2;
      const rolha = cyl(R * 0.29, R * 0.25, W * 0.08, M.cortica, W * 0.46, yc, 0, 14); rolha.rotation.z = Math.PI / 2;
      add(g, vid, rolha, box(W * 0.5, H * 0.04, D * 0.7, M.nogueira, -W * 0.16, H * 0.02, 0));
      for (const x of [-W * 0.34, W * 0.02]) add(g, box(W * 0.03, H * 0.16, D * 0.62, M.nogueira, x, H * 0.09, 0));
      add(g, perfil([[-W * 0.3, yc - R * 0.42], [W * 0.0, yc - R * 0.42], [W * 0.05, yc - R * 0.14], [-W * 0.35, yc - R * 0.14]], R * 0.4, M.nogueira));
      for (const [x, a] of [[-W * 0.22, 0.62], [-W * 0.08, 0.52]]) {
        const vela = mesh(new THREE.PlaneGeometry(W * 0.11, R * a * 1.35, 4, 1), M.linho); const p = vela.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, R * 0.12 * Math.cos(p.getX(i) / (W * 0.055) * Math.PI / 2));
        vela.geometry.computeVertexNormals(); vela.position.set(x, yc + R * 0.24, 0);
        add(g, vela, cyl(0.0007, 0.0007, R * 0.95, M.coruja, x, yc + R * 0.3, -0.001, 6));
      }
      return g;
    },
  };
  function miniaturaDe(it) {
    const n = nomeDe(it);
    if (/kombi/.test(n)) return 'kombi';
    if (/bond|trem|eletrico/.test(n)) return 'bonde';
    if (/bb-?8|robo/.test(n)) return 'robo';
    if (/cubo/.test(n)) return 'cubo';
    if (/coruja/.test(n)) return 'coruja';
    if (/garrafa|navio|barco/.test(n)) return 'garrafa';
    if (/\brua\b|estrada/.test(n)) return 'rua';
    if (/caixa/.test(n)) return 'caixa';
    return 'carro';
  }

  return {
    // Tapete. "Sisal" ou "esteira" no nome: trama com borda escura, baixinho; os outros: claro, com losangos e franja.
    tapete({ M }, W, D, H, it) {
      const g = new THREE.Group(), h = Math.max(0.006, H), r = rng(semente(it) + 3), deitado = W > D;
      if (/sisal|esteira|tatame/.test(nomeDe(it))) {
        const b = 0.06, t = 0.0012;
        add(g, box(W, h, D, M.sisal, 0, h / 2, 0, { cast: false }));
        for (const s of [-1, 1]) add(g, box(W + t, h + t, b, M.tapeteEscuro, 0, h / 2, s * (D - b + t) / 2, { cast: false }), box(b, h + t, D - 2 * b, M.tapeteEscuro, s * (W - b + t) / 2, h / 2, 0, { cast: false }));
        return g;
      }
      const topo = mesh(new THREE.PlaneGeometry(deitado ? D : W, deitado ? W : D), M.tapeteChao, { cast: false });
      topo.rotation.set(-Math.PI / 2, 0, deitado ? Math.PI / 2 : 0); topo.position.y = h + 0.0006;
      add(g, rbox(W, h, D, 0.003, M.tapeteBorda, 0, h / 2, 0, { cast: false }), topo);
      const lado = deitado ? W : D, larg = deitado ? D : W, n = Math.round(larg / 0.014);
      for (const s of [-1, 1]) {
        const f = franja(n, 0.045, M.tapeteBorda, 'z', (i, t) => [(t - 0.5) * (larg - 0.012), h * 0.45, s * (lado / 2 + 0.02)], r), eixo = new THREE.Group();
        eixo.rotation.y = deitado ? Math.PI / 2 : 0; eixo.add(f); g.add(eixo);
      }
      return g;
    },
    // Colcha matelassê em cima da cama: cai do lado aberto e no pé, com o lençol dobrado por cima na ponta do travesseiro.
    colcha({ M }, W, D, H, it) {
      const g = new THREE.Group(), r = 0.045, esq = !!it && it.x > 12, x0 = -W / 2 + (esq ? r + 0.02 : 0), x1 = W / 2 - r - 0.02, z1 = D / 2 - r - 0.02, fase = semente(it) % 6;
      const topo = H - 0.012, base = { x0, x1, z1, esq, topo, queda: H - 0.014, r, fase };
      add(g, mesh(geoCaido({ ...base, z0: -D / 2 + 0.02, fofo: 0.007 }), M.matelasse));
      return add(g, mesh(geoCaido({ ...base, z0: -D / 2, z1: -D / 2 + 0.16, pe: false, topo: topo + 0.012, queda: Math.min(H - 0.03, 0.22), r: r + 0.012, onda: 0.006 }), M.linho));
    },
    // Manta de tricô atravessada na cama: vem de trás (a parede), dobra na beirada e cai pela frente, com franja.
    manta({ M }, W, D, H, it) {
      const g = new THREE.Group(), r = 0.05, rd = rng(semente(it) + 11), n = Math.round(W / 0.02), a = D - r, b = r * Math.PI / 2, L = a + b + (H - r), m = Math.round(L / 0.02);
      const geo = new THREE.PlaneGeometry(1, 1, n, m), p = geo.attributes.position, uv = geo.attributes.uv;
      const em = (s, x) => {
        const cai = Math.max(0, s - a) / (L - a), o = 0.009 * cai * (Math.sin(x * TAU / 0.17 + 1) + 0.6 * Math.sin(x * TAU / 0.11)) + 0.0032 * Math.sin(x * 17 + s * 13) + 0.0024 * Math.sin(s * 31 - x * 7) + 0.006;
        if (s <= a) return [-D / 2 + s, H + o - 0.004, s];
        if (s <= a + b) { const t = (s - a) / r; return [D / 2 - r + Math.sin(t) * (r + o), H - r + Math.cos(t) * (r + o), s]; }
        return [D / 2 + o, H - r - (s - a - b), s];
      };
      // laterais: fecham um pouco na queda e ondulam devagar
      const lado = (u, s) => u * (W / 2) * (1 - 0.05 * Math.max(0, s - a) / (L - a)) + 0.011 * Math.sin(s * 5.5 + 0.6) * (0.55 + 0.45 * u);
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) * 2, s = (0.5 - p.getY(i)) * L, x = lado(u, s), [z, y] = em(s, x), pousa = 0.007 * Math.abs(u) ** 10; // a beirada encosta na colcha
        p.setXYZ(i, x, s <= a ? y - pousa : y, s > a ? z - pousa : z); uv.setXY(i, x, s);
      }
      geo.computeVertexNormals();
      g.rotation.y = 0.035;
      return add(new THREE.Group(), add(g, mesh(geo, M.trico), franja(Math.round(W / 0.016), 0.055, M.trico, 'y', (i, t) => { const x = lado((t - 0.5) * 1.94, L), [z] = em(L, x); return [x, -0.022, z]; }, rd)));
    },
    // Almofada encostada na parede de trás, um pouco inclinada. "Travesseiro" no nome: deitado; "listras": a preta e amarela.
    almofada({ M }, W, D, H, it) {
      const g = new THREE.Group(), nome = nomeDe(it);
      if (/travesseiro/.test(nome)) {
        const t = mesh(geoAlmofada(W, D, H), M.fronha); t.rotation.x = -Math.PI / 2; t.position.y = H * 0.45;
        return add(g, t);
      }
      const listras = /listra/.test(nome), E = Math.min(D * 0.62, W * 0.36), inc = Math.asin(Math.min(0.5, Math.max(0, D - E) / H)), m = mesh(geoAlmofada(W, H / Math.cos(inc), E, listras), listras ? M.listras : M.almofada);
      m.rotation.order = 'ZXY';
      m.rotation.set(-inc, 0, ((semente(it) % 7) - 3) * 0.012);
      m.position.set(0, H / 2, 0);
      return add(g, m);
    },
    // Três quadros iguais, lado a lado, com um desenho só que atravessa os três (o que cairia nos vãos some).
    triptico({ M, figura }, W, D, H, it) {
      const fig = figura(it, W, H) || M.serra, g = new THREE.Group(), vao = W * 0.0455, w = (W - 2 * vao) / 3, f = Math.min(0.014, w * 0.05), d = Math.max(0.014, D);
      for (let i = 0; i < 3; i++) {
        const x = -W / 2 + w / 2 + i * (w + vao), pw = w - 2 * f, ph = H - 2 * f;
        add(g, box(w, H, d * 0.6, M.preto, x, H / 2, -d * 0.2));
        for (const s of [-1, 1]) add(g, box(f, H, d, M.preto, x + s * (w - f) / 2, H / 2, 0), box(w, f, d, M.preto, x, H / 2 + s * (H - f) / 2, 0));
        const geo = new THREE.PlaneGeometry(pw, ph), uv = geo.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + (uv.getX(k) - 0.5) * pw) / W + 0.5, 0.5 + ((uv.getY(k) - 0.5) * ph) / H);
        const p = mesh(geo, fig, { cast: false }); p.position.set(x, H / 2, d * 0.1 + 0.001); g.add(p);
      }
      return g;
    },
    // Par de puxadores compridos, por cima dos cromados do armário branco.
    puxadores({ M }, W, D, H) {
      const g = new THREE.Group(), l = Math.min(0.016, W * 0.2);
      for (const s of [-1, 1]) {
        const x = s * (W - l) / 2;
        add(g, rbox(l, H, l, 0.003, M.metalPreto, x, H / 2, D / 2 - l / 2));
        for (const y of [0.08, H - 0.08]) add(g, box(l * 0.7, l, D - l, M.metalPreto, x, y, -l / 2));
      }
      return g;
    },
    // Quadro redondo: aro preto e a figura da nota no fundo (sem ela, a lua).
    'quadro-redondo'({ M, figura }, W, D, H, it) {
      const g = new THREE.Group(), R = Math.min(W, H) / 2, d = Math.max(0.014, D), f = 0.016;
      const aro = mesh(new THREE.LatheGeometry([[R - f, 0], [R, 0], [R, d], [R - f, d], [R - f, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 72), M.preto);
      const p = mesh(new THREE.CircleGeometry(R - f * 0.5, 72), figura(it, 2 * R - f, 2 * R - f) || M.lua, { cast: false }), costas = cyl(R - 0.002, R - 0.002, d * 0.5, M.preto, 0, H / 2, -d * 0.24, 48);
      aro.rotation.x = costas.rotation.x = Math.PI / 2; aro.position.set(0, H / 2, -d / 2); p.position.set(0, H / 2, d * 0.1);
      return add(g, aro, costas, p);
    },
    // Arandela em arco: placa na parede, haste que sobe, dobra e desce até a cúpula. Ilumina para baixo.
    arandela({ M }, W, D, H) {
      const g = new THREE.Group(), z0 = -D / 2, R = W / 2, r = Math.min((D - 0.03 - R) / 2, H * 0.27), zh = z0 + 0.03, y1 = H - r, v = (y, z) => new THREE.Vector3(0, y, z);
      const cam = new THREE.CurvePath();
      cam.add(new THREE.LineCurve3(v(H * 0.36, zh), v(y1, zh)));
      cam.add(new THREE.CubicBezierCurve3(v(y1, zh), v(y1 + r * 1.32, zh), v(y1 + r * 1.32, zh + 2 * r), v(y1, zh + 2 * r)));
      cam.add(new THREE.LineCurve3(v(y1, zh + 2 * r), v(R * 0.96, zh + 2 * r)));
      add(g, rbox(0.05, H * 0.44, 0.018, 0.004, M.metalPreto, 0, H * 0.38, z0 + 0.009), mesh(new THREE.TubeGeometry(cam, 60, 0.0055, 10), M.metalPreto));
      const meia = (rr, mat) => { const m = mesh(new THREE.SphereGeometry(rr, 36, 14, 0, TAU, 0, Math.PI / 2), mat, { cast: mat !== M.latao }); m.position.set(0, 0, zh + 2 * r); return m; };
      const luz = new THREE.Object3D(); luz.position.set(0, R * 0.12, zh + 2 * r); luz.userData.ponto = { cor: 0xffb66e, forca: 1.5, alcance: 2.2, cone: 1.12 };
      return add(g, meia(R, M.metalPreto), meia(R * 0.96, M.latao), bola(R * 0.26, M.lampada, 0, R * 0.26, zh + 2 * r, { cast: false, receive: false }), luz);
    },
    // Pendente de papel: globo com aros, fio e canopla no teto (a altura do item inclui o fio).
    pendente({ M }, W, D, H) {
      const g = new THREE.Group(), R = Math.min(W, D) / 2, alto = Math.min(R * 1.86, H);
      const globo = mesh(new THREE.SphereGeometry(R, 48, 34, 0, TAU, 0.24, Math.PI - 0.48), M.papelLuz, { cast: false }); globo.scale.y = alto / (2 * R * Math.cos(0.24)); globo.position.y = alto / 2;
      const boca = mesh(new THREE.TorusGeometry(R * Math.sin(0.24), 0.003, 8, 32), M.metalPreto); boca.rotation.x = Math.PI / 2; boca.position.y = alto;
      const luz = bola(R * 0.16, M.lampada, 0, alto * 0.52, 0, { cast: false, receive: false });
      luz.userData.lustre = true; // a luz do teto sai daqui
      add(g, globo, boca, luz);
      if (H - alto > 0.02) add(g, cyl(0.0022, 0.0022, H - alto * 0.62, M.metalPreto, 0, alto * 0.62 + (H - alto * 0.62) / 2, 0, 8), cyl(0.05, 0.05, 0.022, M.brancoFosco, 0, H - 0.011, 0, 28));
      return g;
    },
    // Luminária de mesa. "andon" ou "japonesa": caixa de papel com moldura de madeira; as outras: base e cúpula de linho.
    abajur({ M }, W, D, H, it) {
      const g = new THREE.Group(), ponto = new THREE.Object3D();
      ponto.userData.ponto = { cor: 0xffb06c, forca: 0.5, alcance: 2.4 };
      if (/andon|japon|papel|lantern/.test(nomeDe(it))) {
        const e = Math.min(W, D) * 0.075, y0 = H * 0.07, h = H * 0.9, w = W - e, d = D - e;
        add(g, box(W, H * 0.05, D, M.nogueira, 0, H * 0.025, 0));
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(e, H, e, M.nogueira, sx * w / 2, H / 2, sz * d / 2));
        for (const s of [-1, 1]) for (const yy of [y0, y0 + h * 0.36, H - e / 2]) add(g, box(W, e * 0.7, e * 0.7, M.nogueira, 0, yy, s * d / 2), box(e * 0.7, e * 0.7, D, M.nogueira, s * w / 2, yy, 0));
        for (const s of [-1, 1]) {
          add(g, box(w - e, h, 0.0015, M.cupula, 0, y0 + h / 2, s * (d / 2 - e * 0.1), { cast: false }), box(0.0015, h, d - e, M.cupula, s * (w / 2 - e * 0.1), y0 + h / 2, 0, { cast: false }));
          add(g, box(e * 0.45, h, e * 0.45, M.nogueira, 0, y0 + h / 2, s * d / 2), box(e * 0.45, h, e * 0.45, M.nogueira, s * w / 2, y0 + h / 2, 0));
        }
        ponto.position.y = H * 0.55;
      } else {
        const R = Math.min(W, D) / 2, hc = H * 0.46, pts = [[0.001, 0], [R * 0.5, 0], [R * 0.56, H * 0.05], [R * 0.6, H * 0.2], [R * 0.42, H * 0.36], [R * 0.12, H * 0.45], [R * 0.1, H * 0.52]].map(([a, b]) => new THREE.Vector2(a, b));
        const cup = mesh(new THREE.CylinderGeometry(R * 0.68, R, hc, 40, 1, true), M.cupula, { cast: false }); cup.position.y = H - hc / 2;
        add(g, mesh(new THREE.LatheGeometry(pts, 36), M.ceramica), cyl(0.004, 0.004, hc * 0.7, M.cromo, 0, H * 0.62, 0, 8), cup, bola(R * 0.2, M.lampada, 0, H * 0.72, 0, { cast: false, receive: false }));
        ponto.position.y = H * 0.74;
      }
      return add(g, ponto);
    },
    // Cesto de palha com duas alças; "manta" no nome põe uma manta enrolada dentro.
    cesto({ M }, W, D, H, it) {
      const g = new THREE.Group(), R = Math.min(W, D) / 2, pts = [[0.001, 0.004], [R * 0.82, 0.004], [R * 0.95, H * 0.3], [R * 0.99, H * 0.62], [R * 0.93, H], [R * 0.89, H], [R * 0.94, H * 0.62], [R * 0.9, H * 0.3], [R * 0.78, 0.02], [0.001, 0.02]].map(([a, b]) => new THREE.Vector2(a, b));
      const geo = new THREE.LatheGeometry(pts, 48), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * TAU * R, uv.getY(i) * (2 * H + R * 2));
      add(g, mesh(geo, M.palha));
      for (const s of [-1, 1]) { const a = mesh(new THREE.TorusGeometry(R * 0.24, R * 0.035, 8, 24, Math.PI), M.palha); a.position.set(s * R * 0.92, H * 0.96, 0); a.rotation.y = Math.PI / 2; g.add(a); }
      if (/manta|cobert/.test(nomeDe(it))) [[-0.32, 0.1, 0.3], [0.28, -0.14, -0.2]].forEach(([x, z, inc], i) => { const c = cyl(R * 0.36, R * 0.36, H * 0.95, i ? M.linho : M.trico, x * R, H * 0.72, z * R, 24); c.rotation.z = inc * 0.4; g.add(c); });
      return g;
    },
    miniatura(k, W, D, H, it) {
      return MINI[miniaturaDe(it)](k, W, D, H, it && it.cor ? k.M.miniatura : null, nomeDe(it));
    },
  };
}
