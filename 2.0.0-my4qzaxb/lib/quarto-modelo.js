// Móveis desenhados por peças (1.35.0): a nota Quarto/modelos/<tipo>.md, lida por lerModelo (quarto.js), vira um grupo do three.js.
// Móvel novo = nota nova no cofre, sem mexer no código nem instalar. Mesmo contrato dos outros tipos: (k, W, D, H, item, modelo) em
// metros, frente para +Z, centro da base na origem. As peças do mesmo material viram uma malha só: um desenho por material.
import * as THREE from '../vendor/three/build/three.module.js';

const CM = 0.01;
const EIXO = ['x', 'y', 'z'];
// Nome na nota → material da cena (os mesmos dos outros móveis: madeira com veio, tecido com trama…).
const PRONTOS = {
  madeira: 'madeira', nogueira: 'nogueira', preto: 'preto', 'metal preto': 'metalPreto', aluminio: 'aluminio', cromo: 'cromo', branco: 'brancoFosco',
  laca: 'laca', cinza: 'cinzaEscuro', vidro: 'vidro', 'vidro escuro': 'vidroEscuro', linho: 'linho', trico: 'trico', palha: 'palha', papel: 'papel',
  barro: 'barro', ceramica: 'ceramica', borracha: 'borracha', corda: 'corda', cortica: 'cortica', terra: 'terra', creme: 'creme',
};
export const MATERIAIS_PRONTOS = Object.keys(PRONTOS);

// "#c8553d", "#202226 metal", "cor #c8553d" (a coluna cor da nota do quarto manda; sem ela, esta) ou um nome pronto.
function material(k, it, txt) {
  const [, principal, hex, fim = ''] = /^(cor\b)?\s*(#[0-9a-f]{6}|#[0-9a-f]{3})?\s*(.*)$/i.exec(txt.trim());
  const cor = (principal && it.cor) || hex;
  if (!cor) return k.M[PRONTOS[fim.toLowerCase()] || PRONTOS.cinza];
  const chave = `${cor} ${fim}`.toLowerCase();
  if (k.pintados.has(chave)) return k.pintados.get(chave);
  const std = (o) => new THREE.MeshStandardMaterial({ color: cor, ...o });
  let m;
  if (/luz/.test(fim)) { m = std({ emissive: cor, emissiveIntensity: 0, roughness: 0.6 }); m.userData.aceso = [0.35, 2.2]; }
  else if (/vidro/.test(fim)) m = new THREE.MeshPhysicalMaterial({ color: cor, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false, envMapIntensity: 1.5 });
  else m = std(/metal/.test(fim) ? { metalness: 0.85, roughness: 0.35 } : { roughness: /brilh/.test(fim) ? 0.22 : 0.7 });
  k.pintados.set(chave, m);
  k.guarda(m);
  return m;
}

const pt = (a, b) => new THREE.Vector2(a * CM, b * CM);
const quinas = (l) => l.flatMap((p, i) => (i && i < l.length - 1 ? [p, p.clone()] : [p])); // ponto repetido = quina viva no torno

// Geometria da peça (já com o eixo) e o ponto em volta do qual ela gira.
function geometria(p, rbox) {
  const w = p.largura * CM, d = p.fundo * CM, h = p.altura * CM, meio = [p.x * CM, p.y * CM, p.z * CM];
  let geo;
  if (p.forma === 'tubo') {
    const v = p.pontos.map(([x, z, y]) => new THREE.Vector3(x * CM, y * CM, z * CM));
    let curva = new THREE.CatmullRomCurve3(v, false, 'centripetal');
    if (p.reto || v.length === 2) { curva = new THREE.CurvePath(); v.slice(1).forEach((b, i) => curva.add(new THREE.LineCurve3(v[i], b))); }
    return { geo: new THREE.TubeGeometry(curva, Math.min(80, v.length * 10), w / 2, 8), meio };
  }
  if (p.forma === 'torno') { // o perfil sobe pelo lado de fora; se veio ao contrário, desvira
    const l = p.pontos.map(([r, y]) => pt(Math.max(0.001, r), y)), sobe = l.slice(1).reduce((s, b, i) => s + (b.y - l[i].y) * (b.x + l[i].x), 0);
    if (sobe < 0) l.reverse();
    geo = new THREE.LatheGeometry(p.reto ? quinas(l) : l, 40);
    if (p.eixo === 'x') geo.rotateZ(-Math.PI / 2); else if (p.eixo === 'z') geo.rotateX(Math.PI / 2);
    return { geo, meio };
  }
  if (p.forma === 'recorte') { // silhueta vista de frente (eixo z), de lado (eixo x: pontos z y) ou de cima (eixo y: pontos x z)
    const b = Math.min(p.canto * CM, d * 0.45);
    geo = new THREE.ExtrudeGeometry(new THREE.Shape(p.pontos.map(([a, c]) => pt(a, c))), { depth: d - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 10 });
    geo.translate(0, 0, b - d / 2);
    if (p.eixo === 'x') geo.rotateY(-Math.PI / 2); else if (p.eixo === 'y') { geo.rotateX(Math.PI / 2); geo.translate(0, d / 2, 0); }
    return { geo, meio };
  }
  if (p.forma === 'cilindro') {
    const rb = w / 2, rt = p.topo === null ? rb : (p.topo * CM) / 2, ri = Math.min((p.furo * CM) / 2, rb * 0.99, rt * 0.99), seg = Math.max(12, Math.min(56, Math.round(12 + w * 220)));
    geo = ri > 0
      ? new THREE.LatheGeometry(quinas([[ri, -h / 2], [rb, -h / 2], [rt, h / 2], [ri, h / 2], [ri, -h / 2]].map(([a, b]) => new THREE.Vector2(a, b))), seg)
      : new THREE.CylinderGeometry(rt, rb, h, seg);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * w, uv.getY(i) * h); // textura no tamanho real
    geo.scale(1, 1, d / w);
    if (p.eixo === 'x') geo.rotateZ(-Math.PI / 2); else if (p.eixo === 'z') geo.rotateX(Math.PI / 2);
  } else if (p.forma === 'esfera') geo = new THREE.SphereGeometry(0.5, 28, 20).scale(w, h, d);
  else if (p.forma === 'anel') {
    geo = new THREE.TorusGeometry((w - h) / 2, h / 2, 10, 44);
    if (p.eixo === 'x') geo.rotateY(Math.PI / 2); else if (p.eixo !== 'z') geo.rotateX(Math.PI / 2);
  } else geo = rbox(w, h, d, p.canto * CM, null).geometry;
  geo.computeBoundingBox();
  meio[1] += (geo.boundingBox.max.y - geo.boundingBox.min.y) / 2; // y da nota = o ponto mais baixo da peça
  return { geo, meio };
}

