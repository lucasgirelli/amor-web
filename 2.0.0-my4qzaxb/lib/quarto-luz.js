// Luzes do quarto em 3D (1.35.0). As fitas de LED, velas e luminárias não são luzes do three.js: ficam numa lista que o shader
// percorre num laço só. Com RectAreaLight, cada fita engordava o shader de todos os materiais (11 s compilando a primeira Noite, e de
// novo a cada luz a mais ou a menos na nota) e as seis custavam 60% do desenho. Aqui, pôr, tirar ou acender só troca números.
// Do three.js ficam as duas que fazem sombra, sempre ligadas (apagada = intensidade 0, e o shader pula): o sol e a luz do teto.
import * as THREE from '../vendor/three/build/three.module.js';

const MAX = 16; // de cada tipo
const lista = (n, fn) => Array.from({ length: n }, fn);
const v4 = () => new THREE.Vector4(), v3 = () => new THREE.Vector3();

const PARTES = /* glsl */`
uniform int qFitas;
uniform vec4 qFitaMeio[ ${MAX} ]; // meio da fita no mundo; w = meio comprimento
uniform vec3 qFitaEixo[ ${MAX} ]; // sentido da fita
uniform vec3 qFitaLuz[ ${MAX} ];  // para onde ela ilumina
uniform vec3 qFitaCor[ ${MAX} ];
uniform int qFocos;
uniform vec4 qFocoLugar[ ${MAX} ]; // w = alcance
uniform vec4 qFocoCor[ ${MAX} ];   // w = cosseno do cone (só para baixo); -2 = para todo lado

// Luz que chega no ponto p (normal n), as duas no mundo. Da fita, a integral exata de uma linha que ilumina para um lado só.
vec3 luzDoQuarto( const in vec3 p, const in vec3 n ) {
	vec3 soma = vec3( 0.0 );
	for ( int i = 0; i < qFitas; i ++ ) {
		vec3 e = qFitaEixo[ i ], v = qFitaMeio[ i ].xyz - p;
		float t = dot( v, e );
		vec3 w = v - e * t; // do ponto até a linha da fita, no caminho mais curto
		float frente = - dot( qFitaLuz[ i ], w );
		if ( frente > 0.0 ) {
			float d2 = dot( w, w ) + 4e-4, d = sqrt( d2 ), a = t - qFitaMeio[ i ].w, b = t + qFitaMeio[ i ].w;
			float ra = 1.0 / ( d2 + a * a ), rb = 1.0 / ( d2 + b * b );
			float reto = ( b * rb - a * ra + atan( d * ( b - a ), d2 + a * b ) / d ) / ( 2.0 * d2 );
			soma += qFitaCor[ i ] * frente * max( 0.0, dot( n, w ) * reto + dot( n, e ) * 0.5 * ( ra - rb ) );
		}
	}
	for ( int i = 0; i < qFocos; i ++ ) {
		vec3 v = qFocoLugar[ i ].xyz - p;
		float d2 = dot( v, v ), d = sqrt( d2 ), cone = qFocoCor[ i ].w;
		float k = pow2( saturate( 1.0 - pow2( d2 / pow2( qFocoLugar[ i ].w ) ) ) ) / max( d2, 0.01 );
		if ( cone > - 1.5 ) k *= smoothstep( cone, mix( cone, 1.0, 0.9 ), v.y / d );
		soma += qFocoCor[ i ].rgb * k * max( 0.0, dot( n, v ) / d );
	}
	return soma;
}
// Reflexo das fitas em superfície lisa (laca, tampo, piso, couro): GGX no ponto da fita mais perto do raio refletido.
vec3 reflexoDasFitas( const in vec3 p, const in vec3 n, const in vec3 v, const in float aspereza, const in vec3 f0 ) {
	vec3 r = reflect( - v, n ), soma = vec3( 0.0 );
	float a = aspereza * aspereza, a2 = a * a;
	for ( int i = 0; i < qFitas; i ++ ) {
		vec3 e = qFitaEixo[ i ], m = qFitaMeio[ i ].xyz - p;
		float re = dot( r, e ), meio = qFitaMeio[ i ].w;
		vec3 l = m + e * clamp( ( dot( r, m ) * re - dot( e, m ) ) / max( 1.0 - re * re, 1e-4 ), - meio, meio );
		float d2 = max( dot( l, l ), 4e-4 ), d = sqrt( d2 );
		l /= d;
		float nl = dot( n, l ), frente = - dot( qFitaLuz[ i ], l );
		if ( nl > 0.0 && frente > 0.0 ) {
			vec3 h = normalize( l + v );
			float vh = saturate( dot( v, h ) ), q = pow2( saturate( dot( n, h ) ) ) * ( a2 - 1.0 ) + 1.0;
			float ponto = a2 / ( PI * q * q ) * a / min( 1.0, a + meio / d ) * 0.25 / max( vh * vh, 0.1 );
			soma += qFitaCor[ i ] * ( f0 + ( 1.0 - f0 ) * pow( 1.0 - vh, 5.0 ) ) * ( 2.0 * meio * frente * nl / d2 * ponto );
		}
	}
	return soma;
}
`;
const SOMA = /* glsl */`
if ( qFitas + qFocos > 0 ) {
	vec3 qPonto = ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition;
	vec3 qNormal = normalize( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );
	reflectedLight.directDiffuse += luzDoQuarto( qPonto, qNormal ) * BRDF_Lambert( material.diffuseContribution );
	if ( material.roughness < 0.5 ) reflectedLight.directSpecular += reflexoDasFitas( qPonto, qNormal, normalize( cameraPosition - qPonto ), material.roughness, material.specularColorBlended );
}
`;

