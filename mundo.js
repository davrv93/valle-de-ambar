// Valle de Ámbar: el héroe 3D hecho con IA, ahora para recorrerlo a pie.
//
// Un valle de un kilómetro de lado con lomas, un lago, arboledas y siete piedras por descubrir. Se camina,
// se corre y se salta en tercera persona; la cámara gira alrededor del personaje. El ambiente es el de la
// escena de cine (cine.html): cielo de una foto HDRI real, suelo, rocas y árboles fotoescaneados
// (Poly Haven, CC0), pasto instanciado, niebla dorada, tono ACES y grano.
//
// Parámetros de la URL, para pruebas: calidad=alta|media|baja, entrar=1 (sin portada), pos=x,z,
// rumbo=grados, camyaw=grados, campitch=grados, dist=metros, auto=x,y[,correr] (palanca fija), hud=0.
//
// Rendimiento: igual que en la escena de cine, lo cercano se pinta primero, el desenfoque y el resplandor
// van a media resolución, lo que no entra en cuadro no se dibuja y el nivel de calidad se elige midiendo
// el equipo al cargar.

import { activarDQ, parcheDQ } from './dqs.js';
import * as THREE from 'three';
import { FullScreenQuad } from './vendor/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { crearMundo, MUNDO, PASO, LADO, LADO_MAPA, NIVEL_AGUA } from './terreno.js';
import { crearPeces } from './peces.js';
import { crearMandos } from './mandos.js';
import { crearSonido } from './sonido.js';
import { crearCombate } from './combate.js';
import { crearKaronte } from './karonte.js';
import { crearGalaxias } from './galaxias.js';
import { crearFisica } from './fisica.js';
import { raicesDePelo, crearMechones } from './mechones.js';
import { crearBrazos, quitarBrazos } from './brazos.js';
import { crearHistoria } from './historia.js';
import { crearMapa } from './mapa.js';
import { crearRival } from './rival.js';

const q = new URLSearchParams(location.search);
const rad = THREE.MathUtils.degToRad;
const lienzo = document.getElementById('lienzo');
const aviso = document.getElementById('aviso');
const el = id => document.getElementById(id);
const suavizar = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const acotar = (x, a, b) => Math.min(b, Math.max(a, x));
const envolver = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };

// ------------------------------------------------------------------ calidad
const tactil = matchMedia('(pointer: coarse)').matches;
// `lejos` es hasta dónde se dibujan rocas, arbustos y árboles; `arbolCerca`, hasta dónde va el árbol completo.
const NIVELES = {
  alta:  { dpr: 2,   pixeles: 2.6e6, msaa: 4, hojas: [1, 1, 1],          dof: 24, sombra: 2048, motas: 520, lejos: 520, arbolCerca: 62, aberracion: true,  paja: 0.18 },
  media: { dpr: 1.5, pixeles: 1.4e6, msaa: 2, hojas: [0.7, 0.5, 0.4],    dof: 12, sombra: 1024, motas: 300, lejos: 400, arbolCerca: 38, aberracion: true,  paja: 0.5 },
  baja:  { dpr: 1,   pixeles: 0.7e6, msaa: 2, hojas: [0.45, 0.25, 0.15], dof: 0,  sombra: 1024, motas: 140, lejos: 300, arbolCerca: 22, aberracion: false, paja: 0.68 },
  // Para gráficas integradas viejas: sin resplandor, sin suavizado de bordes, suelo de una sola textura por material.
  minima: { dpr: 1, pixeles: 0.42e6, msaa: 0, hojas: [0.3, 0.14, 0.08], dof: 0, sombra: 512, motas: 60, lejos: 210, arbolCerca: 0, aberracion: false, paja: 0.8, simple: true },
};
const HOJAS = [70000, 80000, 90000];                 // hojas de pasto por capa (cerca, media distancia, fondo)
const calidadPedida = NIVELES[q.get('calidad')] ? q.get('calidad') : null;
let nivelNombre = calidadPedida || 'media', nivel = NIVELES[nivelNombre];
const pocaMemoria = q.get('memoria') === 'poca' || (q.get('memoria') !== 'toda' && (tactil || (navigator.deviceMemory || 8) <= 4));
const quietud = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Dos lugares: el Valle de Ámbar (dorado, al atardecer) y la Laguna de Colores (?mundo=laguna).
const LUGAR = q.get('mundo') === 'laguna' ? 'laguna' : 'valle', LAGUNA = LUGAR === 'laguna';

// ------------------------------------------------------------------ base
const render = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
render.toneMapping = THREE.NoToneMapping;
render.shadowMap.enabled = true;
render.shadowMap.type = THREE.PCFSoftShadowMap;
render.setClearColor(0x000000, 1);

const escena = new THREE.Scene();
const camara = new THREE.PerspectiveCamera(50, 1, 0.12, 2200);

let semilla = 20261220;
const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 4294967296);
const entre = (a, b) => a + (b - a) * azar();

// ------------------------------------------------------------------ carga
const cargador = new THREE.TextureLoader();
let pedidos = 0, llegados = 0;
const contar = promesa => {
  pedidos++;
  return promesa.then(v => { llegados++; aviso.textContent = `Cargando el valle… ${Math.round(100 * llegados / pedidos)} %`; return v; });
};
function textura(nombre, { color = false, repetir = false, mip = true, grande = false } = {}) {
  return contar(cargador.loadAsync((grande && pocaMemoria ? 'datos/chico/' : 'datos/') + nombre)).then(t => {
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    t.anisotropy = 8;
    return t;
  });
}
const json = nombre => contar(fetch(`datos/${nombre}.json`).then(r => r.json()));
const binario = nombre => contar(fetch('datos/' + nombre).then(r => r.arrayBuffer()));
async function paquete(nombre) {
  const meta = await json(nombre), bin = await binario(meta.binario), mallas = {};
  for (const m of meta.mallas) {
    const b = (k, T) => new T(bin, m.bloques[k][0], m.bloques[k][1] / T.BYTES_PER_ELEMENT);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b('posicion', Float32Array), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b('normal', Int8Array), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(b('uv', Uint16Array), 2, true));
    g.setIndex(new THREE.BufferAttribute(b('indice', m.indice_bytes === 2 ? Uint16Array : Uint32Array), 1));
    mallas[m.nombre] = { geo: g, ...m };
  }
  return mallas;
}
const v3 = a => `vec3(${[...a].map(x => Number(x).toFixed(5)).join(', ')})`;
const proximoCuadro = () => new Promise(ok => setTimeout(ok, 0));

// ------------------------------------------------------------------ partida guardada
const GUARDADO = LAGUNA ? 'valle-de-ambar-laguna-1' : 'valle-de-ambar-1';
function leerPartida() {
  try { return JSON.parse(localStorage.getItem(GUARDADO)) || {}; } catch { return {}; }
}
function guardarPartida(datos) {
  try { localStorage.setItem(GUARDADO, JSON.stringify(datos)); } catch { /* sin almacenamiento: se juega igual */ }
}