// Onde fica cada cópia da peça: as repetições e, em cada uma, o par espelhado.
function copias(p, meio) {
  let l = [meio];
  for (const r of p.repete) l = l.flatMap((o) => Array.from({ length: r.n }, (_, i) => o.map((v, e) => (EIXO[e] === r.eixo ? v + i * r.passo * CM : v))));
  const giro = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...EIXO.map((e) => THREE.MathUtils.degToRad(p.giro[e]))));
  const lados = [[1, 1], ...(p.par.includes('x') ? [[-1, 1]] : []), ...(p.par.includes('z') ? [[1, -1]] : []), ...(p.par === 'xz' ? [[-1, -1]] : [])];
  return l.flatMap((o) => lados.map(([sx, sz]) => new THREE.Matrix4().makeScale(sx, 1, sz).multiply(new THREE.Matrix4().makeTranslation(...o)).multiply(giro)));
}

export function criarModelo({ rbox, mesh }) {
  return function modelo(k, W, D, H, it, mod) {
    const g = new THREE.Group(), por = new Map(); // material → { position, normal, uv }
    for (const p of mod.pecas) {
      if (p.forma === 'luz') { // luz fraca e curta, só de noite
        const o = new THREE.Object3D(), cor = /#[0-9a-f]{3,6}/i.exec(p.material);
        o.position.set(p.x * CM, p.y * CM, p.z * CM);
        o.userData.ponto = { cor: cor ? cor[0] : '#ffb06c', forca: p.forca, alcance: p.alcance };
        g.add(o);
        continue;
      }
      const mat = material(k, it, p.material), { geo, meio } = geometria(p, rbox), base = geo.index ? geo.toNonIndexed() : geo;
      if (!por.has(mat)) por.set(mat, { position: [], normal: [], uv: [] });
      const soma = por.get(mat);
      for (const m of copias(p, meio)) {
        const c = base.clone().applyMatrix4(m), vira = m.determinant() < 0; // espelhada: troca dois vértices de cada triângulo
        for (const nome of ['position', 'normal', 'uv']) {
          const a = c.attributes[nome].array, n = nome === 'uv' ? 2 : 3;
          for (let i = 0; i < a.length; i += 3 * n) for (const v of vira ? [0, 2, 1] : [0, 1, 2]) for (let e = 0; e < n; e++) soma[nome].push(a[i + v * n + e]);
        }
      }
    }
    for (const [mat, soma] of por) {
      const geo = new THREE.BufferGeometry(), claro = mat.transparent;
      for (const [nome, v] of Object.entries(soma)) geo.setAttribute(nome, new THREE.Float32BufferAttribute(v, nome === 'uv' ? 2 : 3));
      const m = mesh(geo, mat, { cast: !claro, receive: !claro });
      if (claro) m.renderOrder = 2;
      g.add(m);
    }
    g.scale.set(W / (mod.medida.largura * CM), H / (mod.medida.altura * CM), D / (mod.medida.fundo * CM));
    return new THREE.Group().add(g);
  };
}
