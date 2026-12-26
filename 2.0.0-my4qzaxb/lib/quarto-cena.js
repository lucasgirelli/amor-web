// Cena 3D da aba Quarto: three.js r188 (WebGL 2), servido pelo main em app://central/vendor/three/.
// Tudo sai do modelo de lib/quarto.js (centímetros → metros). Os móveis são de quarto-moveis.js; aqui ficam as paredes, a luz, a
// câmera, o corte e o clique.
// Vistas: 3D (de fora, por cima; a parede do lado da câmera vira só um rodapé), Planta (de cima) e Dentro (altura dos olhos).
// Luz: Dia (sol entrando pela porta 2) e Noite (as fitas de LED, as luminárias e a luz do teto; quarto-luz.js).
// Peso (1.35.0; medir: scripts/teste-quarto-peso.js): desenha só quando algo muda e para com a aba escondida; as malhas paradas viram
// poucas malhas juntas (quarto-lote.js); o móvel que não mudou na nota não é refeito; os shaders compilam em segundo plano na
// primeira vez e não dependem de quantas luzes há; em PC fraco, a resolução cai só enquanto a câmera anda.
// Fluidez (1.37.0; medir: scripts/teste-quarto-fluidez.js): um desenho por quadro do monitor, e só agenda() chama requestAnimationFrame.
// A câmera e o jeito de ela andar estão em quarto-camera.js.
// Paredes cortadas vão para a camada 1: a câmera não vê, mas a sombra e o espelho continuam vendo.
import { encostado } from './quarto.js';
import { criarCamera } from './quarto-camera.js';
import { criarLotes } from './quarto-lote.js';
import { criarLuzes } from './quarto-luz.js';
import { CM, NA_PAREDE, NO_TETO, OPOSTA, add, box, canvas, criarMoveis, drawPiso, mesh, naParede, tex } from './quarto-moveis.js';
import * as THREE from '../vendor/three/build/three.module.js';
import { RoomEnvironment } from '../vendor/three/examples/jsm/environments/RoomEnvironment.js';

const LAYER_CUT = 1;
const COR_PAREDE = '#ece7de', COR_TETO = '#f3f0ea';
const TAMPAM_A_PLANTA = new Set(['sanca', 'cortineiro', 'ar-condicionado']); // presos no alto: somem na vista de cima

const poucoMovimento = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => document.body.dataset.motion === 'reduce' || poucoMovimento.matches;
const ease = (t) => 1 - (1 - t) ** 3;

