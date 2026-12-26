// Decoração das abas Quarto (1.32.0): prateleira, colmeia, pegboard, pôster, plantas, bonsai, caixa de som, luminária,
// relógio de tubos, livros e boneco. Mesmo contrato dos móveis de quarto-cena.js: (k, W, D, H, item) em metros, frente
// para +Z local, centro da base na origem. As ferramentas de desenho vêm de lá (criarDecor), para não duplicar nada.
import * as THREE from '../vendor/three/build/three.module.js';

// Material que a coluna "cor" da nota pinta em cada tipo (soma ao PRINCIPAL de quarto-cena.js).
export const PRINCIPAL_DECOR = {
  prateleira: 'nogueira', colmeia: 'nogueira', pegboard: 'pinus', poster: 'preto', planta: 'vaso', bonsai: 'vaso',
  'caixa-som': 'preto', luminaria: 'nogueira', relogio: 'preto', livros: 'livro', boneco: 'brinquedo',
};
// Presos na parede: somem junto com ela no corte.
export const DECOR_NA_PAREDE = ['prateleira', 'colmeia', 'pegboard', 'poster'];

// Texturas -----------------------------------------------------------------------------------------------------------

// Pinus claro com furos a cada 4 cm. Ladrilho de 32 cm.
function drawPegboard(canvas, rng) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), r = rng(41), n = 8, p = S / n;
  g.fillStyle = '#d9b68a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = r() < 0.6 ? `rgba(150,104,60,${0.06 + r() * 0.12})` : `rgba(255,232,198,${0.08 + r() * 0.12})`;
    g.lineWidth = 0.8 + r() * 2.4;
    const y = r() * S;
    g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke();
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i + 0.5) * p, y = (j + 0.5) * p;
    g.fillStyle = '#3a2817'; g.beginPath(); g.arc(x, y, 7.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,236,206,.55)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 8.5, 0.2, Math.PI - 0.2); g.stroke();
  }
  return c;
}

// Pôster da libélula ("tonbo", em japonês): desenho próprio, no clima do da foto de referência.
function drawPoster(canvas, rng) {
  const w = 512, h = 730, c = canvas(w, h), g = c.getContext('2d'), r = rng(57);
  g.fillStyle = '#3f6a4c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#efe4cc'; g.fillRect(0, 520, w, h - 520);
  const cx = w / 2, cy = 215;
  const asa = (lado, dy, ang, len, larg) => {
    g.save(); g.translate(cx + lado * 8, cy + dy); g.rotate(lado * ang); g.scale(lado, 1);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.3, -larg, len * 0.95, -larg * 0.9, len, 0); g.bezierCurveTo(len * 0.9, larg * 0.55, len * 0.3, larg * 0.5, 0, 0);
    g.fillStyle = 'rgba(214,226,176,.62)'; g.fill(); g.strokeStyle = '#d9e2a8'; g.lineWidth = 3; g.stroke();
    g.clip(); g.strokeStyle = 'rgba(63,92,58,.5)'; g.lineWidth = 1.3;
    for (let i = 0; i < 16; i++) { const x = (i + r() * 0.6) * (len / 15); g.beginPath(); g.moveTo(x, -larg); g.lineTo(x + 12, larg); g.stroke(); }
    for (const k of [-0.4, -0.12, 0.14]) { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, larg * k * 1.7, len, larg * k * 0.5); g.stroke(); }
    g.restore();
  };
  for (const s of [-1, 1]) { asa(s, 2, -0.1, 196, 30); asa(s, 26, 0.2, 180, 34); }
  g.fillStyle = '#d6cf5b';
  for (let i = 0; i < 11; i++) { g.beginPath(); g.ellipse(cx, cy + 42 + i * 17, 6.5 - i * 0.22, 9.5, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#c2b944'; g.beginPath(); g.ellipse(cx, cy + 12, 14, 27, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e7df86'; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 9, cy - 21, 10, 0, Math.PI * 2); g.fill(); }
  g.textAlign = 'center';
  g.fillStyle = '#efe4cc'; g.font = '600 25px "Yu Gothic", "Meiryo", sans-serif'; g.fillText('とんぼの観察', cx, 62);
  g.font = '500 17px "Yu Gothic", "Meiryo", sans-serif'; g.fillText('夏の虫', cx, 496);
  g.fillStyle = '#c8372f'; g.font = '900 124px "Arial Black", Arial, sans-serif'; g.fillText('TONBO', cx, 638, w - 44);
  g.fillStyle = '#54463a'; for (let i = 0; i < 3; i++) g.fillRect(56 + i * 16, 664 + i * 14, w - 112 - i * 32, 4);
  return c;
}

// Seis dígitos acesos do relógio de tubos.
function drawNixie(canvas) {
  const w = 768, h = 192, c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.font = '300 142px "Segoe UI Light", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...'183055'].forEach((d, i) => {
    const x = (i + 0.5) * (w / 6);
    g.shadowColor = '#ff5a14'; g.shadowBlur = 26; g.fillStyle = '#ff8a3a'; g.fillText(d, x, h / 2 + 6);
    g.shadowBlur = 6; g.fillStyle = '#ffd2a0'; g.fillText(d, x, h / 2 + 6);
  });
  return c;
}

