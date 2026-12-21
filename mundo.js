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

import * as THREE from 'three';
import { FullScreenQuad } from './vendor/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { crearMundo, MUNDO, PASO, LADO, LADO_MAPA, INICIO } from './terreno.js';
import { crearMandos } from './mandos.js';
import { crearSonido } from './sonido.js';
import { crearCombate } from './combate.js';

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
const GUARDADO = 'valle-de-ambar-1';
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
    tHeroe, binHeroe, tCabeza, binCabeza, rocas, arbustos, arboles, tPenonDif, tPenonNor, tRocaDif, tRocaNor, tArbustoDif, tArbustoAlfa, tArbolDif, tArbolAlfa, binBoca] = await Promise.all([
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
  ]);
  tCieloBajo.wrapS = THREE.RepeatWrapping;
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
  const elevSombra = rad(8);
  const solSombra = new THREE.Vector3(solDir.x, 0, solDir.z).normalize().multiplyScalar(Math.cos(elevSombra)).setY(Math.sin(elevSombra));
  const VELO = 0.42;

  // ---------------- el valle: alturas, senderos, piedras y sombra del atardecer ----------------
  const mundo = crearMundo({ solX: solSombra.x, solZ: solSombra.z, tanSol: Math.tan(elevSombra),
    aMedio: THREE.DataUtils.toHalfFloat, deMedio: THREE.DataUtils.fromHalfFloat });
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
  const tLineaCielo = new THREE.DataTexture(Uint8Array.from(cielo.linea ?? new Array(64).fill(0.215), v => Math.round(Math.min(v / 0.3, 1) * 255)),
    (cielo.linea ?? { length: 64 }).length, 1, THREE.RedFormat, THREE.UnsignedByteType);
  tLineaCielo.magFilter = tLineaCielo.minFilter = THREE.LinearFilter; tLineaCielo.wrapS = THREE.RepeatWrapping; tLineaCielo.needsUpdate = true;
  const cieloFoto = () => ({ tA: { value: tCieloA }, tB: { value: tCieloB }, tBajo: { value: tCieloBajo }, tLinea: { value: tLineaCielo },
    uElevMin: { value: rad(cielo.franja.elev_min) }, uElevMax: { value: rad(cielo.franja.elev_max) }, uGama: { value: cielo.gama } });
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
      ${GLSL_CIELO}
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
  const uPaja = { value: 0.18 };    // con menos hojas, el suelo entre ellas se tiñe de paja para que no asome tierra oscura
  matSuelo.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tRuido: comun.tRuido, tAltura: uAltura, tMapa: uMapa, uPastoLejos, uColorPastizal, uPaja,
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
        pasto *= mix(vec3(0.75, 0.80, 0.55), vec3(1.25, 1.12, 0.80), mancha.r) * mix(0.80, 1.18, macro.g);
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
        tierra *= mix(0.72, 1.0, gArm.r) * mix(0.85, 1.1, mancha.g);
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
    uniform float uTiempo, uPeriodo, uAncho, uAlto, uLejania, uViento;
    uniform vec2 uCentro;
    uniform vec3 uHeroe;
    uniform sampler2D tRuido;
    attribute vec4 aBase;                      // x, z dentro del periodo, dos números al azar
    varying vec3 vNormalM, vPosM, vHoja;
    varying vec3 vAzar;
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
      float alto = uAlto * (0.45 + 0.9 * r1 * r1 + 0.75 * mancha.r) * (1.0 - tierra) * mapa.a * (0.7 + 0.3 * borde);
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
      p.xz += costado * (costadoSigno * 0.5 * ancho * (1.0 - 0.96 * pow(t, 2.2)));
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
    varying vec3 vNormalM, vPosM, vHoja;
    varying vec3 vAzar;
    void main() {
      vec3 V = normalize(cameraPosition - vPosM);
      vec3 N = normalize(vNormalM);
      N *= sign(dot(N, V) + 1e-5);
      float t = vHoja.y;
      // Unas matas están más secas que otras; la última tira del atlas es la hoja de paja.
      float sequia = 0.34 + (vAzar.y - 0.5) * 0.6;
      float tipo = vAzar.x < sequia ? uTipos - 1.0 : floor(fract(vHoja.z * 13.7) * (uTipos - 1.0));
      vec3 alb = texture2D(tHojas, vec2((tipo + 0.5 + vHoja.x * 0.28) / uTipos, clamp(t, 0.02, 0.98))).rgb;
      alb *= mix(vec3(0.80, 0.84, 0.66), vec3(1.14, 1.08, 0.92), vAzar.y);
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
        uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uCieloLuz: { value: cieloLuz }, uSueloLuz: { value: sueloLuz },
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
  ['a', 'b', 'c'].forEach((letra, i) => {
    sembrar(arboles[`${letra}_tronco`].geo, matTronco, mundo.objetos.arbol[i], { capa: 'cerca' });
    sembrar(arboles[`${letra}_hojas`].geo, matCopa, mundo.objetos.arbol[i], { capa: 'cerca' });
    sembrar(arboles[`${letra}_tronco_lejos`].geo, matTronco, mundo.objetos.arbol[i], { capa: 'lejos' });
    sembrar(arboles[`${letra}_hojas_lejos`].geo, matCopa, mundo.objetos.arbol[i], { capa: 'lejos' });
  });
  const conAlfa = [matFollaje, matCopa];

  // ---------------- lago ----------------
  const matAgua = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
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
      ${GLSL_CIELO}
      void main() {
        vec2 p = vMundo.xz;
        float prof = -texture2D(tAltura, uvAltura(p)).r;
        if (prof <= 0.0) discard;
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
        vec3 fondo = vec3(0.30, 0.24, 0.16) * 0.3183 * luz, hondo = vec3(0.020, 0.060, 0.066) * luz;
        vec3 col = mix(mix(fondo, hondo, 1.0 - exp(-prof * 0.9)), reflejo, fresnel);
        float sR = max(dot(normalize(R), uSolDir), 0.0);                          // el sol en el agua: un camino de destellos
        col += uSolLuz * (pow(sR, 500.0) * 7.0 + pow(sR, 40.0) * 0.07) * luzSol;
        float espuma = (1.0 - smoothstep(0.02, 0.16, prof)) * smoothstep(0.35, 0.75, o3.x + 0.5 + 0.2 * sin(uTiempo * 1.3 + p.x * 0.7));
        col = mix(col, vec3(0.75, 0.72, 0.66) * 0.3183 * luz * 3.0, espuma * 0.5);
        gl_FragColor = vec4(col, smoothstep(0.0, 0.07, prof));
        #include <fog_fragment>
      }`,
  });
  Object.assign(matAgua.uniforms, cieloFoto(), { tRuido: comun.tRuido, uTiempo: comun.uTiempo, uHeroe: comun.uHeroe, tAltura: uAltura, tMapa: uMapa });
  const agua = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matAgua);
  agua.rotation.x = -Math.PI / 2; agua.scale.set(6000, 6000, 1);
  agua.frustumCulled = false; agua.renderOrder = 2;
  escena.add(agua);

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
  const bloqueCabeza = (nombre, T) => new T(binCabeza, cabezaMeta.bloques[nombre][0], cabezaMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  {
    // La espada que vino pegada a la malla era un bulto tosco: se quitan sus caras y Clave se modela aparte (combate.js).
    const ind = bloqueCabeza('cuerpo_indice', Uint32Array), pos = geoHeroe.attributes.position, hueso = geoHeroe.attributes.skinIndex, peso = geoHeroe.attributes.skinWeight;
    const mano = heroeMeta.huesos.findIndex(h => h.nombre === 'mano_d'), corte = Number(q.get('corte')) || 0.745, quedan = [];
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
  function matPersonaje(mapa, aspereza, tinte = false) {
    const m = new THREE.MeshStandardMaterial({ map: mapa, roughness: aspereza, metalness: 0, side: THREE.DoubleSide, vertexColors: tinte });
    m.defines = { SOMBRA_MAPA: '' };
    m.customProgramCacheKey = () => `personaje-${tinte}`;
    m.onBeforeCompile = sh => {
      if (tinte) abrirBoca(sh);
      sh.uniforms.uSolVista = solVista;
      sh.uniforms.uSolBorde = { value: solLuz.clone().multiplyScalar(0.30) };
      sh.uniforms.uSombraHeroe = sombraHeroe;
      sh.uniforms.uFundido = fundidoHeroe;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vAltura;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAltura = position.y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSolVista, uSolBorde;\nuniform float uSombraHeroe, uFundido;\nvarying float vAltura;\nfloat gSombraMapa;')
        // Con la cámara encima, el personaje se deshace en trama en vez de taparlo todo con la nuca.
        .replace('void main() {', `void main() {
          gSombraMapa = uSombraHeroe;
          if (uFundido < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFundido) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float filo = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * smoothstep(0.80, 1.10, vAltura);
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
  heroe.add(raiz);
  escena.add(heroe);
  heroe.updateMatrixWorld(true);
  heroe.bind(new THREE.Skeleton(huesos));
  const geoCabeza = new THREE.BufferGeometry();
  const bloqueBoca = (nombre, T) => new T(binBoca, bocaMeta.bloques[nombre][0], bocaMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  const unir = (T, a, b) => { const r = new T(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  const conNuevos = (nombre, T) => unir(T, bloqueCabeza(nombre, T), bloqueBoca(nombre, T));
  geoCabeza.setAttribute('position', new THREE.BufferAttribute(conNuevos('posicion', Float32Array), 3));
  geoCabeza.setAttribute('normal', new THREE.BufferAttribute(conNuevos('normal', Int8Array), 4, true));
  geoCabeza.setAttribute('uv', new THREE.BufferAttribute(conNuevos('uv', Float32Array), 2));
  geoCabeza.setAttribute('color', new THREE.BufferAttribute(conNuevos('color', Uint8Array), 4, true));
  geoCabeza.setAttribute('boca', new THREE.BufferAttribute(bloqueBoca('boca', Uint8Array), 2, true));
  {
    const fuera = new Set(bloqueBoca('quitar', Uint32Array)), ind = bloqueCabeza('indice', Uint32Array);
    const quedan = new Uint32Array(ind.length - fuera.size * 3);
    for (let i = 0, j = 0; i < ind.length; i += 3) if (!fuera.has(i / 3)) { quedan[j++] = ind[i]; quedan[j++] = ind[i + 1]; quedan[j++] = ind[i + 2]; }
    geoCabeza.setIndex(new THREE.BufferAttribute(unir(Uint32Array, quedan, bloqueBoca('caras', Uint32Array)), 1));
  }
  tCabeza.anisotropy = Math.min(8, render.capabilities.getMaxAnisotropy());
  const cabeza = new THREE.Mesh(geoCabeza, matPersonaje(tCabeza, 0.70, true));
  cabeza.castShadow = true; cabeza.receiveShadow = true; cabeza.frustumCulled = false;
  cabeza.renderOrder = -30;
  cabeza.position.fromArray(heroeMeta.huesos.find(h => h.nombre === cabezaMeta.hueso).pos).negate();
  H[cabezaMeta.hueso].add(cabeza);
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
    l1: H['rodilla_' + l].position.length(), l2: H['pie_' + l].position.length(), tobillo: new THREE.Vector3(), sube: 0, pisando: 0 }));
  let bajaCadera = 0;
  function posar(p, k, t, aire, ladeo, agache, cansancio) {
    const s = Math.sin(p), c = Math.cos(p);
    const trote = Math.min(1, k * 1.6);
    const respiro = Math.sin(t * (1.7 + 2.2 * cansancio)) * (1 - Math.min(1, k)) * (1 + 1.5 * cansancio);

    raiz.position.y = alturaCadera - 0.045 * k * Math.cos(2 * p) - 0.02 * k;
    raiz.rotation.set(0.12 * k + 0.10 * aire, 0.11 * trote * s, 0.03 * trote * c + ladeo);
    H.columna.rotation.set(0.05 * k + 0.012 * respiro + 0.10 * cansancio, -0.09 * trote * s, -0.35 * ladeo);
    H.pecho.rotation.set(0.06 * k + 0.02 * respiro + 0.12 * cansancio, -0.14 * trote * s, -0.03 * trote * c - 0.25 * ladeo);
    H.cabeza.rotation.set(-0.19 * k - 0.12 * cansancio - 0.10 * aire, 0.12 * trote * s, -0.2 * ladeo);

    const zancada = 0.34 + 0.42 * k;
    const apoyo_i = Math.max(0, -c), apoyo_d = Math.max(0, c), cede = 0.50 * Math.min(1, k) + 0.9 * agache;
    H.muslo_i.rotation.x = trote * (-0.12 * k - zancada * s) - 0.5 * cede * apoyo_i - 0.35 * agache;
    H.muslo_d.rotation.x = trote * (-0.12 * k + zancada * s) - 0.5 * cede * apoyo_d - 0.35 * agache;
    H.rodilla_i.rotation.x = trote * (0.12 + (0.55 + 0.75 * k) * Math.max(0, c) ** 1.2) + cede * apoyo_i + 0.7 * agache;
    H.rodilla_d.rotation.x = trote * (0.12 + (0.55 + 0.75 * k) * Math.max(0, -c) ** 1.2) + cede * apoyo_d + 0.7 * agache;
    H.pie_i.rotation.x = trote * (0.10 - 0.30 * s);
    H.pie_d.rotation.x = trote * (0.10 + 0.30 * s);

    const braceo = 0.30 + 0.55 * Math.min(1.15, k);
    H.hombro_i.rotation.set(trote * braceo * s, 0, -0.10 * trote - 0.02 * respiro);
    H.codo_i.rotation.set(-trote * (0.35 + 0.85 * Math.min(1, k)) - 0.15 * trote * s, 0, 0);
    const braceo_d = 0.42 * braceo * s;
    H.hombro_d.rotation.set(trote * (0.10 - braceo_d), 0, 0.20 * trote + 0.02 * respiro);
    H.codo_d.rotation.set(-trote * (0.18 + 0.32 * Math.min(1, k)), 0, 0);
    H.mano_d.rotation.set(trote * (0.50 + 0.38 * Math.min(1, k) + 0.7 * braceo_d), 0, 0);
    H.mano_i.rotation.set(0, 0, 0);

    if (aire > 0.001) {                                             // salto: una pierna recogida, brazos abiertos
      const m = (hueso, eje, valor) => { hueso.rotation[eje] += (valor - hueso.rotation[eje]) * aire; };
      m(H.muslo_i, 'x', -0.95); m(H.rodilla_i, 'x', 1.25); m(H.pie_i, 'x', 0.35);
      m(H.muslo_d, 'x', 0.12); m(H.rodilla_d, 'x', 0.55); m(H.pie_d, 'x', 0.45);
      m(H.hombro_i, 'x', -0.35); m(H.hombro_i, 'z', -0.75); m(H.codo_i, 'x', -0.5);
      m(H.hombro_d, 'x', 0.15); m(H.hombro_d, 'z', 0.55);
      raiz.position.y += (alturaCadera - raiz.position.y) * aire;
    }

    // Los pies mandan: ni se hunden en el suelo ni flotan más de lo que dura el salto de la zancada.
    raiz.updateMatrixWorld(true);
    if (aire < 0.5) {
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
  const V_CAMINAR = 1.5, V_CORRER = 4.6, V_SPRINT = 7.0, GRAVEDAD = 21, V_SALTO = 6.4;
  const terna = nombre => (q.get(nombre) || '').split(',').map(Number);
  const arranque = q.has('pos') ? { x: terna('pos')[0], z: terna('pos')[1], rumbo: rad(Number(q.get('rumbo') ?? 180)) }
    : (Number.isFinite(partida.x) ? { x: partida.x, z: partida.z, rumbo: partida.rumbo ?? INICIO.rumbo } : INICIO);
  const J = { x: arranque.x, z: arranque.z, y: 0, vx: 0, vz: 0, vy: 0, rumbo: arranque.rumbo, giro: 0, enSuelo: true, k: 0, fase: 0,
    aguante: 1, agotado: false, sinCorrer: 9, aire: 0, agache: 0, ladeo: 0, prof: 0, velocidad: 0, cansancio: 0, corriendo: false };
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
      J.corriendo = ent.correr && !J.agotado && mag > 0.5 && !ent.caminar && J.prof < 0.5;
      if (ent.caminar || mag < 0.6) vObj = V_CAMINAR * Math.max(0.45, Math.min(1, mag / 0.6));
      else vObj = J.corriendo ? V_SPRINT : V_CAMINAR + (V_CORRER - V_CAMINAR) * ((mag - 0.6) / 0.4) ** 0.7;
      if (J.agotado) vObj = Math.min(vObj, 2.3);
      vObj *= Math.max(0.2, Math.cos(Math.min(Math.abs(dif), 1.5)));           // al dar media vuelta frena y gira
      const sube = grad.x * Math.sin(J.rumbo) + grad.z * Math.cos(J.rumbo);     // metros que sube por metro que avanza
      vObj *= sube > 0 ? 1 - Math.min(0.62, sube * 0.95) : 1 + Math.min(0.12, -sube * 0.25);
      vObj *= 1 - 0.55 * suavizar(0.2, 0.95, J.prof);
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

    let nx = J.x + J.vx * dt, nz = J.z + J.vz * dt;
    mundo.choquesCerca(nx, nz, c => {
      const ox = nx - c.x, oz = nz - c.z, d = Math.hypot(ox, oz), min = c.r + 0.3;
      if (d >= min || d < 1e-4) return;
      nx += ox * (min - d) / d; nz += oz * (min - d) / d;
      const vn = (J.vx * ox + J.vz * oz) / d;
      if (vn < 0) { J.vx -= ox / d * vn; J.vz -= oz / d * vn; }
    });
    nx = acotar(nx, -MUNDO + 8, MUNDO - 8); nz = acotar(nz, -MUNDO + 8, MUNDO - 8);
    // El agua honda no se cruza: se prueba deslizarse a lo largo de la orilla.
    const honda = (x, z) => -mundo.altura(x, z) > 1.0 && mundo.altura(x, z) < h0;
    if (honda(nx, nz)) {
      if (!honda(nx, J.z)) { nz = J.z; J.vz = 0; } else if (!honda(J.x, nz)) { nx = J.x; J.vx = 0; } else { nx = J.x; nz = J.z; J.vx = J.vz = 0; }
    }
    J.x = nx; J.z = nz;

    const h = mundo.altura(J.x, J.z);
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
    const largo = v < 1.5 ? 0.95 + 0.63 * v / 1.5 : v < 4.6 ? 1.58 + 1.52 * (v - 1.5) / 3.1 : 3.1 + 0.85 * Math.min(1, (v - 4.6) / 2.4);
    const previa = J.fase;
    J.fase += J.enSuelo ? Math.PI * 2 * v * dt / largo : dt * 1.5;
    if (J.enSuelo && v > 0.5 && dt > 0) {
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
    guardar();
  }
  function guardar() { guardarPartida({ halladas: [...halladas], x: Math.round(J.x * 10) / 10, z: Math.round(J.z * 10) / 10, rumbo: Math.round(J.rumbo * 100) / 100, ...combate.datos() }); }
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
    motas.uniforms.uEscala.value = tam.y * 0.012;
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
    motas.userData.geo.setDrawRange(0, nivel.motas);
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

  // ---------------- combate ----------------
  const combate = crearCombate({ escena, camara, mundo, J, H, heroe, raiz, cam, sonido, comun, conSombraMapa, particulas, chispas, polvo, hitos, halladas, partida, boca, tactil, quietud,
    acotar, envolver, suavizar, solDir, tRocaDif, GLSL_MUNDO, uniformesMundo: { tAltura: uAltura, tMapa: uMapa }, avisar, guardar });

  // ---------------- un cuadro ----------------
  let t = 0, ultimoGuardado = 0;
  const APERTURA_JUEGO = Number(q.get('apertura')) || 2.6;               // desenfoque leve: es un juego, hay que ver a lo lejos
  const nada = { x: 0, y: 0, correr: false, caminar: false, saltar: false, camX: 0, camY: 0, zoom: 0 };
  function fotograma(real) {
    const reloj = Math.min(real, 0.05), dt = reloj * combate.escala(reloj);      // el combate frena o alenta el tiempo
    t += dt;
    const leida = mandos.leer(reloj), ent = combate.antes(dt, jugando || mandos.forzada.activa ? leida : nada, jugando);
    if (dt > 0) mover(dt, ent);
    heroe.position.set(J.x, J.y, J.z);
    heroe.rotation.y = J.rumbo + combate.giro;
    heroe.updateMatrixWorld(true);
    posar(J.fase, J.k, t, J.aire, J.ladeo, J.agache, J.cansancio);
    plantarPies(dt || 0.016, J.enSuelo ? 1 - J.aire : 0, Math.sin(J.rumbo), Math.cos(J.rumbo));
    combate.pose(dt);
    dentro.visible = boca.value > 0.02;
    matDentro.color.setRGB(1.18, 1.0, 0.80).multiplyScalar(0.7 + 0.95 * sombraHeroe.value);
    combate.despues(dt, reloj, jugando);
    for (const p of [polvo, gotas, chispas]) p.avanzar(dt);
    if (combate.encuadre()) fundidoHeroe.value = 1;
    else { moverCamara(reloj, ent); combate.temblar(camara.position); camara.updateMatrixWorld(); }

    // piedras: se descubren al llegar
    if (jugando) for (const h of hitos) {
      if (!halladas.has(h.id) && Math.hypot(J.x - h.x, J.z - h.z) < 3.4 && !combate.C.cine) {
        if (combate.quedan(h.id) === 0) descubrir(h, t);
        else if (!avisoHasta) avisar('', 'Las Sordinas guardan esta piedra: rómpelas primero', 2.5);
      }
      if (h.destello > 0) { h.destello = Math.max(0, h.destello - dt / 2.5); h.material.uniforms.uDestello.value = h.destello; }
    }
    if (jugando && t - ultimoGuardado > 5) { ultimoGuardado = t; guardar(); }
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
    motas.uniforms.uSuelo.value = Math.max(0, mundo.altura(camara.position.x, camara.position.z));
    agua.position.set(camara.position.x, 0, camara.position.z);
    sol.target.position.set(J.x, J.y + 0.9, J.z);
    sol.position.copy(solSombra).multiplyScalar(30).add(sol.target.position);
    sol.target.updateMatrixWorld();
    colocarObjetos();
    solVista.value.copy(solDir).transformDirection(camara.matrixWorldInverse);
    pintarHud(t);

    // 1. escena en alto rango dinámico  2. media resolución y foco  3. resplandor  4. tono, color y grano
    render.setRenderTarget(rtEscena);
    render.clear();
    render.render(escena, camara);
    const conFoco = nivel.dof > 0;
    matMitad.uniforms.uFoco.value = matFinal.uniforms.uFoco.value = combate.foco || camara.position.distanceTo(cam.pivote);
    const APERTURA = combate.foco ? combate.apertura : APERTURA_JUEGO;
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
    if (e.code === 'KeyM') bSonido.click();
    if (e.code === 'KeyH') document.body.classList.toggle('sin-hud');
    if (e.code === 'Enter' && !jugando) entrar();
  });
  addEventListener('pagehide', () => { if (jugando) guardar(); });
  if (q.get('hud') === '0') document.body.classList.add('sin-hud');
  if (q.get('entrar') === '1') entrar();
  mostrarCalidad();

  // Para pruebas desde la consola: estado del juego y teletransporte.
  window.__valle = { cuadro: fotograma, pausa: false, combate, boca, H, J, cam, camara, escena, mundo, hitos, mandos, ir(x, z, rumbo = J.rumbo) { J.x = x; J.z = z; J.y = mundo.altura(x, z); J.rumbo = rumbo; J.vx = J.vz = 0; cam.pivote.set(x, J.y + 1.5, z); },
    medir: cronometrar, nivel: () => nivelNombre, ponerNivel, info: () => render.info.render };

  // ---------------- bucle ----------------
  const pausas = new Float32Array(60), vigila = !calidadPedida;
  let llamada = 0, ultimaLlamada = 0, ultimoCuadro = 0, refresco = 16.7, pintados = 0;
  function bucle(ahora) {
    requestAnimationFrame(bucle);
    if (window.__valle.pausa) return;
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