export function createScene(host, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.keepBuffer });
  const nitidez = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(nitidez);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping; // mantém o branco dos armários branco (o AgX acinzentava)
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // r188: o PCFSoft saiu; a borda suave vem do shadow.radius
  renderer.shadowMap.autoUpdate = false;
  const cv = renderer.domElement;
  cv.className = 'qt-canvas is-abrindo';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Quarto em 3D. Arraste para girar, use a roda para aproximar.');
  host.append(cv);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  const cam = criarCamera(cv, { prende: prendeAlvo, aoMexer: () => request(), calma: reduced }), { camera, controls } = cam;

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const luzes = criarLuzes(), lotes = criarLotes(luzes.prepara), moveis = criarMoveis({ aniso, prepara: luzes.prepara }), { M, T } = moveis;
  const pisos = new Map(); // cor pedida na nota ('' = a de hoje) → textura das tábuas

  // Luzes com sombra: sempre na cena, porque tirar uma recompilaria tudo. Apagada = intensidade 0 (o shader pula).
  const hemi = new THREE.HemisphereLight(0xfff4e6, 0x3a2418, 0.3);
  const sol = new THREE.DirectionalLight(0xfff0da, 3.2);
  sol.castShadow = true;
  sol.shadow.mapSize.set(1536, 1536); // cobre só o quarto (enquadraSol)
  sol.shadow.bias = -0.0009;
  sol.shadow.normalBias = 0.015;
  sol.shadow.radius = 4;
  sol.shadow.camera.layers.enable(LAYER_CUT);
  const plafonLuz = new THREE.PointLight(0xffe0bc, 0, 0, 2);
  plafonLuz.castShadow = true;
  plafonLuz.shadow.mapSize.set(768, 768); // de cada uma das seis faces
  plafonLuz.shadow.bias = -0.002;
  plafonLuz.shadow.radius = 4.5;
  plafonLuz.shadow.camera.layers.enable(LAYER_CUT);
  scene.add(hemi, sol, sol.target, plafonLuz);

  let model = null;
  let root = null; // tudo do modelo
  const state = { view: '3d', luz: 'dia', paused: false, abrindo: false, sel: null, W: 3, L: 3, H: 2.6, canto: 'noroeste', parede: 'oeste' };
  let grupos = []; // o que some junto: { parede, alto, lados, obj, stub, some }
  let clicaveis = []; // { g: móvel montado (fora da cena), grupo }
  let ceus = []; // céu atrás das portas de vidro
  let brilhos = []; // materiais com brilho próprio: userData.aceso = [de dia, de noite]
  const prontos = new Map(); // móvel já montado, pela linha da nota: o que não mudou não é refeito
  let vez = 0;
  let selBox = null;
  let lost = false;
  let raf = 0; // quadro agendado (nunca mais de um)
  let sujo = false; // algo mudou: desenhar no próximo quadro
  let antes = 0; // hora do quadro anterior do mesmo movimento; 0 = estava parada
  let tween = null;
  const orb = new THREE.Spherical(), aux = new THREE.Vector3(), aux2 = new THREE.Vector3();
  let lastCut = '';

  function soltaRaiz(o) {
    o.traverse((c) => {
      if (c.isReflector || !c.geometry) return; // o espelho é do móvel pronto
      c.geometry.dispose();
      if (c.userData.ownMat) { if (c.material.aoMap) c.material.aoMap.dispose(); c.material.dispose(); }
    });
  }
  function soltaPronto(e) {
    for (const m of e.mats) { if (m.userData.figura) { lotes.esquece(m.map); m.map.dispose(); } m.dispose(); }
    for (const x of e.espelhos) { x.geometry.dispose(); x.dispose(); }
  }

  // AO pintado: cantos das paredes e sombra suave embaixo dos móveis (o three r188 não tem mais SSAO no WebGL).
  function aoPiso(m) {
    const { largura: Wc, comprimento: Lc } = m.quarto, px = 2;
    const c = canvas(Math.round(Wc * px), Math.round(Lc * px)), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.filter = 'blur(7px)';
    for (const it of m.moveis) {
      if (it.y > 3 || NA_PAREDE.has(it.tipo) || NO_TETO.has(it.tipo)) continue;
      const a = { cama: 0.6, mesa: 0.22, 'cadeira-gamer': 0.32, cortina: 0.25, 'armario-espelho': 0.65, 'armario-branco': 0.65, bloco: 0.6, cabeceira: 0.5, nicho: 0.5, tapete: 0.16, colcha: 0, manta: 0 }[it.tipo] ?? 0.4;
      g.fillStyle = `rgba(0,0,0,${a})`;
      const e = it.tipo === 'mesa' ? -4 : 3;
      g.fillRect((it.x - e) * px, (it.z - e) * px, (it.largura + 2 * e) * px, (it.fundo + 2 * e) * px);
    }
    g.filter = 'none';
    const L = 14 * px, cw = c.width, ch = c.height;
    const borda = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
    };
    borda(0, 0, 0, L, 0, 0, cw, L);
    borda(0, ch, 0, ch - L, 0, ch - L, cw, L);
    borda(0, 0, L, 0, 0, 0, L, ch);
    borda(cw, 0, cw - L, 0, cw - L, 0, L, ch);
    return tex(c, { srgb: false });
  }
  // Parede de u0 a u1 (as paredes norte e sul passam por cima dos cantos); cantos internos em u = 0 e u = len.
  function aoParede(u0, u1, len, H) {
    const px = 200, span = u1 - u0, c = canvas(Math.round(span * px), Math.round(H * px)), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const faixa = (x0, y0, x1, y1, a, rx, ry, rw, rh) => {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
    };
    const b = 0.18 * px, t = 0.12 * px, s = 0.16 * px, ch = c.height;
    faixa(0, ch, 0, ch - b, 0.3, 0, ch - b, c.width, b); // rodapé
    faixa(0, 0, 0, t, 0.22, 0, 0, c.width, t); // junto do teto
    const xa = (0 - u0) * px, xb = (len - u0) * px;
    faixa(xa, 0, xa + s, 0, 0.22, xa, 0, s, ch);
    faixa(xb, 0, xb - s, 0, 0.22, xb - s, 0, s, ch);
    const tx = tex(c, { srgb: false });
    tx.repeat.set(1 / span, 1 / H);
    tx.offset.set(-u0 / span, 0);
    return tx;
  }

  // Paredes: cada lado é desenhado no referencial da parede (u ao longo dela, v para cima, z para dentro do quarto).
  function frame(lado, W, L) {
    return {
      norte: { o: [0, 0, 0], r: 0, len: W },
      sul: { o: [W, 0, L], r: Math.PI, len: W },
      leste: { o: [W, 0, 0], r: -Math.PI / 2, len: L },
      oeste: { o: [0, 0, L], r: Math.PI / 2, len: L },
    }[lado];
  }
  // O maior pedaço do vidro que nenhuma cortina cobre: é por ele que o sol entra.
  function vidroLivre(m, p) {
    const ew = p.parede === 'leste' || p.parede === 'oeste';
    let livres = [[p.inicio, p.inicio + p.largura]];
    for (const c of m.moveis) {
      if (c.tipo !== 'cortina' || OPOSTA[c.frente] !== p.parede) continue;
      const c0 = ew ? c.z : c.x, c1 = c0 + (ew ? c.fundo : c.largura);
      livres = livres.flatMap(([i, f]) => (c1 <= i || c0 >= f ? [[i, f]] : [[i, c0], [c1, f]].filter(([x, y]) => y - x > 5)));
    }
    if (!livres.length) return p;
    const [i, f] = livres.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    return { ...p, inicio: i, largura: f - i };
  }
  // vão no referencial da parede: u de a até b
  function vaoU(p, W, L) {
    const i = p.inicio * CM, w = p.largura * CM;
    if (p.parede === 'norte' || p.parede === 'leste') return [i, i + w];
    const len = p.parede === 'sul' ? W : L;
    return [len - i - w, len - i];
  }

  function montaParedes(m, grupo) {
    const W = m.quarto.largura * CM, L = m.quarto.comprimento * CM, H = m.quarto.altura * CM, T0 = m.quarto.parede * CM;
    const ac = m.acabamentos || {};
    const noLugar = (f, o = new THREE.Group()) => { o.position.set(...f.o); o.rotation.y = f.r; return o; };
    for (const lado of ['norte', 'sul', 'leste', 'oeste']) {
      const f = frame(lado, W, L), gr = grupo(lado);
      const ns = lado === 'norte' || lado === 'sul';
      const u0 = ns ? -T0 : 0, u1 = ns ? f.len + T0 : f.len;
      const vaos = m.portas.filter((p) => p.parede === lado).map((p) => {
        const [a, b] = vaoU(p, W, L);
        return { p, a, b, h: Math.min(H - 0.05, p.altura * CM), y0: p.peitoril * CM };
      }).sort((x, y) => x.a - y.a);
      // parede com recortes (porta: entalhe de baixo; janela com peitoril: furo)
      // vão que vai até o canto não deixa um pé de parede de espessura zero: o contorno já começa (ou acaba) na altura dele
      const s = new THREE.Shape(), pts = [], eps = 0.002;
      const portasV = vaos.filter((v) => v.y0 < 0.005);
      if (!portasV.length || portasV[0].a > u0 + eps) pts.push([u0, 0]);
      for (const v of portasV) {
        if (v.a > u0 + eps) pts.push([v.a, 0], [v.a, v.h]); else pts.push([u0, v.h]);
        if (v.b < u1 - eps) pts.push([v.b, v.h], [v.b, 0]); else pts.push([u1, v.h]);
      }
      if (!portasV.length || portasV[portasV.length - 1].b < u1 - eps) pts.push([u1, 0]);
      pts.push([u1, H], [u0, H]);
      pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
      s.closePath();
      for (const v of vaos) if (v.y0 >= 0.005) { const hole = new THREE.Path(); hole.moveTo(v.a, v.y0); hole.lineTo(v.b, v.y0); hole.lineTo(v.b, v.y0 + v.h); hole.lineTo(v.a, v.y0 + v.h); hole.closePath(); s.holes.push(hole); }
      const mat = luzes.prepara(new THREE.MeshStandardMaterial({ color: ac[`parede ${lado}`] || ac.paredes || COR_PAREDE, roughness: 0.92, aoMap: aoParede(u0, u1, f.len, H), aoMapIntensity: 1 }));
      const parede = mesh(new THREE.ExtrudeGeometry(s, { depth: T0, bevelEnabled: false }).translate(0, 0, -T0), mat);
      parede.userData.ownMat = true;
      gr.obj.add(noLugar(f, parede));
      // moldura de gesso no alto, portas e vidros
      const full = noLugar(f);
      add(full,
        box(f.len, 0.12, 0.014, M.teto, f.len / 2, H - 0.06, 0.007, { cast: false }),
        box(f.len, 0.04, 0.035, M.teto, f.len / 2, H - 0.02, 0.0175, { cast: false }),
        box(f.len, 0.015, 0.06, M.teto, f.len / 2, H - 0.0075, 0.03, { cast: false }));
      for (const v of vaos) { const g = buildVao(v, T0, lado); full.add(g); clicaveis.push({ g, grupo: gr }); }
      gr.blocos.push(lotes.blocos(full));
      // rodapé que fica quando a parede é cortada (sem os vãos)
      const stub = noLugar(f);
      let u = u0;
      for (const v of [...vaos.filter((x) => x.y0 < 0.005), { a: u1, b: u1 }]) {
        if (v.a - u > 0.005) add(stub, box(v.a - u, 0.1, T0, M.rodape, (u + v.a) / 2, 0.05, -T0 / 2, { cast: false }));
        u = Math.max(u, v.b);
      }
      gr.blocosStub.push(lotes.blocos(stub));
    }
    // céu logo atrás das portas de vidro (pequeno: de fora, a parede esconde; por trás, a face não aparece)
    ceus = m.portas.filter((x) => x.tipo === 'correr-vidro').map((p) => {
      const f = frame(p.parede, W, L), [a, b] = vaoU(p, W, L), ph = Math.min(H - 0.03, (p.peitoril + p.altura) * CM + 0.3);
      const ceu = new THREE.Mesh(new THREE.PlaneGeometry(b - a + 1.1, ph + 0.15), M.ceu);
      ceu.position.set((a + b) / 2, (ph + 0.15) / 2 - 0.15, -T0 - 0.45);
      const fora = add(noLugar(f), ceu, box(b - a + 1.1, 0.02, 0.5, M.varanda, (a + b) / 2, -0.012, -T0 - 0.25, { cast: false })); // e o piso da varanda
      const g = add(new THREE.Group(), ...lotes.junta([lotes.blocos(fora)]));
      root.add(g);
      return g;
    });
    const teto = mesh(new THREE.PlaneGeometry(W, L), M.teto, { cast: false, receive: true });
    teto.rotation.x = Math.PI / 2;
    teto.position.set(W / 2, H, L / 2);
    grupo('teto').blocos.push(lotes.blocos(teto));
  }

  // Porta de correr de madeira (folha no lado de dentro, trilho aparente) ou de vidro (duas folhas no vão).
  function buildVao(v, T, lado) {
    const g = new THREE.Group(), w = v.b - v.a, h = v.h, cx = (v.a + v.b) / 2;
    const pintada = moveis.comCor(v.p), M = pintada.M; // eslint-disable-line no-shadow
    daVez.push(...pintada.mats);
    g.userData.item = { ...v.p, kind: 'porta', lado };
    if (v.y0 < 0.005) add(g, box(w, 0.02, T, M.varanda, cx, -0.0105, -T / 2, { cast: false })); // soleira
    if (v.p.tipo === 'correr-vidro') {
      const zc = -T / 2;
      add(g,
        box(0.045, h, 0.07, M.aluminioEscuro, v.a + 0.0225, v.y0 + h / 2, zc),
        box(0.045, h, 0.07, M.aluminioEscuro, v.b - 0.0225, v.y0 + h / 2, zc),
        box(w, 0.045, 0.07, M.aluminioEscuro, cx, v.y0 + h - 0.0225, zc),
        box(w, 0.03, 0.09, M.aluminioEscuro, cx, v.y0 + 0.015, zc));
      const fw = w / 2 + 0.02;
      [[v.a + fw / 2 + 0.02, zc + 0.016], [v.b - fw / 2 - 0.02, zc - 0.016]].forEach(([x, z]) => {
        add(g,
          box(0.035, h - 0.08, 0.025, M.aluminioEscuro, x - fw / 2 + 0.0175, v.y0 + h / 2, z),
          box(0.035, h - 0.08, 0.025, M.aluminioEscuro, x + fw / 2 - 0.0175, v.y0 + h / 2, z),
          box(fw, 0.035, 0.025, M.aluminioEscuro, x, v.y0 + 0.055, z),
          box(fw, 0.035, 0.025, M.aluminioEscuro, x, v.y0 + h - 0.055, z));
        const vid = mesh(new THREE.PlaneGeometry(fw - 0.06, h - 0.15), M.vidro, { cast: false, receive: false });
        vid.position.set(x, v.y0 + h / 2, z);
        vid.renderOrder = 2;
        g.add(vid);
      });
    } else {
      // folha corre para o lado de u menor (porta 1: para o lado da mesa); puxador na outra ponta
      add(g, box(w + 0.06, h + 0.005, 0.035, M.portaMadeira, cx, h / 2 + 0.0075, 0.04));
      add(g, box(0.022, 0.2, 0.006, M.cinzaEscuro, v.b - 0.035, 1.02, 0.0585, { cast: false }));
      add(g, box(2 * w + 0.06, 0.035, 0.03, M.aluminio, v.a, h + 0.035, 0.02));
    }
    return g;
  }

  // Móvel montado e com os vértices no lugar. Fica guardado pela linha da nota: Normal ↔ Reformado e cada edição só refazem o que mudou.
  let daVez = []; // materiais das portas deste modelo (as portas são refeitas sempre)
  function pronto(it, m, ordem) {
    const { reforma, medida, ...dados } = it, mod = m.modelos.get(it.tipo), fig = it.imagem ? m.imagens.get(it.imagem) : null;
    void reforma; void medida;
    const chave = JSON.stringify([dados, ordem, mod ? mod.versao : '', fig ? fig.versao : '', m.quarto.altura]);
    let e = prontos.get(chave);
    if (!e) {
      const { g, mats } = moveis.monta(it, m, ordem), marcas = [], espelhos = [];
      g.traverse((o) => { const u = o.userData; if (o.isReflector) espelhos.push(o); else if (u.led || u.vela || u.ponto || u.lustre) marcas.push(o); });
      for (const x of espelhos) { const mundo = x.matrixWorld.clone(); x.removeFromParent(); mundo.decompose(x.position, x.quaternion, x.scale); x.getReflectionCamera(camera).layers.enable(LAYER_CUT); }
      e = { g, mats, marcas, espelhos, blocos: lotes.blocos(g) };
      prontos.set(chave, e);
    }
    e.vez = vez;
    return e;
  }

  // A sombra do sol cobre o quarto justo, visto da luz: mais definição com menos memória.
  function enquadraSol(de, alvo) {
    const { W, L, H } = state, c = sol.shadow.camera, caixa = new THREE.Box3(), f = 0.2; // folga: a parede e a varanda também fazem sombra
    sol.position.copy(de);
    sol.target.position.copy(alvo);
    c.position.copy(de); c.lookAt(alvo); c.updateMatrixWorld();
    for (const x of [0, W]) for (const y of [0, H]) for (const z of [0, L]) caixa.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(c.matrixWorldInverse));
    Object.assign(c, { left: caixa.min.x - f, right: caixa.max.x + f, bottom: caixa.min.y - f, top: caixa.max.y + f, near: Math.max(0.1, -caixa.max.z - f), far: -caixa.min.z + f });
    c.updateProjectionMatrix();
  }

  function setModel(m) {
    const velha = root, velhos = daVez;
    model = m;
    vez += 1;
    clearSel();
    root = new THREE.Group();
    daVez = [];
    clicaveis = [];
    const por = new Map(), marcas = [];
    const grupo = (parede, alto = false, lados = []) => {
      const chave = `${parede} ${alto} ${lados}`;
      if (!por.has(chave)) por.set(chave, { parede, alto, lados, obj: new THREE.Group(), stub: new THREE.Group(), blocos: [], blocosStub: [], some: false });
      return por.get(chave);
    };
    const ac = m.acabamentos || {};
    M.teto.color.set(ac.teto || COR_TETO);
    const W = m.quarto.largura * CM, L = m.quarto.comprimento * CM, H = m.quarto.altura * CM;
    Object.assign(state, { W, L, H });
    // piso
    const corPiso = ac.piso || '';
    if (!pisos.has(corPiso)) pisos.set(corPiso, tex(drawPiso(corPiso), { repeat: [1, 1], aniso }));
    const texPiso = pisos.get(corPiso);
    texPiso.repeat.set(W, L);
    const piso = mesh(new THREE.PlaneGeometry(W, L), luzes.prepara(new THREE.MeshStandardMaterial({ map: texPiso, roughness: 0.32, aoMap: aoPiso(m), aoMapIntensity: 1 })), { cast: false, receive: true });
    piso.userData.ownMat = true;
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(W / 2, 0, L / 2);
    root.add(piso);
    montaParedes(m, grupo);
    let monitores = 0;
    for (const it of m.moveis) {
      const e = pronto(it, m, it.tipo === 'monitor' ? monitores++ : 0);
      e.g.userData.item = { ...it, kind: 'movel' };
      // móvel alto encostado numa parede: visto por trás, vira rodapé junto com ela
      const lados = it.altura >= 150 && it.y < 40 ? encostado(it, m.quarto) : [];
      const gr = NO_TETO.has(it.tipo) ? grupo('teto') : naParede(it, m) ? grupo(OPOSTA[it.frente], TAMPAM_A_PLANTA.has(it.tipo)) : grupo('', it.y >= 150, lados);
      if (gr.lados.length) gr.blocosStub.push(lotes.blocos(box(it.largura * CM, 0.1, it.fundo * CM, M.rodape, (it.x + it.largura / 2) * CM, 0.05, (it.z + it.fundo / 2) * CM, { cast: false })));
      gr.blocos.push(e.blocos);
      add(gr.obj, ...e.espelhos);
      marcas.push(...e.marcas);
      clicaveis.push({ g: e.g, grupo: gr });
    }
    grupos = [...por.values()];
    for (const g of grupos) {
      add(g.obj, ...lotes.junta(g.blocos)); add(g.stub, ...lotes.junta(g.blocosStub));
      g.blocos = g.blocosStub = null;
      g.stub.visible = false;
      root.add(g.obj, g.stub);
    }
    if (velha) { scene.remove(velha); soltaRaiz(velha); }
    for (const x of velhos) x.dispose();
    for (const [chave, e] of prontos) if (e.vez < vez - 4) { soltaPronto(e); prontos.delete(chave); }
    scene.add(root);
    root.updateMatrixWorld(true);
    const acesos = new Set();
    root.traverse((o) => { if (o.material && o.material.userData.aceso) acesos.add(o.material); });
    brilhos = [...acesos];
    // luzes no tamanho deste quarto
    luzes.define(marcas.filter((o) => !o.userData.lustre));
    plafonLuz.position.set(W / 2, H - 0.16, L / 2);
    const pl = m.moveis.find((x) => x.tipo === 'plafon'), lustre = marcas.find((o) => o.userData.lustre);
    if (pl) plafonLuz.position.set((pl.x + pl.largura / 2) * CM, pl.y * CM - 0.08, (pl.z + pl.fundo / 2) * CM);
    else if (lustre) lustre.getWorldPosition(plafonLuz.position); // o pendente faz a luz do teto
    const vidro = m.portas.find((p) => p.tipo === 'correr-vidro');
    const alvo = new THREE.Vector3(W * 0.33, 0, L * 0.68);
    const de = new THREE.Vector3(-3.4, 3.3, 0.6);
    if (vidro) {
      const f = frame(vidro.parede, W, L), [a, b] = vaoU(vidroLivre(m, vidro), W, L), mid = (a + b) / 2;
      const o = new THREE.Vector3(...f.o), ud = new THREE.Vector3(Math.cos(f.r), 0, -Math.sin(f.r)), nd = new THREE.Vector3(Math.sin(f.r), 0, Math.cos(f.r));
      alvo.copy(o).addScaledVector(ud, mid + 0.15).addScaledVector(nd, 0.95);
      de.copy(alvo).addScaledVector(nd, -3.6).addScaledVector(ud, -0.7).setY(3.1);
    }
    enquadraSol(de, alvo);
    lastCut = '';
    applyLuz();
    if (!camera.userData.placed) { setView(state.view, true); camera.userData.placed = true; }
    renderer.shadowMap.needsUpdate = true;
    request();
  }

  // Corte automático: a parede entre a câmera e o quarto vira rodapé, com os armários encostados nela (de fora só se
  // veriam as costas deles, tampando o quarto); acima do teto, o teto some.
  // Na planta, saem também os itens do alto (sanca, cortineiro, ar), que cobririam a cama e a cortina.
  // O céu atrás da porta de vidro só aparece com a câmera dentro do quarto (de fora ele sobraria atrás da parede).
  function updateCut() {
    if (!model) return;
    const p = camera.position, { W, L, H } = state, e = 0.02;
    const cut = { norte: p.z < -e, sul: p.z > L + e, oeste: p.x < -e, leste: p.x > W + e, teto: p.y > H - e };
    const plan = state.view === 'planta' && !tween;
    const inside = p.x > 0 && p.x < W && p.z > 0 && p.z < L && p.y < H;
    const key = JSON.stringify(cut) + plan + inside;
    if (key === lastCut) return;
    lastCut = key;
    for (const g of grupos) {
      g.some = !!cut[g.parede] || (g.alto && plan) || g.lados.some((l) => cut[l]);
      g.obj.traverse((o) => o.layers.set(g.some ? LAYER_CUT : 0));
      g.stub.visible = g.parede ? !!cut[g.parede] : g.some;
    }
    for (const s of ceus) s.visible = inside;
  }

  // Troca suave: a imagem de agora fica por cima e some enquanto a nova já está pronta embaixo (luz, Normal e Reformado,
  // mudança na nota). O desenho novo sai na mesma tarefa, então nunca aparece um quadro vazio.
  function suave(fn) {
    if (!model || state.paused || state.abrindo || lost || reduced() || !cv.width) { fn(); return; }
    render();
    const c = canvas(cv.width, cv.height);
    c.className = 'qt-fade';
    c.getContext('2d').drawImage(cv, 0, 0);
    c.style.width = cv.style.width;
    c.style.height = cv.style.height;
    host.querySelectorAll('.qt-fade').forEach((x) => x.remove());
    host.append(c);
    fn();
    render();
    c.addEventListener('transitionend', () => c.remove());
    setTimeout(() => c.remove(), 900);
    requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add('is-out')));
  }

  // Primeira vez: os móveis e as texturas vão em fatias, os shaders compilam em segundo plano (o app não trava) e o quarto aparece
  // esmaecendo. Se a nota mudar no meio, vale a última (pedido).
  let pedido = null, fim = false;
  async function emFatias(lista, faz) {
    let t = performance.now();
    for (const x of lista) {
      faz(x);
      if (performance.now() - t < 10) continue;
      await new Promise((r) => setTimeout(r, 0));
      if (fim) return;
      t = performance.now();
    }
  }
  async function abre(m) {
    state.abrindo = true;
    pedido = m;
    let monitores = 0;
    await emFatias(m.moveis, (it) => pronto(it, m, it.tipo === 'monitor' ? monitores++ : 0));
    if (fim) return;
    setModel(pedido);
    updateCut();
    try { await renderer.compileAsync(scene, camera); } catch (err) { console.error('[quarto] shaders:', err); }
    if (fim) return;
    const texturas = new Set();
    root.traverse((o) => { if (o.material) for (const n of ['map', 'bumpMap', 'emissiveMap', 'aoMap']) if (o.material[n]) texturas.add(o.material[n]); });
    await emFatias(texturas, (x) => renderer.initTexture(x));
    if (fim || lost) return;
    state.abrindo = false;
    if (pedido !== model) setModel(pedido);
    render();
    agenda(); // se ele já arrastou enquanto montava, a câmera anda agora
    cv.classList.remove('is-abrindo');
    if (opts.onPronto) opts.onPronto();
  }

  // Resolução: cheia. Se a placa não acompanha o monitor (sem exigir mais de 90 quadros por segundo), cai o quanto precisa, só enquanto a
  // câmera anda, e volta quando ela para. O custo segue a área: para o quadro cair à metade do tempo, a escala vai a 0,7.
  // Conta só quadros seguidos do mesmo movimento (cliques espaçados da roda pareciam um PC lento e borravam a imagem). E se baixar não
  // encurtou o quadro, quem segura não é a placa (um jogo aberto com FreeSync muda o ritmo do monitor): volta e espera para tentar de novo.
  const ritmo = { escala: 1, agora: 1, n: 0, soma: 0, tela: 0, antes: null, espera: 0 };
  function resolucao(f) {
    if (f === ritmo.agora) return;
    ritmo.agora = f;
    renderer.setPixelRatio(nitidez * f);
  }
  function comecaMedida() { // a câmera saiu do repouso: tenta mais nítido outra vez
    Object.assign(ritmo, { n: 0, soma: 0, tela: 1 / 60, antes: null, escala: Math.min(1, Math.round((ritmo.escala + 0.1) * 100) / 100) });
  }
  function mede(dt, t) {
    ritmo.n += 1; ritmo.soma += dt;
    ritmo.tela = Math.min(ritmo.tela, Math.max(0.004, dt)); // o menor intervalo é o do monitor
    if (ritmo.n < 4 || ritmo.soma < 0.18) return;
    const media = ritmo.soma / ritmo.n, meta = Math.max(ritmo.tela, 1 / 90), foi = ritmo.antes;
    ritmo.n = ritmo.soma = 0;
    ritmo.antes = null;
    if (foi && media > foi.media * 0.9) { ritmo.escala = foi.escala; ritmo.espera = t + 15000; return; }
    if (media < meta * 1.25 || ritmo.escala <= 0.5 || t < ritmo.espera) return;
    ritmo.antes = { media, escala: ritmo.escala };
    ritmo.escala = Math.max(0.5, Math.round(ritmo.escala * Math.max(0.6, Math.sqrt((meta * 0.9) / media)) * 100) / 100);
  }

  function render() {
    updateCut();
    renderer.render(scene, camera);
  }
  // O único lugar que pede quadro. Pedir outro com um já pedido dobrava os desenhos a cada quadro (1, 2, 4, 8… até 70 por quadro): da
  // 1.29.0 à 1.36.0, girar a câmera caía para 13 a 40 quadros por segundo num monitor de 240 Hz.
  function agenda() { if (!raf && !state.paused && !state.abrindo) raf = requestAnimationFrame(quadro); }
  function request() { sujo = true; agenda(); }
  function quadro(t) {
    raf = 0;
    if (state.paused || state.abrindo) { antes = 0; return; }
    const dt = antes ? Math.min(0.05, (t - antes) / 1000) : 0.004; // saindo do repouso não há quadro anterior: um passo curto
    const anda = tween ? transicao(t) : cam.passo(dt);
    if (anda) {
      if (antes) mede(dt, t); else comecaMedida();
      resolucao(ritmo.escala);
    } else { if (antes) sujo = true; resolucao(1); } // parou agora: o último quadro, no lugar certo e na resolução cheia
    antes = anda ? t : 0;
    if (anda || sujo) { sujo = false; render(); }
    if (anda) agenda();
  }
  // Troca de vista: a câmera anda sozinha, em órbita (os limites de distância da vista nova só valem no fim). false = chegou.
  function transicao(t) {
    const k = THREE.MathUtils.clamp((t - tween.t0) / tween.ms, 0, 1), e = ease(k);
    cam.lente(tween.f0 + (tween.f1 - tween.f0) * e);
    cam.alvo.lerpVectors(tween.q0, tween.q1, e);
    orb.set(tween.s0.radius + (tween.s1.radius - tween.s0.radius) * e, tween.s0.phi + (tween.s1.phi - tween.s0.phi) * e, tween.s0.theta + tween.giro * e);
    camera.position.setFromSpherical(orb).add(cam.alvo);
    camera.lookAt(cam.alvo);
    if (k < 1) return true;
    const { pos, target, fov } = tween.d;
    tween = null;
    controls.enabled = true;
    cam.poe(aux.fromArray(pos), aux2.fromArray(target), fov);
    return false;
  }
  function prendeAlvo(t) {
    if (state.view === 'dentro') return;
    const { W, L, H } = state;
    t.set(THREE.MathUtils.clamp(t.x, -0.5, W + 0.5), THREE.MathUtils.clamp(t.y, 0, H), THREE.MathUtils.clamp(t.z, -0.5, L + 0.5));
  }

  function viewDef(name) {
    const { W, L, H } = state;
    const asp = THREE.MathUtils.clamp(camera.aspect || 1.2, 0.55, 2);
    if (name === 'planta') return { pos: [W / 2, (Math.max(W, L / Math.min(1, asp)) * 2.35), L / 2 + 0.001], target: [W / 2, 0, L / 2], fov: 34 };
    if (name === 'dentro') {
      // em pé no quarto, olhando para uma parede (como as fotos 01 a 04); arrastar gira a cabeça no lugar
      const [px, pz, ax, az] = {
        oeste: [0.72, 0.55, 0.074, 0.68], norte: [0.56, 0.75, 0.42, 0], sul: [0.44, 0.24, 0.55, 1], leste: [0.42, 0.62, 1, 0.42],
      }[state.parede];
      const pos = new THREE.Vector3(W * px, 1.6, L * pz);
      const dir = new THREE.Vector3(W * ax - pos.x, 1.05 - pos.y, L * az - pos.z).normalize();
      return { pos: pos.toArray(), target: pos.clone().addScaledVector(dir, 0.05).toArray(), fov: 66 };
    }
    // de fora e de cima, por um canto. Noroeste (padrão): armários e espelho de frente; a aba reformada escolhe o canto de
    // onde a parede mudada aparece
    const c = new THREE.Vector3(W / 2, 0.7, L / 2);
    const d = (Math.max(W, L, H) * 2.12) / Math.min(1, asp);
    const sx = /deste$/.test(state.canto) ? 1 : -1, sz = /^su/.test(state.canto) ? 1 : -1;
    const pos = c.clone().addScaledVector(new THREE.Vector3(0.5 * sx, 0.74, 0.45 * sz).normalize(), d);
    return { pos: pos.toArray(), target: c.toArray(), fov: 38 };
  }
  function setView(name, instant = false) {
    state.view = ['3d', 'planta', 'dentro'].includes(name) ? name : '3d';
    const d = viewDef(state.view);
    const inside = state.view === 'dentro', plan = state.view === 'planta';
    controls.enableZoom = !inside;
    controls.enablePan = !inside;
    controls.enableRotate = !plan;
    controls.rotateSpeed = inside ? -0.32 : 0.9;
    controls.minDistance = inside ? 0.01 : 1.2;
    controls.maxDistance = inside ? 0.2 : 16;
    controls.minPolarAngle = inside ? 0.35 : 0;
    controls.maxPolarAngle = inside ? 2.7 : 1.48;
    if (instant || reduced() || !model) {
      tween = null;
      controls.enabled = true;
      cam.poe(aux.fromArray(d.pos), aux2.fromArray(d.target), d.fov);
      request();
      return;
    }
    // a câmera anda em órbita (gira pelo lado mais curto), em vez de atravessar o quarto em linha reta
    const q0 = cam.alvo.clone(), q1 = new THREE.Vector3(...d.target);
    const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(q0)), s1 = new THREE.Spherical().setFromVector3(new THREE.Vector3(...d.pos).sub(q1));
    const giro = THREE.MathUtils.euclideanModulo(s1.theta - s0.theta + Math.PI, Math.PI * 2) - Math.PI;
    tween = { t0: performance.now(), ms: 700, q0, q1, s0, s1, giro, f0: camera.fov, f1: d.fov, d };
    controls.enabled = false;
    request();
  }

  function applyLuz() {
    const dia = state.luz === 'dia';
    sol.intensity = dia ? 3.2 : 0;
    plafonLuz.intensity = dia ? 0 : 4.5;
    hemi.intensity = dia ? 0.32 : 0.05;
    scene.environmentIntensity = dia ? 0.78 : 0.1;
    luzes.acende(!dia);
    for (const x of brilhos) x.emissiveIntensity = x.userData.aceso[dia ? 0 : 1];
    M.ceu.map = dia ? T.ceuDia : T.ceuNoite;
    renderer.toneMappingExposure = dia ? 1 : 1.12;
  }
  function setLuz(mode) {
    const nova = mode === 'noite' ? 'noite' : 'dia';
    if (nova === state.luz) return;
    suave(() => { state.luz = nova; applyLuz(); });
    request();
  }

  // Seleção: clique sem arrastar escolhe o item; clique no vazio limpa.
  const ray = new THREE.Raycaster();
  let down = null;
  function clearSel() {
    if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox.material.dispose(); selBox = null; }
    state.sel = null;
  }
  function selColor() {
    const v = getComputedStyle(host).getPropertyValue('--pen').trim();
    try { return new THREE.Color(v || '#2340C8'); } catch { return new THREE.Color('#2340C8'); }
  }
  function select(obj) {
    clearSel();
    if (obj) {
      const b = new THREE.Box3().setFromObject(obj, true);
      selBox = new THREE.Box3Helper(b, selColor());
      selBox.material.depthTest = false;
      selBox.material.transparent = true;
      selBox.renderOrder = 10;
      scene.add(selBox);
      state.sel = obj.userData.item;
    }
    if (opts.onSelect) opts.onSelect(state.sel);
    request();
  }
  function selectId(id) {
    const achado = clicaveis.find((x) => x.g.userData.item && x.g.userData.item.id === id), g = achado && achado.g;
    select(g || null);
    return !!g;
  }
  function onDown(e) { down = { x: e.clientX, y: e.clientY }; }
  function onUp(e) {
    if (!down || e.button !== 0) { down = null; return; }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 5 || tween) return;
    const r = cv.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = ray.intersectObjects(clicaveis.filter((x) => !x.grupo.some).map((x) => x.g), true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.item) o = o.parent;
      if (o) { select(o); return; }
    }
    select(null);
  }
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointerup', onUp);

  // tamanho
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (model && !state.abrindo && !state.paused) render(); // mudar o tamanho apaga o desenho: o novo sai na mesma tarefa
    request();
  }
  let filaTamanho = 0;
  const ro = new ResizeObserver(() => { if (!filaTamanho) filaTamanho = requestAnimationFrame(() => { filaTamanho = 0; if (!fim) resize(); }); });
  ro.observe(host);

  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (fim) return; lost = true; if (opts.onError) opts.onError('O desenho 3D parou (a placa de vídeo reiniciou). Troque de aba e volte para redesenhar.'); });
  cv.addEventListener('webglcontextrestored', () => { if (!fim && opts.onVolta) opts.onVolta(); }); // os desenhos já foram soltos: a aba refaz a cena

  setView('3d', true);
  resize();

  return {
    setModel: (m) => { if (!pedido) abre(m); else if (state.abrindo) pedido = m; else suave(() => setModel(m)); },
    setView: (v) => setView(v),
    // Vira as vistas 3D e Dentro para um lado do quarto ({ canto, parede } de ondeMuda em lib/quarto.js).
    olhar(foco) {
      Object.assign(state, foco);
      if (model && state.view !== 'planta') setView(state.view, state.paused);
    },
    setLuz,
    selectId,
    clear: () => select(null),
    pause(p) {
      state.paused = !!p;
      if (!state.paused) { resize(); request(); } else if (raf) { cancelAnimationFrame(raf); raf = antes = 0; }
    },
    retheme() { if (selBox) selBox.material.color.copy(selColor()); request(); },
    // Onde a câmera está, para a aba fechar a cena escondida e reabrir no mesmo lugar.
    get camera() {
      const { pos, target, fov } = tween ? tween.d : {}, l = cam.lugar;
      return { view: state.view, canto: state.canto, parede: state.parede, pos: pos || l.pos, alvo: target || l.alvo, fov: fov || l.fov };
    },
    set camera(c) {
      Object.assign(state, { canto: c.canto, parede: c.parede });
      setView(c.view, true);
      cam.poe(aux.fromArray(c.pos), aux2.fromArray(c.alvo), c.fov);
      camera.userData.placed = true;
    },
    renderNow() { render(); },
    // Câmera num ponto qualquer, para as fotos de teste (metros). A próxima troca de vista volta ao normal.
    setCamera(pos, alvo, fov) {
      setView('3d', true);
      controls.minDistance = 0;
      cam.poe(aux.fromArray(pos), aux2.fromArray(alvo), fov);
      request();
    },
    stats() {
      let meshes = 0; scene.traverse((o) => { if (o.isMesh) meshes += 1; });
      return { meshes, itens: clicaveis.length, view: state.view, luz: state.luz, sel: state.sel ? state.sel.id : null, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programas: renderer.info.programs.length, escala: ritmo.escala, lost, cut: lastCut, w: cv.width, h: cv.height };
    },
    get aberta() { return !!model && !state.abrindo; },
    get view() { return state.view; },
    get luz() { return state.luz; },
    interno: { THREE, renderer, scene, camera, controls, clicaveis: () => clicaveis }, // só para os testes (scripts/teste-quarto-*.js)
    destroy() {
      fim = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener('pointerdown', onDown);
      cv.removeEventListener('pointerup', onUp);
      controls.dispose();
      cv.remove();
      if (lost) return; // a placa reiniciou: o que estava nela já não existe
      clearSel();
      if (root) soltaRaiz(root);
      root = null;
      for (const e of prontos.values()) soltaPronto(e);
      for (const x of daVez) x.dispose();
      lotes.solta(); moveis.solta();
      for (const t of pisos.values()) t.dispose();
      for (const l of [sol, plafonLuz]) l.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // devolve a memória da placa na hora
    },
  };
}