// ------------------------------------------------------------------ juego
async function iniciar() {
  const [cielo, sueloMeta, heroeMeta, cabezaMeta, bocaMeta] = await Promise.all([json('cielo'), json('suelo'), json('heroe'), json('cabeza'), json('boca')]);
  const [tCieloA, tCieloB, tCieloBajo, tRuido, tHojas, tPastoDif, tPastoNor, tCaminoDif, tCaminoNor, tCaminoArm, tAcantDif, tAcantNor,
    tHeroe, binHeroe, tCabeza, binCabeza, rocas, arbustos, arboles, tPenonDif, tPenonNor, tRocaDif, tRocaNor, tArbustoDif, tArbustoAlfa, tArbolDif, tArbolAlfa, binBoca, tCabezaFuerza, tCabezaGrito, tCabezaSereno, tCabezaGolpe] = await Promise.all([
    textura('cielo_a.jpg', { mip: false, grande: true }), textura('cielo_b.jpg', { mip: false, grande: true }), textura('cielo_bajo.jpg', { mip: false }),
    textura('ruido.png', { repetir: true }), textura('hojas.png', { color: true, mip: false }),
    textura('pasto_dif.jpg', { color: true, repetir: true, grande: true }), textura('pasto_nor.jpg', { repetir: true, grande: true }),
    textura('camino_dif.jpg', { color: true, repetir: true, grande: true }), textura('camino_nor.jpg', { repetir: true, grande: true }),
    textura('camino_arm.jpg', { repetir: true, grande: true }),
    textura('acantilado_dif.jpg', { color: true, repetir: true, grande: true }), textura('acantilado_nor.jpg', { repetir: true, grande: true }),
    textura(heroeMeta.textura, { color: true }), binario(heroeMeta.binario),
    textura(cabezaMeta.textura, { color: true }), binario(cabezaMeta.binario), paquete('rocas'), paquete('arbustos'), paquete('arboles'),
    textura('penon_dif.jpg', { color: true }), textura('penon_nor.jpg'), textura('roca_dif.jpg', { color: true }), textura('roca_nor.jpg'),
    textura('arbusto_dif.jpg', { color: true }), textura('arbusto_alfa.jpg', { mip: false }), textura('arbol_dif.jpg', { color: true }), textura('arbol_alfa.jpg', { mip: false }), binario(bocaMeta.binario),
    textura('cabeza_fuerza.jpg', { color: true }), textura('cabeza_grito.jpg', { color: true }), textura('cabeza_sereno.jpg', { color: true }), textura('cabeza_golpe.jpg', { color: true }),
  ]);
  tCieloBajo.wrapS = THREE.RepeatWrapping;
  // La laguna no usa la foto: cielo pastel pintado, sol más alto, luz rosada y niebla de durazno.
  if (LAGUNA) Object.assign(cielo, {
    sol: { ...cielo.sol, elevacion: 17, irradiancia: [7.4, 5.6, 4.9], color: [1.0, 0.76, 0.66] },
    cielo_sobre_suelo: [1.75, 1.62, 2.15],
    niebla: { base: [0.62, 0.48, 0.66], brillo: [1.25, 0.78, 0.52], potencia: 3.0 },
  });
  aviso.textContent = 'Levantando las lomas…';
  await proximoCuadro();

  // ---------------- sol ----------------
  const AZ_SOL = rad(11), elev = rad(cielo.sol.elevacion);
  const solDir = new THREE.Vector3(-Math.sin(AZ_SOL) * Math.cos(elev), Math.sin(elev), -Math.cos(AZ_SOL) * Math.cos(elev));
  const solLuz = new THREE.Vector3(...cielo.sol.irradiancia);
  const cieloLuz = new THREE.Vector3(...cielo.cielo_sobre_suelo);
  const sueloLuz = cieloLuz.clone().multiplyScalar(0.10).add(solLuz.clone().multiplyScalar(0.035));
  const angLocal = (cielo.sol.u - 0.5) * Math.PI * 2;
  const giroCielo = angLocal - Math.atan2(solDir.z, solDir.x);
  const solLocal = new THREE.Vector3(Math.cos(elev) * Math.cos(angLocal), Math.sin(elev), Math.cos(elev) * Math.sin(angLocal));
  // La sombra usa el sol un poco más alto que en la foto: con 5 grados cada sombra mediría 20 metros.
  const elevSombra = rad(LAGUNA ? 15 : 8);
  const solSombra = new THREE.Vector3(solDir.x, 0, solDir.z).normalize().multiplyScalar(Math.cos(elevSombra)).setY(Math.sin(elevSombra));
  const VELO = 0.42;

  // ---------------- el valle: alturas, senderos, piedras y sombra del atardecer ----------------
  const mundo = crearMundo({ solX: solSombra.x, solZ: solSombra.z, tanSol: Math.tan(elevSombra),
    aMedio: THREE.DataUtils.toHalfFloat, deMedio: THREE.DataUtils.fromHalfFloat, lugar: LUGAR });
  const INICIO = mundo.inicio;
  const tAltura = new THREE.DataTexture(mundo.medio, LADO, LADO, THREE.RedFormat, THREE.HalfFloatType);
  tAltura.minFilter = tAltura.magFilter = THREE.LinearFilter; tAltura.needsUpdate = true;
  const tMapa = new THREE.DataTexture(mundo.mapa, LADO_MAPA, LADO_MAPA, THREE.RGBAFormat, THREE.UnsignedByteType);
  tMapa.minFilter = tMapa.magFilter = THREE.LinearFilter; tMapa.needsUpdate = true;
  const uAltura = { value: tAltura }, uMapa = { value: tMapa };
  aviso.textContent = 'Sembrando el pasto…';
  await proximoCuadro();

  // Trozos de GLSL que comparten el suelo, el pasto, el agua y los objetos.
  const GLSL_MUNDO = `
uniform sampler2D tAltura, tMapa;
vec2 uvAltura(vec2 p) { return (p + ${MUNDO.toFixed(1)}) / ${(LADO * PASO).toFixed(1)} + ${(0.5 / LADO).toFixed(7)}; }
vec2 uvMapa(vec2 p) { return (p + ${MUNDO.toFixed(1)}) / ${(2 * MUNDO).toFixed(1)}; }
// Cuánto sendero o suelo desnudo hay en un punto: 1 es tierra, 0 es pasto. El borde es irregular.
float tierraEn(vec4 mapa, vec2 p, sampler2D ruido) {
  float ancho = MUESTRA(ruido, p * vec2(0.375, 0.125)).r, fino = MUESTRA(ruido, p * 1.25).g;
  float sendero = 1.0 - smoothstep(0.55, 1.35, mapa.r * 8.0 + (ancho - 0.5) * 0.9 + (fino - 0.5) * 0.4);
  return max(sendero, smoothstep(0.3, 0.7, mapa.g + (fino - 0.5) * 0.35));
}`;

  // ---------------- niebla: toma el color del horizonte de la foto, más clara y dorada hacia el sol ----------------
  const solXZ = new THREE.Vector2(solDir.x, solDir.z).normalize();
  const GLSL_NIEBLA = `
vec3 colorNiebla(vec3 dir) {
  float s = max(dot(normalize(dir.xz + vec2(1e-5)), vec2(${solXZ.x.toFixed(5)}, ${solXZ.y.toFixed(5)})), 0.0);
  return (${v3(cielo.niebla.base)} + ${v3(cielo.niebla.brillo)} * pow(s, ${cielo.niebla.potencia.toFixed(2)})) * ${VELO.toFixed(2)};
}
vec3 aplicarNiebla(vec3 color, vec3 dir, float prof, float densidad) {
  return mix(color, colorNiebla(dir), 1.0 - exp(-densidad * densidad * prof * prof));
}`;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogDir;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogDir = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n\tuniform vec3 fogColor;\n\tuniform float fogDensity;\n\tvarying float vFogDepth;\n\tvarying vec3 vFogDir;\n${GLSL_NIEBLA}\n#endif`;
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n\tgl_FragColor.rgb = aplicarNiebla( gl_FragColor.rgb, vFogDir, vFogDepth, fogDensity );\n#endif';
  escena.fog = new THREE.FogExp2(0x000000, Number(q.get('niebla')) || 0.0036);
  // La sombra del atardecer está calculada de antemano (lomas, piedras y árboles): los materiales que
  // definen SOMBRA_MAPA la aplican solo a la luz del sol, que es la primera luz direccional.
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n\t\t#if defined( SOMBRA_MAPA ) && ( UNROLLED_LOOP_INDEX == 0 )\n\t\tdirectLight.color *= gSombraMapa;\n\t\t#endif');

  // ---------------- cielo ----------------
  // La foto trae un bosque y unas lomas que no son de este valle. Por debajo de esa línea se repite el
  // cielo limpio de más arriba y se lo funde con la niebla del horizonte.
  const GLSL_CIELO = `
uniform sampler2D tA, tB, tBajo, tLinea;
uniform float uElevMin, uElevMax, uGama;
vec3 luzFoto(vec3 c) { c = min(pow(c, vec3(uGama)), vec3(0.992)); return c / (1.0 - c); }
// Hasta dónde suben, en cada acimut, los pinos y lomas de la foto (medido por ambiente/linea_cielo.py).
// Hacia el sol la foto se deja casi entera: sus cerros lejanos con bruma son el fondo del valle.
float lineaCielo(float u) {
  float haciaSol = smoothstep(0.44, 0.52, u) * (1.0 - smoothstep(0.80, 0.88, u));
  return mix(texture2D(tLinea, vec2(u, 0.5)).r * 0.3, 0.006, haciaSol);
}
vec3 fotoCielo(vec3 d, bool fino) {
  float u = atan(d.z, d.x) * 0.15915494 + 0.5;
  // Bajo la línea, el cielo de arriba se refleja hacia abajo: sigue teniendo textura y no se ven vetas.
  float elev = asin(clamp(d.y, -1.0, 1.0)), linea = lineaCielo(u);
  elev = elev < linea ? linea + (linea - elev) * 0.3 : elev;
  vec3 col = luzFoto(texture2D(tBajo, vec2(u, elev * 0.31830989 + 0.5)).rgb);
  if (fino) {
    float v = (elev - uElevMin) / (uElevMax - uElevMin);
    vec3 detalle = luzFoto(u < 0.5 ? texture2D(tA, vec2(u * 2.0, v)).rgb : texture2D(tB, vec2(u * 2.0 - 1.0, v)).rgb);
    col = mix(col, detalle, smoothstep(0.0, 0.05, v) * (1.0 - smoothstep(0.88, 1.0, v)));
  }
  return col;
}
float brumaCielo(vec3 d) {
  float u = atan(d.z, d.x) * 0.15915494 + 0.5;
  return 1.0 - smoothstep(-0.012, lineaCielo(u) + 0.03, asin(clamp(d.y, -1.0, 1.0)));
}`;
  const GLSL_CIELO_PASTEL = `
uniform sampler2D tA, tB, tBajo, tLinea, tNube;
uniform float uElevMin, uElevMax, uGama;
// Cielo de la laguna: celeste arriba, lila y rosa hacia el horizonte, nubes de algodón y un arcoíris frente al sol.
vec3 fotoCielo(vec3 d, bool fino) {
  vec3 S = ${v3(solLocal)};
  float e = max(d.y, 0.0), s = max(dot(d, S), 0.0);
  vec3 col = mix(vec3(2.6, 1.45, 1.55), vec3(1.25, 1.05, 2.1), smoothstep(0.0, 0.20, e));
  col = mix(col, vec3(0.42, 0.95, 2.35), smoothstep(0.16, 0.72, e));
  col += vec3(2.2, 1.25, 0.6) * (pow(s, 5.0) * 0.55 + pow(s, 90.0) * 2.0);
  if (fino && d.y > 0.0) {
    vec2 p = d.xz / (e + 0.10);
    float n = texture2D(tNube, p * 0.06 + vec2(0.31, 0.17)).r * 0.6 + texture2D(tNube, p * 0.19 + 0.5).g * 0.4;
    float nube = smoothstep(0.52, 0.70, n) * smoothstep(0.02, 0.16, e) * (1.0 - smoothstep(0.55, 0.9, e));
    col = mix(col, mix(vec3(2.9, 1.8, 2.1), vec3(3.4, 2.5, 2.1), s), nube * 0.8);
  }
  float a = degrees(acos(clamp(dot(d, -S), -1.0, 1.0))), r = (a - 41.0) / 2.2;
  if (abs(r) < 1.0) {
    vec3 arco = clamp(vec3(1.0 - abs(r - 0.7) * 1.6, 1.0 - abs(r) * 1.7, 1.0 - abs(r + 0.7) * 1.6), 0.0, 1.0);
    col += arco * 1.1 * (1.0 - r * r) * smoothstep(0.0, 0.06, d.y) * (1.0 - smoothstep(0.3, 0.6, d.y));
  }
  return col;
}
float brumaCielo(vec3 d) { return 1.0 - smoothstep(-0.02, 0.07, d.y); }`;
  const tLineaCielo = new THREE.DataTexture(Uint8Array.from(cielo.linea ?? new Array(64).fill(0.215), v => Math.round(Math.min(v / 0.3, 1) * 255)),
    (cielo.linea ?? { length: 64 }).length, 1, THREE.RedFormat, THREE.UnsignedByteType);
  tLineaCielo.magFilter = tLineaCielo.minFilter = THREE.LinearFilter; tLineaCielo.wrapS = THREE.RepeatWrapping; tLineaCielo.needsUpdate = true;
  const cieloFoto = () => ({ tA: { value: tCieloA }, tB: { value: tCieloB }, tBajo: { value: tCieloBajo }, tLinea: { value: tLineaCielo },
    uElevMin: { value: rad(cielo.franja.elev_min) }, uElevMax: { value: rad(cielo.franja.elev_max) }, uGama: { value: cielo.gama }, tNube: { value: tRuido } });
  const CIELO = LAGUNA ? GLSL_CIELO_PASTEL : GLSL_CIELO;
  const cieloMaterial = tope => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { ...cieloFoto(), uTope: { value: tope }, uSolLocal: { value: solLocal }, uSolColor: { value: new THREE.Vector3(...cielo.sol.color) },
      uDisco: { value: tope > 20 ? 1 : 0 }, uVelo: { value: tope > 20 ? VELO : 1 }, uSaturacion: { value: tope > 20 ? 1.5 : 1 } },
    vertexShader: `
      varying vec3 vDir, vDirM;
      void main() {
        vDir = position;
        vDirM = mat3(modelMatrix) * position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * vDirM, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform float uTope, uDisco, uVelo, uSaturacion;
      uniform vec3 uSolLocal, uSolColor;
      varying vec3 vDir, vDirM;
      ${CIELO}
      ${GLSL_NIEBLA}
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = fotoCielo(d, true);
        col = max(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSaturacion), 0.0);
        col += uDisco * uSolColor * smoothstep(0.99991, 0.99996, dot(d, uSolLocal)) * 900.0;
        col = mix(col * uVelo, colorNiebla(normalize(vDirM)) * (uVelo / ${VELO.toFixed(2)}), brumaCielo(d));
        gl_FragColor = vec4(min(col, vec3(uTope)), 1.0);
      }`,
  });
  const esfera = new THREE.SphereGeometry(1, 64, 32);
  const boveda = new THREE.Mesh(esfera, cieloMaterial(70));
  boveda.rotation.y = giroCielo;
  boveda.frustumCulled = false;
  boveda.renderOrder = 10;
  escena.add(boveda);
  {
    const aparte = new THREE.Scene(), copia = new THREE.Mesh(esfera, cieloMaterial(12));
    copia.rotation.y = giroCielo; copia.frustumCulled = false;
    aparte.add(copia);
    const pmrem = new THREE.PMREMGenerator(render);
    escena.environment = pmrem.fromScene(aparte, 0, 0.1, 100).texture;
    pmrem.dispose();
  }

  // ---------------- luz del sol: la sombra de la tarjeta sigue al personaje ----------------
  const sol = new THREE.DirectionalLight();
  sol.color.setRGB(...cielo.sol.color, THREE.LinearSRGBColorSpace);
  sol.intensity = cielo.sol.irradiancia[0];
  sol.castShadow = true;
  sol.shadow.mapSize.set(nivel.sombra, nivel.sombra);
  Object.assign(sol.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.5, near: 1, far: 80 });
  sol.shadow.camera.updateProjectionMatrix();
  sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.025; sol.shadow.radius = 2.5;
  escena.add(sol, sol.target);

  const comun = { uTiempo: { value: 0 }, tRuido: { value: tRuido }, uHeroe: { value: new THREE.Vector3() } };
  const solVista = { value: new THREE.Vector3() };

  // Agrega a un material estándar la sombra calculada de antemano, leída en la posición de cada vértice.
  let clave = 0;
  function conSombraMapa(m, { viento = false, transluz = false } = {}) {
    m.defines = { ...(m.defines || {}), SOMBRA_MAPA: '' };
    const previo = m.onBeforeCompile, id = `sombra-${clave++}`;
    m.customProgramCacheKey = () => id;
    m.onBeforeCompile = (sh, r) => {
      if (previo) previo(sh, r);
      Object.assign(sh.uniforms, { tMapa: uMapa, uTiempo: comun.uTiempo, uSolVista: solVista, uSolAtraves: { value: solLuz.clone().multiplyScalar(0.11) } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tMapa;\nuniform float uTiempo;\nvarying float vSombraMapa;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${viento ? `#ifdef USE_INSTANCING
            float mece = sin(uTiempo * 1.5 + instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2] * 0.4 + position.y * 1.7);
            transformed.xz += vec2(0.55, 0.83) * (mece * 0.011 * position.y * position.y);
          #endif` : ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          {
            vec4 pm = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              pm = instanceMatrix * pm;
            #endif
            pm = modelMatrix * pm;
            vSombraMapa = textureLod(tMapa, (pm.xz + ${MUNDO.toFixed(1)}) / ${(2 * MUNDO).toFixed(1)}, 0.0).b;
          }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vSombraMapa;\nuniform vec3 uSolVista, uSolAtraves;\nfloat gSombraMapa;')
        .replace('void main() {', 'void main() {\n\tgSombraMapa = vSombraMapa;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          ${transluz ? 'totalEmissiveRadiance += diffuseColor.rgb * uSolAtraves * max(dot(-normal, uSolVista), 0.0) * gSombraMapa;' : ''}`);
    };
    return m;
  }

  // ---------------- suelo: pasto bajo, tierra de sendero y arena, roca en lo empinado ----------------
  const matSuelo = new THREE.MeshStandardMaterial({ map: tPastoDif, roughness: 1, metalness: 0 });
  matSuelo.defines = { SOMBRA_MAPA: '' };
  const uPastoLejos = { value: new THREE.Vector2(26, 62) }, uColorPastizal = { value: new THREE.Vector3(0.36, 0.27, 0.105) };
  const uPaja = { value: 0.18 };
  const uTintePasto = { value: LAGUNA ? new THREE.Vector3(0.78, 1.16, 0.66) : new THREE.Vector3(1, 1, 1) }, uTinteTierra = { value: LAGUNA ? new THREE.Vector3(1.35, 1.2, 1.0) : new THREE.Vector3(1, 1, 1) };
  if (LAGUNA) uColorPastizal.value.set(0.17, 0.30, 0.09);    // con menos hojas, el suelo entre ellas se tiñe de paja para que no asome tierra oscura
  matSuelo.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tRuido: comun.tRuido, tAltura: uAltura, tMapa: uMapa, uPastoLejos, uColorPastizal, uPaja, uTintePasto, uTinteTierra,
      tPastoNor: { value: tPastoNor }, tCaminoDif: { value: tCaminoDif }, tCaminoNor: { value: tCaminoNor }, tCaminoArm: { value: tCaminoArm },
      tAcantDif: { value: tAcantDif }, tAcantNor: { value: tAcantNor } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo, vNormalM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = position; vNormalM = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        #define MUESTRA(t, uv) texture2D(t, uv)
        varying vec3 vMundo, vNormalM;
        uniform sampler2D tRuido, tPastoNor, tCaminoDif, tCaminoNor, tCaminoArm, tAcantDif, tAcantNor;
        uniform vec2 uPastoLejos;
        uniform vec3 uColorPastizal;
        uniform float uPaja;
        uniform vec3 uTintePasto, uTinteTierra;
        ${GLSL_MUNDO}
        vec2 gP; float gTierra, gRoca, gSombraMapa; vec2 gArm; vec3 gNormalM;`)
      .replace('#include <map_fragment>', `
        gP = vMundo.xz;
        gNormalM = normalize(vNormalM);
        vec4 mapa = texture2D(tMapa, uvMapa(gP));
        gSombraMapa = mapa.b;
        vec3 mancha = texture2D(tRuido, gP * 0.05).rgb, macro = texture2D(tRuido, gP * 0.0043).rgb;
        gTierra = tierraEn(mapa, gP, tRuido);
        gRoca = 1.0 - smoothstep(0.70, 0.84, gNormalM.y + (mancha.g - 0.5) * 0.10);
        #ifdef SUELO_SIMPLE
          gArm = vec2(0.86, 0.9);
          vec3 pasto = texture2D(map, gP / 2.4).rgb;
        #else
          gArm = texture2D(tCaminoArm, gP / 2.0).rg;
          vec3 pasto = mix(texture2D(map, gP / 2.4).rgb, texture2D(map, gP / 7.5 + 0.37).rgb, 0.45);
        #endif
        pasto *= mix(vec3(0.75, 0.80, 0.55), vec3(1.25, 1.12, 0.80), mancha.r) * mix(0.80, 1.18, macro.g) * uTintePasto;
        // Lejos ya no se dibujan hojas: el suelo toma el color del pastizal visto desde lejos.
        float lejosP = smoothstep(uPastoLejos.x, uPastoLejos.y, distance(vMundo, cameraPosition));
        vec3 pastizal = uColorPastizal * mix(0.78, 1.25, mancha.r) * mix(0.72, 1.22, macro.g);
        pasto = mix(pasto, pastizal * 0.8, uPaja * mapa.a);
        pasto = mix(pasto, pastizal, lejosP * mapa.a);
        #ifdef SUELO_SIMPLE
          vec3 tierra = texture2D(tCaminoDif, gP / 2.0).rgb;
        #else
          vec3 tierra = mix(texture2D(tCaminoDif, gP / 2.0).rgb, texture2D(tCaminoDif, gP / 6.0 + 0.21).rgb, 0.35);
        #endif
        tierra *= mix(0.72, 1.0, gArm.r) * mix(0.85, 1.1, mancha.g) * uTinteTierra;
        tierra *= mix(0.5, 1.0, smoothstep(-0.05, 0.45, vMundo.y));              // arena mojada junto al agua
        #ifdef SUELO_SIMPLE
          vec3 roca = texture2D(tAcantDif, gP / 5.0).rgb;
        #else
          vec3 roca = mix(texture2D(tAcantDif, gP / 5.0).rgb, texture2D(tAcantDif, vec2(gP.x + gP.y, vMundo.y * 1.4) / 9.0).rgb, 0.5);
        #endif
        roca *= mix(0.62, 1.05, macro.r) * vec3(0.92, 0.88, 0.84);
        diffuseColor.rgb = mix(mix(pasto, tierra, gTierra), roca, gRoca);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.97, mix(0.7, 1.0, gArm.g), gTierra), 0.9, gRoca);')
      .replace('#include <normal_fragment_maps>', `
        #ifndef SUELO_SIMPLE
          vec3 n1 = texture2D(tPastoNor, gP / 2.4).xyz * 2.0 - 1.0;
          vec3 n2 = texture2D(tCaminoNor, gP / 2.0).xyz * 2.0 - 1.0;
          vec3 n3 = texture2D(tAcantNor, gP / 5.0).xyz * 2.0 - 1.0;
          vec3 nt = mix(mix(n1 * vec3(1.6, 1.6, 1.0), n2 * vec3(0.9, 0.9, 1.0), gTierra), n3 * vec3(1.5, 1.5, 1.0), gRoca);
          normal = normalize((viewMatrix * vec4(normalize(gNormalM * nt.z + vec3(nt.x, 0.0, nt.y)), 0.0)).xyz);
        #endif`);
  };
  {
    // El suelo va en trozos de 64 m: los que no entran en cuadro no se dibujan.
    const N = 32, porLado = (LADO - 1) / N, indices = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
    const indice = new THREE.BufferAttribute(new Uint16Array(indices), 1), H = mundo.alturas;
    const h = (i, j) => H[acotar(j, 0, LADO - 1) * LADO + acotar(i, 0, LADO - 1)];
    for (let tj = 0; tj < porLado; tj++) for (let ti = 0; ti < porLado; ti++) {
      const pos = new Float32Array((N + 1) * (N + 1) * 3), nor = new Float32Array((N + 1) * (N + 1) * 3);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const gi = ti * N + i, gj = tj * N + j, k = (j * (N + 1) + i) * 3;
        pos[k] = -MUNDO + gi * PASO; pos[k + 1] = h(gi, gj); pos[k + 2] = -MUNDO + gj * PASO;
        const nx = (h(gi - 1, gj) - h(gi + 1, gj)) / (2 * PASO), nz = (h(gi, gj - 1) - h(gi, gj + 1)) / (2 * PASO), l = Math.hypot(nx, 1, nz);
        nor[k] = nx / l; nor[k + 1] = 1 / l; nor[k + 2] = nz / l;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setIndex(indice);
      g.computeBoundingSphere();
      const trozo = new THREE.Mesh(g, matSuelo);
      trozo.receiveShadow = true; trozo.matrixAutoUpdate = false;
      escena.add(trozo);
    }
  }

  // ---------------- pasto: hojas instanciadas que rodean a la cámara ----------------
  // Cada capa es una ventana cuadrada que se mueve con la cámara; las hojas que salen por un lado entran
  // por el otro, siempre en el mismo sitio del mundo, así que al volver sobre los pasos el pasto es el mismo.
  const VIENTO = new THREE.Vector2(0.55, 0.83);
  const pastoVertice = `
    #define MUESTRA(t, uv) textureLod(t, uv, 0.0)
    #include <common>
    #include <fog_pars_vertex>
    #include <shadowmap_pars_vertex>
    uniform float uTiempo, uPeriodo, uAncho, uAlto, uLejania, uViento, uLaguna;
    uniform vec2 uCentro;
    uniform vec3 uHeroe;
    uniform sampler2D tRuido;
    attribute vec4 aBase;                      // x, z dentro del periodo, dos números al azar
    varying vec3 vNormalM, vPosM, vHoja;
    varying vec3 vAzar;
    varying float vFlor;
    ${GLSL_MUNDO}
    void main() {
      float costadoSigno = position.x, t = position.y;
      vec2 raiz = uCentro + mod(aBase.xy - uCentro, uPeriodo) - 0.5 * uPeriodo;
      float y0 = MUESTRA(tAltura, uvAltura(raiz)).r;
      // La hoja que queda fuera de cuadro se descarta aquí, antes del viento y de leer más texturas.
      vec4 enCuadro = projectionMatrix * (viewMatrix * vec4(raiz.x, y0 + 0.2, raiz.y, 1.0));
      if (enCuadro.w < -0.7 || abs(enCuadro.x) > enCuadro.w + 0.6 * projectionMatrix[0][0] || abs(enCuadro.y) > enCuadro.w + 0.8 * projectionMatrix[1][1]) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      vec4 mapa = MUESTRA(tMapa, uvMapa(raiz));
      float r1 = aBase.z, r2 = aBase.w;
      float r3 = fract(r1 * 7.31 + r2 * 3.17), r4 = fract(r2 * 11.93 + r1 * 5.37);
      vec3 mancha = MUESTRA(tRuido, raiz * 0.125).rgb;
      float tierra = tierraEn(mapa, raiz, tRuido);
      // La capa ralea de a poco hacia su borde (unas hojas sí, otras no): así no se ve dónde termina.
      float borde = 1.0 - smoothstep(0.42, 1.0, length(raiz - uCentro) / (0.5 * uPeriodo));
      vFlor = uLaguna * step(0.955, fract(r1 * 37.1 + r2 * 3.3));          // en la laguna, una hoja de cada veinte es una flor
      float alto = uAlto * (0.45 + 0.9 * r1 * r1 + 0.75 * mancha.r) * (1.0 - tierra) * mapa.a * (0.7 + 0.3 * borde) * (1.0 + 0.45 * vFlor);
      if (alto < 0.02 || r3 > borde * 1.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec3 base = vec3(raiz.x, y0, raiz.y);
      float lejos = distance(base, cameraPosition);
      float ancho = uAncho * (0.7 + 0.6 * r2) * (1.0 + lejos * uLejania);
      float ang = r3 * 6.2831853;
      vec2 cara = vec2(cos(ang), sin(ang)), costado = vec2(-cara.y, cara.x);
      float rafaga = MUESTRA(tRuido, raiz * 0.035 + uTiempo * vec2(0.013, 0.045)).b;
      float onda = sin(uTiempo * 2.6 + raiz.x * 1.1 + raiz.y * 0.7 + r4 * 6.2831853);
      vec2 caida = cara * (0.15 + 0.5 * r4) + vec2(${VIENTO.x.toFixed(2)}, ${VIENTO.y.toFixed(2)}) * uViento * (0.12 + 0.8 * rafaga * rafaga + 0.08 * onda);
      vec2 delHeroe = raiz - uHeroe.xz;                              // el personaje aparta las hojas que pisa
      float cerca = (1.0 - smoothstep(0.1, 0.6, length(delHeroe))) * (1.0 - smoothstep(0.3, 1.0, abs(uHeroe.y - y0)));
      caida += normalize(delHeroe + vec2(1e-4)) * cerca * 0.9;
      float curva = t * t;
      vec3 p = base;
      p.xz += caida * (curva * alto);
      p.y += alto * t * (1.0 - 0.3 * min(dot(caida, caida), 1.5) * curva);
      p.xz += costado * (costadoSigno * 0.5 * ancho * (1.0 - 0.96 * pow(t, 2.2) + vFlor * 3.2 * sin(3.1416 * clamp((t - 0.5) / 0.5, 0.0, 1.0))));
      vec3 tang = normalize(vec3(caida.x * 2.0 * t, 1.0, caida.y * 2.0 * t));
      vec3 n = normalize(cross(vec3(costado.x, 0.0, costado.y), tang));
      vNormalM = normalize(n + vec3(costado.x, 0.0, costado.y) * (costadoSigno * 0.5));
      vPosM = p; vHoja = vec3(costadoSigno, t, r1); vAzar = vec3(r2, mancha.g, mapa.b);
      vec4 worldPosition = vec4(p, 1.0);
      vec4 mvPosition = viewMatrix * worldPosition;
      gl_Position = projectionMatrix * mvPosition;
      vec3 transformedNormal = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
      #include <shadowmap_vertex>
      #include <fog_vertex>
    }`;
  const pastoFragmento = `
    #include <common>
    #include <packing>
    #include <fog_pars_fragment>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    #include <shadowmask_pars_fragment>
    uniform sampler2D tHojas;
    uniform float uTipos;
    uniform vec3 uSolDir, uSolLuz, uCieloLuz, uSueloLuz;
    uniform float uLaguna;
    varying vec3 vNormalM, vPosM, vHoja;
    varying vec3 vAzar;
    varying float vFlor;
    void main() {
      vec3 V = normalize(cameraPosition - vPosM);
      vec3 N = normalize(vNormalM);
      N *= sign(dot(N, V) + 1e-5);
      float t = vHoja.y;
      // Unas matas están más secas que otras; la última tira del atlas es la hoja de paja.
      float sequia = mix(0.34 + (vAzar.y - 0.5) * 0.6, 0.04, uLaguna);
      float tipo = vAzar.x < sequia ? uTipos - 1.0 : floor(fract(vHoja.z * 13.7) * (uTipos - 1.0));
      vec3 alb = texture2D(tHojas, vec2((tipo + 0.5 + vHoja.x * 0.28) / uTipos, clamp(t, 0.02, 0.98))).rgb;
      alb *= mix(vec3(0.80, 0.84, 0.66), vec3(1.14, 1.08, 0.92), vAzar.y) * mix(vec3(1.0), vec3(0.80, 1.12, 0.62), uLaguna);
      if (vFlor > 0.5 && t > 0.5) {
        float k = fract(vHoja.z * 91.7);
        vec3 flor = k < 0.2 ? vec3(1.0, 0.18, 0.45) : k < 0.4 ? vec3(1.0, 0.78, 0.08) : k < 0.6 ? vec3(0.95, 0.95, 1.0) : k < 0.8 ? vec3(0.55, 0.30, 1.0) : vec3(1.0, 0.45, 0.12);
        alb = mix(alb, flor * 0.85, smoothstep(0.5, 0.62, t));
      }
      float ao = mix(0.25, 1.0, smoothstep(0.0, 0.65, t));
      float ndl = dot(N, uSolDir);
      float sombra = getShadowMask() * vAzar.z;                    // sombra del personaje y sombra del atardecer
      vec3 directa = uSolLuz * max(ndl, 0.0);
      vec3 atraves = uSolLuz * max(-ndl, 0.0) * 0.6 * vec3(1.0, 0.95, 0.55);
      vec3 ambiente = mix(uSueloLuz, uCieloLuz, N.y * 0.5 + 0.5);
      vec3 col = alb * RECIPROCAL_PI * (ambiente * ao + (directa + atraves) * sombra * mix(0.45, 1.0, ao));
      vec3 medio = normalize(uSolDir + V);
      col += uSolLuz * pow(max(dot(N, medio), 0.0), 40.0) * 0.03 * sombra * ao;
      gl_FragColor = vec4(col, 1.0);
      #include <fog_fragment>
    }`;
  function capaPasto({ n, periodo, tramos, ancho, alto, lejania, adelanto }) {
    const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let i = 0; i <= tramos; i++) pos.push(-1, i / tramos, 0, 1, i / tramos, 0);
    for (let i = 0; i < tramos; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const base = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) base.set([azar() * periodo, azar() * periodo, azar(), azar()], i * 4);
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 4));
    g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      vertexShader: pastoVertice, fragmentShader: pastoFragmento, lights: true, fog: true, side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, {
        uPeriodo: { value: periodo }, uAncho: { value: ancho }, uAlto: { value: alto }, uCentro: { value: new THREE.Vector2() },
        uLejania: { value: lejania }, uViento: { value: quietud ? 0.35 : 1 }, uTipos: { value: sueloMeta.hojas.tipos },
        uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uCieloLuz: { value: cieloLuz }, uSueloLuz: { value: sueloLuz }, uLaguna: { value: LAGUNA ? 1 : 0 },
      }]),
    });
    Object.assign(m.uniforms, comun, { tHojas: { value: tHojas }, tAltura: uAltura, tMapa: uMapa });
    const malla = new THREE.Mesh(g, m);
    malla.frustumCulled = false;
    malla.receiveShadow = true;
    malla.renderOrder = -20;
    Object.assign(malla.userData, { ancho, periodo, adelanto });
    escena.add(malla);
    return malla;
  }
  const pasto = [
    capaPasto({ n: HOJAS[0], periodo: 22,  tramos: 5, ancho: 0.011, alto: 0.25, lejania: 0.09, adelanto: 0.30 }),
    capaPasto({ n: HOJAS[1], periodo: 56,  tramos: 3, ancho: 0.011, alto: 0.27, lejania: 0.16, adelanto: 0.34 }),
    capaPasto({ n: HOJAS[2], periodo: 150, tramos: 2, ancho: 0.011, alto: 0.31, lejania: 0.20, adelanto: 0.38 })];

  // ---------------- rocas, arbustos y árboles fotoescaneados ----------------
  const objetos = [], ficticio = new THREE.Object3D();
  const cuadroVisible = new THREE.Frustum(), vistaProy = new THREE.Matrix4(), bola = new THREE.Sphere();
  function prepararItems(items) {
    for (const it of items) {
      if (it.mat) continue;
      const sx = it.sx ?? it.s, sy = it.sy ?? it.s, sz = it.sz ?? it.s;
      ficticio.position.set(it.x, it.y, it.z);
      ficticio.rotation.set(it.rx, it.ry, it.rz);
      ficticio.scale.set(sx, sy, sz);
      ficticio.updateMatrix();
      it.mat = new Float32Array(ficticio.matrix.elements);
      it.sMax = Math.max(sx, sy, sz);
    }
    return items;
  }
  // capa: 'cerca' o 'lejos' reparte los árboles entre su malla completa y la liviana.
  function sembrar(geo, material, items, { maxDist = 1e9, capa = null } = {}) {
    if (!items.length) return;
    const m = new THREE.InstancedMesh(geo, material, items.length);
    m.frustumCulled = false; m.count = 0;
    m.renderOrder = -10;
    geo.computeBoundingSphere();
    objetos.push({ m, items: prepararItems(items), radio: geo.boundingSphere.radius + geo.boundingSphere.center.length(), maxDist, capa });
    escena.add(m);
  }
  function colocarObjetos() {
    cuadroVisible.setFromProjectionMatrix(vistaProy.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse));
    const cx = camara.position.x, cz = camara.position.z, corte = nivel.arbolCerca * nivel.arbolCerca;
    for (const o of objetos) {
      const tope = Math.min(o.maxDist, nivel.lejos) ** 2, destino = o.m.instanceMatrix.array;
      let n = 0;
      for (let i = 0; i < o.items.length; i++) {
        const it = o.items[i], dx = it.x - cx, dz = it.z - cz, d2 = dx * dx + dz * dz;
        if (d2 > tope || (o.capa === 'cerca' && d2 > corte) || (o.capa === 'lejos' && d2 <= corte)) continue;
        bola.center.set(it.x, it.y, it.z); bola.radius = o.radio * it.sMax;
        if (!cuadroVisible.intersectsSphere(bola)) continue;
        destino.set(it.mat, n++ * 16);
      }
      if (n || o.m.count) { o.m.count = n; o.m.instanceMatrix.needsUpdate = true; }
    }
  }
  const piedra = (dif, nor) => conSombraMapa(new THREE.MeshStandardMaterial({ map: dif, normalMap: nor, roughness: 0.92, metalness: 0, envMapIntensity: 1.7 }));
  sembrar(rocas.penon.geo, piedra(tPenonDif, tPenonNor), mundo.objetos.penon);
  const matRoca = piedra(tRocaDif, tRocaNor);
  Object.keys(rocas).filter(k => k !== 'penon').forEach((nombre, i) => sembrar(rocas[nombre].geo, matRoca, mundo.objetos.roca[i], { maxDist: 170 }));
  const matMadera = conSombraMapa(new THREE.MeshStandardMaterial({ map: tArbustoDif, roughness: 0.95 }));
  const matFollaje = conSombraMapa(new THREE.MeshStandardMaterial({ map: tArbustoDif, alphaMap: tArbustoAlfa, alphaTest: 0.42, side: THREE.DoubleSide,
    roughness: 0.85, alphaToCoverage: nivel.msaa > 0 }), { viento: true, transluz: true });
  ['a', 'b', 'c'].forEach((letra, i) => {
    sembrar(arbustos[`${letra}_madera`].geo, matMadera, mundo.objetos.arbusto[i], { maxDist: 150 });
    sembrar(arbustos[`${letra}_follaje`].geo, matFollaje, mundo.objetos.arbusto[i], { maxDist: 230 });
  });
  const matTronco = conSombraMapa(new THREE.MeshStandardMaterial({ map: tArbolDif, roughness: 0.95 }), { viento: true });
  const matCopa = conSombraMapa(new THREE.MeshStandardMaterial({ map: tArbolDif, alphaMap: tArbolAlfa, alphaTest: 0.4, side: THREE.DoubleSide,
    roughness: 0.8, alphaToCoverage: nivel.msaa > 0 }), { viento: true, transluz: true });
  matCopa.color.setRGB(1.0, 0.95, 0.74, THREE.LinearSRGBColorSpace);               // hojas de fin de verano, no verde de catálogo
  // En la laguna las copas son rosadas, lilas y durazno, y los arbustos, hortensias azules y fucsias: cada planta elige su color.
  function tenir(m, colores, cuanto) {
    const previo = m.onBeforeCompile, clave = m.customProgramCacheKey();
    m.customProgramCacheKey = () => clave + '-tinte';
    m.onBeforeCompile = (sh, r) => {
      previo(sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTinte;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvTinte = fract(instanceMatrix[3][0] * 0.137 + instanceMatrix[3][2] * 0.071);\n#else\nvTinte = 0.0;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTinte;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float l = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)); vec3 tc = vTinte < 0.34 ? ${colores[0]} : vTinte < 0.67 ? ${colores[1]} : ${colores[2]};
            diffuseColor.rgb = mix(diffuseColor.rgb, tc * l * 2.4, ${cuanto.toFixed(2)}); }`);
    };
  }
  if (LAGUNA) {
    matCopa.color.setRGB(1, 1, 1);
    tenir(matCopa, ['vec3(1.0, 0.40, 0.66)', 'vec3(0.74, 0.50, 1.0)', 'vec3(1.0, 0.66, 0.48)'], 0.88);
    tenir(matFollaje, ['vec3(0.42, 0.58, 1.0)', 'vec3(1.0, 0.36, 0.72)', 'vec3(0.62, 0.95, 0.42)'], 0.7);
  }
  ['a', 'b', 'c'].forEach((letra, i) => {
    sembrar(arboles[`${letra}_tronco`].geo, matTronco, mundo.objetos.arbol[i], { capa: 'cerca' });
    sembrar(arboles[`${letra}_hojas`].geo, matCopa, mundo.objetos.arbol[i], { capa: 'cerca' });
    sembrar(arboles[`${letra}_tronco_lejos`].geo, matTronco, mundo.objetos.arbol[i], { capa: 'lejos' });
    sembrar(arboles[`${letra}_hojas_lejos`].geo, matCopa, mundo.objetos.arbol[i], { capa: 'lejos' });
  });
  const conAlfa = [matFollaje, matCopa];

  // ---------------- lago ----------------
  const matAgua = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, defines: LAGUNA ? { LAGUNA: '' } : {},
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uGiro: { value: giroCielo }, uSolDir: { value: solDir }, uSolLuz: { value: solLuz },
      uCieloLuz: { value: cieloLuz } }]),
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      varying vec3 vMundo;
      void main() {
        vec4 mundoP = modelMatrix * vec4(position, 1.0);
        vMundo = mundoP.xyz;
        vec4 mvPosition = viewMatrix * mundoP;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #define MUESTRA(t, uv) texture2D(t, uv)
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D tRuido;
      uniform float uTiempo, uGiro;
      uniform vec3 uSolDir, uSolLuz, uCieloLuz, uHeroe;
      varying vec3 vMundo;
      ${GLSL_MUNDO}
      ${CIELO}
      void main() {
        vec2 p = vMundo.xz;
        float prof = -texture2D(tAltura, uvAltura(p)).r;
        if (prof <= 0.0) discard;
        if (cameraPosition.y < 0.0) {                                             // desde abajo: la superficie es un techo de luz que ondula
          vec2 q1 = texture2D(tRuido, p * 0.21 + uTiempo * vec2(0.03, 0.02)).rg, q2 = texture2D(tRuido, p * 0.47 - uTiempo * vec2(0.05, 0.04)).gb;
          float red = pow(1.0 - abs(q1.x + q2.y - 1.0) * 2.0, 6.0);
          float cerca = exp(-distance(vMundo, cameraPosition) * 0.06);
          vec3 c = mix(vec3(0.10, 0.42, 0.46), vec3(0.75, 1.05, 1.0), 0.35 + 0.65 * cerca) + vec3(1.2, 1.3, 1.1) * red * cerca;
          gl_FragColor = vec4(c * uCieloLuz * 0.55, 0.88);
          return;
        }
        float luzSol = texture2D(tMapa, uvMapa(p)).b;
        float dist = distance(vMundo, cameraPosition), calma = 1.0 / (1.0 + dist * 0.02);
        vec2 o1 = texture2D(tRuido, p * 0.031 + uTiempo * vec2(0.008, 0.013)).rg - 0.5;
        vec2 o2 = texture2D(tRuido, p * 0.137 - uTiempo * vec2(0.024, 0.009)).gb - 0.5;
        vec2 o3 = texture2D(tRuido, p * 0.53 + uTiempo * vec2(0.045, -0.062)).rb - 0.5;
        vec2 o4 = texture2D(tRuido, p * 1.9 - uTiempo * vec2(0.09, 0.07)).rg - 0.5;
        vec2 onda = o1 * 0.07 + o2 * 0.10 + (o3 * 0.13 + o4 * 0.10) * calma;
        // El personaje, al vadear, deja anillos que se abren.
        vec2 dh = p - uHeroe.xz;
        float rh = length(dh), enAgua = step(uHeroe.y, 0.05) * (1.0 - smoothstep(0.5, 4.5, rh));
        onda += normalize(dh + 1e-4) * sin(rh * 7.0 - uTiempo * 6.0) * 0.16 * enAgua;
        vec3 N = normalize(vec3(onda.x, 1.0, onda.y));
        vec3 V = normalize(cameraPosition - vMundo);
        vec3 R = reflect(-V, N);
        R.y = abs(R.y) + 0.015;
        float c = cos(uGiro), s = sin(uGiro);
        vec3 reflejo = fotoCielo(normalize(vec3(c * R.x - s * R.z, R.y, s * R.x + c * R.z)), false) * ${VELO.toFixed(2)};
        float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 luz = uCieloLuz + uSolLuz * 0.09 * luzSol;
        #ifdef LAGUNA
          vec3 fondo = vec3(0.10, 0.46, 0.42) * 0.3183 * luz, hondo = vec3(0.012, 0.14, 0.17) * luz;
        #else
          vec3 fondo = vec3(0.30, 0.24, 0.16) * 0.3183 * luz, hondo = vec3(0.020, 0.060, 0.066) * luz;
        #endif
        vec3 col = mix(mix(fondo, hondo, 1.0 - exp(-prof * 0.9)), reflejo, fresnel);
        float sR = max(dot(normalize(R), uSolDir), 0.0);                          // el sol en el agua: un camino de destellos
        col += uSolLuz * (pow(sR, 500.0) * 7.0 + pow(sR, 40.0) * 0.07) * luzSol;
        float espuma = (1.0 - smoothstep(0.02, 0.16, prof)) * smoothstep(0.35, 0.75, o3.x + 0.5 + 0.2 * sin(uTiempo * 1.3 + p.x * 0.7));
        col = mix(col, vec3(0.75, 0.72, 0.66) * 0.3183 * luz * 3.0, espuma * 0.5);
        // El agua deja ver el fondo y los peces: más clara junto a la orilla, más opaca de lado.
        #ifdef LAGUNA
          float claro = clamp(0.26 + 0.55 * (1.0 - exp(-prof * 0.16)) + fresnel * 0.6, 0.0, 0.95);
        #else
          float claro = clamp(0.50 + 0.48 * (1.0 - exp(-prof * 0.45)) + fresnel, 0.0, 1.0);
        #endif
        gl_FragColor = vec4(col, smoothstep(0.0, 0.07, prof) * claro);
        #include <fog_fragment>
      }`,
  });
  Object.assign(matAgua.uniforms, cieloFoto(), { tRuido: comun.tRuido, uTiempo: comun.uTiempo, uHeroe: comun.uHeroe, tAltura: uAltura, tMapa: uMapa });
  const agua = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matAgua);
  agua.rotation.x = -Math.PI / 2; agua.scale.set(6000, 6000, 1);
  agua.frustumCulled = false; agua.renderOrder = 2;
  escena.add(agua);

  // ---------------- bajo el agua: un velo verde azulado pegado a la cámara, con rayos de sol que bajan ----------------
  const veloAgua = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { uT: comun.uTiempo, uProf: { value: 0 }, tRuido: comun.tRuido },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform float uT, uProf; uniform sampler2D tRuido; varying vec2 vU;
      void main(){
        float x = vU.x * 1.6 + vU.y * 0.35;
        float rayos = 0.0;
        for (int i = 0; i < 3; i++) { float f = float(i); rayos += pow(texture2D(tRuido, vec2(x * (0.9 + f * 0.7) + uT * (0.01 + f * 0.006), 0.37 + f * 0.21)).r, 4.0); }
        rayos *= smoothstep(0.0, 1.0, vU.y) * 0.9;
        float hondo = clamp(uProf / 3.5, 0.0, 1.0);
        vec3 c = mix(vec3(0.05, 0.34, 0.38), vec3(0.02, 0.16, 0.24), hondo) + vec3(0.55, 0.85, 0.75) * rayos * (1.0 - 0.6 * hondo);
        float a = 0.20 + 0.16 * hondo + 0.08 * (1.0 - vU.y);
        gl_FragColor = vec4(c, a);
      }` }));
  veloAgua.frustumCulled = false; veloAgua.renderOrder = 50; veloAgua.visible = false;
  escena.add(veloAgua);
  let burbujaT = 0;
  function veloSegunCamara() {
    const abajo = camara.position.y < -0.02 && mundo.altura(camara.position.x, camara.position.z) < camara.position.y;
    veloAgua.visible = abajo;
    if (abajo) veloAgua.material.uniforms.uProf.value = -camara.position.y;
  }
  function avanzarBajoAgua(dt) {
    // el héroe buceando suelta burbujas por la boca y por las manos
    if (J.nado > 0.5 && (J.buceoReal || 0) > 0.2 && dt > 0) {
      burbujaT += dt;
      while (burbujaT > 0.05) {
        burbujaT -= 0.05;
        H.cabeza.getWorldPosition(punto);
        burbujas.soltar(punto.x, punto.y + 0.1, punto.z, 2, { fuerza: 0.35, abre: 0.25, sube: 0.6, vida: 1.6, radio: 0.08 });
      }
    }
  }

  // ---------------- las siete piedras: un hilo de luz las delata desde lejos ----------------
  const partida = leerPartida();
  const halladas = new Set((partida.halladas || []).filter(id => mundo.hitos.some(h => h.id === id)));
  const geoHaz = new THREE.PlaneGeometry(1, 1);
  const hitos = mundo.hitos.map(h => {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uBase: { value: new THREE.Vector3(h.x, h.y + 0.4, h.z) }, uTiempo: comun.uTiempo, uHallada: { value: halladas.has(h.id) ? 1 : 0 }, uDestello: { value: 0 } },
      vertexShader: `
        uniform vec3 uBase;
        varying vec2 vUv;
        varying float vLejos;
        void main() {
          vUv = uv;
          vec3 haciaCam = cameraPosition - uBase; haciaCam.y = 0.0;
          vLejos = length(haciaCam);
          vec3 der = normalize(cross(vec3(0.0, 1.0, 0.0), haciaCam + vec3(1e-4)));
          vec3 p = uBase + der * (position.x * (0.9 + vLejos * 0.016)) + vec3(0.0, uv.y * 150.0, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uTiempo, uHallada, uDestello;
        varying vec2 vUv;
        varying float vLejos;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0, haz = pow(1.0 - x, 3.0);
          float alto = (0.16 + 0.84 * exp(-vUv.y * 9.0)) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float pulso = 0.8 + 0.2 * sin(uTiempo * 1.7 - vUv.y * 40.0);
          vec3 color = mix(vec3(3.2, 1.55, 0.42), vec3(0.75, 1.0, 1.25), uHallada);
          float fuerza = mix(1.0, 0.22, uHallada) * smoothstep(2.0, 14.0, vLejos) + uDestello * 2.5;
          gl_FragColor = vec4(color * haz * alto * pulso * fuerza, 1.0);
        }`,
    });
    const malla = new THREE.Mesh(geoHaz, m);
    malla.frustumCulled = false; malla.renderOrder = 6;
    escena.add(malla);
    return { ...h, material: m, destello: 0 };
  });

  // ---------------- motas de polvo en el aire, alrededor de la cámara ----------------
  const motas = (() => {
    const n = NIVELES.alta.motas, datos = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) datos.set([entre(0, 20), entre(0.1, 3.8), entre(0, 20), azar()], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aMota', new THREE.BufferAttribute(datos, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTiempo: comun.uTiempo, uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uEscala: { value: 1 }, uSuelo: { value: 0 } },
      vertexShader: `
        uniform float uTiempo, uEscala, uSuelo;
        uniform vec3 uSolDir;
        attribute vec4 aMota;
        varying float vBrillo;
        void main() {
          vec2 base = aMota.xz + uTiempo * vec2(0.22, 0.33);
          vec3 p = vec3(0.0, uSuelo + aMota.y, 0.0);
          p.xz = cameraPosition.xz + mod(base - cameraPosition.xz, 20.0) - 10.0;
          p.x += sin(uTiempo * 0.5 + aMota.w * 40.0) * 0.35;
          p.y += sin(uTiempo * 0.7 + aMota.w * 90.0) * 0.18;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uEscala * (0.5 + aMota.w * 0.9) / max(-mv.z, 0.6);
          float haciaSol = max(dot(normalize(p - cameraPosition), uSolDir), 0.0);
          float borde = 1.0 - smoothstep(7.0, 10.0, distance(p.xz, cameraPosition.xz));
          vBrillo = (0.02 + pow(haciaSol, 5.0)) * borde * smoothstep(0.3, 1.5, -mv.z);
        }`,
      fragmentShader: `
        uniform vec3 uSolLuz;
        varying float vBrillo;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(uSolLuz * 0.5 * vBrillo * smoothstep(0.5, 0.1, d), 1.0);
        }`,
    });
    const puntos = new THREE.Points(g, m);
    puntos.frustumCulled = false; puntos.renderOrder = 7;
    escena.add(puntos);
    m.userData.geo = g;
    return m;
  })();

  // ---------------- el aire se ve: pétalos y hojas que arrastran las ráfagas ----------------
  // Cada uno gira y cabecea mientras viaja con el viento; el corrimiento lo integra la CPU (aire.desplaza),
  // así una ráfaga los acelera a todos a la vez.
  const aire = (() => {
    const n = Math.round(NIVELES.alta.motas * 1.4), datos = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) datos.set([entre(0, 26), entre(0.15, 5.5), entre(0, 26), azar()], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aDato', new THREE.BufferAttribute(datos, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTiempo: comun.uTiempo, uEscala: { value: 1 }, uSuelo: { value: 0 }, uDesplaza: { value: new THREE.Vector2() }, uLaguna: { value: LAGUNA ? 1 : 0 }, uSolLuz: { value: solLuz } },
      vertexShader: `
        uniform float uTiempo, uEscala, uSuelo, uLaguna; uniform vec2 uDesplaza;
        attribute vec4 aDato; varying vec3 vCol; varying float vGiro, vAncho, vVer;
        void main() {
          float r = aDato.w;
          vec2 base = aDato.xz + uDesplaza * (0.75 + 0.5 * r);
          vec3 p = vec3(0.0, uSuelo + aDato.y + sin(uTiempo * (0.8 + r) + r * 30.0) * 0.35, 0.0);
          p.xz = cameraPosition.xz + mod(base - cameraPosition.xz, 26.0) - 13.0;
          p.x += sin(uTiempo * 1.3 + r * 50.0) * 0.25; p.z += cos(uTiempo * 1.1 + r * 70.0) * 0.25;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uEscala * (0.9 + r * 1.1) / max(-mv.z, 0.5);
          vGiro = uTiempo * (2.0 + 5.0 * r) + r * 20.0; vAncho = 0.35 + 0.65 * abs(sin(uTiempo * (3.0 + 4.0 * r) + r * 9.0));
          float k = fract(r * 7.13);
          vCol = uLaguna > 0.5 ? (k < 0.4 ? vec3(1.0, 0.72, 0.84) : k < 0.7 ? vec3(1.0, 0.95, 0.92) : k < 0.88 ? vec3(0.85, 0.75, 1.0) : vec3(1.0, 0.86, 0.45))
                               : (k < 0.5 ? vec3(0.95, 0.78, 0.38) : k < 0.8 ? vec3(0.78, 0.62, 0.30) : vec3(0.62, 0.72, 0.32));
          vVer = (1.0 - smoothstep(9.0, 13.0, distance(p.xz, cameraPosition.xz))) * smoothstep(0.25, 1.2, -mv.z);
        }`,
      fragmentShader: `
        uniform vec3 uSolLuz; varying vec3 vCol; varying float vGiro, vAncho, vVer;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float c = cos(vGiro), s = sin(vGiro); q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          float d = length(vec2(q.x / max(vAncho, 0.2), q.y * 1.9));
          float a = smoothstep(0.5, 0.36, d) * vVer; if (a < 0.02) discard;
          gl_FragColor = vec4(vCol * (0.55 + 0.25 * uSolLuz.r / max(uSolLuz.r, 1.0)) * (0.85 + 0.3 * q.y), a * 0.92);
        }`,
    });
    const puntos = new THREE.Points(g, m);
    puntos.frustumCulled = false; puntos.renderOrder = 6; escena.add(puntos);
    m.userData.geo = g; m.userData.puntos = puntos; m.userData.n = n;
    return m;
  })();

  // ---------------- partículas: polvo de las pisadas, salpicaduras y chispas de las piedras ----------------
  function particulas(n, { aditivo, color, caida }) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aVida', new THREE.BufferAttribute(new Float32Array(n * 2).fill(9), 2));     // edad (0..1) y tamaño
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uEscala: { value: 1 }, uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uCieloLuz: { value: cieloLuz }, uColor: { value: new THREE.Vector3(...color) } },
      vertexShader: `
        uniform float uEscala;
        uniform vec3 uSolDir;
        attribute vec2 aVida;
        varying float vEdad, vSol;
        void main() {
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vEdad = aVida.x;
          gl_PointSize = aVida.x > 1.0 ? 0.0 : uEscala * aVida.y * (0.35 + 1.5 * sqrt(aVida.x)) / max(-mv.z, 0.5);
          vSol = pow(max(dot(normalize(position - cameraPosition), uSolDir), 0.0), 3.0);
        }`,
      fragmentShader: `
        uniform vec3 uSolLuz, uCieloLuz, uColor;
        varying float vEdad, vSol;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.1, d) * (1.0 - vEdad) * (1.0 - vEdad);
          ${aditivo ? 'gl_FragColor = vec4(uColor * a, 1.0);'
            : 'gl_FragColor = vec4(uColor * 0.3183 * (uCieloLuz + uSolLuz * (0.10 + 0.9 * vSol)), a * 0.20);'}
        }`,
    });
    const puntos = new THREE.Points(g, m);
    puntos.frustumCulled = false; puntos.renderOrder = 5;
    escena.add(puntos);
    const vel = new Float32Array(n * 3), dura = new Float32Array(n).fill(1);
    let siguiente = 0;
    return {
      material: m,
      soltar(x, y, z, cuantas, { fuerza = 1, abre = 0.5, sube = 0.5, vida = 1.3, vx = 0, vz = 0, radio = 0.1 }) {
        const pos = g.attributes.position.array, edad = g.attributes.aVida.array;
        for (let i = 0; i < cuantas; i++) {
          const j = siguiente; siguiente = (siguiente + 1) % n;
          pos.set([x + (Math.random() - 0.5) * radio * 2, y, z + (Math.random() - 0.5) * radio * 2], j * 3);
          vel.set([vx + (Math.random() - 0.5) * abre, sube * (0.5 + Math.random()), vz + (Math.random() - 0.5) * abre], j * 3);
          edad[j * 2] = 0; edad[j * 2 + 1] = (0.5 + Math.random() * 0.6) * fuerza; dura[j] = vida * (0.7 + 0.6 * Math.random());
        }
      },
      avanzar(dt) {
        const pos = g.attributes.position.array, edad = g.attributes.aVida.array;
        for (let j = 0; j < n; j++) {
          if (edad[j * 2] > 1) continue;
          edad[j * 2] += dt / dura[j];
          pos[j * 3] += vel[j * 3] * dt; pos[j * 3 + 1] += vel[j * 3 + 1] * dt; pos[j * 3 + 2] += vel[j * 3 + 2] * dt;
          vel[j * 3 + 1] = vel[j * 3 + 1] * (1 - 1.6 * dt) - caida * dt;
        }
        g.attributes.position.needsUpdate = true; g.attributes.aVida.needsUpdate = true;
      },
    };
  }
  const polvo = particulas(140, { aditivo: false, color: [0.50, 0.38, 0.27], caida: 0 });
  const gotas = particulas(120, { aditivo: false, color: [0.85, 0.85, 0.82], caida: 9 });
  const burbujas = particulas(260, { aditivo: true, color: [0.55, 0.85, 1.0], caida: -3.2 });     // suben: bajo el agua
  const chispas = particulas(420, { aditivo: true, color: [2.6, 1.5, 0.5], caida: -0.3 });

  // ---------------- personaje ----------------
  const H = {};
  const bloque = (nombre, T) => new T(binHeroe, heroeMeta.bloques[nombre][0], heroeMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  const geoHeroe = new THREE.BufferGeometry();
  geoHeroe.setAttribute('position', new THREE.BufferAttribute(bloque('posicion', Float32Array), 3));
  geoHeroe.setAttribute('normal', new THREE.BufferAttribute(bloque('normal', Int8Array), 4, true));
  geoHeroe.setAttribute('uv', new THREE.BufferAttribute(bloque('uv', Float32Array), 2));
  geoHeroe.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(bloque('hueso', Uint8Array)), 4));
  geoHeroe.setAttribute('skinWeight', new THREE.BufferAttribute(bloque('peso', Uint8Array), 4, true));
  // Cuánto mueve el viento cada vértice de la bufanda (bufanda.py). Sin ese bloque la bufanda queda quieta.
  geoHeroe.setAttribute('bufanda', new THREE.BufferAttribute(heroeMeta.bloques.bufanda
    ? new Uint8Array(binHeroe, heroeMeta.bloques.bufanda[0], heroeMeta.vertices) : new Uint8Array(heroeMeta.vertices), 1, true));
  const bloqueCabeza = (nombre, T) => new T(binCabeza, cabezaMeta.bloques[nombre][0], cabezaMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  {
    // La espada que vino pegada a la malla era un bulto tosco: se quitan sus caras y Clave se modela aparte (combate.js).
    const ind = bloqueCabeza('cuerpo_indice', Uint32Array), pos = geoHeroe.attributes.position, hueso = geoHeroe.attributes.skinIndex, peso = geoHeroe.attributes.skinWeight;
    const mano = heroeMeta.huesos.findIndex(h => h.nombre === 'mano_d'), corte = heroeMeta.esqueleto?.lado_espada ? (Number(q.get('corte')) || 0.745) : -1, quedan = [];   // sin espada horneada (pose A) no se corta nada
    const deHoja = v => { let de = 0; for (let k = 0; k < 4; k++) if (hueso.getComponent(v, k) === mano) de += peso.getComponent(v, k); return de > 0.5 && pos.getY(v) < corte; };
    for (let i = 0; i < ind.length; i += 3) if (!(deHoja(ind[i]) || deHoja(ind[i + 1]) || deHoja(ind[i + 2]))) quedan.push(ind[i], ind[i + 1], ind[i + 2]);
    geoHeroe.setIndex(new THREE.BufferAttribute(new Uint32Array(quedan), 1));
  }
  const huesos = heroeMeta.huesos.map(h => { const b = new THREE.Bone(); b.name = h.nombre; H[h.nombre] = b; return b; });
  heroeMeta.huesos.forEach((h, i) => {
    const p = new THREE.Vector3(...h.pos);
    if (h.padre >= 0) { p.sub(new THREE.Vector3(...heroeMeta.huesos[h.padre].pos)); huesos[h.padre].add(huesos[i]); }
    huesos[i].position.copy(p);
  });
  const raiz = huesos[0], alturaCadera = raiz.position.y;
  const tobillo = heroeMeta.huesos.find(h => h.nombre === 'pie_i').pos[1];
  const sombraHeroe = { value: 1 };
  const fundidoHeroe = { value: 1 };     // 1 = entero; baja cuando una loma o una piedra pegan la cámara a su espalda
  // Mate, con un filo de luz del sol en el contorno y una luz de relleno que viene desde la cámara: sin
  // ella, de espaldas al sol el personaje sería una silueta.
  // La boca: 0 cerrada, 1 abierta. La mandíbula gira sobre su bisagra y el labio de arriba sube un poco.
  const boca = { value: 0 };
  // El gesto de esfuerzo (ojos cerrados, dientes apretados) es una segunda textura de la cabeza: 0 cara normal, 1 esfuerzo.
  const sereno = { value: 0 }, golpeRecibido = { value: 0 };
  const esfuerzo = { value: 0 }, grito = { value: 0 };          // grito: cejas fruncidas y mirada feroz; la boca la abre la mandíbula
  function abrirBoca(sh) {
    sh.uniforms.uBoca = boca;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 boca;\nuniform float uBoca;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float ab = uBoca * 0.21 * boca.x, cb = cos(ab), sb = sin(ab);
          vec2 db = transformed.yz - vec2(${bocaMeta.bisagra.map(v => v.toFixed(4)).join(', ')});
          transformed.yz += vec2(cb * db.x - sb * db.y, sb * db.x + cb * db.y) - db;
          transformed.y += uBoca * 0.0026 * boca.y;
        }`);
  }
  const vientoCabeza = { value: new THREE.Vector3() }, vientoCuerpo = { value: new THREE.Vector3() };
  // Pelo con física: el desplazamiento de la punta de cada uno de los ocho péndulos (avanzarPelo), en el espacio de la cabeza.
  const PELO_N = 8, peloD = { value: Array.from({ length: PELO_N }, () => new THREE.Vector3()) };
  const peloEje = { value: new THREE.Vector2().fromArray(cabezaMeta.cuello?.tablas?.eje ?? [0, 0.05]) };
  // El mismo movimiento en el material que se ve y en el de sombra: si la sombra se calcula con el pelo quieto, el
  // mechón que se aparta del sol cae en la sombra de su propia copia y se ve negro (pasaba en la patilla).
  const PELO_DECLARA = `\nattribute float pelo;\nuniform vec3 uPeloD[${PELO_N}];\nuniform vec2 uPeloEje;\nuniform float uTiempoPelo;`;
  const PELO_MUEVE = `{
            // Pelo con física (avanzarPelo): cada vértice sigue a los dos péndulos de su ángulo alrededor de la cabeza,
            // más cuanto más cerca de la punta (pelo_trellis.py hornea ese peso). La raíz no se mueve.
            float s8 = atan(position.x - uPeloEje.x, position.z - uPeloEje.y) / 6.2831853 * ${PELO_N}.0;
            float s0 = floor(s8), f8 = s8 - s0; f8 = f8 * f8 * (3.0 - 2.0 * f8);
            int i0 = int(mod(s0 + ${PELO_N}.0, ${PELO_N}.0)), i1 = int(mod(s0 + ${PELO_N + 1}.0, ${PELO_N}.0));
            vec3 dp = mix(uPeloD[i0], uPeloD[i1], f8);
            float temblor = sin(uTiempoPelo * 11.0 + position.y * 60.0 + position.x * 45.0);
            vec3 dl = dp * pelo * (0.4 + 0.6 * pelo) * (1.0 + 0.22 * temblor * pelo);
            dl.y += dot(dl.xz, dl.xz) * 6.0;                 // el mechón no se estira: al irse de lado, la punta sube
            transformed += dl;
          }`;
  const vientoAire = new THREE.Vector3();             // solo la ráfaga; cada personaje le suma su propio movimiento
  const vientoMundo = new THREE.Vector3(), vientoSuave = new THREE.Vector3(), vientoVel = new THREE.Vector3(), qViento = new THREE.Quaternion();
  // Ráfagas que suben y bajan, más el aire que levanta el propio movimiento (correr, saltar, girar).
  function avanzarViento(dt, t) {
    if (!dt) return;
    const rafaga = 0.45 + 0.35 * Math.sin(t * 0.63) * Math.sin(t * 1.71 + 1.3) + 0.25 * Math.max(0, Math.sin(t * 0.29 + 2.0)) ** 3;
    aire.uniforms.uDesplaza.value.x += VIENTO.x * (1.2 + 3.2 * rafaga) * dt; aire.uniforms.uDesplaza.value.y += VIENTO.y * (1.2 + 3.2 * rafaga) * dt;
    vientoAire.set(VIENTO.x * rafaga, 0, VIENTO.y * rafaga);
    vientoMundo.set(VIENTO.x * rafaga - J.vx * 0.16, (J.enSuelo ? 0 : -J.vy * 0.07) + 0.04, VIENTO.y * rafaga - J.vz * 0.16);
    // resorte: el pelo llega tarde y se pasa, como un material con peso
    vientoVel.addScaledVector(vientoSuave.clone().sub(vientoMundo), -90 * dt).multiplyScalar(Math.exp(-dt * 9));
    vientoSuave.addScaledVector(vientoVel, dt);
    vientoCabeza.value.copy(vientoSuave).applyQuaternion(H.cabeza.getWorldQuaternion(qViento).invert());
    vientoCuerpo.value.copy(vientoSuave).applyQuaternion(heroe.getWorldQuaternion(qViento).invert());
  }
  // otro: un segundo personaje (Karonte) con su propio viento y fundido, sin boca ni gestos, y otras máscaras de pelo y ropa.
  const peloHorneado = !!cabezaMeta.bloques.pelo;
  function matPersonaje(mapa, aspereza, tinte = false, otro = null) {
    const m = new THREE.MeshStandardMaterial({ map: mapa, roughness: aspereza, metalness: 0, side: THREE.DoubleSide, vertexColors: tinte });
    m.defines = { SOMBRA_MAPA: '' };
    m.customProgramCacheKey = () => `personaje-${tinte}-${otro ? (otro.tDolor ? 'otro-dolor' : 'otro') : 'heroe'}${m.userData.dq ? '-dq' + m.userData.dq.n : ''}`;
    m.onBeforeCompile = sh => {
      if (m.userData.dq) parcheDQ(sh, m.userData.dq);
      if (tinte && !otro) {
        abrirBoca(sh);
        sh.uniforms.uSereno = sereno; sh.uniforms.tSereno = { value: tCabezaSereno }; sh.uniforms.uGolpe = golpeRecibido; sh.uniforms.tGolpe = { value: tCabezaGolpe };
        sh.uniforms.uEsfuerzo = esfuerzo; sh.uniforms.tFuerza = { value: tCabezaFuerza }; sh.uniforms.uGrito = grito; sh.uniforms.tGrito = { value: tCabezaGrito };
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          // Mezcla convexa: la suma no altera la luminosidad ni favorece el último gesto.
          float totalGesto = uSereno + uGolpe + uEsfuerzo + uGrito;
          float divisorGesto = max(1.0, totalGesto);
          sampledDiffuseColor.rgb = (sampledDiffuseColor.rgb * max(0.0, 1.0 - totalGesto)
            + texture2D(tSereno, vMapUv).rgb * uSereno
            + texture2D(tGolpe, vMapUv).rgb * uGolpe
            + texture2D(tFuerza, vMapUv).rgb * uEsfuerzo
            + texture2D(tGrito, vMapUv).rgb * uGrito) / divisorGesto;
          diffuseColor *= sampledDiffuseColor;`).replace('#include <common>', '#include <common>\nuniform float uEsfuerzo, uGrito, uSereno, uGolpe;\nuniform sampler2D tFuerza, tGrito, tSereno, tGolpe;');
      }
      if (otro && tinte && otro.dolor && otro.tDolor) {
        // El rival también acusa el golpe: una segunda textura de su cabeza (gesto.py --datos datos/karonte), como el esfuerzo del héroe.
        sh.uniforms.uDolor = otro.dolor; sh.uniforms.tDolor = { value: otro.tDolor };
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          if (uDolor > 0.002) sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, texture2D(tDolor, vMapUv).rgb, uDolor);
          diffuseColor *= sampledDiffuseColor;`).replace('#include <common>', '#include <common>\nuniform float uDolor;\nuniform sampler2D tDolor;');
      }
      if (otro && !tinte) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          {   // el pelo plateado que cae por la espalda: sin esto, al sol, es una tabla blanca
            vec3 c = sampledDiffuseColor.rgb; float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
            if (dot(c, vec3(0.3, 0.5, 0.2)) > 0.5 && sat < 0.13 && vAltura > 1.15) sampledDiffuseColor.rgb *= vec3(0.70, 0.71, 0.78);
          }
          diffuseColor *= sampledDiffuseColor;`);
      sh.uniforms.uSolVista = solVista;
      sh.uniforms.uSolBorde = { value: solLuz.clone().multiplyScalar(0.30) };
      sh.uniforms.uSombraHeroe = otro ? { value: 1 } : sombraHeroe;
      sh.uniforms.uFundido = otro ? otro.fundido : fundidoHeroe;
      // Viento en el pelo y la bufanda: se reconocen por el color de la textura (pelo teal oscuro, bufanda roja)
      // y por la altura, así cejas, ojos y piel no se mueven. El viento llega ya en el espacio de cada malla.
      sh.uniforms.uVientoP = otro ? otro.viento : tinte ? vientoCabeza : vientoCuerpo; sh.uniforms.uTiempoP = comun.uTiempo;
      if (tinte && !otro && peloHorneado) { sh.uniforms.uPeloD = peloD; sh.uniforms.uPeloEje = peloEje; sh.uniforms.uTiempoPelo = comun.uTiempo; }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vAltura;\nuniform vec3 uVientoP;\nuniform float uTiempoP;\nuniform sampler2D map;' + (!tinte && !otro ? '\nattribute float bufanda;' : '')
          + (tinte && !otro && peloHorneado ? PELO_DECLARA : ''))
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vAltura = position.y;
          ${!tinte && !otro ? `{   // la joroba: el bulto de la bufanda y la espalda alta se aplanan hacia la columna
            float alta = smoothstep(1.28, 1.38, position.y) * (1.0 - smoothstep(1.50, 1.58, position.y));
            transformed.z += max(0.0, -0.035 - position.z) * 0.42 * alta;
          }` : ''}
          {
            vec3 c = texture2D(map, vMapUv).rgb; float lum = dot(c, vec3(0.3, 0.5, 0.2)), m, amp;
            ${otro ? (tinte
              // Karonte: pelo plateado (claro y sin color) arriba o detrás de la cabeza
              ? `float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
            m = step(0.50, lum) * step(sat, 0.13) * max(step(1.62, position.y), step(position.z, 0.02));
            amp = 0.008 + 0.030 * clamp((1.76 - position.y) / 0.30, 0.0, 1.0) + 0.012 * step(0.11, position.z);`
              // y en el cuerpo: los faldones violetas del abrigo, más sueltos cuanto más abajo; el pelo largo sobre la espalda
              : `float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
            float faldon = step(c.g * 1.2, c.b) * step(c.g * 1.1, c.r) * step(0.08, sat) * step(position.y, 0.98);
            float pelo = step(0.50, lum) * step(sat, 0.13) * step(1.22, position.y) * step(position.z, 0.0);
            m = max(faldon, pelo);
            amp = faldon * (0.004 + 0.075 * smoothstep(0.98, 0.30, position.y)) + pelo * 0.03;`)
            // Cabeza con el pelo horneado por vértice (cabeza_trellis.py): reconocerlo aquí por el color hacía que
            // los brillos del pelo y las costuras del atlas movieran unos vértices sí y otros no (pelo en zigzag).
            : tinte ? `m = ${peloHorneado ? '0.0' : 'step(lum, 0.30) * step(c.r * 1.12, c.b) * max(step(1.655, position.y), step(position.z, 0.045))'};
            amp = 0.006 + 0.026 * clamp((1.76 - position.y) / 0.22, 0.0, 1.0) + 0.012 * step(0.11, position.z);`
            // La bufanda roja viene horneada por vértice (bufanda.py). Antes se reconocía aquí por el color, pero
            // la textura llega en lineal y ahí la piel pasaba por rojo: el viento soplaba la piel de los brazos
            // hasta 6 cm (el brazo en escamas con huecos y, al correr, un bulto claro detrás del hombro).
            : `m = bufanda; amp = 0.045;`}
            float ola = sin(uTiempoP * 9.0 + position.y * 38.0 + position.x * 24.0) * 0.5 + sin(uTiempoP * 14.0 + position.z * 47.0 + position.y * 11.0) * 0.35;
            transformed += m * amp * (uVientoP * (0.8 + 0.45 * ola) + vec3(0.0, 0.25 * ola * length(uVientoP), 0.0));
          }
          ${tinte && !otro && peloHorneado ? PELO_MUEVE : ''}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSolVista, uSolBorde;\nuniform float uSombraHeroe, uFundido;\nvarying float vAltura;\nfloat gSombraMapa;')
        // Con la cámara encima, el personaje se deshace en trama en vez de taparlo todo con la nuca.
        .replace('void main() {', `void main() {
          gSombraMapa = uSombraHeroe;
          if (uFundido < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFundido) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float filo = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * smoothstep(0.80, 1.10, vAltura);
            #ifdef USE_COLOR_ALPHA
            filo *= vColor.a;          // lo hundido dentro de la bufanda no recibe luz de borde: cabeza_trellis.py lo marca en el alfa del tinte
            #endif
            float haciaSol = saturate(dot(normal, uSolVista) * 0.7 + 0.55);
            totalEmissiveRadiance += uSolBorde * filo * haciaSol * (0.35 + diffuseColor.rgb) * (0.25 + 0.75 * uSombraHeroe);
            float relleno = saturate(dot(normal, normalize(vec3(-0.30, 0.42, 0.86))));
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.70) * (0.50 * relleno);
          }`);
    };
    return m;
  }
  const heroe = new THREE.SkinnedMesh(geoHeroe, matPersonaje(tHeroe, 0.78));
  heroe.castShadow = true; heroe.receiveShadow = true; heroe.frustumCulled = false;
  heroe.renderOrder = -30;
  heroe.rotation.order = 'YXZ';                                      // primero el rumbo; la inclinación del nado, sobre su propio eje
  heroe.add(raiz);
  escena.add(heroe);
  heroe.updateMatrixWorld(true);
  heroe.bind(new THREE.Skeleton(huesos));
  if (q.get('dqs') !== '0') activarDQ(heroe);                       // hombros y codos sin aplastarse (dqs.js)
  // Brazos modelados aparte y pegados a los huesos (brazos.js): los de la malla se derretían al bracear.
  if (q.get('brazos') === '1') {
    const nombres = heroeMeta.huesos.map(h => h.nombre), yHombro = heroeMeta.huesos.find(h => h.nombre === 'hombro_i').pos[1];
    crearBrazos({ geo: geoHeroe, img: tHeroe.image, nombres, H, alto: heroeMeta.altura || 1.75, material: tex => {
      const m = matPersonaje(tex, 0.72), previo = m.onBeforeCompile;
      m.onBeforeCompile = (sh, r) => { previo(sh, r); sh.vertexShader = sh.vertexShader.replace('vAltura = position.y;', 'vAltura = 1.3;'); };
      m.customProgramCacheKey = () => 'brazos-heroe';
      return m;
    } });
    quitarBrazos(geoHeroe, nombres, yHombro);
  }
  const geoCabeza = new THREE.BufferGeometry();
  const bloqueBoca = (nombre, T) => new T(binBoca, bocaMeta.bloques[nombre][0], bocaMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  const unir = (T, a, b) => { const r = new T(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  const conNuevos = (nombre, T) => unir(T, bloqueCabeza(nombre, T), bloqueBoca(nombre, T));
  geoCabeza.setAttribute('position', new THREE.BufferAttribute(conNuevos('posicion', Float32Array), 3));
  geoCabeza.setAttribute('normal', new THREE.BufferAttribute(conNuevos('normal', Int8Array), 4, true));
  geoCabeza.setAttribute('uv', new THREE.BufferAttribute(conNuevos('uv', Float32Array), 2));
  geoCabeza.setAttribute('color', new THREE.BufferAttribute(conNuevos('color', Uint8Array), 4, true));
  geoCabeza.setAttribute('boca', new THREE.BufferAttribute(bloqueBoca('boca', Uint8Array), 2, true));
  if (peloHorneado) geoCabeza.setAttribute('pelo', new THREE.BufferAttribute(unir(Uint8Array, bloqueCabeza('pelo', Uint8Array), new Uint8Array(bloqueBoca('posicion', Float32Array).length / 3)), 1, true));
  {
    const fuera = new Set(bloqueBoca('quitar', Uint32Array)), ind = bloqueCabeza('indice', Uint32Array);
    const quedan = new Uint32Array(ind.length - fuera.size * 3);
    for (let i = 0, j = 0; i < ind.length; i += 3) if (!fuera.has(i / 3)) { quedan[j++] = ind[i]; quedan[j++] = ind[i + 1]; quedan[j++] = ind[i + 2]; }
    geoCabeza.setIndex(new THREE.BufferAttribute(unir(Uint32Array, quedan, bloqueBoca('caras', Uint32Array)), 1));
  }
  tCabeza.anisotropy = tCabezaFuerza.anisotropy = tCabezaGrito.anisotropy = tCabezaSereno.anisotropy = tCabezaGolpe.anisotropy = Math.min(8, render.capabilities.getMaxAnisotropy());
  const cabeza = new THREE.Mesh(geoCabeza, matPersonaje(tCabeza, 0.70, true));
  cabeza.castShadow = true; cabeza.receiveShadow = true; cabeza.frustumCulled = false;
  if (peloHorneado) {
    cabeza.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    cabeza.customDepthMaterial.onBeforeCompile = sh => {
      sh.uniforms.uPeloD = peloD; sh.uniforms.uPeloEje = peloEje; sh.uniforms.uTiempoPelo = comun.uTiempo;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + PELO_DECLARA).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PELO_MUEVE);
    };
    cabeza.customDepthMaterial.customProgramCacheKey = () => 'cabeza-sombra-pelo';
  }
  cabeza.renderOrder = -30;
  cabeza.position.fromArray(heroeMeta.huesos.find(h => h.nombre === cabezaMeta.hueso).pos).negate();
  cabeza.position.z -= 0.012; cabeza.position.y += 0.006;          // menos cabeza adelantada: se ve el cuello
  H[cabezaMeta.hueso].add(cabeza);
  // ---------------- pelo con física ----------------
  // Ocho péndulos alrededor de la cabeza (flequillo, patillas, nuca). Cada uno es una masa unida por un resorte a su
  // punta de reposo, que viaja con la cabeza: cuando la cabeza frena, gira, cae o se sacude con un golpe, la masa
  // llega tarde y se pasa. Además la empuja el aire: el viento del valle menos la velocidad de la propia punta, así
  // corriendo el pelo se va hacia atrás sin que nadie se lo diga. No entra en el cráneo.
  // Mechones cortos = resorte duro (5 a 7 Hz). Con 2,5 a 3,5 Hz entraban en resonancia con el trote, que mueve la
  // frente ±4 cm a 2,9 Hz (medido), y el pelo iba clavado en su tope todo el tiempo que corría.
  // Tope de 1,6 cm en la punta: el pelo de TRELLIS es una cáscara soldada a la cabeza; con 2,6 cm ya asoma la piel
  // sin pintar de debajo del mechón de la sien, y con 4,6 cm se abre como una campana (visto en capturas).
  const PELO_FRENO = +(q.get('pelofreno') ?? 0.32), PELO_ARRASTRE = +(q.get('peloaire') ?? 3.2), PELO_DURO = +(q.get('peloduro') ?? 1), PELO_TOPE = +(q.get('pelotope') ?? 0.016);
  const pendulos = (() => {
    if (!peloHorneado) return [];
    const pos = geoCabeza.attributes.position, w = geoCabeza.attributes.pelo, suma = Array.from({ length: PELO_N }, () => [0, 0, 0, 0]);
    for (let i = 0; i < w.count; i++) {
      const p = w.getX(i); if (p < 0.3) continue;
      const k = ((Math.round(Math.atan2(pos.getX(i) - peloEje.value.x, pos.getZ(i) - peloEje.value.y) / (2 * Math.PI) * PELO_N) % PELO_N) + PELO_N) % PELO_N;
      suma[k][0] += pos.getX(i) * p; suma[k][1] += pos.getY(i) * p; suma[k][2] += pos.getZ(i) * p; suma[k][3] += p;
    }
    return suma.map(([x, y, z, n], k) => {
      const ang = k / PELO_N * 2 * Math.PI, fuera = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang));
      const ancla = n > 0 ? new THREE.Vector3(x / n, y / n, z / n) : new THREE.Vector3(peloEje.value.x + 0.1 * fuera.x, 1.58, peloEje.value.y + 0.1 * fuera.z);
      // la nuca, más larga y suelta, va más lenta que el flequillo; y cada mechón con su compás, o se mueven como un casco
      const detras = 0.5 - 0.5 * Math.cos(ang);
      return { ancla, fuera, p: new THREE.Vector3(), v: new THREE.Vector3(), r0: new THREE.Vector3(), listo: false, w: PELO_DURO * (43 - 13 * detras + 5 * ((k * 0.618) % 1)), fase: k * 2.399 };
    });
  })();
  const peloM = new THREE.Matrix4(), peloR = new THREE.Vector3(), peloRi = new THREE.Vector3(), peloVa = new THREE.Vector3(), peloAire = new THREE.Vector3(), peloAc = new THREE.Vector3(), peloFuera = new THREE.Vector3();
  function avanzarPelo(dt, t) {
    if (!pendulos.length) return;
    cabeza.updateWorldMatrix(true, false);
    const M = cabeza.matrixWorld; peloM.copy(M).invert();
    const pasos = Math.max(1, Math.ceil(dt * 240)), h = dt / pasos, calma = quietud ? 0.35 : 1;
    pendulos.forEach((s, k) => {
      peloR.copy(s.ancla).applyMatrix4(M);
      if (!s.listo || peloR.distanceToSquared(s.r0) > 0.25) { s.p.copy(peloR); s.v.set(0, 0, 0); s.r0.copy(peloR); s.listo = true; s.nuevo = true; }
      if (dt > 0) {
        peloVa.copy(peloR).sub(s.r0).divideScalar(dt);                      // velocidad de la raíz en este cuadro
        if (s.nuevo) { s.v.copy(peloVa); s.nuevo = false; }
        // el aire en esa punta: la ráfaga del valle (m/s), con remolinos propios de cada mechón
        const remolino = 0.75 + 0.35 * Math.sin(t * 2.1 + s.fase) + 0.25 * Math.sin(t * 5.3 + s.fase * 1.7);
        peloAire.set(vientoAire.x * 6.2 * remolino + 0.9 * Math.sin(t * 3.4 + s.fase), 0.5 * Math.sin(t * 2.7 + s.fase * 0.6), vientoAire.z * 6.2 * remolino + 0.9 * Math.cos(t * 2.9 + s.fase)).multiplyScalar(calma);
        for (let i = 1; i <= pasos; i++) {
          peloRi.lerpVectors(s.r0, peloR, (i - 1) / pasos);   // la raíz al empezar el paso: con la del final, a 6,6 m/s el resorte tiraba 2,8 cm hacia delante
          peloAc.copy(peloRi).sub(s.p).multiplyScalar(s.w * s.w)                                    // resorte hacia el peinado
            .addScaledVector(peloVa, 2 * PELO_FRENO * s.w).addScaledVector(s.v, -2 * PELO_FRENO * s.w)   // el pelo se frena contra sí mismo
            .addScaledVector(peloAire, PELO_ARRASTRE).addScaledVector(s.v, -PELO_ARRASTRE);         // y el aire lo arrastra
          s.v.addScaledVector(peloAc, h); s.p.addScaledVector(s.v, h);
        }
        s.r0.copy(peloR);
      }
      const d = peloD.value[k].copy(s.p).applyMatrix4(peloM).sub(s.ancla);
      const hacia = d.dot(s.fuera);
      if (hacia < -0.004 || d.lengthSq() > 0.0144) {   // el cráneo: la masa no entra, y pierde la velocidad con la que entraba
        if (hacia < -0.004) d.addScaledVector(s.fuera, -0.004 - hacia);
        if (d.lengthSq() > 0.0144) d.setLength(0.12);
        s.p.copy(s.ancla).add(d).applyMatrix4(M);
        peloFuera.copy(s.fuera).transformDirection(M); peloAc.copy(s.v).sub(peloVa);
        const vn = peloAc.dot(peloFuera); if (vn < 0) s.v.addScaledVector(peloFuera, -vn);
      }
      // Lo que se ve: el mechón no se estira sin fin (tope suave, sin frenazo) ni se levanta solo.
      const largo = d.length(); if (largo > 1e-6) d.multiplyScalar(PELO_TOPE * Math.tanh(largo / PELO_TOPE) / largo);
      if (d.y > 0) d.y *= 0.5;
    });
  }
  // Interior de la boca: paladar, dientes y lengua. Solo se dibuja cuando se abre.
  const geoDentro = new THREE.BufferGeometry();
  geoDentro.setAttribute('position', new THREE.BufferAttribute(bloqueBoca('dentro_posicion', Float32Array), 3));
  geoDentro.setAttribute('color', new THREE.BufferAttribute(bloqueBoca('dentro_color', Uint8Array), 4, true));
  geoDentro.setAttribute('boca', new THREE.BufferAttribute(bloqueBoca('dentro_boca', Uint8Array), 2, true));
  geoDentro.setIndex(new THREE.BufferAttribute(bloqueBoca('dentro_caras', Uint32Array), 1));
  geoDentro.computeVertexNormals();
  const matDentro = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });   // sin luces: el cielo la teñía de azul
  matDentro.customProgramCacheKey = () => 'boca-dentro';
  matDentro.onBeforeCompile = abrirBoca;
  const dentro = new THREE.Mesh(geoDentro, matDentro);
  dentro.frustumCulled = false; dentro.renderOrder = -29; dentro.visible = false;
  cabeza.add(dentro);

  // ---------------- animación: la pose se calcula con fórmulas, no con clips grabados ----------------
  // p es la fase de la zancada; k, cuánto se mueve (0 quieto, 0,42 caminar, 1 correr, 1,2 a toda carrera);
  // aire, cuánto de salto; ladeo, la inclinación hacia la curva; agache, el golpe al caer.
  const punto = new THREE.Vector3(), punto2 = new THREE.Vector3();
  const piernas = ['i', 'd'].map(l => ({ muslo: H['muslo_' + l], rodilla: H['rodilla_' + l], pie: H['pie_' + l],
    l1: H['rodilla_' + l].position.length(), l2: H['pie_' + l].position.length(), tobillo: new THREE.Vector3(), sube: 0, pisando: 0,
    // para la zancada: largos en el plano del paso y cuánto se desvía cada hueso de la vertical en reposo
    p1: Math.hypot(H['rodilla_' + l].position.y, H['rodilla_' + l].position.z), p2: Math.hypot(H['pie_' + l].position.y, H['pie_' + l].position.z),
    a1: Math.atan2(-H['rodilla_' + l].position.z, -H['rodilla_' + l].position.y), a2: Math.atan2(-H['pie_' + l].position.z, -H['pie_' + l].position.y),
    paso: { z: 0, y: 0, fi: 0, suelto: 0, alfa: 0 } }));
  let bajaCadera = 0;
  const suavizarS = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  // Músculos que siguen al cuerpo con retraso: cada segmento de la espalda y el cuello es un resorte
  // amortiguado hacia la pose calculada. Al despegar, al caer y al golpear, el pecho y la cabeza se pasan
  // un poco y vuelven, como un cuerpo de verdad.
  const RESORTES = [['columna', 26, 0.55, 1.0], ['pecho', 22, 0.48, 1.0], ['cabeza', 17, 0.38, 1.0]].map(([n, w, z, g]) =>
    ({ h: H[n], w, z, g, x: 0, vx: 0, zr: 0, vz: 0, yr: 0, vy: 0, listo: false }));
  let pisaba = true;
  function muelles(dt) {
    if (dt <= 0) return;
    const golpe = pisaba !== J.enSuelo ? (J.enSuelo ? 1 : -1) : 0; pisaba = J.enSuelo;
    for (const r of RESORTES) {
      const ox = r.h.rotation.x, oz = r.h.rotation.z, oy = r.h.rotation.y;
      if (!r.listo) { r.x = ox; r.zr = oz; r.yr = oy; r.listo = true; continue; }
      if (golpe > 0) r.vx += 5.5 * r.g * (r.h === H.cabeza ? 1.4 : 1);          // al caer, el cuerpo se dobla y la cabeza asiente
      if (golpe < 0) r.vx -= 3.2 * r.g * (r.h === H.cabeza ? 1.3 : 1);          // al despegar, el pecho se abre
      const pasos = Math.max(1, Math.ceil(dt / 0.008)), h = dt / pasos;
      for (let i = 0; i < pasos; i++) {
        r.vx += (r.w * r.w * (ox - r.x) - 2 * r.z * r.w * r.vx) * h; r.x += r.vx * h;
        r.vz += (r.w * r.w * (oz - r.zr) - 2 * r.z * r.w * r.vz) * h; r.zr += r.vz * h;
        r.vy += (r.w * r.w * (oy - r.yr) - 2 * r.z * r.w * r.vy) * h; r.yr += r.vy * h;
      }
      const w = 1 - 0.7 * combate.C.gana;                                // en pleno tajo manda la cadena cinética del golpe
      r.h.rotation.x = ox + (r.x - ox) * w; r.h.rotation.z = oz + (r.zr - oz) * w; r.h.rotation.y = oy + (r.yr - oy) * w;
    }
  }
  // ---------------- zancada por cinemática inversa ----------------
  // Cada pie sigue un camino en el espacio en vez de sumar senos en el muslo y la rodilla. Apoyado, retrocede
  // a la velocidad del suelo (no patina) y rueda de talón a punta; en el aire recoge el talón, pasa la
  // rodilla al frente y vuelve a caer moviéndose ya hacia atrás. Caminar y correr son el mismo camino con
  // otras medidas. La cadera baja al recibir el peso y sube en el vuelo.
  const LARGO_PIE = 0.17, TALON = 0.07;                                // de tobillo a punta y a talón, como la suela de abajo
  const marcha = { d: 0.6, lc: 0.8, zf: 0.3, talon: 0.3, punta: 0.85, levanta: 0.55, vz: 0, w: new Float32Array(7), z: new Float32Array(7), y: new Float32Array(7) };
  const frac = x => x - Math.floor(x);
  // Curva de Hermite por puntos (w creciente), con la pendiente dada en los dos extremos.
  function curva(ws, vs, m0, m1, w) {
    let i = 0; while (i < ws.length - 2 && w > ws[i + 1]) i++;
    const h = ws[i + 1] - ws[i], t = (w - ws[i]) / h, t2 = t * t, t3 = t2 * t;
    const ma = i === 0 ? m0 : (vs[i + 1] - vs[i - 1]) / (ws[i + 1] - ws[i - 1]);
    const mb = i === ws.length - 2 ? m1 : (vs[i + 2] - vs[i]) / (ws[i + 2] - ws[i]);
    return (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * h * ma + (-2 * t3 + 3 * t2) * vs[i + 1] + (t3 - t2) * h * mb;
  }
  // El tobillo durante el apoyo (q: 0 toca, 1 despega). z es hacia delante de la cadera, y la altura sobre el
  // suelo y fi el cabeceo del pie (positivo = punta abajo). La suela no se mueve respecto al suelo: primero
  // gira sobre el talón, luego va plana y al final rueda sobre la punta, y por eso el tobillo sube y avanza.
  function apoyoPie(q, G, o) {
    const fi = -G.talon * (1 - suavizar(0, 0.2, q)) + G.punta * suavizar(G.levanta, 1, q);
    const ref = G.zf - G.lc * q, sn = Math.sin(fi), cs = Math.cos(fi);
    if (fi >= 0) { o.z = ref + LARGO_PIE * (1 - cs) + tobillo * sn; o.y = tobillo * cs + LARGO_PIE * sn; }
    else { o.z = ref + tobillo * sn + TALON * (cs - 1); o.y = tobillo * cs - TALON * sn; }
    o.fi = fi; o.suelto = 0; o.alfa = 0;
  }
  function pasoPie(u, G, o) {
    if (u < G.d) { apoyoPie(u / G.d, G, o); return; }
    const w = (u - G.d) / (1 - G.d);
    o.z = curva(G.w, G.z, G.vz, G.vz, w);
    o.y = curva(G.w, G.y, 0.4, -0.25, w);
    o.suelto = suavizar(0, 0.14, w) * (1 - suavizar(0.84, 1, w));      // en el aire el pie cuelga del tobillo
    o.fi = w < 0.5 ? G.punta + 2.2 * w : -G.talon;                     // solo pesa al despegar y al caer
    o.alfa = G.cuelga + (-0.10 - G.cuelga) * suavizar(0.3, 0.9, w);    // punta suelta al recoger, levantada al caer
  }
  // Ángulos de muslo y rodilla para que el tobillo quede en (vy, vz) desde la cadera, contando con que en
  // reposo los huesos no cuelgan rectos (la pierna derecha del modelo tiene la espinilla echada adelante).
  function alcanzarPie(g, vy, vz, o) {
    const d = acotar(Math.hypot(vy, vz), Math.abs(g.p1 - g.p2) + 0.02, g.p1 + g.p2 - 0.002);
    const muslo = Math.atan2(-vz, -vy) - Math.acos(acotar((g.p1 * g.p1 + d * d - g.p2 * g.p2) / (2 * g.p1 * d), -1, 1));
    const dobla = Math.PI - Math.acos(acotar((g.p1 * g.p1 + g.p2 * g.p2 - d * d) / (2 * g.p1 * g.p2), -1, 1));
    o.muslo = muslo - g.a1; o.rodilla = dobla - g.a2 + g.a1;
    return o;
  }
  const ikPie = { muslo: 0, rodilla: 0 };

  function posar(p, k, t, aire, ladeo, agache, cansancio) {
    const s = Math.sin(p), c = Math.cos(p);
    const trote = Math.min(1, k * 1.6);
    const respiro = Math.sin(t * (1.7 + 2.2 * cansancio)) * (1 - Math.min(1, k)) * (1 + 1.5 * cansancio);

    // Al correr el cuerpo entero se lanza hacia delante desde los pies (J.lanza, en fotograma) y el tronco
    // no va tieso: la cadera gira con la pierna que avanza, el pecho contra ella, la columna ondula con
    // cada apoyo (se hunde al recibir el peso y se estira al empujar) y se ladea hacia el pie que pisa.
    const kk = Math.min(1.2, k), c2 = Math.cos(2 * p);
    raiz.position.y = alturaCadera;
    raiz.rotation.set(0.05 * kk + 0.035 * kk * c2 + 0.10 * aire, 0.17 * trote * s, 0.045 * trote * c + ladeo);
    H.columna.rotation.set(0.03 * kk + 0.04 * kk * c2 + 0.012 * respiro + 0.10 * cansancio, -0.13 * trote * s, -0.05 * trote * c - 0.35 * ladeo);
    H.pecho.rotation.set(0.04 * kk - 0.03 * kk * c2 + 0.02 * respiro + 0.12 * cansancio, -0.20 * trote * s, -0.04 * trote * c - 0.25 * ladeo);
    H.cabeza.rotation.set(-0.27 * kk - 0.02 * kk * c2 - 0.12 * cansancio - 0.10 * aire, 0.14 * trote * s, 0.05 * trote * c - 0.2 * ladeo);

    // --- piernas: la medida de la zancada según la marcha (0 caminar … 1 correr, y un poco más al esprintar)
    const G = marcha, r = acotar((k - 0.42) / 0.58, 0, 1), sp = acotar((k - 1) / 0.2, 0, 1), mz = (a, b) => a + (b - a) * r;
    const anda = suavizar(0, 0.17, k) * (1 - J.nado);                 // de pie no hay zancada
    const largo = J.largo || 1;
    G.d = Math.min(mz(0.60, 0.25) - 0.04 * sp, (mz(0.86, 0.76) + 0.03 * sp) / largo);     // fracción del ciclo con el pie en el suelo
    G.lc = largo * G.d;                                               // lo que el suelo corre bajo el pie apoyado
    G.zf = G.lc * mz(0.37, 0.30);                                     // cuánto cae por delante de la cadera: corriendo, casi debajo
    G.talon = mz(0.30, 0.04); G.punta = mz(0.85, 0.75); G.levanta = mz(0.55, 0.38); G.cuelga = mz(0.12, 0.38);
    G.vz = -G.lc / G.d * (1 - G.d);
    const o = piernas[0].paso;
    apoyoPie(1, G, o); const z0 = o.z, y0 = o.y;                      // dónde despega el pie…
    apoyoPie(0, G, o); const z1 = o.z, y1 = o.y;                      // …y dónde vuelve a caer
    // El vuelo del pie, sacado de ángulos reales de muslo y rodilla (caminar → correr):
    const W = G.w, Z = G.z, Y = G.y;
    W[0] = 0;    Z[0] = z0;                              Y[0] = y0;
    W[1] = 0.18; Z[1] = z0 + mz(0.04, -0.10);            Y[1] = mz(0.29, 0.44) + 0.03 * sp;   // muslo atrás, la rodilla se cierra: el talón sube
    W[2] = 0.38; Z[2] = mz(-0.20, -0.33);                Y[2] = mz(0.215, 0.54) + 0.04 * sp;  // talón recogido (rodilla a 110° corriendo)
    W[3] = 0.56; Z[3] = mz(-0.03, -0.12);                Y[3] = mz(0.165, 0.385);             // el muslo ya va delante; el pie aún detrás
    W[4] = 0.74; Z[4] = mz(0.15, 0.145) + 0.04 * sp;     Y[4] = mz(0.15, 0.265) + 0.04 * sp;  // rodilla al frente (muslo a ~55°)
    W[5] = 0.90; Z[5] = z1 + mz(-0.01, 0.09);            Y[5] = y1 + mz(0.02, 0.065);         // la pierna se estira y ya vuelve hacia atrás
    W[6] = 1;    Z[6] = z1;                              Y[6] = y1;
    // la pierna _i toca el suelo en p = π/2 (ahí suena su pisada); la otra, medio ciclo después
    const ui = frac(p / (Math.PI * 2) - 0.25);
    let tope = Infinity;
    for (let n = 0; n < 2; n++) {
      const g = piernas[n], u = frac(ui + 0.5 * n), q = g.paso;
      pasoPie(u, G, q);
      q.z *= anda; q.y = tobillo + (q.y - tobillo) * anda; q.fi *= anda;
      if (u < G.d) tope = Math.min(tope, q.y + Math.sqrt(Math.max(0.01, (g.p1 + g.p2 - 0.006) ** 2 - q.z * q.z)));
    }
    // la cadera: caminando sube sobre la pierna de apoyo; corriendo se hunde en el apoyo y sube en el vuelo
    const altoPaso = mz(0.880, 0.860) - 0.008 * sp + mz(0.016, -0.014) * Math.cos(4 * Math.PI * (ui - G.d / 2));
    raiz.updateMatrixWorld(true);
    const altoAhora = (H.muslo_i.matrixWorld.elements[13] + H.muslo_d.matrixWorld.elements[13]) / 2 - heroe.position.y;
    raiz.position.y += anda * (Math.min(altoPaso, tope) - altoAhora) / Math.max(0.5, Math.cos(heroe.rotation.x)) - 0.10 * agache;
    raiz.updateMatrixWorld(true);
    const adelX = Math.sin(heroe.rotation.y), adelZ = Math.cos(heroe.rotation.y), inclinado = heroe.rotation.x + raiz.rotation.x;
    for (const g of piernas) {
      const q = g.paso;
      punto.setFromMatrixPosition(g.muslo.matrixWorld);               // la articulación de la cadera, en el mundo
      punto.x += adelX * q.z; punto.z += adelZ * q.z; punto.y = heroe.position.y + q.y;
      raiz.worldToLocal(punto).sub(g.muslo.position);
      alcanzarPie(g, punto.y, punto.z, ikPie);
      // de pie manda la pose de reposo (y el agache de caer); andando, la zancada. El giro (y) y la apertura (z)
      // vuelven a cero en cada cuadro: el tajo le suma al muslo el giro que la cadera hace de más, y si nadie
      // lo borra se acumula —56° por golpe— y las piernas quedan torcidas para el resto de la partida.
      g.muslo.rotation.set(anda * ikPie.muslo - (1 - anda) * 0.35 * agache, 0, 0);
      g.rodilla.rotation.x = anda * ikPie.rodilla + (1 - anda) * 0.7 * agache;
      g.pie.rotation.x = anda * ((1 - q.suelto) * (q.fi - (inclinado + ikPie.muslo + ikPie.rodilla)) + q.suelto * q.alfa);
    }

    // --- brazos. El libre (_i) va contra su pierna: atrás cuando ella cae delante. Caminando cuelga casi
    // recto; corriendo el codo se cierra a escuadra, la mano sube al pecho al ir adelante y baja a la cadera
    // al ir atrás. Hacia atrás el hombro llega poco: más allá la axila de la malla se estira en placa.
    const corre = suavizar(0.42, 0.95, k), br = 0.25 + 0.30 * Math.min(1.15, k);
    const idaI = -0.18 * kk + br * s;
    H.hombro_i.rotation.set(trote * (idaI > 0 ? idaI * 0.85 : idaI), 0.28 * corre, 0.05 * corre - 0.02 * respiro);
    H.codo_i.rotation.set(-trote * (0.30 + 1.15 * corre) + 0.20 * corre * s, 0, 0);
    H.mano_i.rotation.set(0, 0, 0);
    // El de la espada (_d) bracea corto y lleva la hoja tendida hacia atrás y abajo, con el brazo casi recto.
    H.hombro_d.rotation.set(trote * (0.26 - 0.10 * kk * s), 0, 0.14 * trote + 0.02 * respiro);
    H.codo_d.rotation.set(-trote * (0.15 + 0.08 * (1 - s)), 0, 0);
    H.mano_d.rotation.set(trote * (0.70 + 0.35 * Math.min(1, k) + 0.12 * s), 0, 0);

    if (aire > 0.001) {
      // Salto por fases, según la velocidad vertical: impulso (piernas estiradas, espalda arqueada, mirada arriba),
      // cumbre (rodillas al pecho, espalda curva) y caída (piernas que buscan el suelo, brazos que equilibran).
      const v = J.enSuelo ? 0 : J.vy / V_SALTO;
      const sube = suavizarS(0.15, 0.85, v), cae = suavizarS(-0.1, -0.9, v), cumbre = Math.max(0, 1 - sube - cae);
      const m = (hueso, eje, valor) => { hueso.rotation[eje] += (valor - hueso.rotation[eje]) * aire; };
      const mez = (a, b, c) => a * sube + b * cumbre + c * cae;
      m(raiz, 'x', mez(-0.06, 0.30, 0.08));
      m(H.columna, 'x', mez(-0.30, 0.34, 0.06)); m(H.pecho, 'x', mez(-0.26, 0.24, -0.12));
      m(H.cabeza, 'x', mez(-0.38, 0.10, 0.32));
      m(H.muslo_i, 'x', mez(-1.05, -1.35, -0.45)); m(H.rodilla_i, 'x', mez(1.15, 1.75, 0.40)); m(H.pie_i, 'x', mez(0.30, 0.50, 0.10));
      m(H.muslo_d, 'x', mez(0.38, -0.95, -0.20)); m(H.rodilla_d, 'x', mez(0.30, 1.65, 0.55)); m(H.pie_d, 'x', mez(0.75, 0.45, 0.15));
      m(H.hombro_i, 'x', mez(-1.35, -0.45, -0.55)); m(H.hombro_i, 'z', mez(-0.35, -1.05, -0.95)); m(H.codo_i, 'x', mez(-0.35, -0.9, -0.3));
      m(H.hombro_d, 'x', mez(-0.9, 0.05, -0.2)); m(H.hombro_d, 'z', mez(0.30, 0.95, 0.85)); m(H.codo_d, 'x', mez(-0.4, -0.7, -0.25));
      raiz.position.y += (alturaCadera + 0.10 * cumbre - raiz.position.y) * aire;
    }
    // Los pies mandan: ni se hunden en el suelo ni flotan más de lo que dura el salto de la zancada.
    raiz.updateMatrixWorld(true);
    if (aire < 0.5 && J.nado < 0.5) {
      let suela = Infinity;
      for (const pie of [H.pie_i, H.pie_d]) for (const z of [-0.07, 0.17]) {
        const y = punto.set(0, -tobillo, z).applyMatrix4(pie.matrixWorld).y - heroe.position.y;
        if (y < suela) suela = y;
      }
      const salto = 0.16 * Math.max(0, 2 * Math.min(1, k) - 1);
      if (suela < 0) raiz.position.y -= suela;
      else if (suela > salto) raiz.position.y -= suela - salto;
    }
  }
  // Nado: crol cuando avanza, brazos que reman y piernas que patalean cuando flota quieto. El cuerpo se
  // inclina hacia adelante sobre la cadera y la cabeza queda fuera del agua, mirando al frente.
  function nadar(n, t) {
    if (n < 0.005) { J.inclina = 0; return; }
    const b = J.brazada, cw = suavizar(0.35, 1.6, J.velocidad), inclina = 0.32 + 0.66 * cw;
    J.inclina = inclina * n + 0.55 * acotar(((J.buceo || 0) - (J.buceoReal || 0)) / 0.7, -0.6, 1) * n;     // de cabeza al bajar, mirando arriba al subir
    const m = (hueso, x, y, z) => { const r = hueso.rotation; r.x += (x - r.x) * n; r.y += (y - r.y) * n; r.z += (z - r.z) * n; };
    const mezcla = (a, c, k) => a + (c - a) * k;
    const alcance = -(Math.PI / 2 + inclina), ci = b % (Math.PI * 2), cd = (b + Math.PI) % (Math.PI * 2);
    // crol: el brazo entra adelante, tira por debajo del cuerpo y vuelve por encima del agua
    m(H.hombro_i, mezcla(-0.55 + 0.35 * Math.sin(b), alcance + ci, cw), 0, mezcla(-1.05 - 0.3 * Math.sin(b), -0.22, cw));
    m(H.hombro_d, mezcla(-0.55 + 0.35 * Math.sin(b), alcance + cd, cw), 0, mezcla(1.05 + 0.3 * Math.sin(b), 0.22, cw));
    m(H.codo_i, mezcla(-0.75, -0.55 * Math.max(0, Math.sin(ci)), cw), 0, 0);
    m(H.codo_d, mezcla(-0.75, -0.55 * Math.max(0, Math.sin(cd)), cw), 0, 0);
    m(H.mano_d, 0, 0, 0); m(H.mano_i, 0, 0, 0);
    const patada = Math.sin(t * (5 + 5 * cw)) * (0.22 + 0.2 * cw);
    m(H.muslo_i, -0.12 + patada, 0, 0.05); m(H.muslo_d, -0.12 - patada, 0, -0.05);
    m(H.rodilla_i, 0.25 + 0.25 * Math.max(0, -patada * 3), 0, 0); m(H.rodilla_d, 0.25 + 0.25 * Math.max(0, patada * 3), 0, 0);
    m(H.pie_i, 0.75, 0, 0); m(H.pie_d, 0.75, 0, 0);
    m(H.columna, -0.10 * cw, 0.08 * Math.sin(b) * cw, 0); m(H.pecho, -0.08 * cw, 0.12 * Math.sin(b) * cw, 0);
    m(H.cabeza, -inclina * 0.72 - 0.08, 0.22 * Math.sin(b) * cw, 0);
    raiz.rotation.x += (0 - raiz.rotation.x) * n; raiz.rotation.y += (0.10 * Math.sin(b) * cw - raiz.rotation.y) * n; raiz.rotation.z += (0 - raiz.rotation.z) * n;
    raiz.position.y += (alturaCadera - raiz.position.y) * n;
  }
  // Ángulos de muslo y rodilla para que el tobillo llegue a un punto (en el plano de la zancada).
  function alcanzar(g, v, salida) {
    const d = acotar(Math.hypot(v.y, v.z), Math.abs(g.l1 - g.l2) + 0.02, g.l1 + g.l2 - 0.004);
    const linea = Math.atan2(-v.z, -v.y);
    salida.muslo = linea - Math.acos(acotar((g.l1 * g.l1 + d * d - g.l2 * g.l2) / (2 * g.l1 * d), -1, 1));
    salida.rodilla = Math.PI - Math.acos(acotar((g.l1 * g.l1 + g.l2 * g.l2 - d * d) / (2 * g.l1 * g.l2), -1, 1));
    return salida;
  }
  const antes = { muslo: 0, rodilla: 0 }, despues = { muslo: 0, rodilla: 0 };
  // En una ladera cada pie pisa a distinta altura: la cadera baja hasta el pie de abajo y la otra pierna
  // se dobla lo que haga falta. Los pies se apoyan siguiendo la pendiente.
  function plantarPies(dt, cuanto, haciaX, haciaZ) {
    raiz.updateMatrixWorld(true);
    let menor = Infinity;
    for (const g of piernas) {
      g.pie.getWorldPosition(g.tobillo);
      g.sube = mundo.altura(g.tobillo.x, g.tobillo.z) - heroe.position.y;
      g.pisando = 1 - suavizar(0.03, 0.16, g.tobillo.y - heroe.position.y - tobillo);
      menor = Math.min(menor, g.sube < 0 ? g.sube * g.pisando : g.sube);      // el pie en el aire no obliga a bajar la cadera
    }
    bajaCadera += (acotar(menor, -0.38, 0.3) * cuanto - bajaCadera) * (1 - Math.exp(-dt * 14));
    if (cuanto < 0.01 && Math.abs(bajaCadera) < 0.002) return;
    raiz.position.y += bajaCadera;
    raiz.updateMatrixWorld(true);
    const cuesta = Math.atan((mundo.altura(heroe.position.x + haciaX * 0.3, heroe.position.z + haciaZ * 0.3)
      - mundo.altura(heroe.position.x - haciaX * 0.3, heroe.position.z - haciaZ * 0.3)) / 0.6);
    for (const g of piernas) {
      const alza = acotar(g.sube * cuanto - bajaCadera, 0, 0.55);
      punto.copy(g.tobillo).setY(g.tobillo.y + bajaCadera);
      punto2.copy(punto).setY(punto.y + alza);
      raiz.worldToLocal(punto).sub(g.muslo.position);
      raiz.worldToLocal(punto2).sub(g.muslo.position);
      alcanzar(g, punto, antes); alcanzar(g, punto2, despues);
      const dm = despues.muslo - antes.muslo, dr = despues.rodilla - antes.rodilla;
      g.muslo.rotation.x += dm; g.rodilla.rotation.x += dr;
      g.pie.rotation.x += -(dm + dr) - cuesta * g.pisando * cuanto;
    }
  }

  // ---------------- el personaje en el mundo ----------------
  const V_CAMINAR = 1.5, V_CORRER = 4.6, V_SPRINT = 7.0, GRAVEDAD = 21, V_SALTO = 6.4, V_NADO = 2.4, V_NADO_RAPIDO = 3.6;
  const terna = nombre => (q.get(nombre) || '').split(',').map(Number);
  const arranque = q.has('pos') ? { x: terna('pos')[0], z: terna('pos')[1], rumbo: rad(Number(q.get('rumbo') ?? 180)) }
    : (Number.isFinite(partida.x) ? { x: partida.x, z: partida.z, rumbo: partida.rumbo ?? INICIO.rumbo } : INICIO);
  const J = { x: arranque.x, z: arranque.z, y: 0, vx: 0, vz: 0, vy: 0, rumbo: arranque.rumbo, giro: 0, enSuelo: true, k: 0, fase: 0,
    aguante: 1, agotado: false, sinCorrer: 9, aire: 0, agache: 0, ladeo: 0, prof: 0, velocidad: 0, cansancio: 0, corriendo: false, nado: 0, brazada: 0, inclina: 0 };
  J.y = mundo.altura(J.x, J.z);
  const grad = { x: 0, z: 0 };
  const mandos = crearMandos(lienzo, { alUsar: tipo => { document.documentElement.dataset.mando = tipo; } });
  const sonido = crearSonido();
  if (q.has('auto')) { const [x, y, c] = terna('auto'); Object.assign(mandos.forzada, { x: x || 0, y: y || 0, correr: !!c, activa: true }); }
  let jugando = false;

  function suelo(x, z) {
    return -mundo.altura(x, z) > 0.03 ? 'agua' : (mundo.aSendero(x, z) < 1.1 || mundo.desnudo(x, z) > 0.5) ? 'tierra' : 'pasto';
  }
  function pisada(lado) {
    // `lado` es +1 para el pie izquierdo (el +x del modelo) y -1 para el derecho; el pie cae un poco adelante.
    const c = Math.cos(J.rumbo), s = Math.sin(J.rumbo), px = J.x + c * 0.13 * lado + s * 0.25, pz = J.z - s * 0.13 * lado + c * 0.25;
    const tipo = suelo(J.x, J.z), fuerza = Math.min(1, J.k);
    sonido.paso(tipo, fuerza);
    if (tipo === 'tierra' && J.k > 0.3) polvo.soltar(px, J.y + 0.03, pz, 6, { fuerza: 0.45 + 0.75 * fuerza, abre: 0.5, sube: 0.4, vx: -J.vx * 0.12, vz: -J.vz * 0.12 });
    if (tipo === 'agua') gotas.soltar(px, 0.02, pz, 5 + Math.round(6 * fuerza), { fuerza: 0.16 + 0.10 * fuerza, abre: 1.6, sube: 1.6 + 1.4 * fuerza, vida: 0.7, vx: J.vx * 0.25, vz: J.vz * 0.25 });
  }

  function mover(dt, ent) {
    const mag = Math.min(1, Math.hypot(ent.x, ent.y));
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);          // hacia donde mira la cámara
    const dx = fx * ent.y - fz * ent.x, dz = fz * ent.y + fx * ent.x;
    const h0 = mundo.altura(J.x, J.z);
    mundo.pendiente(J.x, J.z, grad);
    const empinado = Math.hypot(grad.x, grad.z);
    J.prof = Math.max(0, -h0);
    let vObj = 0;
    J.corriendo = false;
    if (mag > 0.05) {
      const dif = envolver(Math.atan2(dx, dz) - J.rumbo);
      const paso = dif * (1 - Math.exp(-dt * (J.enSuelo ? 12 : 4)));
      J.rumbo += paso; J.giro = dt > 0 ? paso / dt : 0;
      J.corriendo = ent.correr && !J.agotado && mag > 0.5 && !ent.caminar && (J.prof < 0.5 || J.nado > 0.5);
      if (ent.caminar || mag < 0.6) vObj = V_CAMINAR * Math.max(0.45, Math.min(1, mag / 0.6));
      else vObj = J.corriendo ? V_SPRINT : V_CAMINAR + (V_CORRER - V_CAMINAR) * ((mag - 0.6) / 0.4) ** 0.7;
      if (J.agotado) vObj = Math.min(vObj, 2.3);
      vObj *= Math.max(0.2, Math.cos(Math.min(Math.abs(dif), 1.5)));           // al dar media vuelta frena y gira
      const sube = grad.x * Math.sin(J.rumbo) + grad.z * Math.cos(J.rumbo);     // metros que sube por metro que avanza
      vObj *= sube > 0 ? 1 - Math.min(0.62, sube * 0.95) : 1 + Math.min(0.12, -sube * 0.25);
      vObj *= 1 - 0.55 * suavizar(0.2, 0.95, J.prof) * (1 - J.nado);
      if (J.nado > 0.5) vObj = (J.corriendo ? V_NADO_RAPIDO : V_NADO) * Math.min(1, mag / 0.6) * Math.max(0.3, Math.cos(Math.min(Math.abs(dif), 1.5)));
    } else J.giro = 0;
    const hx = Math.sin(J.rumbo), hz = Math.cos(J.rumbo), rapidez = Math.hypot(J.vx, J.vz);
    const mezcla = 1 - Math.exp(-dt * (J.enSuelo ? (vObj > rapidez ? 9 : 12) : 1.6));
    J.vx += (hx * vObj - J.vx) * mezcla; J.vz += (hz * vObj - J.vz) * mezcla;
    if (J.enSuelo && empinado > 0.8) {                             // demasiado empinado: resbala cuesta abajo
      const f = (empinado - 0.6) * 30 * dt, gx = grad.x / empinado, gz = grad.z / empinado, sub = J.vx * gx + J.vz * gz;
      if (sub > 0) { J.vx -= gx * sub; J.vz -= gz * sub; }
      J.vx -= gx * f; J.vz -= gz * f;
    }
    // aguante: correr a fondo cansa
    if (J.corriendo && rapidez > 3) {
      J.aguante -= dt / 6.5; J.sinCorrer = 0;
      if (J.aguante <= 0) { J.aguante = 0; J.agotado = true; }
    } else {
      J.sinCorrer += dt;
      if (J.sinCorrer > 0.8) J.aguante = Math.min(1, J.aguante + dt / (J.agotado ? 2.4 : 3.0));
      if (J.agotado && J.aguante >= 1) J.agotado = false;
    }
    J.cansancio += ((J.agotado ? 1 : 0) - J.cansancio) * (1 - Math.exp(-dt * 4));
    // Donde el agua pasa del pecho, nada.
    J.nado += (suavizar(1.0, 1.4, J.prof) * (J.enSuelo ? 1 : 0) - J.nado) * (1 - Math.exp(-dt * 5));

    let nx = J.x + J.vx * dt, nz = J.z + J.vz * dt;
    mundo.choquesCerca(nx, nz, c => {
      const ox = nx - c.x, oz = nz - c.z, d = Math.hypot(ox, oz), min = c.r + 0.3;
      if (d >= min || d < 1e-4) return;
      nx += ox * (min - d) / d; nz += oz * (min - d) / d;
      const vn = (J.vx * ox + J.vz * oz) / d;
      if (vn < 0) { J.vx -= ox / d * vn; J.vz -= oz / d * vn; }
    });
    nx = acotar(nx, -MUNDO + 8, MUNDO - 8); nz = acotar(nz, -MUNDO + 8, MUNDO - 8);
    J.x = nx; J.z = nz;

    // Nadando, la cadera queda bajo la superficie y los hombros a ras del agua.
    const fondo = mundo.altura(J.x, J.z);
    let h = J.nado > 0.005 ? fondo + (-0.24 - alturaCadera * Math.cos(J.inclina) - fondo) * J.nado : fondo;
    // Buceo: baja hasta J.buceo metros bajo la superficie, sin tocar el fondo.
    J.buceoReal = (J.buceoReal || 0) + ((J.nado > 0.5 ? J.buceo || 0 : 0) - (J.buceoReal || 0)) * (1 - Math.exp(-dt * 2.2));
    if (J.buceoReal > 0.01) h = Math.max(fondo + 0.35, h - J.buceoReal);
    if (J.enSuelo) {
      if (ent.saltar && J.prof < 0.6) { J.vy = V_SALTO; J.enSuelo = false; sonido.saltar(); }
      else J.y = Math.abs(h - J.y) > 0.7 ? h : J.y + (h - J.y) * (1 - Math.exp(-dt * 30));
    }
    if (!J.enSuelo) {
      J.vy -= GRAVEDAD * (J.flota ?? 1) * dt; J.y += J.vy * dt;
      if (J.y <= h && J.vy < 0) {
        J.y = h; J.enSuelo = true; J.agache = Math.min(1, -J.vy / 8.5); J.vy = 0;
        sonido.aterrizar(J.agache);
        const tipo = suelo(J.x, J.z);
        if (tipo === 'tierra') polvo.soltar(J.x, J.y + 0.03, J.z, 14, { fuerza: 1.1, abre: 1.4, sube: 0.4, radio: 0.2 });
        if (tipo === 'agua') gotas.soltar(J.x, 0.02, J.z, 22, { fuerza: 0.25, abre: 2.6, sube: 2.8, vida: 0.8, radio: 0.2 });
      }
    }
    J.aire += ((J.enSuelo ? 0 : 1) - J.aire) * (1 - Math.exp(-dt * 14));
    J.agache *= Math.exp(-dt * 6);

    // zancada: la fase avanza con la distancia recorrida, así los pies no patinan
    const v = Math.hypot(J.vx, J.vz);
    J.velocidad = v;
    const kObj = v < 1.5 ? 0.42 * v / 1.5 : v < 4.6 ? 0.42 + 0.58 * (v - 1.5) / 3.1 : 1 + 0.2 * Math.min(1, (v - 4.6) / 2.4);
    J.k += (kObj - J.k) * (1 - Math.exp(-dt * 10));
    const largo = v < 1.5 ? 0.95 + 0.47 * v / 1.5 : v < 4.6 ? 1.42 + 1.68 * (v - 1.5) / 3.1 : 3.1 + 0.85 * Math.min(1, (v - 4.6) / 2.4);
    J.largo = largo;                                                   // la zancada (posar) mide el paso con esto: así el pie no patina
    const previa = J.fase;
    J.fase += J.enSuelo ? Math.PI * 2 * v * dt / largo : dt * 1.5;
    const brazadaAntes = J.brazada;
    J.brazada += dt * (2.4 + 1.6 * v);
    if (J.nado > 0.5 && dt > 0 && Math.floor(J.brazada / Math.PI) !== Math.floor(brazadaAntes / Math.PI)) {     // cada brazada salpica
      const lado = Math.floor(J.brazada / Math.PI) % 2 ? 1 : -1, c = Math.cos(J.rumbo), s = Math.sin(J.rumbo);
      const px = J.x + s * 0.9 + c * 0.3 * lado, pz = J.z + c * 0.9 - s * 0.3 * lado;
      if (v > 0.6) { gotas.soltar(px, 0.02, pz, 6 + Math.round(3 * v), { fuerza: 0.2, abre: 1.4, sube: 1.9, vida: 0.7, vx: J.vx * 0.3, vz: J.vz * 0.3 }); sonido.paso('agua', 0.5 + 0.2 * v); }
    }
    if (J.enSuelo && v > 0.5 && dt > 0 && J.nado < 0.5) {
      const cuarto = f => Math.floor((f - Math.PI / 2) / Math.PI);
      if (cuarto(J.fase) !== cuarto(previa)) pisada(cuarto(J.fase) % 2 === 0 ? 1 : -1);
    }
    J.ladeo += (acotar(-J.giro * v * 0.017, -0.26, 0.26) - J.ladeo) * (1 - Math.exp(-dt * 8));
  }

  // ---------------- cámara en tercera persona ----------------
  const cam = { yaw: q.has('camyaw') ? rad(Number(q.get('camyaw'))) : J.rumbo + 0.35, pitch: q.has('campitch') ? rad(Number(q.get('campitch'))) : 0.16,
    dist: Number(q.get('dist')) || 5.4, real: 5.4, pivote: new THREE.Vector3(J.x, J.y + 1.5, J.z), fov: 50, fijo: q.has('camyaw') };
  const vertical = () => innerWidth / innerHeight < 0.9;
  const mira = new THREE.Vector3(), guia = { x: J.x, z: J.z, y: J.y, peso: 0, ax: 0, az: 0, alto: 0, picado: 0 };
  // Fuera de pelea la cámara se acomoda detrás y mira un poco hacia donde se corre. En pelea abre el plano y gira lo justo
  // para que héroe y enemigo queden en cuadro. Lo que mueva el jugador manda siempre: el resto espera a que suelte.
  function moverCamara(dt, ent) {
    const suave = v => 1 - Math.exp(-dt * v), blanco = jugando ? combate.C.blanco : null, fija = !!combate.C.fija;
    if (blanco) {
      const k = guia.peso < 0.02 ? 1 : suave(6);                     // el punto de interés pasa de un enemigo a otro sin saltos
      guia.x += (blanco.x - guia.x) * k; guia.z += (blanco.z - guia.z) * k; guia.y += (blanco.y + 1.1 * blanco.esc - guia.y) * k;
    }
    guia.peso += ((blanco ? 1 : 0) - guia.peso) * suave(blanco ? 3 : 1.6);
    const bx = guia.x - J.x, bz = guia.z - J.z, bd = Math.hypot(bx, bz) || 1;
    if (jugando) {
      cam.yaw -= ent.camX; cam.pitch = acotar(cam.pitch + ent.camY, -0.42, 1.2);
      cam.dist = acotar(cam.dist * (1 + 0.1 * ent.zoom), 2.6, 11);
      const quieta = performance.now() - mandos.ultimoGiroManual();
      if (blanco && !cam.fijo && (fija || quieta > 700)) {
        const dif = envolver(Math.atan2(bx, bz) - cam.yaw), libre = fija ? 0.10 : 0.50, sobra = Math.abs(dif) - libre;
        const huye = !fija && (J.vx * bx + J.vz * bz) / bd < -1.8;     // si se aleja corriendo, la cámara no le da la vuelta
        if (sobra > 0 && !huye) cam.yaw += acotar(Math.sign(dif) * sobra * suave(fija ? 5.5 : 2.4), -3.4 * dt, 3.4 * dt);
      } else if (!blanco && quieta > 1100 && !cam.fijo && J.velocidad > 1) {
        const dif = envolver(J.rumbo - cam.yaw), prisa = Math.min(1.4, J.velocidad / 4.6);
        if (Math.abs(dif) < 2.4) cam.yaw += dif * suave(0.75 * prisa);
      }
      if (!cam.fijo && quieta > 1600 && (J.velocidad > 1 || blanco)) {   // cuesta arriba mira arriba; cuesta abajo, abajo
        const f = blanco ? 0 : (mundo.altura(J.x + Math.sin(cam.yaw) * 7, J.z + Math.cos(cam.yaw) * 7) - J.y) / 7;
        const obj = acotar((blanco ? 0.25 : 0.17) - f * 0.45, -0.05, 0.42);
        cam.pitch += (obj - cam.pitch) * suave(0.9);
      }
    } else if (!cam.fijo) cam.yaw += dt * 0.07;                    // portada: la cámara rodea despacio al personaje
    // Adelanto: el encuadre se corre hacia donde avanza y, en pelea, hacia el enemigo.
    const p = guia.peso, tira = Math.min(1.7, bd * 0.24) * p;
    guia.ax += (J.vx * 0.15 * (1 - 0.6 * p) + bx / bd * tira - guia.ax) * suave(3.2);
    guia.az += (J.vz * 0.15 * (1 - 0.6 * p) + bz / bd * tira - guia.az) * suave(3.2);
    const ax = cam.fijo ? 0 : guia.ax, az = cam.fijo ? 0 : guia.az;
    const jefe = combate.jefe && blanco === combate.jefe ? 1.1 : 0;
    guia.alto += (jefe - guia.alto) * suave(1.5);
    const sigue = suave(13), sube = suave(J.enSuelo ? 8 : J.vy < -8 ? 11 : 4.5);   // al saltar, el héroe sube en el cuadro en vez de arrastrar la cámara
    cam.pivote.x += (J.x + ax - cam.pivote.x) * sigue; cam.pivote.z += (J.z + az - cam.pivote.z) * sigue;
    cam.pivote.y += (J.y + 1.42 + 0.07 * cam.dist + guia.alto - cam.pivote.y) * sube;
    const cp = Math.cos(cam.pitch), lx = Math.sin(cam.yaw) * cp, ly = -Math.sin(cam.pitch), lz = Math.cos(cam.yaw) * cp;
    // La cámara no atraviesa las lomas: se acerca lo necesario.
    const largo = cam.dist + (cam.fijo ? 0 : cam.extra || 0);
    let libre = largo;
    for (let i = 1; i <= 14; i++) {
      const d = largo * i / 14, x = cam.pivote.x - lx * d, y = cam.pivote.y - ly * d, z = cam.pivote.z - lz * d;
      if (y < Math.max(mundo.altura(x, z), 0) + 0.32) { libre = Math.max(0.9, largo * (i - 1) / 14); break; }
    }
    // Tampoco las piedras grandes: si una queda entre la cámara y el personaje, la cámara pasa por delante.
    const hx = Math.hypot(lx, lz) || 1e-6, ux = -lx / hx, uz = -lz / hx;      // hacia la cámara, en planta
    mundo.choquesCerca(cam.pivote.x, cam.pivote.z, c => {
      if (!c.tope) return;
      const ox = c.x - cam.pivote.x, oz = c.z - cam.pivote.z, a = ox * ux + oz * uz, r = c.r + 0.35;
      const lado2 = ox * ox + oz * oz - a * a;
      if (a <= 0 || lado2 >= r * r || ox * ox + oz * oz < r * r) return;
      const entra = (a - Math.sqrt(r * r - lado2)) / hx;                       // distancia sobre el rayo de la cámara
      if (entra < libre && cam.pivote.y - ly * entra < c.tope) libre = Math.max(0.9, entra - 0.15);
    });
    cam.real += (libre - cam.real) * suave(libre < cam.real ? 22 : 3);
    fundidoHeroe.value = THREE.MathUtils.smoothstep(cam.real, 0.85, 1.75);
    camara.position.set(cam.pivote.x - lx * cam.real, cam.pivote.y - ly * cam.real, cam.pivote.z - lz * cam.real);
    const piso = Math.max(mundo.altura(camara.position.x, camara.position.z), 0) + 0.28;
    if (camara.position.y < piso) camara.position.y = piso;
    // En la portada el personaje queda a la derecha, sin el título encima.
    cam.lado = (cam.lado ?? 1) + ((jugando || cam.fijo ? 0 : 1) - (cam.lado ?? 1)) * suave(2.5);
    const corre = vertical() ? 0 : cam.lado * 1.25;
    mira.copy(cam.pivote);
    if (corre > 0.001) { mira.x += lz / cp * corre; mira.z -= lx / cp * corre; camara.position.x += lz / cp * corre; camara.position.z -= lx / cp * corre; }
    camara.lookAt(mira);
    const golpeCam = quietud ? 0 : (combate.C.picado ? 7 : combate.C.esquiva > 0 ? 4 : 0);
    const fovObj = (vertical() ? 64 : 50) + (J.corriendo && J.velocidad > 5 && !quietud ? 6 : 0) + 3 * guia.peso + golpeCam;
    cam.fov += (fovObj - cam.fov) * suave(golpeCam ? 10 : 4);
    if (Math.abs(camara.fov - cam.fov) > 0.01) { camara.fov = cam.fov; camara.updateProjectionMatrix(); }
    camara.updateMatrixWorld();
  }

  // ---------------- lo que se ve encima de la imagen ----------------
  const hud = { piedras: el('piedras'), aguante: el('aguante'), nivelAguante: el('aguante-nivel'), hallazgo: el('hallazgo'),
    hallazgoNombre: el('hallazgo-nombre'), hallazgoCuenta: el('hallazgo-cuenta'), hallazgoVerso: el('hallazgo-verso'), brujula: el('brujula') };
  const marcas = [['N', Math.PI / 2], ['NE', Math.PI / 4], ['E', 0], ['SE', -Math.PI / 4], ['S', -Math.PI / 2], ['SO', -3 * Math.PI / 4], ['O', Math.PI], ['NO', 3 * Math.PI / 4]]
    .map(([texto, ang]) => {
      const s = document.createElement('span');
      s.textContent = texto; s.className = texto.length === 1 ? 'punto mayor' : 'punto';
      hud.brujula.appendChild(s);
      return { s, ang };                                           // el sol se pone al oeste, que aquí es -z
    });
  const marcasHito = hitos.map(h => {
    const s = document.createElement('span');
    s.className = 'punto hito'; s.hidden = !halladas.has(h.id);
    hud.brujula.appendChild(s);
    return { s, h };
  });
  const marcaObjetivo = document.createElement('span');
  marcaObjetivo.className = 'punto objetivo'; marcaObjetivo.hidden = true; hud.brujula.appendChild(marcaObjetivo);
  function pintarCuenta() { hud.piedras.textContent = `${halladas.size} de ${hitos.length}`; }
  pintarCuenta();
  let avisoHasta = 0;
  // Aviso breve en el centro: título grande y una línea debajo.
  function avisar(titulo, texto, dura) {
    hud.hallazgoNombre.textContent = titulo; hud.hallazgoCuenta.textContent = texto; hud.hallazgoVerso.textContent = '';
    hud.hallazgo.classList.toggle('breve', !titulo); hud.hallazgo.classList.add('visto');
    avisoHasta = t + dura;
  }
  function descubrir(h, t) {
    halladas.add(h.id);
    h.material.uniforms.uHallada.value = 1; h.destello = 1;
    chispas.soltar(h.x, h.y + 1.2, h.z, 90, { fuerza: 0.5, abre: 2.4, sube: 2.6, vida: 2.2, radio: 0.7 });
    sonido.descubrir(halladas.size - 1, halladas.size === hitos.length);
    marcasHito.find(m => m.h.id === h.id).s.hidden = false;
    pintarCuenta();
    hud.hallazgoNombre.textContent = h.nombre;
    hud.hallazgoCuenta.textContent = halladas.size === 1 ? 'Una cuerda recuperada' : `${halladas.size} de ${hitos.length} cuerdas`;
    hud.hallazgoVerso.textContent = combate.verso(halladas.size);
    hud.hallazgo.classList.remove('breve');
    combate.encender(); combate.C.vida = 100; combate.C.reso = Math.min(100, combate.C.reso + 35);
    hud.hallazgo.classList.add('visto');
    avisoHasta = t + 8;
    eventos.emitir('piedra', { hito: h, cuantas: halladas.size });
    guardar();
  }
  function guardar() { if (q.has('noguardar')) return; guardarPartida({ halladas: [...halladas], x: Math.round(J.x * 10) / 10, z: Math.round(J.z * 10) / 10, rumbo: Math.round(J.rumbo * 100) / 100, ...combate.datos(), ...(historia ? historia.datos() : {}) }); }
  let aguanteVisto = -1;
  function pintarHud(t) {
    const ancho = hud.brujula.clientWidth || 300, pxPorRad = ancho / 2.2;
    // Los rumbos se miden como el giro de la cámara: 0 mira al este (+z) y crece hacia la izquierda.
    const poner = (s, ang) => {
      const d = envolver(ang - cam.yaw);
      const visible = Math.abs(d) < 1.05;
      s.style.opacity = visible ? String(1 - Math.abs(d) / 1.05) : '0';
      if (visible) s.style.transform = `translateX(${(-d * pxPorRad).toFixed(1)}px)`;
    };
    for (const m of marcas) poner(m.s, m.ang);
    for (const m of marcasHito) if (!m.s.hidden) poner(m.s, Math.atan2(m.h.x - J.x, m.h.z - J.z));
    const meta = historia && historia.objetivo();                    // hacia dónde manda ir la historia
    marcaObjetivo.hidden = !(meta && Number.isFinite(meta.x));
    if (!marcaObjetivo.hidden) poner(marcaObjetivo, Math.atan2(meta.x - J.x, meta.z - J.z));
    const a = Math.round(J.aguante * 100);
    if (a !== aguanteVisto) {
      aguanteVisto = a;
      hud.nivelAguante.style.transform = `scaleX(${J.aguante.toFixed(3)})`;
      hud.aguante.classList.toggle('visible', J.aguante < 0.995);
      hud.aguante.classList.toggle('agotado', J.agotado);
    }
    if (avisoHasta && t > avisoHasta) { hud.hallazgo.classList.remove('visto'); avisoHasta = 0; }
  }

  // ---------------- posproceso: profundidad de campo -> resplandor -> tono, color y grano ----------------
  const tam = new THREE.Vector2();
  const rtEscena = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: nivel.msaa, depthTexture: new THREE.DepthTexture(4, 4) });
  const rtMitad = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const rtFoco = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const plano = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const GLSL_FOCO = `
      uniform sampler2D tProf;
      uniform float uCerca, uLejos, uFoco;
      float fuera(vec2 uv) {
        float d = texture2D(tProf, uv).x, dist = (uCerca * uLejos) / (uLejos - (uLejos - uCerca) * d);
        return (dist - uFoco) / dist;
      }`;
  const GLSL_CIRCULO = `
      uniform float uApertura;
      float circulo(float x) { return clamp((abs(x) - 0.035) * uApertura, 0.0, uApertura * 1.4); }`;
  const focoUniformes = () => ({ tProf: { value: rtEscena.depthTexture }, uCerca: { value: camara.near }, uLejos: { value: camara.far }, uFoco: { value: 5 } });
  const matMitad = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: plano,
    uniforms: { tColor: { value: rtEscena.texture }, uTexel: { value: new THREE.Vector2() }, ...focoUniformes() },
    fragmentShader: `
      uniform sampler2D tColor;
      uniform vec2 uTexel;
      varying vec2 vUv;
      ${GLSL_FOCO}
      void main() {
        float x = 0.0;
        #ifdef FOCO
          vec2 h = uTexel * 0.5;
          x = min(min(fuera(vUv - h), fuera(vUv + h)), min(fuera(vUv + vec2(h.x, -h.y)), fuera(vUv + vec2(-h.x, h.y))));
        #endif
        gl_FragColor = vec4(texture2D(tColor, vUv).rgb, clamp(x, -8.0, 1.0));
      }`,
  });
  const matFoco = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: plano, defines: { MUESTRAS: 24 },
    uniforms: { tMitad: { value: rtMitad.texture }, uTexel: { value: new THREE.Vector2() }, uTope: { value: 0 }, uApertura: { value: 9 } },
    fragmentShader: `
      uniform sampler2D tMitad;
      uniform vec2 uTexel;
      uniform float uTope;
      varying vec2 vUv;
      ${GLSL_CIRCULO}
      const mat2 GIRO = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);
      void main() {
        vec4 centro = texture2D(tMitad, vUv);
        float propio = circulo(centro.a), n = 1.0, delante = 0.0;
        vec3 suma = centro.rgb;
        vec2 dir = vec2(1.0, 0.0);
        for (int i = 0; i < MUESTRAS; i++) {
          float radio = uTope * sqrt((float(i) + 0.5) / float(MUESTRAS));
          dir = GIRO * dir;
          vec4 m = texture2D(tMitad, vUv + dir * uTexel * radio);
          float c = circulo(m.a);
          if (m.a > centro.a) c = min(c, propio * 2.0);
          float w = smoothstep(radio - 0.5, radio + 0.5, c);
          suma += mix(suma / n, m.rgb, w);
          n += 1.0;
          delante += w * step(m.a, centro.a - 0.03) * step(1.0, c);
        }
        gl_FragColor = vec4(suma / n, min(delante * 0.5, 1.0));
      }`,
  });
  const matFinal = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: plano,
    uniforms: { tColor: { value: rtEscena.texture }, tFoco: { value: rtFoco.texture }, tBrillo: { value: null }, uMezcla: { value: 1 }, uBrillo: { value: 1 },
      uExposicion: { value: Number(q.get('exposicion')) || 0.62 }, uTiempo: { value: 0 }, uRes: { value: new THREE.Vector2() }, uApertura: { value: 9 }, ...focoUniformes() },
    fragmentShader: `
      uniform sampler2D tColor, tFoco, tBrillo;
      uniform float uExposicion, uTiempo, uMezcla, uBrillo;
      uniform vec2 uRes;
      varying vec2 vUv;
      ${GLSL_FOCO}
      ${GLSL_CIRCULO}
      vec3 ajuste(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      vec3 aces(vec3 c) {
        const mat3 entrada = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 salida = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        return clamp(salida * ajuste(entrada * (c / 0.6)), 0.0, 1.0);
      }
      float azar(vec2 p) { vec3 a = fract(vec3(p.xyx) * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
      void main() {
        vec2 c = vUv - 0.5;
        float r2 = dot(c, c);
        vec3 col;
        #ifdef ABERRACION
          col.r = texture2D(tColor, vUv + c * r2 * 0.003).r;
          col.g = texture2D(tColor, vUv).g;
          col.b = texture2D(tColor, vUv - c * r2 * 0.003).b;
        #else
          col = texture2D(tColor, vUv).rgb;
        #endif
        #ifdef FOCO
          vec4 borroso = texture2D(tFoco, vUv);
          col = mix(col, borroso.rgb, uMezcla * max(smoothstep(0.7, 2.4, circulo(fuera(vUv))), borroso.a));
        #endif
        col += texture2D(tBrillo, vUv).rgb * uBrillo;
        col *= uExposicion * (1.0 - 0.34 * smoothstep(0.12, 0.66, r2));
        col = aces(col);
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col += vec3(-0.010, 0.004, 0.020) * (1.0 - l) * (1.0 - l) + vec3(0.016, 0.006, -0.016) * l;
        col = mix(vec3(l), col, 1.08);
        col = mix(col * 12.92, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
        col += (azar(vUv * uRes + fract(uTiempo) * 917.0) - 0.5) * 0.030 * (1.0 - 0.5 * l);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const cuadroMitad = new FullScreenQuad(matMitad), cuadroFoco = new FullScreenQuad(matFoco), cuadroFinal = new FullScreenQuad(matFinal);
  const resplandor = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.09, 0, 4.0);
  resplandor.compositeMaterial.uniforms.bloomFactors.value = [1.05, 0.6, 0.64, 0.68, 0.0];
  resplandor.blendMaterial.visible = false;
  matFinal.uniforms.tBrillo.value = resplandor.renderTargetsHorizontal[0].texture;

  let escalaRes = 1;
  function ajustar() {
    const dpr = Math.min(devicePixelRatio, nivel.dpr, Math.sqrt(nivel.pixeles / (innerWidth * innerHeight))) * escalaRes;
    render.setPixelRatio(dpr);
    render.setSize(innerWidth, innerHeight, false);
    render.getDrawingBufferSize(tam);
    const mx = Math.ceil(tam.x / 2), my = Math.ceil(tam.y / 2);
    rtEscena.setSize(tam.x, tam.y); rtMitad.setSize(mx, my); rtFoco.setSize(mx, my); resplandor.setSize(mx, my);
    matMitad.uniforms.uTexel.value.set(1 / tam.x, 1 / tam.y); matFoco.uniforms.uTexel.value.set(1 / tam.x, 1 / tam.y);
    matFinal.uniforms.uRes.value.copy(tam);
    motas.uniforms.uEscala.value = tam.y * 0.012; aire.uniforms.uEscala.value = tam.y * 0.022;
    for (const p of [polvo, gotas, chispas]) p.material.uniforms.uEscala.value = tam.y * 0.5;
    camara.aspect = innerWidth / innerHeight;
    camara.updateProjectionMatrix();
  }
  addEventListener('resize', ajustar);

  function ponerNivel(nombre) {
    nivelNombre = nombre; nivel = NIVELES[nombre];
    pasto.forEach((m, i) => {
      m.geometry.instanceCount = Math.round(HOJAS[i] * nivel.hojas[i]);
      m.material.uniforms.uAncho.value = m.userData.ancho / Math.sqrt(nivel.hojas[i]);
    });
    uPaja.value = nivel.paja;
    if (('SUELO_SIMPLE' in matSuelo.defines) !== !!nivel.simple) {
      if (nivel.simple) matSuelo.defines.SUELO_SIMPLE = ''; else delete matSuelo.defines.SUELO_SIMPLE;
      matSuelo.needsUpdate = true;
    }
    matFinal.uniforms.uBrillo.value = nivel.simple ? 0 : 1;
    motas.userData.geo.setDrawRange(0, nivel.motas); aire.userData.geo.setDrawRange(0, Math.round(nivel.motas * 1.4));
    if (sol.shadow.mapSize.x !== nivel.sombra) {
      sol.shadow.mapSize.set(nivel.sombra, nivel.sombra);
      if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; }
    }
    if (rtEscena.samples !== nivel.msaa) { rtEscena.samples = nivel.msaa; rtEscena.dispose(); }
    for (const m of conAlfa) if (m.alphaToCoverage !== nivel.msaa > 0) { m.alphaToCoverage = nivel.msaa > 0; m.needsUpdate = true; }
    matFinal.defines = { ...(nivel.dof > 0 ? { FOCO: '' } : {}), ...(nivel.aberracion ? { ABERRACION: '' } : {}) };
    matMitad.defines = nivel.dof > 0 ? { FOCO: '' } : {};
    matFoco.defines = { MUESTRAS: Math.max(1, nivel.dof) };
    matFinal.needsUpdate = matMitad.needsUpdate = matFoco.needsUpdate = true;
    ajustar();
  }
  ponerNivel(nivelNombre);

  // ---------------- historia, mapa y rival: lo que comparten (GUION.md, «Contrato técnico») ----------------
  const eventos = (() => {
    const oyentes = new Map();
    return { en(nombre, fn) { if (!oyentes.has(nombre)) oyentes.set(nombre, []); oyentes.get(nombre).push(fn); },
      emitir(nombre, datos = {}) { for (const fn of oyentes.get(nombre) || []) { try { fn(datos); } catch (err) { console.error('evento ' + nombre, err); } } } };
  })();
  // Quien enciende un modo lo apaga. reaparecer() y acorde() son funciones que pone rival.js mientras dura el clímax.
  const modo = { sinMandos: false, intocable: false, sinEmboscadas: false, pausa: false, reaparecer: null, acorde: null, blanco: null };
  let historia = null, mapa = null, rival = null, director = null;

  // ---------------- combate ----------------
  const paramsCombate = { escena, camara, mundo, J, H, heroe, raiz, cam, sonido, comun, conSombraMapa, particulas, chispas, polvo, burbujas, hitos, halladas, partida, boca, esfuerzo, grito, sereno, golpeRecibido, tactil, quietud,
    acotar, envolver, suavizar, solDir, tRocaDif, GLSL_MUNDO, uniformesMundo: { tAltura: uAltura, tMapa: uMapa }, avisar, guardar, eventos, modo };
  const combate = crearCombate(paramsCombate);
  // Cuerpos con la muñeca corregida (hornear_trellis.py --forma): lo que cuelga de la mano se queda donde estaba.
  for (const [lado, d] of Object.entries(heroeMeta.esqueleto?.muneca_subida || {})) for (const o of H['mano_' + lado].children) if (!o.isBone) o.position.sub(new THREE.Vector3(...d));

  // ---------------- física con Rapier (fisica.js): cuerpos sólidos, restos y derrumbes ----------------
  let fisica = null;
  if (q.get('fisica') !== '0') crearFisica({ escena, mundo, J, camara, conSombraMapa, tRoca: tRocaDif, polvo, sonido,
    alGolpe: (x, y, z, f) => { if (Math.hypot(x - J.x, z - J.z) < 14) combate.C.sacude = Math.max(combate.C.sacude, 0.3 * f); } })
    .then(f => { fisica = f; f.usar(combate); paramsCombate.fisica = f; if (window.__valle) window.__valle.fisica = f; })
    .catch(err => console.warn('Rapier no cargó; se sigue sin física', err));

  // ---------------- mechones de pelo con física (mechones.js) ----------------
  // Raíces tomadas de la propia cabeza: vértices del pelo (verde azulado oscuro) en la coronilla y la nuca.
  const cabezaTope = (() => { const p = geoCabeza.attributes.position; let m = -1e9; for (let i = 0; i < p.count; i++) m = Math.max(m, p.getY(i)); return m; })();
  const pelo = q.get('mechones') !== '1' ? null : (() => {
    const centro = new THREE.Vector3(); geoCabeza.computeBoundingSphere(); centro.copy(geoCabeza.boundingSphere.center);
    // Solo el borde suelto del pelo: nuca, patillas y flequillo, donde de verdad cuelga y se mueve. Encima de la
    // cabeza el pelo ya está en la textura; con cintas ahí parecía un trapeador.
    const raices = raicesDePelo(geoCabeza, tCabeza, (c, p) => c[2] > c[0] * 1.08 && c[1] > c[0] * 1.0 && (c[0] + c[1] + c[2]) / 3 < 0.40
      && p.y > cabezaTope - 0.15 && p.y < cabezaTope - 0.055, { cuantas: 90, desplaza: cabeza.position, semilla: 7 });
    if (raices.length < 20) return null;
    let s = 11; const az = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const c0 = centro.clone().add(cabeza.position);
    const mechones = raices.filter(r => r.n.y < 0.45 && r.n.z < 0.15).map(r => {          // nada sobre la cara
      const d = r.n.clone().multiplyScalar(0.12).add(new THREE.Vector3(0, -1, r.p.z < c0.z ? -0.25 : 0.05)).normalize();
      const oscuro = 0.55 + 0.15 * az();
      return { raiz: r.p.clone().addScaledVector(r.n, -0.006), dir: d, largo: 0.03 + 0.025 * az(), cae: 0.3, ancho: 0.008 + 0.005 * az(),
        color: r.c.map(v => v * oscuro), peso: 0.45, vuela: 0.18, freno: 0.10, rigidez: 300 + 100 * az(), fase: az() * 6 };
    });
    return crearMechones({ escena, hueso: H.cabeza, mechones, segmentos: 4, camara,
      viento: () => vientoMundo.clone().multiplyScalar(0.8),
      esferas: [{ c: c0, r: 0.06 }, { c: c0.clone().add(new THREE.Vector3(0, -0.24, -0.03)), r: 0.12 }] });
  })();

  const galaxias = crearGalaxias({ escena, J, combate, chispas, comun, sonido });

  // ---------------- Karonte: se carga solo cuando hace falta (datos/karonte/) ----------------
  let karonte = null, cargandoKaronte = null;
  function cargarKaronte() {
    if (karonte) return Promise.resolve(karonte);
    if (cargandoKaronte) return cargandoKaronte;
    const tex = n => cargador.loadAsync('datos/karonte/' + n).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
    const js = n => fetch('datos/karonte/' + n + '.json').then(r => r.json()), bn = n => fetch('datos/karonte/' + n).then(r => r.arrayBuffer());
    cargandoKaronte = (async () => {
      const [meta, cabezaMeta] = await Promise.all([js('heroe'), js('cabeza')]);
      const [tCuerpo, bin, tCabeza, binCabeza, tDolor] = await Promise.all([tex(meta.textura), bn(meta.binario), tex(cabezaMeta.textura), bn(cabezaMeta.binario),
        tex('cabeza_dolor.jpg').catch(() => null)]);          // sin esa textura, Karonte no cambia de cara
      karonte = crearKaronte({ escena, meta, bin, cabezaMeta, binCabeza, tCuerpo, tCabeza, tDolor, material: matPersonaje, mundo, J, combate, sonido, chispas, polvo, comun, vientoAire,
        acotar, suavizar: suavizarS, nivelAgua: LAGUNA ? NIVEL_AGUA : undefined });
      window.__valle.karonte = karonte;
      return karonte;
    })();
    return cargandoKaronte;
  }

  // ---------------- peces de colores en el agua honda ----------------
  const peces = crearPeces({ escena, mundo, comun, J, camara, solDir, solLuz, cieloLuz, gotas, laguna: LAGUNA });

  // ---------------- historia (historia.js), mapa (mapa.js) y Karonte en la partida (rival.js) ----------------
  // Los tres reciben el mismo contexto. Entre ellos se hablan por ctx.historia, ctx.mapa y ctx.rival, que solo
  // existen después de crearlos: se usan dentro de funciones, nunca durante la creación.
  const ctx = { THREE, q, escena, camara, cam, J, H, heroe, mundo, hitos, halladas, partida, combate, sonido, chispas, polvo, comun, galaxias, mandos, tactil,
    lugar: LUGAR, eventos, modo, cargarKaronte, vacio, avisar, guardar, acotar, envolver, suavizar: suavizarS,
    get fisica() { return fisica; }, get karonte() { return karonte; }, get jugando() { return jugando; }, get t() { return t; },
    ir: (x, z, rumbo) => window.__valle.ir(x, z, rumbo),
    dirigir(fn) { director = fn || null; } };                           // fn(camara, dt, t) lleva la cámara; null la devuelve al juego
  historia = ctx.historia = crearHistoria(ctx);
  mapa = ctx.mapa = crearMapa(ctx);
  rival = ctx.rival = crearRival(ctx);

  // ---------------- un cuadro ----------------
  let t = 0, ultimoGuardado = 0;
  const APERTURA_JUEGO = Number(q.get('apertura')) || 2.6;               // desenfoque leve: es un juego, hay que ver a lo lejos
  const nada = { x: 0, y: 0, correr: false, caminar: false, saltar: false, camX: 0, camY: 0, zoom: 0 };
  function fotograma(real) {
    const reloj = Math.min(real, 0.05), dt = reloj * combate.escala(reloj);      // el combate frena o alenta el tiempo
    t += dt;
    const leida = mandos.leer(reloj), ent = combate.antes(dt, (jugando && !modo.sinMandos) || mandos.forzada.activa ? leida : nada, jugando);
    const x0 = J.x, z0 = J.z;
    if (dt > 0) mover(dt, ent);
    if (fisica && dt > 0) fisica.barrer(x0, z0);                        // Rapier: el movimiento propio no atraviesa a nadie
    heroe.position.set(J.x, J.y, J.z);
    heroe.rotation.y = J.rumbo + combate.giro;
    // Lanzado: corriendo, todo el cuerpo se inclina desde los pies (más al acelerar), no solo el tronco.
    if (dt > 0) {
      const acel = (J.velocidad - (J.velPrevia ?? J.velocidad)) / dt; J.velPrevia = J.velocidad;
      const obj = (J.enSuelo ? 0.17 * Math.min(1.2, J.k) + 0.10 * acotar(acel / 9, 0, 1) : 0.08 * Math.min(1, J.k)) * (1 - J.nado) * (combate.C.golpe ? 0.4 : 1);
      J.lanza = (J.lanza || 0) + (obj - (J.lanza || 0)) * (1 - Math.exp(-dt * 5));
    }
    heroe.rotation.x = J.inclina + (J.lanza || 0);
    heroe.updateMatrixWorld(true);
    posar(J.fase, J.k, t, J.aire, J.ladeo, J.agache, J.cansancio);
    nadar(J.nado, t);
    plantarPies(dt || 0.016, J.enSuelo ? (1 - J.aire) * (1 - J.nado) : 0, Math.sin(J.rumbo), Math.cos(J.rumbo));
    combate.pose(dt);
    muelles(dt);
    avanzarViento(dt, t);
    dentro.visible = boca.value > 0.02;
    matDentro.color.setRGB(1.18, 1.0, 0.80).multiplyScalar(0.7 + 0.95 * sombraHeroe.value);
    combate.despues(dt, reloj, jugando);
    if (fisica) fisica.paso(dt, combate.enemigos);
    heroe.position.set(J.x, J.y, J.z); heroe.updateMatrixWorld(true);       // tras los choques, donde de verdad quedó
    avanzarPelo(dt, t);
    if (pelo) { pelo.visible = heroe.visible; pelo.avanzar(dt); }
    if (karonte) karonte.avanzar(dt, t);
    galaxias.avanzar(dt);
    avanzarVacio();
    if (modo.intocable) combate.C.intocable = Math.max(combate.C.intocable, 0.3);
    historia.avanzar(dt, reloj); rival.avanzar(dt, reloj);
    for (const p of [polvo, gotas, chispas, burbujas]) p.avanzar(dt);
    avanzarBajoAgua(dt);
    if (combate.encuadre()) fundidoHeroe.value = 1;
    else { moverCamara(reloj, ent); combate.temblar(camara.position); camara.updateMatrixWorld(); }
    // Para grabar: un director externo puede llevar la cámara (ver __valle.director).
    if (window.__valle && window.__valle.director) { window.__valle.director(camara, dt, t); fundidoHeroe.value = 1; camara.updateMatrixWorld(); }
    if (director) { director(camara, dt, t); fundidoHeroe.value = 1; camara.updateMatrixWorld(); }            // cinemáticas de la historia
    veloSegunCamara();
    peces.avanzar(dt, t);

    // piedras: se descubren al llegar
    if (jugando) for (const h of hitos) {
      if (!halladas.has(h.id) && Math.hypot(J.x - h.x, J.z - h.z) < 3.4 && !combate.C.cine) {
        if (combate.quedan(h.id) === 0) descubrir(h, t);
        else if (!avisoHasta) avisar('', 'Las Sordinas guardan esta piedra: rómpelas primero', 2.5);
      }
      if (h.destello > 0) { h.destello = Math.max(0, h.destello - dt / 2.5); h.material.uniforms.uDestello.value = h.destello; }
    }
    if (jugando && t - ultimoGuardado > 5 && !q.has('noguardar')) { ultimoGuardado = t; guardar(); }
    sonido.ambiente(J.velocidad, J.y);

    // uniformes que siguen al personaje y a la cámara
    comun.uTiempo.value = t;
    comun.uHeroe.value.set(J.x, J.y, J.z);
    sombraHeroe.value += (mundo.luzSol(J.x, J.z) - sombraHeroe.value) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    const mx = -camara.matrixWorld.elements[8], mz = -camara.matrixWorld.elements[10], ml = Math.hypot(mx, mz) || 1;
    // La capa fina rodea al personaje; las otras dos se adelantan hacia donde mira la cámara.
    pasto.forEach((m, i) => {
      const a = i === 0 ? Math.min(cam.real, m.userData.periodo * 0.34) : m.userData.periodo * m.userData.adelanto;
      m.material.uniforms.uCentro.value.set(camara.position.x + mx / ml * a, camara.position.z + mz / ml * a);
    });
    motas.uniforms.uSuelo.value = Math.max(0, mundo.altura(camara.position.x, camara.position.z)); aire.uniforms.uSuelo.value = motas.uniforms.uSuelo.value;
    agua.position.set(camara.position.x, 0, camara.position.z);
    sol.target.position.set(J.x, J.y + 0.9, J.z);
    sol.position.copy(solSombra).multiplyScalar(30).add(sol.target.position);
    sol.target.updateMatrixWorld();
    colocarObjetos();
    solVista.value.copy(solDir).transformDirection(camara.matrixWorldInverse);
    pintarHud(t);
    mapa.avanzar(reloj);

    // 1. escena en alto rango dinámico  2. media resolución y foco  3. resplandor  4. tono, color y grano
    render.setRenderTarget(rtEscena);
    render.clear();
    render.render(escena, camara);
    const conFoco = nivel.dof > 0;
    const dir = window.__valle || {};
    matMitad.uniforms.uFoco.value = matFinal.uniforms.uFoco.value = combate.foco || dir.foco || camara.position.distanceTo(cam.pivote);
    const APERTURA = combate.foco ? combate.apertura : dir.apertura || APERTURA_JUEGO;
    matFoco.uniforms.uApertura.value = matFinal.uniforms.uApertura.value = APERTURA * tam.y / 1080;
    matFoco.uniforms.uTope.value = APERTURA * 1.4 * tam.y / 1080;
    if (!nivel.simple) {
      render.setRenderTarget(rtMitad);
      cuadroMitad.render(render);
      if (conFoco) { render.setRenderTarget(rtFoco); cuadroFoco.render(render); }
      resplandor.render(render, null, conFoco ? rtFoco : rtMitad, dt, false);
    }
    matFinal.uniforms.uMezcla.value = conFoco ? 1 : 0;
    matFinal.uniforms.uTiempo.value = quietud ? 0 : t;
    render.setRenderTarget(null);
    cuadroFinal.render(render);
  }

  // ---------------- nivel de calidad: se mide el equipo antes de mostrar nada ----------------
  const gl = render.getContext(), pixel = new Uint8Array(4);
  const terminar = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const medidas = [];
  function cronometrar() {
    fotograma(0); fotograma(0); terminar();
    const tiempos = [], inicio = performance.now();
    do {
      const t0 = performance.now();
      fotograma(0); terminar();
      tiempos.push(performance.now() - t0);
    } while (tiempos.length < 7 && performance.now() - inicio < 250);
    const ms = tiempos.sort((a, b) => a - b)[tiempos.length >> 1];
    medidas.push(`${nivelNombre} ${ms.toFixed(1)} ms`);
    return ms;
  }
  let cuadrosPorSegundo = 60;
  const HOLGURA = 11.5;
  aviso.textContent = 'Midiendo tu equipo…';
  render.setRenderTarget(rtEscena); render.compile(escena, camara);  // los efectos de pelea se preparan ahora, no en el primer golpe
  await proximoCuadro();
  if (!calidadPedida) {
    let ms = cronometrar();
    if (ms < 8 && !tactil) {
      ponerNivel('alta');
      if (cronometrar() > HOLGURA) ponerNivel('media');
    } else if (ms > HOLGURA) {
      ponerNivel('baja');
      ms = ms > 60 ? ms * 0.4 : cronometrar();
      if (ms > 22) { ponerNivel('minima'); ms = ms > 150 ? ms * 0.5 : cronometrar(); }
      if (ms > HOLGURA) cuadrosPorSegundo = 30;
      if (ms > 26) { escalaRes = Math.max(0.6, Math.sqrt(26 / ms)); ajustar(); }
    }
  } else { fotograma(0); terminar(); }
  document.documentElement.dataset.calidad = nivelNombre;
  document.documentElement.dataset.medida = medidas.join(', ');

  function mostrarCalidad() { el('calidad-vista').textContent = { alta: 'Calidad alta', media: 'Calidad media', baja: 'Calidad ligera', minima: 'Calidad mínima' }[nivelNombre]; }
  let lentos = 0;
  function revisar(ms) {
    lentos = ms > 750 / cuadrosPorSegundo ? lentos + 1 : 0;
    if (lentos < 2) return;
    lentos = 0;
    if (escalaRes > 0.85) escalaRes = 0.8;
    else if (nivelNombre === 'alta' || nivelNombre === 'media') { escalaRes = 1; ponerNivel(nivelNombre === 'alta' ? 'media' : 'baja'); }
    else if (cuadrosPorSegundo > 30) cuadrosPorSegundo = 30;
    else if (nivelNombre === 'baja') { escalaRes = 1; ponerNivel('minima'); }
    else if (escalaRes > 0.6) escalaRes = 0.6;
    else return;
    ajustar();
    document.documentElement.dataset.calidad = nivelNombre;
    mostrarCalidad();
  }

  // ---------------- portada y botones ----------------
  const portada = el('portada');
  function entrar() {
    if (jugando) return;
    jugando = true;
    combate.C.intocable = 2;                                         // ya están encima: un respiro para ubicarse
    sonido.iniciar();
    portada.classList.add('fuera');
    document.body.classList.add('jugando');
    lienzo.focus({ preventScroll: true });
    if (!tactil && !q.has('entrar')) mandos.capturar();
    eventos.emitir('entrar', { nueva: halladas.size === 0 && !partida.historia });
  }
  el('entrar').addEventListener('click', entrar);
  const bSonido = el('b-sonido');
  bSonido.addEventListener('click', () => { const on = sonido.alternar(); bSonido.setAttribute('aria-pressed', String(on)); bSonido.textContent = on ? 'Sonido: sí' : 'Sonido: no'; });
  const bAyuda = el('b-ayuda'), ayuda = el('ayuda');
  bAyuda.addEventListener('click', () => { const abierta = ayuda.classList.toggle('abierta'); bAyuda.setAttribute('aria-expanded', String(abierta)); });
  const bReinicio = el('reiniciar');
  let confirmar = 0;
  bReinicio.addEventListener('click', () => {
    if (performance.now() - confirmar > 4000) { confirmar = performance.now(); bReinicio.textContent = 'Pulsa otra vez para borrar el avance'; return; }
    guardarPartida({});
    location.reload();
  });
  addEventListener('keydown', e => {
    if (e.code === 'KeyN') bSonido.click();
    if (e.code === 'KeyM' && jugando) mapa.alternar();
    if (e.code === 'KeyH') document.body.classList.toggle('sin-hud');
    if (e.code === 'Enter' && !jugando) entrar();
  });
  addEventListener('pagehide', () => { if (jugando) guardar(); });
  if (q.get('hud') === '0') document.body.classList.add('sin-hud');
  if (q.get('entrar') === '1') entrar();
  mostrarCalidad();

  // Para pruebas desde la consola: estado del juego y teletransporte.
  // ---------------- el vacío entre las estrellas ----------------
  // Momento suspendido: el mundo se apaga y quedan el héroe, los villanos y un cielo de estrellas y nebulosas.
  var cieloEstrellas = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uT: comun.uTiempo },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uT;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n3(p); p *= 2.03; a *= 0.5; } return s; }
      float estrellas(vec3 d, float esc, float umbral){ vec3 p = d * esc, i = floor(p), f = fract(p) - 0.5; float r = h(i);
        vec3 o = vec3(h(i + 3.1), h(i + 7.7), h(i + 1.3)) - 0.5; float dd = length(f - o * 0.6);
        return step(umbral, r) * smoothstep(0.11, 0.0, dd) * (0.55 + 0.45 * sin(uT * 2.3 + r * 60.0)) * (r - umbral) / (1.0 - umbral) * 2.0; }
      void main(){ vec3 d = normalize(vD);
        vec3 col = mix(vec3(0.012, 0.008, 0.04), vec3(0.05, 0.02, 0.11), smoothstep(-0.4, 0.7, d.y));
        float a = fbm(d * 2.6 + vec3(0.0, 0.0, uT * 0.004)), b = fbm(d * 5.5 + 11.0);
        col += vec3(0.42, 0.10, 0.62) * pow(smoothstep(0.38, 0.85, a), 2.2) * 1.5 + vec3(0.04, 0.26, 0.55) * pow(smoothstep(0.42, 0.9, b), 2.4) * 1.3 + vec3(0.6, 0.2, 0.35) * pow(smoothstep(0.45, 0.9, fbm(d * 4.0 - 5.0)), 3.0) * 1.2;
        float banda = exp(-pow(dot(d, normalize(vec3(0.35, 0.75, 0.55))) * 3.5, 2.0));
        col += vec3(0.55, 0.5, 0.8) * banda * pow(fbm(d * 10.0), 2.0) * 0.8;
        col += vec3(1.0, 0.94, 1.08) * (estrellas(d, 120.0, 0.88) * 5.0 + estrellas(d, 300.0, 0.82) * 2.4 + banda * estrellas(d, 700.0, 0.65) * 1.6);
        gl_FragColor = vec4(col, 1.0); }` }));
  cieloEstrellas.visible = false; cieloEstrellas.frustumCulled = false; cieloEstrellas.renderOrder = -10; escena.add(cieloEstrellas);
  // un círculo de luz bajo los pies: anillos que giran y chispas, para que no flote en la nada
  var pisoEstelar = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: comun.uTiempo },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vU; uniform float uT;
      void main(){ float r = length(vU), a = atan(vU.y, vU.x);
        float anillos = smoothstep(0.012, 0.0, abs(r - 0.32)) + smoothstep(0.008, 0.0, abs(r - 0.55)) * (0.6 + 0.4 * step(0.0, sin(a * 24.0 + uT * 1.5)))
          + smoothstep(0.006, 0.0, abs(r - 0.78)) * (0.5 + 0.5 * sin(a * 7.0 - uT));
        float rayos = smoothstep(0.03, 0.0, abs(sin(a * 6.0 + uT * 0.4))) * smoothstep(0.78, 0.33, r) * step(0.33, r) * 0.5;
        float brillo = exp(-r * r * 9.0) * 0.6;
        vec3 col = vec3(0.75, 0.62, 1.0) * (anillos + rayos) + vec3(1.0, 0.8, 0.5) * brillo;
        gl_FragColor = vec4(col * smoothstep(1.0, 0.8, r) * 1.4, 1.0); }` }));
  pisoEstelar.rotation.x = -Math.PI / 2; pisoEstelar.visible = false; pisoEstelar.renderOrder = 2; escena.add(pisoEstelar);
  var ocultos = null;
  function vacio(si) {
    if (si && !ocultos) {
      const ch = escena.children, primerPunto = ch.findIndex(o => o.isPoints);
      ocultos = ch.slice(0, primerPunto).filter(o => o.visible && !o.isLight && o.type !== 'Object3D' && o !== cieloEstrellas && o !== pisoEstelar);
      ocultos.push(aire.userData.puntos); for (const o of ocultos) o.visible = false;
      cieloEstrellas.visible = pisoEstelar.visible = true;
    } else if (!si && ocultos) {
      for (const o of ocultos) o.visible = true; ocultos = null; cieloEstrellas.visible = pisoEstelar.visible = false;
    }
  }
  function avanzarVacio() { if (pisoEstelar && pisoEstelar.visible) { pisoEstelar.position.set(J.x, J.y + 0.03, J.z); cieloEstrellas.position.copy(camara.position); } }
  window.__valle = { cuadro: fotograma, vacio, pelo: peloD.value, pendulos, cargarKaronte, karonte: null, burbujas, galaxias, pausa: false, combate, boca, esfuerzo, H, J, cam, camara, escena, mundo, hitos, mandos, peces, sonido, grito, sereno, golpeRecibido, lugar: LUGAR, director: null, fundido: fundidoHeroe, ir(x, z, rumbo = J.rumbo) { J.x = x; J.z = z; J.y = mundo.altura(x, z); J.rumbo = rumbo; J.vx = J.vz = 0; cam.pivote.set(x, J.y + 1.5, z); },
    medir: cronometrar, nivel: () => nivelNombre, ponerNivel, info: () => render.info.render, historia, mapa, rival, eventos, modo, ctx };

  // ---------------- bucle ----------------
  const pausas = new Float32Array(60), vigila = !calidadPedida;
  let llamada = 0, ultimaLlamada = 0, ultimoCuadro = 0, refresco = 16.7, pintados = 0;
  function bucle(ahora) {
    requestAnimationFrame(bucle);
    if (window.__valle.pausa || modo.pausa) return;
    pausas[llamada % 60] = ahora - ultimaLlamada; ultimaLlamada = ahora;
    if (++llamada % 60 === 0) refresco = Math.max(4, Float32Array.from(pausas).sort()[30]);
    const cada = Math.max(1, Math.floor(1000 / refresco / cuadrosPorSegundo + 0.25));
    if (ultimoCuadro && ahora - ultimoCuadro < (cada - 0.5) * refresco) return;
    const real = ultimoCuadro ? (ahora - ultimoCuadro) / 1000 : 0;
    ultimoCuadro = ahora;
    const turno = vigila ? ++pintados % 150 : 1;
    if (turno === 0) {
      const t0 = performance.now();
      fotograma(real); terminar();
      revisar(performance.now() - t0);
    } else {
      fotograma(real);
      if (turno === 149) terminar();
    }
  }
  requestAnimationFrame(bucle);
  aviso.classList.add('listo');
  document.body.dataset.listo = '1';
}

iniciar().catch(e => {
  aviso.textContent = 'No se pudo cargar el valle. Recarga la página.';
  console.error(e);
});