// Texturas e materiais são receitas: cada um só nasce quando algum móvel usa (quarto-moveis.js).
export function texturasDecor({ canvas, rng, tex, aniso }) {
  return {
    pegboard: () => tex(drawPegboard(canvas, rng), { repeat: [1 / 0.32, 1 / 0.32], aniso }),
    poster: () => tex(drawPoster(canvas, rng), { aniso }),
    nixie: () => tex(drawNixie(canvas), { aniso }),
  };
}

export function materiaisDecor(T) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    nogueira: () => std({ map: T.madeira, color: 0x9a6a58, roughness: 0.5 }),
    pinus: () => std({ map: T.pegboard, roughness: 0.7 }),
    poster: () => std({ map: T.poster, roughness: 0.6 }),
    folha: () => std({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide }), // a cor vem de cada folha
    caule: () => std({ color: 0x5c4129, roughness: 0.9 }),
    talo: () => std({ color: 0x4d6b35, roughness: 0.8 }),
    corda: () => std({ color: 0xc9b48f, roughness: 1 }),
    barro: () => std({ color: 0xa4502f, roughness: 0.85 }),
    terra: () => std({ color: 0x2b1d14, roughness: 1 }),
    vaso: () => std({ color: 0x232427, roughness: 0.6 }),
    ceramica: () => std({ color: 0xe9e4da, roughness: 0.45 }),
    livro: () => std({ color: 0x7c3b32, roughness: 0.8 }),
    livro2: () => std({ color: 0x2f4a4a, roughness: 0.8 }),
    livro3: () => std({ color: 0xc9a45c, roughness: 0.8 }),
    papel: () => std({ color: 0xf0e8d8, roughness: 0.95 }),
    brinquedo: () => std({ color: 0xe8743b, roughness: 0.4 }),
    tecla: () => std({ color: 0x4a4e55, roughness: 0.6 }),
    cone: () => std({ color: 0x2b2d31, roughness: 0.4, metalness: 0.2 }),
    chama: () => { const m = std({ color: 0xffc27a, emissive: 0x7a3a0c, emissiveIntensity: 0 }); m.userData.aceso = [0.25, 7]; return m; }, // como as fitas de LED
    nixie: () => std({ color: 0x000000, roughness: 1, emissive: 0xffffff, emissiveMap: T.nixie, emissiveIntensity: 1.1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
}

export function criarDecor({ box, rbox, cyl, mesh, add, rng }) {
  const TAU = Math.PI * 2;

  // Folha: nasce na origem, cresce 1 para +Y, largura 1 no meio, curvada para +Z e dobrada na nervura.
  function geoFolha(curva = 0.35, ponta = 0.9) {
    const geo = new THREE.PlaneGeometry(1, 1, 2, 5), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 0.5, x = p.getX(i) * Math.max(0.02, Math.sin(Math.PI * (0.06 + 0.94 * t)) ** ponta);
      p.setXYZ(i, x, t, curva * t * t + Math.abs(x) * 0.3);
    }
    geo.computeVertexNormals();
    return geo;
  }
  // n folhas de uma vez só (InstancedMesh). fn(i) → { p: [x, y, z], giro, deita, len, larg, hsl }
  function folhas(k, n, geo, fn) {
    const m = new THREE.InstancedMesh(geo, k.M.folha, n), o = new THREE.Object3D(), cor = new THREE.Color();
    o.rotation.order = 'YXZ';
    for (let i = 0; i < n; i++) {
      const f = fn(i);
      o.position.set(...f.p);
      o.rotation.set(f.deita, f.giro, 0);
      o.scale.set(f.larg, f.len, f.len);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, cor.setHSL(...f.hsl));
    }
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  const verde = (r, h = 0.31, l = 0.24) => [h + (r() - 0.5) * 0.06, 0.38 + r() * 0.2, l + (r() - 0.5) * 0.12];

  // Planta no vaso: rv = raio do vaso, hv = altura dele, R = raio da copa, H = altura total.
  // cai = quanto os ramos da pendente descem; solta = sem parede atrás (os ramos saem para todos os lados).
  function planta(k, especie, { rv, hv, R, H, seed = 3, vaso = k.M.vaso, cai = H * 0.66, solta = false }) {
    const g = new THREE.Group(), r = rng(seed * 7919 + 13);
    add(g, cyl(rv, rv * 0.78, hv, vaso, 0, hv / 2, 0, 28), cyl(rv * 0.9, rv * 0.9, 0.004, k.M.terra, 0, hv + 0.0005, 0, 24));
    const alto = H - hv;
    if (especie === 'espada') {
      g.add(folhas(k, 26, geoFolha(0.28, 0.6), (i) => {
        const a = i * 2.4, d = 0.12 + r() * 0.5;
        return { p: [Math.sin(a) * rv * d, hv, Math.cos(a) * rv * d], giro: a, deita: 0.05 + d * 0.75, len: alto * (0.65 + r() * 0.4), larg: rv * 0.3, hsl: verde(r, 0.29, 0.27) };
      }));
    } else if (especie === 'suculenta') {
      g.add(folhas(k, 30, geoFolha(0.3, 0.8), (i) => {
        const a = i * 2.4, d = i / 30;
        return { p: [0, hv, 0], giro: a, deita: 0.15 + d * 1.0, len: Math.min(alto, R) * (0.7 + d * 0.5), larg: R * 0.32, hsl: verde(r, 0.36, 0.34) };
      }));
    } else if (especie === 'pendente') {
      const longa = cai > 0.2, ramos = longa ? 11 : 9, por = longa ? 17 : 11, some = longa ? 0.25 : 0.4;
      const ponto = (v, t) => {
        const a = (v / ramos) * TAU + 0.3, queda = 0.6 + ((v * 5) % 7) / 8;
        // sobe um pouco, passa da borda do vaso e cai para a frente e para os lados (nunca para dentro da parede)
        const raio = rv * 0.4 + R * Math.sin(Math.min(1, t * (longa ? 3.4 : 1.7)) * Math.PI / 2) * (0.72 + (longa ? 0.08 * Math.sin(v * 2 + t * 5) : 0));
        const y = hv + alto * 0.45 * Math.sin(Math.min(1, t * (longa ? 4 : 2.2)) * Math.PI) - (Math.max(0, t - some) / (1 - some)) * queda * cai;
        return [Math.sin(a) * raio, y, (solta ? Math.cos(a) : Math.max(-0.5, Math.cos(a))) * raio, a];
      };
      if (longa) for (let v = 0; v < ramos; v++) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.12, 0.25, 0.4, 0.6, 0.8, 1].map((t) => new THREE.Vector3(...ponto(v, t).slice(0, 3)))), 18, 0.0016, 5), k.M.talo));
      g.add(folhas(k, ramos * por, geoFolha(0.3, 0.9), (i) => {
        const n = i % por, t = n / (por - 1), [x, y, z, a] = ponto(Math.floor(i / por), t);
        return { p: [x, y, z], giro: a + (n % 2 ? 0.8 : -0.8), deita: 0.9 + t * 1.1, len: (longa ? 0.045 : R * 0.42) + r() * (longa ? 0.02 : R * 0.14), larg: longa ? 0.036 : R * 0.3, hsl: verde(r, 0.27, 0.31) };
      }));
    } else if (especie === 'zamioculca') {
      const hastes = 10, por = 14; // hastes em arco com pares de folhas grossas e escuras
      const ponto = (v, t) => { const a = v * 2.4, ab = 0.25 + ((v * 3) % 5) / 6, l = alto * (0.78 + ((v * 7) % 5) / 18); return [Math.sin(a) * (rv * 0.35 + R * ab * t * t), hv + l * (t - 0.12 * ab * t * t), Math.cos(a) * (rv * 0.35 + R * ab * t * t), a]; };
      for (let v = 0; v < hastes; v++) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(...ponto(v, t).slice(0, 3)))), 12, Math.max(0.0022, rv * 0.045), 6), k.M.talo));
      g.add(folhas(k, hastes * por, geoFolha(0.18, 0.75), (i) => {
        const n = i % por, t = 0.22 + 0.78 * (n / (por - 1)), [x, y, z, a] = ponto(Math.floor(i / por), t), ponta = n === por - 1;
        return { p: [x, y, z], giro: a + (ponta ? 0 : (n % 2 ? 1.25 : -1.25)), deita: ponta ? 0.35 : 0.85, len: alto * (0.2 - 0.06 * t) * (0.9 + r() * 0.2), larg: alto * 0.082, hsl: [0.31 + r() * 0.03, 0.45 + r() * 0.12, 0.11 + t * 0.06 + r() * 0.03] };
      }));
    } else {
      g.add(folhas(k, 80, geoFolha(0.35, 0.8), (i) => { // folhagem cheia
        const a = i * 2.4, e = Math.sqrt((i + 0.5) / 80), alt = alto * (0.72 - 0.5 * e * e);
        return { p: [Math.sin(a) * R * 0.5 * e, hv + alt * (0.35 + r() * 0.5), Math.cos(a) * R * 0.5 * e], giro: a, deita: 0.25 + e * 1.1, len: R * (0.45 + r() * 0.2), larg: R * 0.26, hsl: verde(r) };
      }));
      for (let i = 0; i < 6; i++) { const a = i * 1.05; const c = cyl(0.0018, 0.0024, alto * 0.6, k.M.caule, Math.sin(a) * rv * 0.3, hv + alto * 0.28, Math.cos(a) * rv * 0.3, 6); c.rotation.set(Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25); g.add(c); }
    }
    return g;
  }
  const semente = (it) => [...String((it && it.id) || 'x')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
  function especieDe(it) {
    const n = String((it && it.nome) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (/jiboia|pendente|samambaia/.test(n)) return 'pendente';
    if (/espada|grama|lirio/.test(n)) return 'espada';
    if (/suculenta|cacto/.test(n)) return 'suculenta';
    if (/zamio/.test(n)) return 'zamioculca';
    return 'folhagem';
  }

  function hexagono(R, t, D, mat) {
    const s = new THREE.Shape(), furo = new THREE.Path();
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
    s.closePath();
    for (let i = 0; i < 6; i++) { const a = (-i * Math.PI) / 3; furo[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R - t), Math.sin(a) * (R - t)); }
    furo.closePath();
    s.holes.push(furo);
    const m = mesh(new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false }), mat);
    m.position.z = -D / 2;
    return m;
  }

  function headset(k, s) {
    const g = new THREE.Group(), { M } = k;
    const arco = mesh(new THREE.TorusGeometry(0.078 * s, 0.009 * s, 10, 32, Math.PI), M.preto);
    const almofada = mesh(new THREE.TorusGeometry(0.069 * s, 0.007 * s, 8, 28, Math.PI * 0.6), M.cinzaEscuro);
    almofada.rotation.z = Math.PI * 0.2;
    add(g, arco, almofada);
    for (const sx of [-1, 1]) {
      const c = cyl(0.036 * s, 0.036 * s, 0.03 * s, M.preto, sx * 0.076 * s, -0.026 * s, 0, 24), e = cyl(0.031 * s, 0.034 * s, 0.018 * s, M.cinzaEscuro, sx * 0.055 * s, -0.026 * s, 0, 24);
      c.rotation.z = e.rotation.z = Math.PI / 2;
      add(g, c, e);
    }
    return g;
  }
  function controle(k, mat) {
    const g = new THREE.Group(), { M } = k;
    add(g, rbox(0.1, 0.06, 0.03, 0.014, mat, 0, 0, 0));
    for (const sx of [-1, 1]) {
      const p = rbox(0.036, 0.085, 0.032, 0.015, mat, sx * 0.056, -0.018, 0);
      p.rotation.z = sx * 0.32;
      const st = cyl(0.009, 0.009, 0.012, M.preto, sx * 0.024, sx > 0 ? -0.013 : 0.008, 0.018, 16);
      st.rotation.x = Math.PI / 2;
      add(g, p, st);
    }
    for (const [x, y] of [[0.038, 0.018], [0.046, 0.01], [0.03, 0.01], [0.038, 0.002]]) { const b = cyl(0.0036, 0.0036, 0.004, M.preto, x, y, 0.016, 10); b.rotation.x = Math.PI / 2; g.add(b); }
    return g;
  }
  // Teclado em pé na pegboard, com as teclas para fora.
  function tecladoPendurado(k, w, h) {
    const g = new THREE.Group(), cols = 15, rows = 5, pw = (w - 0.016) / cols, ph = (h - 0.014) / rows;
    add(g, rbox(w, h, 0.02, 0.005, k.M.preto, 0, 0, 0));
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(pw * 0.84, ph * 0.84, 0.008), k.M.tecla, cols * rows), o = new THREE.Object3D();
    for (let i = 0; i < cols * rows; i++) { o.position.set(-w / 2 + 0.008 + pw * ((i % cols) + 0.5), -h / 2 + 0.007 + ph * (Math.floor(i / cols) + 0.5), 0.013); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
    m.castShadow = true; m.receiveShadow = true;
    return add(g, m);
  }

  const BUILD = {
    // Tábua com duas mãos-francesas pretas embaixo (elas descem 10 cm da base).
    prateleira(k, W, D, H) {
      const { M } = k, g = new THREE.Group();
      add(g, rbox(W, H, D, 0.003, M.nogueira, 0, H / 2, 0));
      for (const sx of [-1, 1]) {
        const x = sx * (W / 2 - Math.min(0.1, W * 0.15));
        add(g, box(0.022, 0.1, 0.005, M.metalPreto, x, -0.05, -D / 2 + 0.0025), box(0.022, 0.005, D * 0.8, M.metalPreto, x, -0.0025, -D * 0.1));
        const mao = box(0.012, 0.005, Math.hypot(D * 0.65, 0.085), M.metalPreto, x, -0.047, -D / 2 + D * 0.33);
        mao.rotation.x = -Math.atan2(0.085, D * 0.65);
        g.add(mao);
      }
      return g;
    },
    // Três nichos hexagonais de madeira com plantas (proporção de 60 × 60 cm; outra medida só muda a escala).
    colmeia(k, W, D, H) {
      const g = new THREE.Group(), s = Math.min(W / 0.6, H / 0.52), t = 0.014, cos = Math.cos(Math.PI / 6);
      [
        { R: 0.17, x: -0.13, y: 0.35, e: 'folhagem', rv: 0.045, hv: 0.07, r: 0.13, h: 0.225, seed: 4 },
        { R: 0.12, x: 0.18, y: 0.41, e: 'pendente', rv: 0.034, hv: 0.055, r: 0.085, h: 0.13, seed: 9 },
        { R: 0.14, x: 0.09, y: 0.125, e: 'espada', rv: 0.038, hv: 0.06, r: 0.08, h: 0.18, seed: 6 },
      ].forEach((n) => {
        const hx = hexagono(n.R * s, t, D, k.M.nogueira);
        hx.position.x = n.x * s; hx.position.y = n.y * s;
        const p = planta(k, n.e, { rv: n.rv * s, hv: n.hv * s, R: n.r * s, H: n.h * s, seed: n.seed });
        p.position.set(n.x * s, (n.y - n.R * cos) * s + t * cos, 0.005);
        add(g, hx, p);
      });
      return g;
    },
    // Placa furada com o que vai pendurado: teclado, headset, controles, bandeja com suculentas e porta-canetas. A placa
    // grande (75 × 50 cm ou mais, 1.33.0) ganha uma prateleirinha com jogos e planta e um cabo enrolado.
    pegboard(k, W, D, H) {
      const { M } = k, g = new THREE.Group(), e = 0.012, zf = D / 2, s = Math.min(1, W / 0.5, H / 0.5), grande = W >= 0.75 && H >= 0.5;
      add(g, box(W, H, e, M.pinus, 0, H / 2, zf - e / 2));
      for (const sx of [-1, 1]) for (const y of [0.05, H - 0.05]) add(g, cyl(0.008, 0.008, D - e, M.preto, sx * (W / 2 - 0.04), y, -e / 2, 12));
      g.children.slice(1).forEach((c) => { c.rotation.x = Math.PI / 2; });
      if (W < 0.3 || H < 0.3) return g;
      const pino = (x, y) => { const p = cyl(0.003, 0.003, 0.05, M.metalPreto, x, y, zf + 0.025, 8); p.rotation.x = Math.PI / 2; g.add(p); };
      const poe = (o, x, y, z, rz = 0) => { o.position.set(x, y, zf + z); o.rotation.z = rz; o.scale.setScalar(s); g.add(o); };
      const L = grande // onde fica cada peça: [x, y] em fração da placa
        ? { teclado: -0.24, headset: [-0.32, 0.49], branco: [-0.08, 0.55], escuro: [0.1, 0.42] }
        : { teclado: -0.13, headset: [-0.24, 0.5], branco: [0.09, 0.6], escuro: [0.32, 0.49] };
      poe(tecladoPendurado(k, 0.31, 0.11), W * L.teclado, H - 0.085 * s, 0.022, -0.03);
      pino(W * L.teclado - 0.08 * s, H - 0.147 * s); pino(W * L.teclado + 0.08 * s, H - 0.15 * s);
      poe(headset(k, 1), W * L.headset[0], H * L.headset[1], 0.03); pino(W * L.headset[0], H * L.headset[1] + 0.064 * s);
      poe(controle(k, M.brancoFosco), W * L.branco[0], H * L.branco[1], 0.026); pino(W * L.branco[0], H * L.branco[1] - 0.034 * s);
      poe(controle(k, M.preto), W * L.escuro[0], H * L.escuro[1], 0.026, -0.08); pino(W * L.escuro[0], H * L.escuro[1] - 0.034 * s);
      if (grande) {
        const px = W * 0.31, py = H * 0.56, pw = 0.26;
        add(g, box(pw, 0.008, 0.085, M.vaso, px, py, zf + 0.0425), box(pw, 0.024, 0.004, M.vaso, px, py + 0.012, zf + 0.083));
        const jogos = BUILD.livros(k, 0.1, 0.07, 0.135, { id: 'jogos' }); jogos.position.set(px - 0.068, py + 0.004, zf + 0.042); g.add(jogos);
        const p = planta(k, 'pendente', { rv: 0.028, hv: 0.045, R: 0.062, H: 0.09, seed: 23, vaso: M.ceramica }); p.position.set(px + 0.07, py + 0.004, zf + 0.045); g.add(p);
        const cx = W * 0.09, cy = H * 0.8; // cabo enrolado no gancho
        for (let i = 0; i < 4; i++) { const c = mesh(new THREE.TorusGeometry(0.044 - i * 0.0035, 0.0032, 8, 36), M.preto); c.position.set(cx + (i % 2 ? 0.002 : -0.002), cy - i * 0.0025, zf + 0.012 + i * 0.006); c.scale.y = 1.12; g.add(c); }
        pino(cx, cy + 0.045);
      }
      // bandeja com duas suculentas e um boneco
      const bw = W * 0.5, bx = -W * 0.18, by = H * 0.1;
      add(g, box(bw, 0.006, 0.075, M.vaso, bx, by, zf + 0.0375), box(bw, 0.03, 0.004, M.vaso, bx, by + 0.012, zf + 0.073));
      [-0.36, 0.3].forEach((f, i) => { const p = planta(k, 'suculenta', { rv: 0.02, hv: 0.034, R: 0.03, H: 0.075, seed: 11 + i, vaso: M.ceramica }); p.position.set(bx + bw * f, by + 0.003, zf + 0.036); g.add(p); });
      const mini = BUILD.boneco(k, 0.04, 0.03, 0.062); mini.position.set(bx - bw * 0.03, by + 0.003, zf + 0.036); g.add(mini);
      // porta-canetas
      const cx = W * 0.31, cy = H * 0.06;
      add(g, rbox(0.085 * s, 0.085 * s, 0.06, 0.004, M.vaso, cx, cy + 0.0425 * s, zf + 0.031));
      [[-0.024, M.brinquedo, 0.1], [-0.008, M.cinzaEscuro, -0.06], [0.01, M.azul, 0.05], [0.026, M.amarelo, -0.12]].forEach(([x, m, inc]) => { const p = cyl(0.0035, 0.0035, 0.09, m, cx + x * s, cy + 0.075 * s, zf + 0.031, 8); p.rotation.z = inc; g.add(p); });
      return g;
    },
    // Pôster ou quadro de um desenho só: a figura da nota (coluna "imagem"; sem ela, a libélula). "Madeira" no nome: moldura de madeira.
    poster(k, W, D, H, it) {
      const { M } = k, g = new THREE.Group(), f = Math.min(0.022, Math.max(0.012, W * 0.014)), d = Math.max(0.012, D);
      const mold = /madeira/i.test(String((it && it.nome) || '')) ? M.nogueira : M.preto;
      add(g, box(W, H, d * 0.7, mold, 0, H / 2, -d * 0.15));
      for (const s of [-1, 1]) add(g, box(f, H, d, mold, s * (W / 2 - f / 2), H / 2, 0), box(W, f, d, mold, 0, H / 2 + s * (H / 2 - f / 2), 0));
      const p = mesh(new THREE.PlaneGeometry(W - 2 * f, H - 2 * f), (it && k.figura(it, W - 2 * f, H - 2 * f)) || M.poster, { cast: false });
      p.position.set(0, H / 2, d * 0.2 + 0.001);
      return add(g, p);
    },
    planta(k, W, D, H, it) {
      const R = Math.min(W, D) / 2, e = especieDe(it), nome = String((it && it.nome) || '').toLowerCase(), seed = semente(it);
      if (/suspens/.test(nome)) { // vaso pendurado no teto: a altura do item vai do fundo do vaso até o teto
        const hv = Math.min(0.17, H * 0.25), rv = R * 0.6, no = hv + Math.min(0.42, (H - hv) * 0.6), g = planta(k, 'pendente', { rv, hv, R, H: hv + 0.12, cai: 0.34, solta: true, seed });
        for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5, c = mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(Math.sin(a) * rv, hv * 0.98, Math.cos(a) * rv), new THREE.Vector3(0, no, 0)), 1, 0.0022, 6), k.M.corda); g.add(c); }
        return add(g, cyl(0.0024, 0.0024, H - no, k.M.corda, 0, (H + no) / 2, 0, 6), cyl(0.009, 0.009, 0.03, k.M.corda, 0, no, 0, 10), cyl(0.02, 0.02, 0.012, k.M.metalPreto, 0, H - 0.006, 0, 16));
      }
      if (/comprid/.test(nome)) return planta(k, 'pendente', { rv: R * 0.86, hv: H * 0.72, R: R * 1.25, H, cai: 0.3, seed });
      if (e === 'zamioculca') return planta(k, e, { rv: R * 0.58, hv: H * 0.3, R, H, seed, vaso: k.M.barro });
      return planta(k, e, { rv: R * (e === 'espada' ? 0.7 : 0.62), hv: H * 0.36, R, H, seed });
    },
    // Bonsai: base de madeira, bandeja, tronco torto e copa em nuvens.
    bonsai(k, W, D, H, it) {
      const { M } = k, g = new THREE.Group(), r = rng(semente(it) + 5), hb = H * 0.1, hv = H * 0.14, y0 = hb + hv;
      add(g, rbox(W * 0.86, hb * 0.6, D * 0.9, 0.003, M.nogueira, 0, hb * 0.7, 0));
      for (const sx of [-1, 1]) add(g, box(W * 0.1, hb * 0.4, D * 0.8, M.nogueira, sx * W * 0.34, hb * 0.2, 0));
      add(g, rbox(W * 0.7, hv, D * 0.7, 0.006, M.vaso, 0, hb + hv / 2, 0), box(W * 0.62, 0.003, D * 0.6, M.terra, 0, y0, 0));
      const v = (x, y, z) => new THREE.Vector3(x * W, y0 + y * (H - y0), z * D);
      const tubo = (pts, rad) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, rad, 8), M.caule);
      add(g, tubo([v(0.08, 0, 0), v(0.12, 0.2, 0.02), v(-0.02, 0.42, 0), v(0.04, 0.8, 0)], W * 0.035),
        tubo([v(-0.02, 0.4, 0), v(-0.16, 0.5, 0.05), v(-0.28, 0.52, 0.06)], W * 0.018), tubo([v(0.02, 0.55, 0), v(0.16, 0.6, -0.04), v(0.28, 0.58, -0.04)], W * 0.016));
      const nuvens = [[-0.28, 0.6, 0.06, 0.17], [0.28, 0.66, -0.04, 0.17], [0.03, 0.88, 0, 0.21]], por = 90;
      g.add(folhas(k, nuvens.length * por, geoFolha(0.3, 0.8), (i) => {
        const [x, y, z, raio] = nuvens[Math.floor(i / por)], a = r() * TAU, d = Math.sqrt(r()), c = v(x, y, z);
        return { p: [c.x + Math.sin(a) * d * raio * W, c.y + (1 - d * d) * H * 0.075 * r(), c.z + Math.cos(a) * d * raio * D], giro: a, deita: 0.3 + d * 0.9, len: W * 0.075, larg: W * 0.045, hsl: verde(r, 0.33, 0.25) };
      }));
      return g;
    },
    'caixa-som'(k, W, D, H) {
      const { M } = k, g = new THREE.Group(), z = D / 2, R = W * 0.36;
      add(g, rbox(W, H, D, 0.006, M.preto, 0, H / 2, 0));
      const disco = (rr, y, mat, zz, h = 0.004) => { const c = cyl(rr, rr, h, mat, 0, y, zz, 36); c.rotation.x = Math.PI / 2; return c; };
      const aro = (rr, y, t) => { const a = mesh(new THREE.TorusGeometry(rr, t, 10, 40), M.cone); a.position.set(0, y, z + 0.002); return a; };
      add(g, disco(R, H * 0.34, M.tela0, z), aro(R, H * 0.34, 0.004), disco(R * 0.42, H * 0.34, M.cone, z + 0.004, 0.008));
      return add(g, disco(R * 0.5, H * 0.76, M.tela0, z), aro(R * 0.5, H * 0.76, 0.003), disco(R * 0.2, H * 0.76, M.cone, z + 0.003, 0.006));
    },
    // Luminária de vela: base de madeira, vidro e a chama (acende na luz da noite).
    luminaria(k, W, D, H) {
      const { M } = k, g = new THREE.Group(), R = Math.min(W, D) / 2;
      add(g, rbox(W, H * 0.07, D, 0.003, M.nogueira, 0, H * 0.035, 0), cyl(R * 0.66, R * 0.7, H * 0.24, M.cromo, 0, H * 0.19, 0, 32));
      const vela = cyl(R * 0.1, R * 0.12, H * 0.22, M.ceramica, 0, H * 0.42, 0, 12);
      const chama = mesh(new THREE.SphereGeometry(R * 0.17, 14, 12), M.chama, { cast: false, receive: false });
      chama.scale.y = 2.3; chama.position.y = H * 0.6;
      chama.userData.vela = true;
      const vidro = mesh(new THREE.CylinderGeometry(R * 0.68, R * 0.68, H * 0.69, 32, 1, true), M.vidro, { cast: false, receive: false });
      vidro.position.y = H * 0.655; vidro.renderOrder = 2;
      return add(g, vela, chama, vidro);
    },
    relogio(k, W, D, H) {
      const { M } = k, g = new THREE.Group(), hb = H * 0.24, ht = H - hb, passo = (W - 0.02) / 6;
      add(g, rbox(W, hb, D, 0.004, M.preto, 0, hb / 2, 0));
      for (let i = 0; i < 6; i++) {
        const x = -W / 2 + 0.01 + passo * (i + 0.5), rt = Math.min(passo * 0.42, D * 0.36);
        const v = mesh(new THREE.CylinderGeometry(rt, rt, ht * 0.9, 20, 1, true), M.vidro, { cast: false, receive: false });
        v.position.set(x, hb + ht * 0.45, 0); v.renderOrder = 2;
        const tampa = mesh(new THREE.SphereGeometry(rt, 20, 8, 0, TAU, 0, Math.PI / 2), M.vidro, { cast: false, receive: false });
        tampa.scale.y = 0.5; tampa.position.set(x, hb + ht * 0.9, 0); tampa.renderOrder = 2;
        add(g, v, tampa, cyl(rt * 1.05, rt * 1.05, 0.006, M.cromo, x, hb + 0.003, 0, 20));
      }
      const d = mesh(new THREE.PlaneGeometry(passo * 6, ht * 0.72), M.nixie, { cast: false, receive: false });
      d.position.set(0, hb + ht * 0.46, 0.001);
      return add(g, d);
    },
    livros(k, W, D, H, it) {
      const { M } = k, g = new THREE.Group(), r = rng(semente(it) + 17), capas = [M.livro, M.livro2, M.ceramica, M.livro3, M.preto];
      if (/deitad/i.test(String((it && it.nome) || ''))) { // pilha: um em cima do outro, cada um um pouco torto
        const n = Math.max(1, Math.round(H / 0.026)), h = H / n;
        for (let i = 0; i < n; i++) {
          const l = new THREE.Group(), w = W * (1 - i * 0.06), d = D * (1 - i * 0.05), m = capas[(i + semente(it)) % capas.length];
          add(l, box(w - 0.008, h - 0.005, d - 0.006, M.papel, 0, h / 2, -0.002), box(w, h, 0.004, m, 0, h / 2, d / 2 - 0.002), box(w * 0.3, h * 0.24, 0.001, M.ceramica, -w * 0.16, h / 2, d / 2, { cast: false }));
          for (const y of [0.0014, h - 0.0014]) add(l, box(w, 0.0028, d, m, 0, y, 0));
          l.position.y = i * h; l.rotation.y = i ? (r() - 0.5) * 0.22 : 0; g.add(l);
        }
        return g;
      }
      let x = -W / 2, i = 0;
      while (W / 2 - x > 0.012) {
        const w = Math.min(W / 2 - x, 0.016 + r() * 0.018), h = H * (i ? 0.78 + r() * 0.2 : 1), d = D * (0.82 + r() * 0.18), m = capas[i % capas.length];
        add(g, box(w - 0.001, h, 0.003, m, x + w / 2, h / 2, D / 2 - 0.0015), box(w - 0.006, h - 0.006, d - 0.006, M.papel, x + w / 2, h / 2, D / 2 - d / 2));
        for (const s of [-1, 1]) add(g, box(0.0025, h, d, m, x + w / 2 + s * (w / 2 - 0.0018), h / 2, D / 2 - d / 2));
        x += w; i += 1;
      }
      return g;
    },
    // Robozinho de brinquedo.
    boneco(k, W, D, H) {
      const { M } = k, g = new THREE.Group(), w = Math.min(W, H * 0.62), d = Math.min(D, w * 0.8);
      add(g, rbox(w * 0.62, H * 0.36, d * 0.7, w * 0.06, M.brinquedo, 0, H * 0.4, 0), rbox(w * 0.74, H * 0.3, d * 0.86, w * 0.1, M.brancoFosco, 0, H * 0.75, 0));
      add(g, rbox(w * 0.56, H * 0.14, d * 0.1, w * 0.03, M.tela0, 0, H * 0.76, d * 0.41), box(w * 0.3, H * 0.1, d * 0.06, M.brancoFosco, 0, H * 0.44, d * 0.35));
      for (const s of [-1, 1]) {
        add(g, rbox(w * 0.2, H * 0.23, d * 0.42, w * 0.05, M.cinzaEscuro, s * w * 0.17, H * 0.115, 0), rbox(w * 0.13, H * 0.3, d * 0.3, w * 0.05, M.brancoFosco, s * w * 0.4, H * 0.41, 0));
        const olho = mesh(new THREE.SphereGeometry(w * 0.05, 12, 10), M.luzAzul, { cast: false }); olho.position.set(s * w * 0.13, H * 0.77, d * 0.46); g.add(olho);
      }
      const bola = mesh(new THREE.SphereGeometry(w * 0.05, 12, 10), M.brinquedo); bola.position.y = H * 0.975;
      return add(g, cyl(w * 0.015, w * 0.015, H * 0.08, M.cromo, 0, H * 0.93, 0, 8), bola);
    },
  };
  return BUILD;
}
