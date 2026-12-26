// Móveis do quarto em 3D: as texturas desenhadas em <canvas>, as peças básicas (caixa, cilindro…), o desenho de cada tipo e os
// materiais. Decoração em quarto-decor.js e quarto-enfeites.js; móvel que é uma nota no cofre, em quarto-modelo.js.
// Quem põe na cena, junta as malhas e cuida da luz e da câmera é quarto-cena.js.
import { TIPOS, emCima, encostado } from './quarto.js';
import { DECOR_NA_PAREDE, PRINCIPAL_DECOR, criarDecor, materiaisDecor, texturasDecor } from './quarto-decor.js';
import { ENFEITES_NA_PAREDE, MANTEM_TEXTURA, PRINCIPAL_ENFEITES, criarEnfeites, materiaisEnfeites, texturasEnfeites } from './quarto-enfeites.js';
import { criarModelo } from './quarto-modelo.js';
import * as THREE from '../vendor/three/build/three.module.js';
import { Reflector } from '../vendor/three/examples/jsm/objects/Reflector.js';
import { RoundedBoxGeometry } from '../vendor/three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const CM = 0.01;
const ROT = { sul: 0, norte: Math.PI, leste: Math.PI / 2, oeste: -Math.PI / 2 };
export const OPOSTA = { sul: 'norte', norte: 'sul', leste: 'oeste', oeste: 'leste' };
// Itens presos numa parede somem junto com ela no corte (a parede de trás é a oposta à frente do item).
export const NA_PAREDE = new Set(['painel-estofado', 'painel-madeira', 'led', 'led-baixo', 'painel', 'quadro', 'ar-condicionado', 'sanca', 'cortineiro', 'cortina', ...DECOR_NA_PAREDE, ...ENFEITES_NA_PAREDE]);
// Do que está no alto e encostado na parede, ou em cima de uma prateleira (inclusive as do nicho), também: sem isso, os
// enfeites ficariam no ar no corte.
export const naParede = (it, m) => NA_PAREDE.has(it.tipo) || (it.y >= 100 && !NO_TETO.has(it.tipo) && (encostado(it, m.quarto).includes(OPOSTA[it.frente]) || m.moveis.some((p) => emCima(it, p))));
export const NO_TETO = new Set(['plafon']);
// Material principal de cada tipo: é ele que a coluna "cor" da nota pinta (madeira pintada perde o veio).
const PRINCIPAL = {
  cama: 'colcha', 'painel-estofado': 'couro', 'painel-madeira': 'laca', led: 'led', 'led-baixo': 'led', mesa: 'madeira', pc: 'preto', monitor: 'preto',
  teclado: 'tapete', garrafa: 'garrafa', notebook: 'aluminio', 'cadeira-gamer': 'cadeira', 'armario-espelho': 'madeira',
  'armario-branco': 'laca', nicho: 'madeira', cabeceira: 'madeira', painel: 'tintaClara', quadro: 'preto', 'ar-condicionado': 'brancoFosco',
  plafon: 'brancoFosco', cortina: 'tecido', sanca: 'teto', cortineiro: 'teto', bloco: 'madeira', 'correr-madeira': 'portaMadeira', 'correr-vidro': 'aluminioEscuro',
  ...PRINCIPAL_DECOR,
  ...PRINCIPAL_ENFEITES,
};
const COR_LED = '#ff9f4d';

// Gerador determinístico: as texturas saem iguais a cada abertura.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Texturas -----------------------------------------------------------------------------------------------------------

// Piso de madeira escura (tábuas de 10 cm no sentido norte-sul). Ladrilho de 1 m que emenda sem costura.
export function drawPiso(base) {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), r = rng(7);
  const cols = 10, pw = S / cols;
  // sem cor pedida: a madeira escura de hoje; com cor: sete tons em volta dela (cada tábua um pouco diferente)
  const cores = base
    ? [0, -0.05, 0.035, -0.02, 0.055, -0.035, 0.015].map((d) => `#${new THREE.Color(base).offsetHSL(0, 0, d).getHexString()}`)
    : ['#5a2517', '#4d1f13', '#65301d', '#5d2818', '#6b3320', '#532215', '#60291a'];
  for (let i = 0; i < cols; i++) {
    let y = r() * S;
    const end = y + S;
    while (y < end - 1) {
      let len = (0.55 + r() * 0.65) * S;
      if (end - (y + len) < 0.25 * S) len = end - y; // a última tábua fecha o ladrilho
      const cor = cores[Math.floor(r() * cores.length)];
      const seg = (yy) => {
        g.fillStyle = cor;
        g.fillRect(i * pw, yy, pw, len);
        for (let k = 0; k < 16; k++) { // veios
          g.strokeStyle = r() < 0.5 ? `rgba(28,9,4,${0.10 + r() * 0.16})` : `rgba(140,70,40,${0.05 + r() * 0.08})`;
          g.lineWidth = 0.6 + r() * 1.6;
          const x0 = i * pw + 3 + r() * (pw - 6), ph = r() * 9, amp = 1 + r() * 3;
          g.beginPath();
          for (let t = 0; t <= len; t += 24) { const xx = x0 + Math.sin((t + ph * 40) / (70 + k * 6)) * amp; if (t === 0) g.moveTo(xx, yy + t); else g.lineTo(xx, yy + t); }
          g.stroke();
        }
        const gr = g.createLinearGradient(i * pw, 0, (i + 1) * pw, 0); // tábua levemente abaulada
        gr.addColorStop(0, 'rgba(0,0,0,.10)'); gr.addColorStop(0.5, 'rgba(255,230,210,.04)'); gr.addColorStop(1, 'rgba(0,0,0,.12)');
        g.fillStyle = gr; g.fillRect(i * pw, yy, pw, len);
        g.fillStyle = 'rgba(18,7,3,.9)'; g.fillRect(i * pw, yy, pw, 2); // junta da ponta
      };
      seg(y); if (y + len > S) seg(y - S);
      y += len;
    }
    g.fillStyle = 'rgba(18,7,3,.85)'; g.fillRect(i * pw, 0, 2, S); // junta lateral
  }
  return c;
}