// Troca que precisa achar o trecho: se uma versão nova do three.js mudar o shader, avisa em vez de sair calada.
function troca(txt, de, para) {
  const novo = txt.replace(de, para);
  if (novo === txt) console.error(`[quarto] o shader do three.js mudou: não achei ${String(de).slice(0, 60)}`);
  return novo;
}
const C = THREE.ShaderChunk;
// a sombra só é lida onde a luz bate de frente e está acesa; textureGrad deixa a placa pular de verdade a leitura
const ACESA = 'if ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 )';
const LUZES = troca(troca(C.lights_fragment_begin, /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (.+) : 1\.0;/g, `${ACESA} if ( receiveShadow ) directLight.color *= $1;`),
  /\bRE_Direct\( directLight,/g, `${ACESA} RE_Direct( directLight,`);
const SOMBRAS = troca(troca(C.shadowmap_pars_fragment, /texture\( shadowMap, (vec3\( shadowCoord\.xy \+ vogelDiskSample\( \d, 5, phi \) \* radius, shadowCoord\.z \)) \)/g, 'textureGrad( shadowMap, $1, vec2( 0.0 ), vec2( 0.0 ) )'),
  'texture( shadowMap, vec4( direction, dp ) )', 'textureGrad( shadowMap, vec4( direction, dp ), vec3( 0.0 ), vec3( 0.0 ) )');
const COMECO = troca(C.lights_pars_begin, /(light\.direction = directionalLight\.direction;\s*light\.visible = )true;/, '$1( light.color != vec3( 0.0 ) );');

// superfície fosca reflete quase a mesma média do ambiente que já foi lida para a cor: não lê de novo
const AMBIENTE = troca(troca(C.lights_fragment_maps, 'irradiance += getIBLIrradiance( geometryNormal );', 'vec3 qAmbiente = getIBLIrradiance( geometryNormal );\nirradiance += qAmbiente;'),
  'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
  'vec3 iblRadiance = qAmbiente * RECIPROCAL_PI;\nif ( material.roughness <= 0.8 ) iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );');

export function criarLuzes() {
  const U = {
    qFitas: { value: 0 }, qFitaMeio: { value: lista(MAX, v4) }, qFitaEixo: { value: lista(MAX, v3) }, qFitaLuz: { value: lista(MAX, v3) }, qFitaCor: { value: lista(MAX, v3) },
    qFocos: { value: 0 }, qFocoLugar: { value: lista(MAX, v4) }, qFocoCor: { value: lista(MAX, v4) },
  };
  let fitas = 0, focos = 0, acesas = false;
  const liga = () => { U.qFitas.value = acesas ? fitas : 0; U.qFocos.value = acesas ? focos : 0; };

  // Vale para todos os materiais iluminados. LOTE (quarto-lote.js): cor, aspereza e metal vêm em cada vértice.
  function aoCompilar(s) {
    Object.assign(s.uniforms, U);
    s.vertexShader = troca(troca(s.vertexShader, '#include <common>', '#include <common>\n#ifdef LOTE\nattribute vec2 acabamento;\nvarying vec2 vAcabamento;\n#endif'),
      '#include <begin_vertex>', '#include <begin_vertex>\n#ifdef LOTE\nvAcabamento = acabamento;\n#endif');
    let f = troca(s.fragmentShader, '#include <common>', '#include <common>\n#ifdef LOTE\nvarying vec2 vAcabamento;\n#endif');
    f = troca(f, '#include <lights_pars_begin>', COMECO + PARTES);
    f = troca(f, '#include <shadowmap_pars_fragment>', SOMBRAS);
    f = troca(f, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n#ifdef LOTE\nroughnessFactor = vAcabamento.x;\nmetalnessFactor = vAcabamento.y;\n#endif');
    f = troca(f, '#include <lights_fragment_maps>', AMBIENTE);
    s.fragmentShader = troca(f, '#include <lights_fragment_begin>', LUZES + SOMA);
  }

  return {
    // Todo material iluminado da cena passa por aqui antes do primeiro desenho.
    prepara(m) {
      if (m.isMeshStandardMaterial && m.onBeforeCompile !== aoCompilar) m.onBeforeCompile = aoCompilar;
      return m;
    },
    // marcas = objetos com userData.led (fita), .vela ou .ponto (luminária), já no lugar
    define(marcas) {
      fitas = focos = 0;
      const p = v3(), n = v3(), e = v3(), q = new THREE.Quaternion(), cor = new THREE.Color();
      for (const o of marcas) {
        o.getWorldPosition(p); o.getWorldQuaternion(q);
        if (o.userData.led) {
          if (fitas === MAX) continue;
          const { cor: c, comprimento, baixo } = o.userData.led, s = baixo ? -1 : 1;
          n.set(0, 0, 1).applyQuaternion(q).setY(0).normalize(); // para longe da parede
          e.set(1, 0, 0).applyQuaternion(q).normalize();
          p.addScaledVector(n, 0.01 * s).setY(p.y + 0.02 * s);
          U.qFitaMeio.value[fitas].set(p.x, p.y, p.z, comprimento / 2);
          U.qFitaEixo.value[fitas].copy(e);
          U.qFitaLuz.value[fitas].copy(n).multiplyScalar(0.35 * s).setY(s).normalize(); // sobe (ou desce) um pouco para fora
          cor.set(c); U.qFitaCor.value[fitas].set(cor.r, cor.g, cor.b).multiplyScalar(28 * 0.05); // brilho × altura da fita
          fitas += 1;
        } else {
          if (focos === MAX) continue;
          const { cor: c, forca, alcance, cone } = o.userData.ponto || { cor: 0xff9a45, forca: 0.35, alcance: 1.6 };
          U.qFocoLugar.value[focos].set(p.x, p.y, p.z, alcance);
          cor.set(c).multiplyScalar(forca); U.qFocoCor.value[focos].set(cor.r, cor.g, cor.b, cone ? Math.cos(cone) : -2);
          focos += 1;
        }
      }
      liga();
    },
    acende(sim) { acesas = sim; liga(); },
  };
}
