// Câmera da aba Quarto (1.37.0). O OrbitControls mexe numa câmera guia, sem amortecimento, e a câmera de verdade persegue a guia com uma
// mola amortecida. A mola é calculada pelo tempo, não pelo quadro: anda igual a 60 ou a 240 Hz, os degraus de 1 pixel do mouse somem e
// a roda aproxima deslizando. (O amortecimento do OrbitControls é por quadro: a 240 Hz quase não existia, e o zoom dele não tem nenhum.)
// Quem desenha é a cena (quarto-cena.js): ela chama passo(dt) uma vez por quadro enquanto a resposta for true.
import * as THREE from '../vendor/three/build/three.module.js';
import { OrbitControls } from '../vendor/three/examples/jsm/controls/OrbitControls.js';

// Quanto a câmera fica atrás da guia, em segundos: com o botão apertado (firme na mão), depois de soltar (desliza até parar) e na roda.
const SEGURA = 0.05, SOLTA = 0.16, RODA = 0.13;
const PARADO = -1; // OrbitControls: nenhum botão apertado (a roda também dispara start e end, mas neste estado)
// estado da mola: [giro, inclinação, ln(distância), alvo x, alvo y, alvo z]; abaixo disto, menos de um décimo de pixel
const FOLGA = [2e-5, 2e-5, 2e-5, 1e-4, 1e-4, 1e-4];

// prende(alvo) → corrige o alvo que saiu do quarto; aoMexer() → a guia andou; calma() → true com "menos movimento" no Windows.
export function criarCamera(cv, { prende, aoMexer, calma }) {
  const camera = new THREE.PerspectiveCamera(42, 1, 0.03, 60), guia = new THREE.PerspectiveCamera(42, 1, 0.03, 60);
  const controls = new OrbitControls(guia, cv);
  controls.enableDamping = false;
  controls.screenSpacePanning = true;
  const alvo = new THREE.Vector3(); // para onde a câmera de verdade olha agora (o da guia é controls.target)
  const x = new Float64Array(6), v = new Float64Array(6), fim = new Float64Array(6);
  const esf = new THREE.Spherical(), aux = new THREE.Vector3();
  let segurando = false;

  // fim ← guia. O giro acumula (não volta de π para -π), senão a câmera daria a volta pelo outro lado.
  function le() {
    esf.setFromVector3(aux.copy(guia.position).sub(controls.target));
    const d = esf.theta - fim[0];
    fim[0] += d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    fim[1] = esf.phi;
    fim[2] = Math.log(Math.max(1e-6, esf.radius));
    controls.target.toArray(fim, 3);
  }
  function levaGuia() { // guia ← fim, dentro dos limites do OrbitControls
    controls.target.fromArray(fim, 3);
    prende(controls.target);
    esf.set(Math.exp(fim[2]), THREE.MathUtils.clamp(fim[1], controls.minPolarAngle, controls.maxPolarAngle), fim[0]).makeSafe();
    guia.position.setFromSpherical(esf).add(controls.target);
    controls.update();
    guia.updateMatrixWorld();
    le();
  }
  function escreve() {
    alvo.fromArray(x, 3);
    camera.position.setFromSpherical(esf.set(Math.exp(x[2]), x[1], x[0])).add(alvo);
    camera.lookAt(alvo);
  }

  controls.addEventListener('change', () => {
    // alvo da órbita fica dentro do quarto (sem "perder" o quarto arrastando); a guia vai junto, para parar no limite sem girar
    aux.copy(controls.target);
    prende(controls.target);
    guia.position.add(aux.subVectors(controls.target, aux));
    guia.updateMatrixWorld(); // o arrasto lateral usa a matriz da guia, que ninguém desenha
    aoMexer();
  });
  // Pegou no meio do deslize: freia logo. Soltou andando: segue na velocidade em que vinha e assenta sem tranco (2v/ω adiante).
  controls.addEventListener('start', () => {
    if (controls.state === PARADO) return;
    segurando = true;
    if (!v.some((n) => Math.abs(n) > 1e-4)) return;
    for (const i of [0, 1, 3, 4, 5]) fim[i] = x[i] + v[i] * SEGURA;
    levaGuia();
  });
  controls.addEventListener('end', () => {
    if (controls.state === PARADO) return;
    segurando = false;
    if (calma()) return;
    le();
    for (const i of [0, 1, 3, 4, 5]) {
      const falta = fim[i] - x[i], mais = v[i] * SOLTA;
      if (falta * mais >= 0 && Math.abs(mais) > Math.abs(falta)) fim[i] = x[i] + mais;
    }
    levaGuia();
    aoMexer();
  });

  return {
    camera, controls, alvo,
    // Anda dt segundos. false = chegou (e está exatamente no lugar).
    passo(dt) {
      le();
      let anda = false;
      for (let i = 0; i < 6; i++) if (Math.abs(fim[i] - x[i]) > FOLGA[i] || Math.abs(v[i]) > FOLGA[i] * 20) anda = true;
      if (!anda || calma()) { x.set(fim); v.fill(0); anda = false; } else {
        for (let i = 0; i < 6; i++) { // mola no amortecimento crítico, solução exata: o tamanho do passo não muda o caminho
          const w = 2 / (i === 2 ? RODA : segurando ? SEGURA : SOLTA), d = x[i] - fim[i], c = (v[i] + w * d) * dt, e = Math.exp(-w * dt);
          x[i] = fim[i] + (d + c) * e;
          v[i] = (v[i] - w * c) * e;
        }
        // solta perto do limite, a mola pode passar dele; no topo, passar do polo viraria a imagem de cabeça para baixo
        const p = THREE.MathUtils.clamp(x[1], Math.max(1e-6, controls.minPolarAngle), controls.maxPolarAngle);
        if (p !== x[1]) { x[1] = p; v[1] = 0; }
      }
      escreve();
      return anda;
    },
    // Põe a câmera num lugar, sem andar até lá.
    poe(pos, para, fov) {
      guia.position.copy(pos); controls.target.copy(para);
      controls.update();
      guia.updateMatrixWorld();
      le(); x.set(fim); v.fill(0);
      this.lente(fov);
      escreve();
    },
    lente(fov) { camera.fov = guia.fov = fov; camera.updateProjectionMatrix(); },
    // Onde ela está ou vai parar.
    get lugar() { return { pos: guia.position.toArray(), alvo: controls.target.toArray(), fov: guia.fov }; },
  };
}
