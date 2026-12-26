// Junta as malhas paradas do quarto (1.35.0). Cada móvel é montado com dezenas de malhas pequenas; desenhar uma por uma custava 460 a
// 1000 pedidos à placa por quadro. Aqui os vértices de tudo que usa a mesma textura viram uma malha só, já no lugar, com a cor, a
// aspereza e o metal em cada vértice (LOTE em quarto-luz.js). O móvel montado continua existindo só para o clique.
// Junto vai a "casca": tudo que é opaco, só com a profundidade, desenhado antes. Assim a placa não calcula a luz de pixels que outro
// móvel vai cobrir (metade do custo com a câmera dentro do quarto), e as sombras saem dela também.
// Ficam com o material próprio: o que tem brilho (acende e apaga), as paredes e o piso (sombra pintada), o céu e o espelho.
import * as THREE from '../vendor/three/build/three.module.js';

const proprio = (m) => !m.isMeshStandardMaterial || !!m.aoMap || !!m.emissiveMap || m.emissive.getHex() !== 0;
// Verniz (clearcoat) sem o shader extra: um pouco mais liso e com o reflexo de uma película (0,045 de metal = o dobro do reflexo do plástico).
const acabamentoDe = (m) => { const v = m.clearcoat || 0; return [m.roughness + ((m.clearcoatRoughness || 0) - m.roughness) * 0.6 * v, Math.max(m.metalness, 0.045 * v)]; };