// Folha de madeira (freijó) dos armários, da mesa e do nicho. Ladrilho de 50 × 100 cm, veio vertical.
function drawMadeira() {
  const w = 512, h = 1024, c = canvas(w, h), g = c.getContext('2d'), r = rng(21);
  g.fillStyle = '#9c6a43'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 150; k++) {
    const x0 = r() * w, amp = 2 + r() * 10, per = h / (1 + Math.floor(r() * 3)), ph = r() * Math.PI * 2;
    const dark = r() < 0.6;
    g.strokeStyle = dark ? `rgba(90,52,28,${0.10 + r() * 0.22})` : `rgba(196,144,98,${0.08 + r() * 0.16})`;
    g.lineWidth = 0.8 + r() * 3.2;
    for (const dx of [0, -w, w]) {
      g.beginPath();
      for (let y = 0; y <= h; y += 16) { const x = x0 + dx + Math.sin((y / per) * Math.PI * 2 + ph) * amp; if (y === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
  }
  return c;
}

// Colcha branca com hexágonos azuis (como a da foto). Ladrilho de 32 cm que emenda sem costura.
function drawColcha() {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rng(33);
  g.fillStyle = '#eef0f3'; g.fillRect(0, 0, S, S);
  const n = 4, m = 4; // 4 colunas × 4 pares de linhas
  const dx = S / n, dy = S / (m * 2), rad = dx / Math.sqrt(3);
  const azuis = ['#2f5f9e', '#3d74b8', '#5b8fc9', '#2a4f80', '#6aa0b8', '#7fb2c9'];
  for (let j = -1; j <= m * 2; j++) {
    for (let i = -1; i <= n; i++) {
      const cx = i * dx + (j % 2 ? dx / 2 : 0), cy = j * dy;
      const draw = (ox, oy) => {
        g.beginPath();
        for (let a = 0; a < 6; a++) { const ang = Math.PI / 6 + (a * Math.PI) / 3; const x = cx + ox + Math.cos(ang) * rad * 0.97, y = cy + oy + Math.sin(ang) * rad * 0.97; if (a) g.lineTo(x, y); else g.moveTo(x, y); }
        g.closePath();
        g.strokeStyle = '#3c5f8f'; g.lineWidth = 3; g.stroke();
        const tipo = Math.abs((i * 7 + j * 3) % 4);
        g.fillStyle = azuis[Math.abs(i * 5 + j * 11) % azuis.length];
        if (tipo === 0) { g.beginPath(); g.arc(cx + ox, cy + oy, rad * 0.42, 0, Math.PI * 2); g.fill(); }
        else if (tipo === 1) { for (let a = 0; a < 6; a++) { const ang = (a * Math.PI) / 3; g.beginPath(); g.ellipse(cx + ox + Math.cos(ang) * rad * 0.35, cy + oy + Math.sin(ang) * rad * 0.35, rad * 0.16, rad * 0.08, ang, 0, Math.PI * 2); g.fill(); } }
        else if (tipo === 2) { g.globalAlpha = 0.55; g.beginPath(); g.arc(cx + ox, cy + oy, rad * 0.6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
        else { g.fillRect(cx + ox - rad * 0.25, cy + oy - rad * 0.25, rad * 0.5, rad * 0.5); }
      };
      draw(0, 0);
    }
  }
  void r;
  return c;
}

// Tela dos monitores: fundo escuro com linhas de "código" coloridas.
function drawTela(seed) {
  const w = 512, h = 300, c = canvas(w, h), g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#121b2e'; g.fillRect(0, 0, 70, h);
  const cores = ['#7aa2f7', '#9ece6a', '#e0af68', '#bb9af7', '#c0caf5', '#7dcfff', '#f7768e'];
  for (let y = 14; y < h - 8; y += 11) {
    let x = 82 + Math.floor(r() * 4) * 14;
    const parts = 1 + Math.floor(r() * 5);
    for (let p = 0; p < parts && x < w - 20; p++) {
      const len = 14 + r() * 90;
      g.fillStyle = cores[Math.floor(r() * cores.length)];
      g.globalAlpha = 0.85; g.fillRect(x, y, len, 4); g.globalAlpha = 1;
      x += len + 8;
    }
    g.fillStyle = '#334155'; g.fillRect(10, y, 40 * r() + 10, 3);
  }
  return c;
}

// Quadro da parede (desenho livre, só cores).
function drawQuadro() {
  const w = 256, h = 200, c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#f2d14b'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#7fb6d9'; g.fillRect(0, 0, w, 70);
  g.fillStyle = '#8a5a3c'; g.fillRect(20, 110, 216, 60);
  g.fillStyle = '#e86f4c'; g.beginPath(); g.arc(70, 100, 26, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4f8f5b'; g.beginPath(); g.arc(150, 96, 30, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#f7f2e8'; g.beginPath(); g.arc(205, 104, 20, 0, Math.PI * 2); g.fill();
  return c;
}

// Céu atrás da porta 2.
function drawCeu(dia) {
  const w = 512, h = 512, c = canvas(w, h), g = c.getContext('2d'), r = rng(dia ? 5 : 6);
  const gr = g.createLinearGradient(0, 0, 0, h);
  if (dia) { gr.addColorStop(0, '#8fbfe8'); gr.addColorStop(0.55, '#cfe4f4'); gr.addColorStop(1, '#eef3f2'); }
  else { gr.addColorStop(0, '#050913'); gr.addColorStop(0.6, '#111a2c'); gr.addColorStop(1, '#1b2436'); }
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // prédios ao longe
  let x = 0;
  while (x < w) {
    const bw = 30 + r() * 70, bh = 90 + r() * 210;
    g.fillStyle = dia ? `rgba(150,165,180,${0.55 + r() * 0.3})` : `rgba(8,12,22,${0.8 + r() * 0.2})`;
    g.fillRect(x, h - bh, bw, bh);
    if (!dia) for (let k = 0; k < 14; k++) { if (r() < 0.45) { g.fillStyle = `rgba(255,${190 + Math.floor(r() * 50)},120,${0.5 + r() * 0.5})`; g.fillRect(x + 4 + r() * (bw - 10), h - bh + 8 + r() * (bh - 16), 4, 5); } }
    x += bw + 4 + r() * 10;
  }
  return c;
}

export function tex(c, { srgb = true, repeat = null, aniso = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.onUpdate = () => { c.width = c.height = 0; }; // já está na placa de vídeo: devolve a memória do canvas
  return t;
}

// Geometria ----------------------------------------------------------------------------------------------------------

// UV das caixas em metros (cada face × o tamanho dela): a madeira e a colcha ficam na mesma escala em qualquer peça.
function worldUV(geo, w, h, d) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // px, nx, py, ny, pz, nz
  const per = uv.count / 6;
  for (let k = 0; k < 6; k++) for (let i = k * per; i < (k + 1) * per; i++) uv.setXY(i, uv.getX(i) * dims[k][0], uv.getY(i) * dims[k][1]);
  uv.needsUpdate = true;
  return geo;
}

export function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}
export function box(w, h, d, mat, x = 0, y = 0, z = 0, o) {
  const m = mesh(worldUV(new THREE.BoxGeometry(w, h, d), w, h, d), mat, o);
  m.position.set(x, y, z);
  return m;
}
function rbox(w, h, d, r, mat, x = 0, y = 0, z = 0, o) {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const geo = rr > 0.001 ? new RoundedBoxGeometry(w, h, d, rr > 0.02 ? 3 : rr > 0.008 ? 2 : 1, rr) : new THREE.BoxGeometry(w, h, d); // canto pequeno não precisa de curva fina
  const m = mesh(worldUV(geo, w, h, d), mat, o);
  m.position.set(x, y, z);
  return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 24) {
  const m = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  return m;
}
export const add = (g, ...ms) => { for (const m of ms) g.add(m); return g; };

// Espelho: o quarto desenhado outra vez pela câmera refletida. Dois cuidados para não custar outro tanto (1.35.0): só o pedaço da tela
// em que o espelho aparece é desenhado, e a imagem já sai nas cores da tela (o mesmo caminho dos óculos de realidade virtual), então os
// shaders do desenho principal servem para ela também, em vez de compilar todos duas vezes.
const VIDRO_DO_ESPELHO = {
  name: 'EspelhoDoArmario', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, vertexShader: Reflector.ReflectorShader.vertexShader,
  fragmentShader: 'uniform vec3 color;\nuniform sampler2D tDiffuse;\nvarying vec4 vUv;\nvoid main() {\n\tgl_FragColor = vec4( texture2DProj( tDiffuse, vUv ).rgb * color, 1.0 );\n}',
};
function espelho(w, h) {
  const e = new Reflector(new THREE.PlaneGeometry(w, h), { clipBias: 0.003, textureWidth: 64, textureHeight: 64, color: 0xfbfdfe, shader: VIDRO_DO_ESPELHO, multisample: 4 });
  const alvo = e.getRenderTarget(), desenha = e.onBeforeRender, tela = new THREE.Vector2(), p = new THREE.Vector4(), m = new THREE.Matrix4();
  Object.assign(alvo.texture, { type: THREE.UnsignedByteType, internalFormat: 'RGBA8', colorSpace: THREE.SRGBColorSpace });
  alvo.isXRRenderTarget = true;
  e.onBeforeRender = function (renderer, cena, camera) {
    renderer.getDrawingBufferSize(tela);
    const lw = Math.max(2, Math.round(tela.x * 0.75)), lh = Math.max(2, Math.round(tela.y * 0.75));
    if (alvo.width !== lw || alvo.height !== lh) alvo.setSize(lw, lh);
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld);
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.set((sx * w) / 2, (sy * h) / 2, 0, 1).applyMatrix4(m);
      if (p.w <= 0.01) { x0 = y0 = -1; x1 = y1 = 1; break; } // um canto atrás da câmera: a tela toda
      x0 = Math.min(x0, -p.x / p.w); x1 = Math.max(x1, -p.x / p.w); y0 = Math.min(y0, p.y / p.w); y1 = Math.max(y1, p.y / p.w); // refletida, a imagem sai invertida na horizontal
    }
    const px = (v, t, f) => Math.min(t, Math.max(0, f(((v + 1) / 2) * t)));
    const a = px(x0, lw, Math.floor), b = px(y0, lh, Math.floor), c = px(x1, lw, Math.ceil), d = px(y1, lh, Math.ceil);
    if (c - a < 1 || d - b < 1) return;
    alvo.scissor.set(a, b, c - a, d - b);
    alvo.scissorTest = true;
    desenha.call(this, renderer, cena, camera);
  };
  return e;
}

// Construtores dos móveis: (ctx, W largura da frente, D fundo, H altura) em metros, frente para +Z local,
// centro da base na origem. ---------------------------------------------------------------------------------------------
const BUILD = {
  cama(k, W, D, H, it) {
    const { M } = k, g = new THREE.Group();
    add(g, box(W - 0.08, 0.05, D - 0.08, M.preto, 0, 0.025, 0));
    if (it.cor) { // roupa de cama nova: base escura, colchão com o lençol na cor pedida e travesseiro listrado
      add(g, rbox(W - 0.01, 0.25, D - 0.01, 0.012, M.baseCama, 0, 0.165, 0), rbox(W, H - 0.29, D, 0.05, M.colcha, 0, 0.29 + (H - 0.29) / 2, 0));
      const t = BUILD.almofada(k, Math.min(0.7, W - 0.12), 0.45, 0.14, { id: 'travesseiro', nome: 'Travesseiro' });
      t.position.set(0, H - 0.012, -D / 2 + 0.245);
      return add(g, t);
    }
    add(g, rbox(W, H - 0.04, D, 0.035, M.colcha, 0, 0.04 + (H - 0.04) / 2, 0));
    const tr = rbox(Math.min(0.62, W - 0.14), 0.12, 0.38, 0.055, M.travesseiro, 0, H + 0.045, -D / 2 + 0.25);
    tr.rotation.x = -0.1;
    return add(g, tr);
  },
  'painel-estofado'(k, W, D, H) {
    const g = new THREE.Group(), n = Math.max(1, Math.round(H / 0.26)), sh = H / n;
    for (let i = 0; i < n; i++) add(g, rbox(W - 0.004, sh - 0.007, D, Math.min(0.018, D * 0.45), k.M.couro, 0, i * sh + sh / 2, 0));
    return g;
  },
  // Chapas lisas laqueadas com friso entre elas. As linhas contam do chão (29 cm), então peças vizinhas emendam.
  'painel-madeira'(k, W, D, H, it) {
    const g = new THREE.Group(), faixa = 0.29, y0 = (it.y || 0) * CM;
    add(g, box(W - 0.004, H - 0.004, D * 0.6, k.M.friso, 0, H / 2, -D * 0.2));
    for (let y = 0; y < H - 0.002;) {
      const topo = Math.min(H, (Math.floor((y0 + y + 1e-6) / faixa) + 1) * faixa - y0), h = topo - y;
      if (h > 0.01) add(g, box(W, h - 0.007, D, k.M.laca, 0, y + h / 2, 0));
      y = topo;
    }
    return g;
  },
  led(k, W, D) {
    const g = new THREE.Group();
    const fita = box(W, 0.012, Math.max(0.01, D), k.M.led, 0, 0.006, 0, { cast: false, receive: false });
    fita.userData.led = { comprimento: W, cor: k.corLed || COR_LED };
    return add(g, fita);
  },
  // Fita virada para baixo (1.33.0): embaixo de uma prateleira ou do tampo da mesa. Perfil de alumínio com a fita por baixo.
  'led-baixo'(k, W, D, H) {
    const h = Math.max(0.008, H), g = add(new THREE.Group(), box(W, h * 0.5, D, k.M.aluminio, 0, h * 0.75, 0, { cast: false }));
    const fita = box(W - 0.01, h * 0.5, Math.max(0.006, D * 0.7), k.M.led, 0, h * 0.25, 0, { cast: false, receive: false });
    fita.userData.led = { comprimento: W, cor: k.corLed || COR_LED, baixo: true };
    return add(g, fita);
  },
  mesa(k, W, D, H) {
    const { M } = k, g = new THREE.Group(), t = 0.03, l = 0.04;
    add(g, rbox(W, t, D, 0.004, M.madeira, 0, H - t / 2, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, box(l, H - t, l, M.metalPreto, sx * (W / 2 - 0.04), (H - t) / 2, sz * (D / 2 - 0.04)));
    for (const sx of [-1, 1]) add(g, box(0.03, 0.05, D - 0.1, M.metalPreto, sx * (W / 2 - 0.04), H - t - 0.025, 0));
    add(g, box(W - 0.1, 0.05, 0.03, M.metalPreto, 0, H - t - 0.025, -D / 2 + 0.04));
    return add(g, box(W - 0.1, 0.03, 0.03, M.metalPreto, 0, 0.14, -D / 2 + 0.04));
  },
  pc(k, W, D, H) {
    const { M } = k, g = new THREE.Group();
    add(g, rbox(W, H, D, 0.008, M.preto, 0, H / 2, 0));
    add(g, box(W - 0.03, H - 0.07, 0.003, M.tela0, 0, H / 2 - 0.01, D / 2 + 0.001, { cast: false }));
    return add(g, box(0.01, 0.01, 0.004, M.luzBranca, W / 2 - 0.03, H - 0.025, D / 2 + 0.002, { cast: false }));
  },
  monitor(k, W, D, H) {
    const { M } = k, g = new THREE.Group(), sh = Math.min(0.33, H - 0.1);
    add(g, rbox(Math.min(0.24, W * 0.5), 0.015, Math.min(0.18, D), 0.005, M.preto, 0, 0.0075, 0));
    add(g, box(0.045, H - sh / 2 - 0.02, 0.025, M.preto, 0, (H - sh / 2) / 2, -0.03));
    add(g, rbox(W, sh, 0.022, 0.006, M.preto, 0, H - sh / 2, 0));
    const tela = mesh(new THREE.PlaneGeometry(W - 0.018, sh - 0.024), k.ordem % 2 ? M.tela2 : M.tela1, { cast: false });
    tela.position.set(0, H - sh / 2 + 0.004, 0.0115);
    return add(g, tela);
  },
  teclado(k, W, D) {
    const { M } = k, g = new THREE.Group();
    add(g, box(W, 0.003, D, M.tapete, 0, 0.0015, 0, { cast: false }));
    add(g, rbox(Math.min(0.44, W - 0.14), 0.022, Math.min(0.14, D - 0.06), 0.004, M.preto, -W * 0.08, 0.014, 0));
    return add(g, rbox(0.065, 0.035, 0.11, 0.03, M.preto, W / 2 - 0.09, 0.02, 0));
  },
  garrafa(k, W, D, H) {
    const r = Math.min(W, D) / 2, g = new THREE.Group();
    add(g, cyl(r, r, H - 0.035, k.M.garrafa, 0, (H - 0.035) / 2, 0));
    return add(g, cyl(r * 0.72, r * 0.8, 0.035, k.M.preto, 0, H - 0.0175, 0, 16));
  },
  notebook(k, W, D, H) {
    return add(new THREE.Group(), rbox(W, H, D, 0.004, k.M.aluminio, 0, H / 2, 0));
  },
  'cadeira-gamer'(k, W, D, H) {
    const { M } = k, g = new THREE.Group(), R = Math.min(W, D) / 2 - 0.03;
    for (let i = 0; i < 5; i++) {
      const raio = new THREE.Group();
      raio.rotation.y = (i * Math.PI * 2) / 5;
      add(raio, box(0.035, 0.03, R, M.preto, 0, 0.075, R / 2));
      add(raio, cyl(0.025, 0.025, 0.035, M.preto, 0, 0.026, R - 0.01, 12));
      g.add(raio);
    }
    add(g, cyl(0.045, 0.05, 0.06, M.preto, 0, 0.08, 0), cyl(0.022, 0.022, 0.27, M.cromo, 0, 0.245, 0));
    const s = H / 1.3; // escala da altura
    add(g, rbox(0.52, 0.1, 0.5, 0.04, M.cadeira, 0, 0.44 * s, 0.03));
    for (const sx of [-1, 1]) add(g, rbox(0.035, 0.11, 0.48, 0.015, M.amarelo, sx * 0.258, 0.445 * s, 0.03));
    const enc = new THREE.Group(); // encosto inclinado para trás
    enc.position.set(0, 0.49 * s, -0.2);
    enc.rotation.x = -0.15;
    add(enc, rbox(0.5, 0.82 * s, 0.1, 0.05, M.cadeira, 0, 0.41 * s, 0));
    for (const sx of [-1, 1]) {
      add(enc, rbox(0.02, 0.78 * s, 0.105, 0.008, M.amarelo, sx * 0.245, 0.41 * s, 0));
      add(enc, rbox(0.07, 0.42 * s, 0.13, 0.03, M.cadeira, sx * 0.26, 0.26 * s, 0.02));
    }
    add(enc, rbox(0.26, 0.12, 0.07, 0.03, M.cadeira, 0, 0.72 * s, 0.075));
    add(enc, rbox(0.3, 0.16, 0.07, 0.035, M.cadeira, 0, 0.16 * s, 0.075));
    g.add(enc);
    for (const sx of [-1, 1]) {
      add(g, box(0.035, 0.2, 0.05, M.preto, sx * 0.3, 0.55 * s, 0.02));
      add(g, rbox(0.075, 0.03, 0.25, 0.012, M.preto, sx * 0.3, 0.66 * s, 0.04));
    }
    return g;
  },
  'armario-espelho'(k, W, D, H) {
    const { M } = k, g = new THREE.Group();
    add(g, box(W - 0.05, H - 0.03, D - 0.05, M.madeira, 0, (H - 0.03) / 2, -0.025));
    add(g, box(W, 0.03, D, M.madeira, 0, H - 0.015, 0));
    for (const sx of [-1, 1]) add(g, box(0.025, H - 0.03, D, M.madeira, sx * (W / 2 - 0.0125), (H - 0.03) / 2, 0));
    const dw = (W - 0.05) / 2 + 0.015, dh = H - 0.075, y0 = 0.04; // duas folhas de correr, uma em cada trilho
    [[-1, D / 2 - 0.012], [1, D / 2 - 0.034]].forEach(([sx, zz]) => {
      const cx = (sx * (W - 0.05)) / 4;
      add(g,
        box(0.022, dh, 0.02, M.aluminio, cx - dw / 2 + 0.011, y0 + dh / 2, zz),
        box(0.022, dh, 0.02, M.aluminio, cx + dw / 2 - 0.011, y0 + dh / 2, zz),
        box(dw, 0.03, 0.02, M.aluminio, cx, y0 + 0.015, zz),
        box(dw, 0.03, 0.02, M.aluminio, cx, y0 + dh - 0.015, zz));
    });
    const esp = espelho(W - 0.07, dh - 0.05);
    esp.position.set(0, y0 + dh / 2, D / 2 - 0.046);
    return add(g, esp);
  },
  'armario-branco'(k, W, D, H) {
    const { M } = k, g = new THREE.Group();
    add(g, box(W - 0.05, H - 0.03, D - 0.03, M.madeira, 0, (H - 0.03) / 2, -0.015));
    add(g, box(W, 0.03, D, M.madeira, 0, H - 0.015, 0));
    for (const sx of [-1, 1]) add(g, box(0.025, H - 0.03, D, M.madeira, sx * (W / 2 - 0.0125), (H - 0.03) / 2, 0));
    const dw = (W - 0.05) / 2 - 0.003, dh = H - 0.08, y0 = 0.045, zf = D / 2 - 0.01;
    for (const sx of [-1, 1]) {
      const cx = sx * (dw / 2 + 0.0015);
      add(g, rbox(dw, dh, 0.02, 0.004, M.laca, cx, y0 + dh / 2, zf));
      for (const f of [0.84, 0.885, 0.07, 0.115]) add(g, box(dw - 0.05, 0.004, 0.002, M.friso, cx, y0 + dh * f, zf + 0.0105, { cast: false }));
      const hx = sx * 0.04, hy = Math.min(1.05, H * 0.45);
      add(g, box(0.012, 0.42, 0.012, M.cromo, hx, hy, zf + 0.03));
      for (const dy of [-0.18, 0.18]) add(g, box(0.008, 0.012, 0.022, M.cromo, hx, hy + dy, zf + 0.018));
    }
    return g;
  },
  // Painel com duas prateleiras de 22 cm de fundo (topo a 163 e 182 cm do chão, pela foto 02), que passam 2 cm do painel e
  // encostam na cortina. O que fica nelas é item da nota (1.34.0).
  nicho(k, W, D, H) {
    const { M } = k, g = new THREE.Group();
    add(g, box(W, H, D, M.madeira, 0, H / 2, 0));
    for (const y of [1.616, 1.806]) if (y < H - 0.1) add(g, box(W + 0.02, 0.028, 0.22, M.brancoFosco, 0.01, y, D / 2 + 0.11));
    return g;
  },
  cabeceira(k, W, D, H) {
    const { M } = k, g = new THREE.Group(), t = 0.03;
    add(g, box(W, t, D, M.madeira, 0, H - t / 2, 0));
    for (const sx of [-1, 1]) add(g, box(0.025, H - t, D, M.madeira, sx * (W / 2 - 0.0125), (H - t) / 2, 0));
    const gw = (W - 0.07) / 2;
    for (const sx of [-1, 1]) {
      add(g, rbox(gw, 0.11, 0.02, 0.003, M.laca, sx * (gw / 2 + 0.005), H - t - 0.062, D / 2 - 0.012));
      add(g, box(0.09, 0.012, 0.012, M.preto, sx * (gw / 2 + 0.005), H - t - 0.062, D / 2 + 0.004));
    }
    const bw = 0.4, bd = Math.min(0.48, D - 0.12), bx = -(W / 2 - 0.025 - bw / 2 - 0.02), bz = D / 2 - 0.06 - bd / 2; // gaveteiro de rodinhas, do lado do armário (foto 02)
    add(g, box(bw, 0.53, bd, M.madeira, bx, 0.045 + 0.265, bz));
    for (let i = 0; i < 3; i++) {
      const y = 0.06 + i * 0.172 + 0.082;
      add(g, rbox(bw - 0.02, 0.16, 0.018, 0.003, M.laca, bx, y, bz + bd / 2 + 0.009));
      add(g, box(0.05, 0.012, 0.012, M.preto, bx, y + 0.045, bz + bd / 2 + 0.024));
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, cyl(0.02, 0.02, 0.03, M.preto, bx + sx * (bw / 2 - 0.04), 0.02, bz + sz * (bd / 2 - 0.04), 12));
    return g;
  },
  painel(k, W, D, H) {
    const { M } = k, g = new THREE.Group(), f = 0.025;
    add(g, box(W, H, D, M.tintaClara, 0, H / 2, 0));
    add(g, box(f, H, D + 0.008, M.tintaClara, -W / 2 + f / 2, H / 2, 0.004), box(f, H, D + 0.008, M.tintaClara, W / 2 - f / 2, H / 2, 0.004));
    return add(g, box(W, f, D + 0.008, M.tintaClara, 0, H - f / 2, 0.004));
  },
  quadro(k, W, D, H, it) {
    if (it.imagem) return BUILD.poster(k, W, D, H, it); // com figura da nota: moldura de quadro
    const g = new THREE.Group();
    add(g, box(W, H, Math.max(0.01, D), k.M.preto, 0, H / 2, 0));
    const p = mesh(new THREE.PlaneGeometry(W - 0.024, H - 0.024), k.M.quadro, { cast: false });
    p.position.set(0, H / 2, Math.max(0.01, D) / 2 + 0.0008);
    return add(g, p);
  },
  'ar-condicionado'(k, W, D, H) {
    const { M } = k, g = new THREE.Group();
    add(g, rbox(W, H, D, 0.03, M.brancoFosco, 0, H / 2, 0));
    add(g, box(W - 0.08, 0.026, 0.004, M.cinzaEscuro, 0, 0.05, D / 2 + 0.001, { cast: false }));
    return add(g, box(0.035, 0.008, 0.002, M.luzAzul, W / 2 - 0.12, H * 0.58, D / 2 + 0.001, { cast: false }));
  },
  plafon(k, W, D, H) {
    const g = new THREE.Group();
    add(g, box(W, H, D, k.M.brancoFosco, 0, H / 2, 0, { cast: false }));
    const luz = mesh(new THREE.PlaneGeometry(W - 0.02, D - 0.02), k.M.plafon, { cast: false, receive: false });
    luz.rotation.x = Math.PI / 2;
    luz.position.y = -0.001;
    return add(g, luz);
  },
  cortina(k, W, D, H) {
    // dobras macias, um pouco mais abertas embaixo (como cortina de verdade caindo até o chão)
    const g = new THREE.Group(), folds = Math.max(3, Math.round(W / 0.1)), h = H - 0.02;
    const geo = new THREE.PlaneGeometry(W, h, folds * 16, 12), pos = geo.attributes.position;
    const base = Math.min(0.03, D / 2 - 0.008);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), t = (x + W / 2) / W, yn = (y + h / 2) / h;
      const amp = base * (1.15 - 0.35 * yn) * (0.85 + 0.15 * Math.sin(t * 7.3 + yn * 2));
      const s = Math.sin(t * folds * Math.PI * 2);
      pos.setZ(i, Math.sign(s) * Math.abs(s) ** 0.8 * amp);
    }
    geo.computeVertexNormals();
    const pano = mesh(geo, k.M.tecido);
    pano.position.y = h / 2 + 0.01;
    return add(g, pano);
  },
  sanca(k, W, D, H) {
    return add(new THREE.Group(), box(W, H, D, k.M.teto, 0, H / 2, 0));
  },
  bloco(k, W, D, H) {
    return add(new THREE.Group(), box(W, H, D, k.M.madeira, 0, H / 2, 0));
  },
};
BUILD.cortineiro = BUILD.sanca;
Object.assign(BUILD, criarDecor({ box, rbox, cyl, mesh, add, rng }), criarEnfeites({ box, rbox, cyl, mesh, add, rng }));
for (const t of new Set([...TIPOS, ...Object.keys(BUILD)])) if (!TIPOS.has(t) || !BUILD[t]) console.error(`[quarto] tipo "${t}" fora de TIPOS ou sem desenho`);
const MODELO = criarModelo({ rbox, mesh }); // tipos que são uma nota em Quarto/modelos/
// Tipo que nem o app nem o cofre conhecem: caixa cinza lisa (de propósito sem cara de móvel); o aviso sai em quarto.js.
const DESCONHECIDO = (k, W, D, H) => add(new THREE.Group(), box(W, H, D, k.M.rodape, 0, H / 2, 0));

// Materiais, texturas e montagem -----------------------------------------------------------------------------------------

// prepara = ajuste do shader (quarto-luz.js). Texturas e materiais são receitas: cada um nasce quando algum móvel usa.
export function criarMoveis({ aniso, prepara }) {
  const criados = [];
  const receitas = (defs, feito = (v) => v) => {
    const o = {};
    for (const [nome, faz] of Object.entries(defs)) {
      Object.defineProperty(o, nome, { configurable: true, enumerable: true, get() { const v = feito(faz()); criados.push(v); Object.defineProperty(o, nome, { value: v, enumerable: true }); return v; } });
    }
    return o;
  };
  const T = receitas({
    madeira: () => tex(drawMadeira(), { repeat: [2, 1], aniso }), colcha: () => tex(drawColcha(), { repeat: [1 / 0.42, 1 / 0.42], aniso }), quadro: () => tex(drawQuadro()),
    tela1: () => tex(drawTela(11)), tela2: () => tex(drawTela(12)), ceuDia: () => tex(drawCeu(true)), ceuNoite: () => tex(drawCeu(false)),
    ...texturasDecor({ canvas, rng, tex, aniso }), ...texturasEnfeites({ canvas, rng, tex, aniso }),
  });
  const std = (o) => new THREE.MeshStandardMaterial(o), phy = (o) => new THREE.MeshPhysicalMaterial(o);
  const aceso = (m, dia, noite) => { m.userData.aceso = [dia, noite]; return m; }; // brilho próprio de dia e de noite
  const monitor = (t) => aceso(std({ color: 0x05070c, roughness: 0.25, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 }), 0.7, 1.05);
  const M = receitas({
    teto: () => std({ color: 0xf3f0ea, roughness: 0.95 }),
    rodape: () => std({ color: 0xcdc5b8, roughness: 0.95 }),
    madeira: () => std({ map: T.madeira, roughness: 0.55 }),
    laca: () => phy({ color: 0xf8f6f1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }),
    brancoFosco: () => std({ color: 0xf1f0ec, roughness: 0.55 }),
    tintaClara: () => std({ color: 0xf0ece5, roughness: 0.85 }),
    couro: () => phy({ color: 0xeeeae2, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 }),
    aluminio: () => std({ color: 0xc3c6ca, metalness: 0.9, roughness: 0.3 }),
    aluminioEscuro: () => std({ color: 0x33363b, metalness: 0.6, roughness: 0.35 }),
    cromo: () => std({ color: 0xeeeeee, metalness: 1, roughness: 0.1 }),
    preto: () => std({ color: 0x17181a, roughness: 0.55, metalness: 0.1 }),
    metalPreto: () => std({ color: 0x1e2023, roughness: 0.45, metalness: 0.65 }),
    cadeira: () => phy({ color: 0x151515, roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    amarelo: () => std({ color: 0xe0aa14, roughness: 0.45 }),
    azul: () => std({ color: 0x2f5c9a, roughness: 0.5 }),
    vidro: () => std({ color: 0xe8f0f3, roughness: 0.04, transparent: true, opacity: 0.14, depthWrite: false, envMapIntensity: 1.4 }),
    tecido: () => std({ color: 0x8e8d89, roughness: 0.96, side: THREE.DoubleSide }),
    colcha: () => std({ map: T.colcha, roughness: 0.9 }),
    travesseiro: () => std({ color: 0xb7c6e1, roughness: 0.85 }),
    garrafa: () => std({ color: 0x1c1e21, roughness: 0.35, metalness: 0.5 }),
    tapete: () => std({ color: 0x24272c, roughness: 0.9 }),
    friso: () => std({ color: 0xbab5ac, roughness: 0.6 }),
    baseCama: () => std({ color: 0x4b4038, roughness: 0.95 }),
    cinzaEscuro: () => std({ color: 0x3b3e42, roughness: 0.6 }),
    quadro: () => std({ map: T.quadro, roughness: 0.7 }),
    tela0: () => std({ color: 0x232629, roughness: 0.8 }),
    tela1: () => monitor(T.tela1),
    tela2: () => monitor(T.tela2),
    luzBranca: () => std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2 }),
    luzAzul: () => std({ color: 0x9fd0ff, emissive: 0x6fb6ff, emissiveIntensity: 1.5 }),
    led: () => aceso(std({ color: 0xfff1dc, emissive: 0xffa04a, emissiveIntensity: 0 }), 0.25, 7),
    plafon: () => aceso(std({ color: 0xf6f3ee, emissive: 0xffe6c4, emissiveIntensity: 0, side: THREE.DoubleSide }), 0, 1.6),
    portaMadeira: () => std({ color: 0xefebe4, roughness: 0.5 }),
    varanda: () => std({ color: 0x8b8781, roughness: 0.8 }),
    ceu: () => new THREE.MeshBasicMaterial({ map: T.ceuDia }),
    ...materiaisDecor(T),
    ...materiaisEnfeites(T),
  }, prepara);

  let mats = []; // materiais feitos só para o móvel que está sendo montado (cor da nota, figura do quadro)
  let modelo = null;
  const guarda = (m) => { mats.push(prepara(m)); return m; };

  // Figura da coluna "imagem", cortada na proporção do quadro (como object-fit: cover).
  function figura(it, w, h) {
    const f = it.imagem && modelo.imagens.get(it.imagem);
    if (!f) return it.imagem ? M.papel : null; // figura que não abriu: folha em branco (e aviso na aba)
    const px = Math.min(4000, 1800 / Math.max(w, h)), c = canvas(Math.round(w * px), Math.round(h * px)), g = c.getContext('2d');
    const iw = f.img.naturalWidth || 300, ih = f.img.naturalHeight || 150, e = Math.max(c.width / iw, c.height / ih);
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(f.img, (c.width - iw * e) / 2, (c.height - ih * e) / 2, iw * e, ih * e);
    const m = guarda(std({ map: tex(c, { aniso }), roughness: 0.75 }));
    m.userData.figura = true;
    return m;
  }

  // Item com "cor" na nota: mesmo desenho, com o material principal pintado (os outros seguem os da foto).
  function comCor(it, k) {
    const qual = PRINCIPAL[it.tipo];
    if (!it.cor || !qual) return k;
    const m = guarda(M[qual].clone());
    if (qual === 'led') m.emissive.set(it.cor); else {
      m.color.set(it.cor);
      if (qual === 'colcha') m.map = T.linho; // cama com cor pedida: lençol liso no lugar dos hexágonos
      else if (qual !== 'pinus' && !MANTEM_TEXTURA.has(qual)) m.map = null; // a pegboard pintada continua com os furos
    }
    return { ...k, corLed: it.cor, M: Object.create(M, { [qual]: { value: m } }) };
  }

  return {
    M,
    T,
    comCor: (it) => { mats = []; const k = comCor(it, { M }); return { M: k.M, mats }; }, // portas, que a cena desenha
    // Móvel no lugar dele no quarto: o construtor desenha de frente para +Z; com frente leste ou oeste, largura e fundo trocam de
    // eixo. ordem = a posição entre os iguais (os dois monitores mostram telas diferentes).
    monta(it, m, ordem = 0) {
      modelo = m; mats = [];
      const lw = it.frente === 'leste' || it.frente === 'oeste';
      // armário que vai até o teto passa 4 mm: no mesmo plano da moldura de gesso, os dois ficariam piscando vistos de cima
      const teto = it.altura >= 150 && it.y + it.altura > m.quarto.altura - 0.6 ? 0.004 : 0;
      const Wl = (lw ? it.fundo : it.largura) * CM, Dl = (lw ? it.largura : it.fundo) * CM, Hl = it.altura * CM + teto;
      const k = { M, ordem, figura, guarda, pintados: new Map() }, mod = BUILD[it.tipo] ? null : m.modelos.get(it.tipo);
      const g = mod && mod.ok ? MODELO(k, Wl, Dl, Hl, it, mod) : (BUILD[it.tipo] || DESCONHECIDO)(comCor(it, k), Wl, Dl, Hl, it);
      g.position.set((it.x + it.largura / 2) * CM, it.y * CM, (it.z + it.fundo / 2) * CM);
      g.rotation.y = ROT[it.frente];
      g.updateMatrixWorld(true);
      return { g, mats };
    },
    solta() { for (const x of criados) x.dispose(); criados.length = 0; },
  };
}