export function criarLotes(prepara) {
  const lotes = new Map(); // chave → material do lote

  function loteDe(m) {
    if (proprio(m)) return { chave: m.uuid, material: m, vertices: false };
    const chave = [m.map, m.bumpMap].map((t) => (t ? t.uuid : '-')).concat(m.bumpMap ? m.bumpScale : 0, m.side, m.transparent ? `${m.opacity} ${m.depthWrite} ${m.envMapIntensity}` : '').join('|');
    if (!lotes.has(chave)) {
      const l = new THREE.MeshStandardMaterial({ map: m.map, bumpMap: m.bumpMap, bumpScale: m.bumpScale, side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, envMapIntensity: m.envMapIntensity, vertexColors: true });
      l.defines.LOTE = '';
      lotes.set(chave, prepara(l));
    }
    return { chave, material: lotes.get(chave), vertices: true };
  }

  const mundo = new THREE.Matrix4(), copia = new THREE.Matrix4(), normal = new THREE.Matrix3(), cor = new THREE.Color();
  function enche(b) {
    const { nv, ni } = b, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    const tinta = b.vertices ? new Float32Array(nv * 3) : null, acab = b.vertices ? new Float32Array(nv * 2) : null;
    let v = 0, k = 0;
    for (const o of b.fontes) {
      const g = o.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv && g.attributes.uv.array, I = g.index && g.index.array;
      const n = g.attributes.position.count, [asp, met] = b.vertices ? acabamentoDe(o.material) : [0, 0];
      for (let c = 0, vezes = o.isInstancedMesh ? o.count : 1; c < vezes; c++) {
        mundo.copy(o.matrixWorld);
        if (b.vertices) cor.copy(o.material.color);
        if (o.isInstancedMesh) {
          o.getMatrixAt(c, copia); mundo.multiply(copia);
          if (o.instanceColor && b.vertices) cor.multiply(new THREE.Color().fromArray(o.instanceColor.array, c * 3));
        }
        const m = mundo.elements, q = normal.getNormalMatrix(mundo).elements, vira = mundo.determinant() < 0, v0 = v;
        for (let i = 0; i < n; i++, v++) {
          const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], a = N[i * 3], e = N[i * 3 + 1], f = N[i * 3 + 2];
          pos[v * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]; pos[v * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; pos[v * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
          const nx = q[0] * a + q[3] * e + q[6] * f, ny = q[1] * a + q[4] * e + q[7] * f, nz = q[2] * a + q[5] * e + q[8] * f, l = Math.hypot(nx, ny, nz) || 1;
          nor[v * 3] = nx / l; nor[v * 3 + 1] = ny / l; nor[v * 3 + 2] = nz / l;
          if (U) { uv[v * 2] = U[i * 2]; uv[v * 2 + 1] = U[i * 2 + 1]; }
          if (tinta) { tinta[v * 3] = cor.r; tinta[v * 3 + 1] = cor.g; tinta[v * 3 + 2] = cor.b; acab[v * 2] = asp; acab[v * 2 + 1] = met; }
        }
        const t = I ? I.length : n;
        for (let i = 0; i < t; i += 3) { // espelhada: a ordem dos vértices inverte
          const a = I ? I[i] : i, e = I ? I[i + 1] : i + 1, f = I ? I[i + 2] : i + 2;
          idx[k++] = v0 + a; idx[k++] = v0 + (vira ? f : e); idx[k++] = v0 + (vira ? e : f);
        }
      }
    }
    return { pos, nor, uv, tinta, acab, idx };
  }

  // Móvel montado (três níveis de grupos e malhas) → blocos de vértices já no lugar, um por lote.
  function blocos(g) {
    const por = new Map();
    g.updateWorldMatrix(true, true);
    g.traverse((o) => {
      if (!o.isMesh || o.isReflector) return;
      const l = loteDe(o.material), chave = `${l.chave} ${o.castShadow} ${o.receiveShadow} ${o.renderOrder}`;
      if (!por.has(chave)) por.set(chave, { chave, material: l.material, vertices: l.vertices, sombra: [o.castShadow, o.receiveShadow], ordem: o.renderOrder, fontes: [], nv: 0, ni: 0 });
      const b = por.get(chave), n = o.isInstancedMesh ? o.count : 1, p = o.geometry.attributes.position.count;
      b.fontes.push(o); b.nv += p * n; b.ni += (o.geometry.index ? o.geometry.index.count : p) * n;
    });
    return [...por.values()].map((b) => { const { fontes, ...resto } = b; void fontes; return { ...resto, ...enche(b) }; });
  }

  // Blocos do mesmo lote, de vários móveis → uma malha.
  const solta = function solta() { this.array = null; }; // a placa já tem a cópia; a do JavaScript pode ir embora
  const CAMPOS = [['position', 'pos', 3], ['normal', 'nor', 3], ['uv', 'uv', 2], ['color', 'tinta', 3], ['acabamento', 'acab', 2]];
  function geometria(lista, campos) {
    const b0 = lista[0], geo = new THREE.BufferGeometry(), nv = lista.reduce((s, b) => s + b.nv, 0), ni = lista.reduce((s, b) => s + b.ni, 0);
    for (const [nome, campo, n] of campos) {
      if (!b0[campo]) continue;
      const a = new Float32Array(nv * n);
      let v = 0; for (const b of lista) { a.set(b[campo], v); v += b[campo].length; }
      geo.setAttribute(nome, new THREE.BufferAttribute(a, n));
    }
    const idx = new Uint32Array(ni);
    let k = 0, v0 = 0; for (const b of lista) { for (let i = 0; i < b.ni; i++) idx[k++] = b.idx[i] + v0; v0 += b.nv; }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    for (const a of [...Object.values(geo.attributes), geo.index]) a.onUpload(solta);
    return geo;
  }
  function malha(lista) {
    const b0 = lista[0], m = new THREE.Mesh(geometria(lista, CAMPOS), b0.material);
    m.castShadow = b0.sombra[0] && b0.material.transparent; // a sombra dos opacos sai da casca
    m.receiveShadow = b0.sombra[1];
    m.renderOrder = b0.ordem;
    m.matrixAutoUpdate = false;
    return m;
  }
  // Um dedo mais para trás que a peça de verdade, para o desenho final sempre passar no teste de profundidade.
  const cascas = new Map(); // lado da face → material
  function casca(lista, sombra) {
    const lado = lista[0].material.side;
    if (!cascas.has(lado)) cascas.set(lado, new THREE.MeshBasicMaterial({ colorWrite: false, side: lado, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    const m = new THREE.Mesh(geometria(lista, CAMPOS.slice(0, 1)), cascas.get(lado));
    m.castShadow = sombra;
    m.renderOrder = -10;
    m.matrixAutoUpdate = false;
    return m;
  }

  return {
    blocos,
    // [[bloco, …] de cada móvel] → malhas juntas
    junta(listas) {
      const por = new Map(), opacos = new Map(), poe = (m, c, b) => { if (!m.has(c)) m.set(c, []); m.get(c).push(b); };
      for (const b of listas.flat()) { poe(por, b.chave, b); if (!b.material.transparent) poe(opacos, `${b.material.side} ${b.sombra[0]}`, b); }
      return [...[...opacos.values()].map((l) => casca(l, l[0].sombra[0])), ...[...por.values()].map(malha)];
    },
    // Figura de quadro que saiu: o lote dela vai junto.
    esquece(textura) { for (const [c, l] of lotes) if (l.map === textura) { l.dispose(); lotes.delete(c); } },
    solta() { for (const l of [...lotes.values(), ...cascas.values()]) l.dispose(); lotes.clear(); cascas.clear(); },
  };
}
