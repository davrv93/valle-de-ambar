// Héroe 3D hecho con IA: el personaje corre por un sendero al atardecer.
//
// El ambiente es de producción: cielo y horizonte de una foto HDRI real, suelo y rocas fotoescaneados
// (Poly Haven, CC0), pasto instanciado que se mueve con el viento, sombras, niebla dorada hacia el sol,
// profundidad de campo, resplandor, tono ACES y grano. Todo corre en el navegador con three.js.
//
// Parámetros de la URL, para pruebas: calidad=alta|media|baja, modo=correr|caminar|quieto,
// camara=cine|libre, toma=N (fija una toma), fase=radianes (congela la zancada), tiempo=segundos.
//
// Rendimiento. Lo que más pesa es pintar píxeles, así que: solo se dibuja la franja visible (nada bajo las
// bandas negras), lo cercano se pinta antes que lo lejano para que el suelo y el cielo no se calculen donde
// quedan tapados, el desenfoque y el resplandor trabajan a media resolución, las rocas y arbustos que no
// entran en cuadro no se mandan a dibujar, y el nivel de calidad se elige midiendo el equipo al cargar.

import * as THREE from 'three';
import { OrbitControls } from './vendor/jsm/controls/OrbitControls.js';
import { FullScreenQuad } from './vendor/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';

const q = new URLSearchParams(location.search);
const rad = THREE.MathUtils.degToRad;
const lienzo = document.getElementById('lienzo');
const aviso = document.getElementById('aviso');

// ------------------------------------------------------------------ calidad
const tactil = matchMedia('(pointer: coarse)').matches;
// Sin ?calidad= el nivel se elige solo: al cargar se cronometran unos cuadros y queda el más alto que el
// equipo mueve con holgura a 60 cuadros por segundo (o a 30, si ni el más bajo llega a 60).
const NIVELES = {
  alta:  { dpr: 2,   pixeles: 2.3e6, msaa: 4, hojas: [1, 1, 1],          dof: 40, sombra: 2048, motas: 520, lejos: 190, aberracion: true },
  media: { dpr: 1.5, pixeles: 1.2e6, msaa: 2, hojas: [0.7, 0.5, 0.35],   dof: 24, sombra: 1024, motas: 300, lejos: 160, aberracion: true },
  baja:  { dpr: 1,   pixeles: 0.6e6, msaa: 2, hojas: [0.45, 0.25, 0.12], dof: 12, sombra: 1024, motas: 140, lejos: 140, aberracion: false },
};
// Hojas de pasto por capa (cerca, media distancia, fondo) en el nivel alto; `hojas` es la parte que se dibuja.
// El fondo se recorta más: queda desenfocado y ahí no se nota.
const HOJAS = [70000, 80000, 90000];
const calidadPedida = NIVELES[q.get('calidad')] ? q.get('calidad') : null;
let nivelNombre = calidadPedida || 'media', nivel = NIVELES[nivelNombre];
// Con poca memoria (celulares, equipos de 4 GB) las texturas grandes se piden a la mitad de lado, desde
// datos/chico/: la cuarta parte de memoria de video y menos descarga. ?memoria=poca lo fuerza para probar.
const pocaMemoria = q.get('memoria') === 'poca' || (q.get('memoria') !== 'toda' && (tactil || (navigator.deviceMemory || 8) <= 4));
const quietud = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ base
// El lienzo solo recibe la imagen final: no necesita transparencia, profundidad ni plantilla propias.
const render = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
render.toneMapping = THREE.NoToneMapping;            // el tono de cine se aplica al final, sobre la imagen completa
render.shadowMap.enabled = true;
render.shadowMap.type = THREE.PCFSoftShadowMap;
render.setClearColor(0x000000, 1);

const escena = new THREE.Scene();
const camara = new THREE.PerspectiveCamera(33, 1, 0.1, 2000);
camara.position.set(2.3, 1.35, 4.3);

// azar repetible: la escena es la misma en cada visita
let semilla = 20261220;
const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 4294967296);
const entre = (a, b) => a + (b - a) * azar();
const lado = (min, max, sesgo = 1) => (azar() < 0.5 ? -1 : 1) * (min + (max - min) * azar() ** sesgo);

// ------------------------------------------------------------------ carga
const cargador = new THREE.TextureLoader();
let pedidos = 0, llegados = 0;
const contar = promesa => {
  pedidos++;
  return promesa.then(v => { llegados++; aviso.textContent = `Cargando la escena… ${Math.round(100 * llegados / pedidos)} %`; return v; });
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

// Paquete de mallas: un .bin con bloques y un índice JSON (lo arma ambiente/preparar.py).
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

// ------------------------------------------------------------------ trozos de GLSL compartidos
const v3 = a => `vec3(${[...a].map(x => Number(x).toFixed(5)).join(', ')})`;
const CAMINO_MEDIO = 0.85;                                         // medio ancho del sendero, en metros
// El borde del sendero es irregular. Las escalas del ruido dividen justo a los periodos del pasto
// (16, 40 y 80 m), así el suelo y las hojas coinciden aunque el mundo dé la vuelta.
const GLSL_CAMINO = `
float mascaraCamino(vec2 p, sampler2D ruido) {
  float ancho = MUESTRA(ruido, p * vec2(0.375, 0.125)).r;
  float fino = MUESTRA(ruido, p * 1.25).g;
  return 1.0 - smoothstep(${(CAMINO_MEDIO - 0.3).toFixed(2)}, ${(CAMINO_MEDIO + 0.5).toFixed(2)}, abs(p.x) + (ancho - 0.5) * 0.9 + (fino - 0.5) * 0.4);
}`;

// ------------------------------------------------------------------ escena
async function iniciar() {
  const [cielo, sueloMeta, heroeMeta, cabezaMeta] = await Promise.all([json('cielo'), json('suelo'), json('heroe'), json('cabeza')]);
  const [tCieloA, tCieloB, tCieloBajo, tRuido, tHojas, tPastoDif, tPastoNor, tCaminoDif, tCaminoNor, tCaminoArm,
    tHeroe, binHeroe, tCabeza, binCabeza, rocas, arbustos, tPenonDif, tPenonNor, tRocaDif, tRocaNor, tArbustoDif, tArbustoAlfa] = await Promise.all([
    textura('cielo_a.jpg', { mip: false, grande: true }), textura('cielo_b.jpg', { mip: false, grande: true }), textura('cielo_bajo.jpg', { mip: false }),
    textura('ruido.png', { repetir: true }), textura('hojas.png', { color: true, mip: false }),
    textura('pasto_dif.jpg', { color: true, repetir: true, grande: true }), textura('pasto_nor.jpg', { repetir: true, grande: true }),
    textura('camino_dif.jpg', { color: true, repetir: true, grande: true }), textura('camino_nor.jpg', { repetir: true, grande: true }),
    textura('camino_arm.jpg', { repetir: true, grande: true }),
    textura(heroeMeta.textura, { color: true }), binario(heroeMeta.binario),
    textura(cabezaMeta.textura, { color: true }), binario(cabezaMeta.binario), paquete('rocas'), paquete('arbustos'),
    textura('penon_dif.jpg', { color: true }), textura('penon_nor.jpg'), textura('roca_dif.jpg', { color: true }), textura('roca_nor.jpg'),
    textura('arbusto_dif.jpg', { color: true }), textura('arbusto_alfa.jpg'),
  ]);
  tCieloBajo.wrapS = THREE.RepeatWrapping;

  // ---------------- sol: detrás del personaje y un poco a un lado, para que lo perfile a contraluz ----------------
  const AZ_SOL = rad(11), elev = rad(cielo.sol.elevacion);
  const solDir = new THREE.Vector3(-Math.sin(AZ_SOL) * Math.cos(elev), Math.sin(elev), -Math.cos(AZ_SOL) * Math.cos(elev));
  const solLuz = new THREE.Vector3(...cielo.sol.irradiancia);          // irradiancia real, medida en el HDRI
  const cieloLuz = new THREE.Vector3(...cielo.cielo_sobre_suelo);
  const sueloLuz = cieloLuz.clone().multiplyScalar(0.10).add(solLuz.clone().multiplyScalar(0.035));
  const angLocal = (cielo.sol.u - 0.5) * Math.PI * 2;                  // dónde está el sol dentro de la foto
  const giroCielo = angLocal - Math.atan2(solDir.z, solDir.x);
  const solLocal = new THREE.Vector3(Math.cos(elev) * Math.cos(angLocal), Math.sin(elev), Math.cos(elev) * Math.sin(angLocal));

  const VELO = 0.42;      // exposición del cielo visible (la luz que da a la escena no cambia)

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
  escena.fog = new THREE.FogExp2(0x000000, 0.0125);

  // ---------------- cielo ----------------
  // Los JPG guardan la luz real con la curva y = (x / (1 + x)) ^ (1 / gama); aquí se deshace.
  const cieloUniformes = tope => ({
    tA: { value: tCieloA }, tB: { value: tCieloB }, tBajo: { value: tCieloBajo },
    uElevMin: { value: rad(cielo.franja.elev_min) }, uElevMax: { value: rad(cielo.franja.elev_max) },
    uGama: { value: cielo.gama }, uTope: { value: tope }, uSolLocal: { value: solLocal },
    uSolColor: { value: new THREE.Vector3(...cielo.sol.color) }, uDisco: { value: tope > 20 ? 1 : 0 }, uVelo: { value: tope > 20 ? VELO : 1 }, uSaturacion: { value: tope > 20 ? 1.5 : 1 },
  });
  const cieloMaterial = tope => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: cieloUniformes(tope),
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * mat3(modelMatrix) * position, 1.0);
        gl_Position = p.xyww;                                   // siempre al fondo
      }`,
    fragmentShader: `
      uniform sampler2D tA, tB, tBajo;
      uniform float uElevMin, uElevMax, uGama, uTope, uDisco, uVelo, uSaturacion;
      uniform vec3 uSolLocal, uSolColor;
      varying vec3 vDir;
      vec3 luz(vec3 c) { c = min(pow(c, vec3(uGama)), vec3(0.992)); return c / (1.0 - c); }
      void main() {
        vec3 d = normalize(vDir);
        float u = atan(d.z, d.x) * 0.15915494 + 0.5;
        float elev = asin(clamp(d.y, -1.0, 1.0));
        vec3 col = luz(texture2D(tBajo, vec2(u, elev * 0.31830989 + 0.5)).rgb);
        float v = (elev - uElevMin) / (uElevMax - uElevMin);
        vec3 fino = luz(u < 0.5 ? texture2D(tA, vec2(u * 2.0, v)).rgb : texture2D(tB, vec2(u * 2.0 - 1.0, v)).rgb);
        col = mix(col, fino, smoothstep(0.0, 0.05, v) * (1.0 - smoothstep(0.88, 1.0, v)));
        col = max(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSaturacion), 0.0);
        float s = dot(d, uSolLocal);                            // el JPG recorta el sol: se repone su brillo real
        col += uDisco * uSolColor * smoothstep(0.99991, 0.99996, s) * 900.0;
        gl_FragColor = vec4(min(col * uVelo, vec3(uTope)), 1.0);
      }`,
  });
  const esfera = new THREE.SphereGeometry(1, 64, 32);
  const boveda = new THREE.Mesh(esfera, cieloMaterial(70));
  boveda.rotation.y = giroCielo;
  boveda.frustumCulled = false;
  boveda.renderOrder = 10;                 // al final: solo se calcula donde no lo tapa nada
  escena.add(boveda);
  {   // la misma foto ilumina la escena (sin el disco del sol: de eso se encarga la luz direccional)
    const aparte = new THREE.Scene(), copia = new THREE.Mesh(esfera, cieloMaterial(12));
    copia.rotation.y = giroCielo; copia.frustumCulled = false;
    aparte.add(copia);
    const pmrem = new THREE.PMREMGenerator(render);
    escena.environment = pmrem.fromScene(aparte, 0, 0.1, 100).texture;
    pmrem.dispose();
  }

  // ---------------- luces ----------------
  const sol = new THREE.DirectionalLight();
  sol.color.setRGB(...cielo.sol.color, THREE.LinearSRGBColorSpace);
  sol.intensity = cielo.sol.irradiancia[0];
  // La sombra usa el sol un poco más alto que en la foto: con 5 grados mediría 20 metros.
  const elevSombra = rad(8);
  const solSombra = new THREE.Vector3(solDir.x, 0, solDir.z).normalize().multiplyScalar(Math.cos(elevSombra)).setY(Math.sin(elevSombra));
  sol.position.copy(solSombra).multiplyScalar(30).add(new THREE.Vector3(0, 0.9, 0));
  sol.target.position.set(0, 0.9, 0);
  sol.castShadow = true;
  sol.shadow.mapSize.set(nivel.sombra, nivel.sombra);
  Object.assign(sol.shadow.camera, { left: -1.7, right: 1.7, top: 1.5, bottom: -1.3, near: 1, far: 70 });
  sol.shadow.camera.updateProjectionMatrix();
  sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.025; sol.shadow.radius = 2.5;
  escena.add(sol, sol.target);
  // Relleno: en rodaje sería un rebotador frente al actor. Sin él la cara queda en silueta.
  const relleno = new THREE.DirectionalLight();
  relleno.color.setRGB(1.0, 0.84, 0.68, THREE.LinearSRGBColorSpace);
  relleno.intensity = 2.0;
  relleno.position.set(-2.6, 2.2, 4.2);
  escena.add(relleno);

  // ---------------- uniformes que comparten el suelo y el pasto ----------------
  const comun = { uRecorrido: { value: 0 }, uTiempo: { value: 0 }, tRuido: { value: tRuido } };

  // ---------------- suelo: pasto bajo y sendero de tierra, mezclados por la misma máscara que el pasto ----------------
  const matSuelo = new THREE.MeshStandardMaterial({ map: tPastoDif, roughness: 1, metalness: 0 });
  matSuelo.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uRecorrido: comun.uRecorrido, tRuido: comun.tRuido,
      tPastoNor: { value: tPastoNor }, tCaminoDif: { value: tCaminoDif }, tCaminoNor: { value: tCaminoNor }, tCaminoArm: { value: tCaminoArm } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        #define MUESTRA(t, uv) texture2D(t, uv)
        varying vec3 vMundo;
        uniform float uRecorrido;
        uniform sampler2D tRuido, tPastoNor, tCaminoDif, tCaminoNor, tCaminoArm;
        ${GLSL_CAMINO}
        vec2 gP; float gCamino; vec2 gArm;`)
      // Los tamaños de baldosa (2,4 · 7,5 · 2 · 6 m) dividen a 240 m, la vuelta completa del recorrido.
      .replace('#include <map_fragment>', `
        gP = vec2(vMundo.x, vMundo.z + uRecorrido);
        gCamino = mascaraCamino(gP, tRuido);
        gArm = texture2D(tCaminoArm, gP / 2.0).rg;
        vec3 mancha = texture2D(tRuido, gP * 0.05).rgb;
        vec3 pasto = mix(texture2D(map, gP / 2.4).rgb, texture2D(map, gP / 7.5 + 0.37).rgb, 0.45);
        pasto *= mix(vec3(0.75, 0.80, 0.55), vec3(1.25, 1.12, 0.80), mancha.r);
        vec3 tierra = mix(texture2D(tCaminoDif, gP / 2.0).rgb, texture2D(tCaminoDif, gP / 6.0 + 0.21).rgb, 0.35);
        tierra *= mix(0.72, 1.0, gArm.r) * mix(0.85, 1.1, mancha.g);
        diffuseColor.rgb = mix(pasto, tierra, gCamino);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.97, mix(0.7, 1.0, gArm.g), gCamino);')
      .replace('#include <normal_fragment_maps>', `
        vec3 n1 = texture2D(tPastoNor, gP / 2.4).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(tCaminoNor, gP / 2.0).xyz * 2.0 - 1.0;
        vec3 nt = normalize(mix(n1 * vec3(1.6, 1.6, 1.0), n2 * vec3(0.9, 0.9, 1.0), gCamino));
        normal = normalize((viewMatrix * vec4(nt.x, nt.z, nt.y, 0.0)).xyz);`);
  };
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), matSuelo);
  suelo.rotation.x = -Math.PI / 2;
  suelo.receiveShadow = true;
  suelo.renderOrder = 0;                   // después del pasto y las rocas, que tapan buena parte
  escena.add(suelo);

  // ---------------- pasto: hojas instanciadas, con el color de hojas fotografiadas ----------------
  const VIENTO = new THREE.Vector2(0.55, 0.83);                    // hacia dónde sopla
  const pastoVertice = `
    #define MUESTRA(t, uv) textureLod(t, uv, 0.0)
    #include <common>
    #include <fog_pars_vertex>
    #include <shadowmap_pars_vertex>
    uniform float uRecorrido, uTiempo, uPeriodo, uZMin, uXMax, uAncho, uAlto, uLejania, uViento;
    uniform sampler2D tRuido;
    attribute vec4 aBase;                      // x, z dentro del periodo, dos números al azar
    varying vec3 vNormalM, vPosM, vHoja;
    varying vec2 vAzar;
    ${GLSL_CAMINO}
    void main() {
      float costadoSigno = position.x, t = position.y;
      float z = mod(aBase.y - uRecorrido, uPeriodo) + uZMin;       // el mundo pasa hacia atrás y da la vuelta
      vec2 raiz = vec2(aBase.x, z), terreno = aBase.xy;
      // La hoja que queda fuera de cuadro se descarta aquí, antes del viento y de leer texturas.
      vec4 enCuadro = projectionMatrix * (viewMatrix * vec4(raiz.x, 0.2, raiz.y, 1.0));
      if (enCuadro.w < -0.7 || abs(enCuadro.x) > enCuadro.w + 0.6 * projectionMatrix[0][0] || abs(enCuadro.y) > enCuadro.w + 0.8 * projectionMatrix[1][1]) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float r1 = aBase.z, r2 = aBase.w;
      float r3 = fract(r1 * 7.31 + r2 * 3.17), r4 = fract(r2 * 11.93 + r1 * 5.37);
      vec3 mancha = MUESTRA(tRuido, terreno * 0.125).rgb;
      float camino = mascaraCamino(terreno, tRuido);
      // Se apaga hacia los bordes de la capa: así la vuelta no se nota.
      float borde = smoothstep(0.0, 2.5, z - uZMin) * smoothstep(0.0, 2.5, uZMin + uPeriodo - z) * smoothstep(0.0, 2.0, uXMax - abs(aBase.x));
      float alto = uAlto * (0.45 + 0.9 * r1 * r1 + 0.75 * mancha.r) * (1.0 - camino) * borde;
      float lejos = distance(vec3(raiz.x, 0.0, raiz.y), cameraPosition);
      float ancho = uAncho * (0.7 + 0.6 * r2) * (1.0 + lejos * uLejania);   // lejos, hojas más anchas: misma cobertura
      float ang = r3 * 6.2831853;
      vec2 cara = vec2(cos(ang), sin(ang)), costado = vec2(-cara.y, cara.x);
      float rafaga = MUESTRA(tRuido, terreno * 0.035 + uTiempo * vec2(0.013, 0.045)).b;
      float onda = sin(uTiempo * 2.6 + terreno.x * 1.1 + terreno.y * 0.7 + r4 * 6.2831853);
      vec2 caida = cara * (0.15 + 0.5 * r4) + vec2(${VIENTO.x.toFixed(2)}, ${VIENTO.y.toFixed(2)}) * uViento * (0.12 + 0.8 * rafaga * rafaga + 0.08 * onda);
      float cerca = 1.0 - smoothstep(0.1, 0.6, length(raiz));       // el personaje aparta las hojas que pisa
      caida += normalize(raiz + vec2(1e-4)) * cerca * 0.9;
      float curva = t * t;
      vec3 p = vec3(raiz.x, 0.0, raiz.y);
      p.xz += caida * (curva * alto);
      p.y = alto * t * (1.0 - 0.3 * min(dot(caida, caida), 1.5) * curva);
      p.xz += costado * (costadoSigno * 0.5 * ancho * (1.0 - 0.96 * pow(t, 2.2)));
      vec3 tang = normalize(vec3(caida.x * 2.0 * t, 1.0, caida.y * 2.0 * t));
      vec3 n = normalize(cross(vec3(costado.x, 0.0, costado.y), tang));
      vNormalM = normalize(n + vec3(costado.x, 0.0, costado.y) * (costadoSigno * 0.5));   // hoja algo curvada
      vPosM = p; vHoja = vec3(costadoSigno, t, r1); vAzar = vec2(r2, mancha.g);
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
    varying vec2 vAzar;
    void main() {
      vec3 V = normalize(cameraPosition - vPosM);
      vec3 N = normalize(vNormalM);
      N *= sign(dot(N, V) + 1e-5);                                 // la hoja se ve por las dos caras
      float t = vHoja.y;
      // Cerca del sendero el pasto está más seco; la última tira del atlas es la hoja de paja.
      float sequia = mix(0.55, 0.22, smoothstep(1.5, 13.0, abs(vPosM.x))) + (vAzar.y - 0.5) * 0.5;
      float tipo = vAzar.x < sequia ? uTipos - 1.0 : floor(fract(vHoja.z * 13.7) * (uTipos - 1.0));
      vec3 alb = texture2D(tHojas, vec2((tipo + 0.5 + vHoja.x * 0.28) / uTipos, clamp(t, 0.02, 0.98))).rgb;
      alb *= mix(vec3(0.80, 0.84, 0.66), vec3(1.14, 1.08, 0.92), vAzar.y);
      float ao = mix(0.25, 1.0, smoothstep(0.0, 0.65, t));           // entre las raíces llega menos luz
      float ndl = dot(N, uSolDir);
      float sombra = getShadowMask();
      vec3 directa = uSolLuz * max(ndl, 0.0);
      vec3 atraves = uSolLuz * max(-ndl, 0.0) * 0.6 * vec3(1.0, 0.95, 0.55);   // el sol atraviesa la hoja
      vec3 ambiente = mix(uSueloLuz, uCieloLuz, N.y * 0.5 + 0.5);
      vec3 col = alb * RECIPROCAL_PI * (ambiente * ao + (directa + atraves) * sombra * mix(0.45, 1.0, ao));
      vec3 medio = normalize(uSolDir + V);
      col += uSolLuz * pow(max(dot(N, medio), 0.0), 40.0) * 0.03 * sombra * ao;
      gl_FragColor = vec4(col, 1.0);
      #include <fog_fragment>
    }`;
  function capaPasto({ n, xMax, periodo, zMin, tramos, ancho, alto, lejania }) {
    const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let i = 0; i <= tramos; i++) pos.push(-1, i / tramos, 0, 1, i / tramos, 0);
    for (let i = 0; i < tramos; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const base = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) base.set([(azar() * 2 - 1) * xMax, azar() * periodo, azar(), azar()], i * 4);
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 4));
    g.instanceCount = n;                                  // ponerNivel() decide cuántas se dibujan
    const m = new THREE.ShaderMaterial({
      vertexShader: pastoVertice, fragmentShader: pastoFragmento, lights: true, fog: true, side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, {
        uPeriodo: { value: periodo }, uZMin: { value: zMin }, uXMax: { value: xMax }, uAncho: { value: ancho }, uAlto: { value: alto },
        uLejania: { value: lejania }, uViento: { value: quietud ? 0.35 : 1 }, uTipos: { value: sueloMeta.hojas.tipos },
        uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uCieloLuz: { value: cieloLuz }, uSueloLuz: { value: sueloLuz },
      }]),
    });
    Object.assign(m.uniforms, comun, { tHojas: { value: tHojas } });
    const malla = new THREE.Mesh(g, m);
    malla.frustumCulled = false;
    malla.receiveShadow = true;
    malla.renderOrder = -20;
    malla.userData.ancho = ancho;
    escena.add(malla);
    return malla;
  }
  const pasto = [
  capaPasto({ n: HOJAS[0], xMax: 9,  periodo: 16, zMin: -10, tramos: 5, ancho: 0.011, alto: 0.25, lejania: 0.07 }),
  capaPasto({ n: HOJAS[1], xMax: 26, periodo: 40, zMin: -30, tramos: 3, ancho: 0.011, alto: 0.27, lejania: 0.13 }),
  capaPasto({ n: HOJAS[2], xMax: 70, periodo: 80, zMin: -62, tramos: 2, ancho: 0.011, alto: 0.31, lejania: 0.18 })];

  // ---------------- rocas y arbustos fotoescaneados: pasan de largo y dan la vuelta cada 240 m ----------------
  const VUELTA = 240, objetos = [];
  function sembrar(geo, material, items) {
    const m = new THREE.InstancedMesh(geo, material, items.length);
    m.frustumCulled = false;
    m.renderOrder = -10;
    geo.computeBoundingSphere();
    objetos.push({ m, items, radio: geo.boundingSphere.radius + geo.boundingSphere.center.length() });
    escena.add(m);
  }
  const ficticio = new THREE.Object3D(), cuadroVisible = new THREE.Frustum(), vistaProy = new THREE.Matrix4(), bola = new THREE.Sphere();
  // Cada cuadro se mandan a dibujar solo los que la cámara ve y la niebla todavía no borra.
  function colocarObjetos(recorrido) {
    cuadroVisible.setFromProjectionMatrix(vistaProy.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse));
    for (const { m, items, radio } of objetos) {
      let n = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i], z = ((it.z - recorrido) % VUELTA + VUELTA) % VUELTA - 205;
        if (z < -nivel.lejos) continue;
        bola.center.set(it.x, it.y, z); bola.radius = radio * it.s;
        if (!cuadroVisible.intersectsSphere(bola)) continue;
        ficticio.position.set(it.x, it.y, z);
        ficticio.rotation.set(it.rx, it.ry, it.rz);
        ficticio.scale.setScalar(it.s);
        ficticio.updateMatrix();
        m.setMatrixAt(n++, ficticio.matrix);
      }
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  }
  const piedra = (dif, nor) => new THREE.MeshStandardMaterial({ map: dif, normalMap: nor, roughness: 0.92, metalness: 0, envMapIntensity: 1.7 });
  const matPenon = piedra(tPenonDif, tPenonNor), matRoca = piedra(tRocaDif, tRocaNor);
  sembrar(rocas.penon.geo, matPenon, Array.from({ length: 9 }, () => {
    const s = entre(0.45, 1.5);
    return { x: lado(5.5, 46, 1.4), z: entre(0, VUELTA), y: -0.14 * s, s, ry: entre(0, 6.3), rx: entre(-0.12, 0.12), rz: entre(-0.12, 0.12) };
  }));
  for (const nombre of Object.keys(rocas).filter(k => k !== 'penon')) {
    sembrar(rocas[nombre].geo, matRoca, Array.from({ length: 10 }, () => {
      const s = entre(0.14, 0.62) * (azar() < 0.2 ? 1.7 : 1);
      return { x: lado(2.3 + s * 1.4, 34, 1.7), z: entre(0, VUELTA), y: 0.22 * s, s, ry: entre(0, 6.3), rx: entre(-0.2, 0.2), rz: entre(-0.2, 0.2) };
    }));
  }
  const matMadera = new THREE.MeshStandardMaterial({ map: tArbustoDif, roughness: 0.95 });
  const matFollaje = new THREE.MeshStandardMaterial({ map: tArbustoDif, alphaMap: tArbustoAlfa, alphaTest: 0.42, side: THREE.DoubleSide,
    roughness: 0.85, alphaToCoverage: nivel.msaa > 0 });
  for (const letra of ['a', 'b', 'c']) {
    const items = Array.from({ length: 24 }, () => {
      const s = entre(1.3, 2.9);
      return { x: lado(2.7 + s * 0.3, 44, 1.5), z: entre(0, VUELTA), y: -0.02, s, ry: entre(0, 6.3), rx: 0, rz: 0 };
    });
    sembrar(arbustos[`${letra}_madera`].geo, matMadera, items);
    sembrar(arbustos[`${letra}_follaje`].geo, matFollaje, items);
  }

  // ---------------- motas de polvo: flotan y se encienden a contraluz ----------------
  const motas = (() => {
    const n = NIVELES.alta.motas, datos = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) datos.set([entre(-9, 9), entre(0.15, 3.6), entre(0, 26), azar()], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aMota', new THREE.BufferAttribute(datos, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uRecorrido: comun.uRecorrido, uTiempo: comun.uTiempo, uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uEscala: { value: 1 } },
      vertexShader: `
        uniform float uRecorrido, uTiempo, uEscala;
        uniform vec3 uSolDir;
        attribute vec4 aMota;
        varying float vBrillo;
        void main() {
          vec3 p = vec3(aMota.x, aMota.y, mod(aMota.z - uRecorrido * 0.85 + uTiempo * 0.4, 26.0) - 18.0);
          p.x += sin(uTiempo * 0.5 + aMota.w * 40.0) * 0.35;
          p.y += sin(uTiempo * 0.7 + aMota.w * 90.0) * 0.18;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uEscala * (0.5 + aMota.w * 0.9) / max(-mv.z, 0.6);
          float haciaSol = max(dot(normalize(p - cameraPosition), uSolDir), 0.0);   // brillan mirando hacia el sol
          float borde = smoothstep(-18.0, -14.0, p.z) * smoothstep(8.0, 4.0, p.z);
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
    puntos.frustumCulled = false;
    escena.add(puntos);
    m.userData.geo = g;
    return m;
  })();

  // ---------------- polvo que levantan las pisadas sobre la tierra ----------------
  const N_POLVO = 120;
  const polvo = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_POLVO * 3), 3));
    g.setAttribute('aVida', new THREE.BufferAttribute(new Float32Array(N_POLVO * 2).fill(9), 2));     // edad (0..1) y tamaño
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uEscala: { value: 1 }, uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uCieloLuz: { value: cieloLuz } },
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
        uniform vec3 uSolLuz, uCieloLuz;
        varying float vEdad, vSol;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.1, d) * (1.0 - vEdad) * (1.0 - vEdad) * 0.20;
          vec3 col = vec3(0.50, 0.38, 0.27) * RECIPROCAL(3.14159) * (uCieloLuz + uSolLuz * (0.10 + 0.9 * vSol));
          gl_FragColor = vec4(col, a);
        }`.replace('RECIPROCAL(3.14159)', '0.3183'),
    });
    const puntos = new THREE.Points(g, m);
    puntos.frustumCulled = false; puntos.renderOrder = 5;
    escena.add(puntos);
    const vel = new Float32Array(N_POLVO * 3);
    let siguiente = 0;
    return {
      material: m,
      soltar(x, fuerza) {
        const pos = g.attributes.position.array, vida = g.attributes.aVida.array;
        for (let i = 0; i < 7; i++) {
          const j = siguiente; siguiente = (siguiente + 1) % N_POLVO;
          pos.set([x + (Math.random() - 0.5) * 0.16, 0.03, 0.30 + (Math.random() - 0.5) * 0.2], j * 3);
          vel.set([(Math.random() - 0.5) * 0.5, 0.25 + Math.random() * 0.5, -0.4 - Math.random() * 0.5], j * 3);
          vida[j * 2] = 0; vida[j * 2 + 1] = (0.5 + Math.random() * 0.6) * fuerza;
        }
      },
      avanzar(dt, velocidad) {
        const pos = g.attributes.position.array, vida = g.attributes.aVida.array;
        for (let j = 0; j < N_POLVO; j++) {
          if (vida[j * 2] > 1) continue;
          vida[j * 2] += dt / 1.3;
          pos[j * 3] += vel[j * 3] * dt;
          pos[j * 3 + 1] += vel[j * 3 + 1] * dt;
          pos[j * 3 + 2] += (vel[j * 3 + 2] - velocidad) * dt;             // el polvo se queda atrás
          vel[j * 3 + 1] *= 1 - 1.6 * dt;
        }
        g.attributes.position.needsUpdate = true; g.attributes.aVida.needsUpdate = true;
      },
    };
  })();

  // ---------------- personaje ----------------
  const H = {};
  const bloque = (nombre, T) => new T(binHeroe, heroeMeta.bloques[nombre][0], heroeMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  const geoHeroe = new THREE.BufferGeometry();
  geoHeroe.setAttribute('position', new THREE.BufferAttribute(bloque('posicion', Float32Array), 3));
  geoHeroe.setAttribute('normal', new THREE.BufferAttribute(bloque('normal', Int8Array), 4, true));
  geoHeroe.setAttribute('uv', new THREE.BufferAttribute(bloque('uv', Float32Array), 2));
  geoHeroe.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(bloque('hueso', Uint8Array)), 4));
  geoHeroe.setAttribute('skinWeight', new THREE.BufferAttribute(bloque('peso', Uint8Array), 4, true));
  // La cabeza del cuerpo entero sale borrosa (la cara mide 90 píxeles en la foto): se le quita y va una aparte.
  const bloqueCabeza = (nombre, T) => new T(binCabeza, cabezaMeta.bloques[nombre][0], cabezaMeta.bloques[nombre][1] / T.BYTES_PER_ELEMENT);
  geoHeroe.setIndex(new THREE.BufferAttribute(bloqueCabeza('cuerpo_indice', Uint32Array), 1));
  const huesos = heroeMeta.huesos.map(h => { const b = new THREE.Bone(); b.name = h.nombre; H[h.nombre] = b; return b; });
  heroeMeta.huesos.forEach((h, i) => {
    const p = new THREE.Vector3(...h.pos);
    if (h.padre >= 0) { p.sub(new THREE.Vector3(...heroeMeta.huesos[h.padre].pos)); huesos[h.padre].add(huesos[i]); }
    huesos[i].position.copy(p);
  });
  const raiz = huesos[0], alturaCadera = raiz.position.y;
  const tobillo = heroeMeta.huesos.find(h => h.nombre === 'pie_i').pos[1];
  const solVista = { value: new THREE.Vector3() };
  // Mismo material para cuerpo y cabeza: mate, con un filo de luz del sol en el contorno de cintura para arriba.
  function matPersonaje(mapa, aspereza, tinte = false) {
    const m = new THREE.MeshStandardMaterial({ map: mapa, roughness: aspereza, metalness: 0, side: THREE.DoubleSide, vertexColors: tinte });
    m.onBeforeCompile = sh => {
      sh.uniforms.uSolVista = solVista;
      sh.uniforms.uSolBorde = { value: solLuz.clone().multiplyScalar(0.30) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vAltura;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAltura = position.y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSolVista, uSolBorde;\nvarying float vAltura;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float filo = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * smoothstep(0.80, 1.10, vAltura);
            float haciaSol = saturate(dot(normal, uSolVista) * 0.7 + 0.55);
            totalEmissiveRadiance += uSolBorde * filo * haciaSol * (0.35 + diffuseColor.rgb);
          }`);
    };
    return m;
  }
  const matHeroe = matPersonaje(tHeroe, 0.78);
  const heroe = new THREE.SkinnedMesh(geoHeroe, matHeroe);
  heroe.castShadow = true; heroe.receiveShadow = true; heroe.frustumCulled = false;
  heroe.renderOrder = -30;                 // lo más cercano se pinta primero y tapa lo de atrás
  heroe.add(raiz);
  escena.add(heroe);
  heroe.updateMatrixWorld(true);
  heroe.bind(new THREE.Skeleton(huesos));
  // Cabeza de alta definición: rígida al hueso de la cabeza, con el cuello metido en la bufanda.
  const geoCabeza = new THREE.BufferGeometry();
  geoCabeza.setAttribute('position', new THREE.BufferAttribute(bloqueCabeza('posicion', Float32Array), 3));
  geoCabeza.setAttribute('normal', new THREE.BufferAttribute(bloqueCabeza('normal', Int8Array), 4, true));
  geoCabeza.setAttribute('uv', new THREE.BufferAttribute(bloqueCabeza('uv', Float32Array), 2));
  geoCabeza.setAttribute('color', new THREE.BufferAttribute(bloqueCabeza('color', Uint8Array), 4, true));   // oscurece el cuello hacia adentro
  geoCabeza.setIndex(new THREE.BufferAttribute(bloqueCabeza('indice', Uint32Array), 1));
  tCabeza.anisotropy = Math.min(8, render.capabilities.getMaxAnisotropy());
  const cabeza = new THREE.Mesh(geoCabeza, matPersonaje(tCabeza, 0.70, true));
  cabeza.castShadow = true; cabeza.receiveShadow = true; cabeza.frustumCulled = false;
  cabeza.renderOrder = -30;
  cabeza.position.fromArray(heroeMeta.huesos.find(h => h.nombre === cabezaMeta.hueso).pos).negate();
  H[cabezaMeta.hueso].add(cabeza);

  // ---------------- animación ----------------
  const MODOS = {
    correr:  { k: 1.0,  ciclos: 1.42, velocidad: 4.4 },
    caminar: { k: 0.42, ciclos: 0.92, velocidad: 1.45 },
    quieto:  { k: 0.0,  ciclos: 0.0,  velocidad: 0.0 },
  };
  let modo = MODOS[q.get('modo')] ? q.get('modo') : (quietud ? 'quieto' : 'correr');
  let k = MODOS[modo].k, velocidad = MODOS[modo].velocidad, ciclos = MODOS[modo].ciclos;
  const congelado = q.has('fase');
  let fase = congelado ? Number(q.get('fase')) : 0;
  const punto = new THREE.Vector3();

  function posar(p, k, t) {
    const s = Math.sin(p), c = Math.cos(p);
    const trote = Math.min(1, k * 1.6);                              // caminar ya balancea brazos y piernas
    const respiro = Math.sin(t * 1.7) * (1 - k);

    raiz.position.y = alturaCadera - 0.045 * k * Math.cos(2 * p) - 0.02 * k;
    raiz.rotation.set(0.12 * k, 0.11 * trote * s, 0.03 * trote * c);
    H.columna.rotation.set(0.05 * k + 0.012 * respiro, -0.09 * trote * s, 0);
    H.pecho.rotation.set(0.06 * k + 0.02 * respiro, -0.14 * trote * s, -0.03 * trote * c);
    H.cabeza.rotation.set(-0.19 * k, 0.12 * trote * s, 0);

    // Piernas: el muslo va adelante con ángulo negativo; la rodilla se dobla mientras la pierna avanza
    // y cede un poco en el apoyo, que es lo que da peso a la pisada.
    const zancada = 0.34 + 0.42 * k;
    const apoyo_i = Math.max(0, -c), apoyo_d = Math.max(0, c), cede = 0.50 * k;
    H.muslo_i.rotation.x = trote * (-0.12 * k - zancada * s) - 0.5 * cede * apoyo_i;
    H.muslo_d.rotation.x = trote * (-0.12 * k + zancada * s) - 0.5 * cede * apoyo_d;
    H.rodilla_i.rotation.x = trote * (0.12 + (0.55 + 0.75 * k) * Math.max(0, c) ** 1.2) + cede * apoyo_i;
    H.rodilla_d.rotation.x = trote * (0.12 + (0.55 + 0.75 * k) * Math.max(0, -c) ** 1.2) + cede * apoyo_d;
    H.pie_i.rotation.x = trote * (0.10 - 0.30 * s);
    H.pie_d.rotation.x = trote * (0.10 + 0.30 * s);

    // Brazos al revés que las piernas. El de la espada se mueve menos y la muñeca compensa: la hoja queda atrás.
    const braceo = 0.30 + 0.55 * k;
    H.hombro_i.rotation.set(trote * braceo * s, 0, -0.10 * trote - 0.02 * respiro);
    H.codo_i.rotation.x = -trote * (0.35 + 0.85 * k) - 0.15 * trote * s;
    const braceo_d = 0.42 * braceo * s;
    H.hombro_d.rotation.set(trote * (0.10 - braceo_d), 0, 0.20 * trote + 0.02 * respiro);
    H.codo_d.rotation.x = -trote * (0.18 + 0.32 * k);
    H.mano_d.rotation.x = trote * (0.50 + 0.38 * k + 0.7 * braceo_d);

    // Los pies mandan: ni se hunden en el suelo ni flotan más de lo que dura el salto de la zancada.
    raiz.updateMatrixWorld(true);
    let suela = Infinity;
    for (const pie of [H.pie_i, H.pie_d]) for (const z of [-0.07, 0.17]) {
      const y = punto.set(0, -tobillo, z).applyMatrix4(pie.matrixWorld).y;
      if (y < suela) suela = y;
    }
    const salto = 0.16 * Math.max(0, 2 * k - 1);
    if (suela < 0) raiz.position.y -= suela;
    else if (suela > salto) raiz.position.y -= suela - salto;
  }

  // ---------------- cámara: tomas de cine que se suceden por corte, o cámara libre ----------------
  // Todas miran al personaje de frente o de tres cuartos, que es donde su textura tiene más detalle.
  const TOMAS = [
    { dura: 8, fov: 32, apertura: 9,  pos: t => [2.3 + 0.25 * Math.sin(t * 0.25), 1.35, 4.3 - 0.04 * t], mira: [0.5, 1.08, 0] },
    { dura: 6, fov: 40, apertura: 12, pos: t => [-1.3 + 0.04 * t, 0.36, 3.0], mira: [0, 1.12, 0] },
    { dura: 6, fov: 27, apertura: 13, pos: t => [0.95, 1.5, 2.55 - 0.03 * t], mira: [0, 1.36, 0] },
    { dura: 8, fov: 26, apertura: 6,  pos: t => [4.3 - 0.1 * t, 1.7, 10.5], mira: [0.9, 1.3, 0] },
    { dura: 6, fov: 36, apertura: 10, pos: t => [3.4, 0.66, 3.0 + 0.05 * t], mira: [0.1, 0.92, 0.2] },
  ];
  // Solo se dibuja la franja panorámica. `recorte` es la parte del alto de la ventana que ocupa: el campo
  // de visión se reduce en la misma proporción y el encuadre queda igual que si se pintara la ventana entera.
  let recorte = 1, fovBase = 33;
  function ponerFov(grados) {
    fovBase = grados;
    const real = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(grados) / 2) * recorte));
    if (Math.abs(camara.fov - real) > 1e-4) { camara.fov = real; camara.updateProjectionMatrix(); }
  }
  const control = new OrbitControls(camara, lienzo);
  control.target.set(0, 1.05, 0);
  control.enableDamping = true; control.enablePan = false;
  control.minDistance = 2.2; control.maxDistance = 12;
  control.minPolarAngle = 0.7; control.maxPolarAngle = Math.PI / 2 - 0.03;
  // De frente y de lado: por detrás la malla es lo que TripoSR imaginó, sin foto que la respalde.
  control.minAzimuthAngle = -1.9; control.maxAzimuthAngle = 1.9;
  let camaraModo = q.get('camara') === 'libre' ? 'libre' : 'cine';
  // Cámara de revisión: ?ojo=x,y,z&mira=x,y,z&fov=grados deja la cámara clavada donde se pida.
  const terna = nombre => (q.get(nombre) || '').split(',').map(Number);
  const revision = q.has('ojo') ? { ojo: terna('ojo'), mira: q.has('mira') ? terna('mira') : [0, 1.2, 0], fov: Number(q.get('fov')) || 30 } : null;
  const tomaFija = q.has('toma') ? Number(q.get('toma')) % TOMAS.length : (quietud ? 0 : -1);
  let toma = Math.max(0, tomaFija), tToma = 0, apertura = 9;
  const mira = new THREE.Vector3(), foco = new THREE.Vector3(0, 1.2, 0);
  function ponerCamara(modoNuevo) {
    camaraModo = modoNuevo;
    control.enabled = modoNuevo === 'libre';
    if (modoNuevo === 'libre') { control.target.set(0, 1.05, 0); ponerFov(vertical() ? 46 : 34); }
    document.querySelectorAll('[data-camara]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.camara === modoNuevo)));
  }
  const vertical = () => innerWidth / innerHeight < 0.9;
  // Arrastrar sobre la imagen pasa a cámara libre sin perder el gesto.
  lienzo.addEventListener('pointerdown', () => { if (camaraModo === 'cine') ponerCamara('libre'); }, { capture: true });
  document.querySelectorAll('[data-camara]').forEach(b => b.addEventListener('click', () => ponerCamara(b.dataset.camara)));
  document.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => {
    modo = b.dataset.modo;
    document.querySelectorAll('[data-modo]').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
  }));
  document.querySelectorAll('[data-modo]').forEach(o => o.setAttribute('aria-pressed', String(o.dataset.modo === modo)));
  ponerCamara(camaraModo);

  // ---------------- posproceso: profundidad de campo -> resplandor -> tono, color y grano ----------------
  // La escena va a resolución completa. De ahí sale una copia a media resolución que guarda, junto al color,
  // cuánto se aleja cada punto del foco. El desenfoque trabaja solo sobre esa copia (lo borroso no necesita
  // más, y cada muestra es una sola lectura de una textura chica) y la última pasada lo mezcla con la imagen
  // nítida según el círculo de confusión de cada píxel.
  const tam = new THREE.Vector2();
  const rtEscena = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: nivel.msaa, depthTexture: new THREE.DepthTexture(4, 4) });
  const rtMitad = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const rtFoco = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const plano = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  // `fuera` va de negativo (más cerca que el foco) a 1 (infinito); el círculo de confusión, en píxeles de la imagen completa.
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
    // Promedio de cada bloque de 2x2 píxeles. De los cuatro se guarda el punto más cercano: así el borde del
    // personaje cuenta como personaje y su color no se cuela en el desenfoque del fondo.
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
    // Desenfoque de disco en una pasada: las muestras van en espiral, repartidas parejo por el disco, y cada
    // una aporta solo si su propio círculo de confusión alcanza a este píxel. El canal alfa avisa cuando
    // algo desenfocado que está delante cubre este píxel (una hoja junto al lente tapa lo nítido de atrás).
    fragmentShader: `
      uniform sampler2D tMitad;
      uniform vec2 uTexel;
      uniform float uTope;
      varying vec2 vUv;
      ${GLSL_CIRCULO}
      const mat2 GIRO = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);      // el ángulo áureo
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
          if (m.a > centro.a) c = min(c, propio * 2.0);               // lo de atrás no invade lo que está en foco
          float w = smoothstep(radio - 0.5, radio + 0.5, c);
          suma += mix(suma / n, m.rgb, w);
          n += 1.0;
          delante += w * step(m.a, centro.a - 0.03) * step(1.0, c);
        }
        gl_FragColor = vec4(suma / n, min(delante * 0.5, 1.0));         // con dos muestras tapadas ya manda lo desenfocado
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
        #ifdef ABERRACION                                           // el lente separa un poco los colores hacia las esquinas
          col.r = texture2D(tColor, vUv + c * r2 * 0.003).r;
          col.g = texture2D(tColor, vUv).g;
          col.b = texture2D(tColor, vUv - c * r2 * 0.003).b;
        #else
          col = texture2D(tColor, vUv).rgb;
        #endif
        #ifdef FOCO                                                 // nítido donde hay foco, desenfocado donde no
          vec4 borroso = texture2D(tFoco, vUv);
          col = mix(col, borroso.rgb, uMezcla * max(smoothstep(0.7, 2.4, circulo(fuera(vUv))), borroso.a));
        #endif
        col += texture2D(tBrillo, vUv).rgb * uBrillo;               // resplandor
        col *= uExposicion * (1.0 - 0.42 * smoothstep(0.10, 0.62, r2));   // viñeta
        col = aces(col);
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col += vec3(-0.010, 0.004, 0.020) * (1.0 - l) * (1.0 - l) + vec3(0.016, 0.006, -0.016) * l;   // sombras frías, luces cálidas
        col = mix(vec3(l), col, 1.08);
        col = mix(col * 12.92, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
        col += (azar(vUv * uRes + fract(uTiempo) * 917.0) - 0.5) * 0.035 * (1.0 - 0.5 * l);         // grano
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const cuadroMitad = new FullScreenQuad(matMitad), cuadroFoco = new FullScreenQuad(matFoco), cuadroFinal = new FullScreenQuad(matFinal);
  // El resplandor parte de la imagen de media resolución, así que su primer nivel queda a un cuarto. Los
  // pesos de cada nivel compensan ese escalón para que el halo mida lo mismo que a resolución completa.
  // No se mezcla aquí con la imagen: la última pasada lee `renderTargetsHorizontal[0]` y lo suma.
  const resplandor = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.09, 0, 4.0);
  resplandor.compositeMaterial.uniforms.bloomFactors.value = [1.05, 0.6, 0.64, 0.68, 0.0];
  resplandor.blendMaterial.visible = false;
  matFinal.uniforms.tBrillo.value = resplandor.renderTargetsHorizontal[0].texture;

  let escalaRes = 1;
  function ajustar() {
    // Formato panorámico solo donde cabe: en un celular vertical la imagen ocupa toda la pantalla.
    const altoVista = innerWidth / innerHeight > 1.45 ? Math.min(innerHeight, Math.round(innerWidth / 2.39)) : innerHeight;
    recorte = altoVista / innerHeight;
    document.documentElement.style.setProperty('--franja', ((innerHeight - altoVista) / 2).toFixed(1) + 'px');
    const dpr = Math.min(devicePixelRatio, nivel.dpr, Math.sqrt(nivel.pixeles / (innerWidth * altoVista))) * escalaRes;
    render.setPixelRatio(dpr);
    render.setSize(innerWidth, altoVista, false);
    render.getDrawingBufferSize(tam);
    const mx = Math.ceil(tam.x / 2), my = Math.ceil(tam.y / 2);
    rtEscena.setSize(tam.x, tam.y); rtMitad.setSize(mx, my); rtFoco.setSize(mx, my); resplandor.setSize(mx, my);
    matMitad.uniforms.uTexel.value.set(1 / tam.x, 1 / tam.y); matFoco.uniforms.uTexel.value.set(1 / tam.x, 1 / tam.y);
    matFinal.uniforms.uRes.value.copy(tam);
    motas.uniforms.uEscala.value = tam.y / recorte * 0.012;
    polvo.material.uniforms.uEscala.value = tam.y / recorte * 0.5;
    camara.aspect = innerWidth / altoVista;
    camara.updateProjectionMatrix();
    ponerFov(fovBase);
  }
  addEventListener('resize', ajustar);

  // Cambia de nivel en marcha: hojas, sombra, suavizado de bordes, desenfoque y resolución.
  function ponerNivel(nombre) {
    nivelNombre = nombre; nivel = NIVELES[nombre];
    pasto.forEach((m, i) => {
      m.geometry.instanceCount = Math.round(HOJAS[i] * nivel.hojas[i]);
      m.material.uniforms.uAncho.value = m.userData.ancho / Math.sqrt(nivel.hojas[i]);         // menos hojas, algo más anchas
    });
    motas.userData.geo.setDrawRange(0, nivel.motas);
    if (sol.shadow.mapSize.x !== nivel.sombra) {
      sol.shadow.mapSize.set(nivel.sombra, nivel.sombra);
      if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; }
    }
    if (rtEscena.samples !== nivel.msaa) { rtEscena.samples = nivel.msaa; rtEscena.dispose(); }
    if (matFollaje.alphaToCoverage !== nivel.msaa > 0) { matFollaje.alphaToCoverage = nivel.msaa > 0; matFollaje.needsUpdate = true; }
    matFinal.defines = { ...(nivel.dof > 0 ? { FOCO: '' } : {}), ...(nivel.aberracion ? { ABERRACION: '' } : {}) };
    matMitad.defines = nivel.dof > 0 ? { FOCO: '' } : {};
    matFoco.defines = { MUESTRAS: Math.max(1, nivel.dof) };
    matFinal.needsUpdate = matMitad.needsUpdate = matFoco.needsUpdate = true;
    ajustar();
  }
  ponerNivel(nivelNombre);

  // ---------------- bucle ----------------
  let t = q.has('tiempo') ? Number(q.get('tiempo')) : 0, recorrido = q.has('tiempo') ? (t * 4.4) % VUELTA : 0;
  const ver = { foco: true, resplandor: true };                    // interruptores del modo de medición
  function fotograma(real) {
    const dt = congelado ? 0 : Math.min(real, 0.05);
    t += dt;
    const meta = MODOS[modo], suave = 1 - Math.exp(-dt * 5);
    k += (meta.k - k) * suave; velocidad += (meta.velocidad - velocidad) * suave; ciclos += (meta.ciclos - ciclos) * suave;
    const antes = fase;
    fase += dt * ciclos * Math.PI * 2;
    // Cada pie toca tierra una vez por ciclo: el izquierdo en un cuarto de vuelta, el derecho en tres cuartos.
    if (k > 0.3 && dt > 0) {
      const cuarto = f => Math.floor((f - Math.PI / 2) / Math.PI);
      if (cuarto(fase) !== cuarto(antes)) polvo.soltar(cuarto(fase) % 2 === 0 ? -0.13 : 0.13, 0.45 + 0.75 * k);
    }
    polvo.avanzar(dt, velocidad);
    recorrido = (recorrido + velocidad * dt) % VUELTA;
    posar(fase, k, t);
    comun.uRecorrido.value = recorrido;
    comun.uTiempo.value = t;

    if (revision) {
      camara.position.set(...revision.ojo);
      camara.lookAt(mira.set(...revision.mira));
      ponerFov(revision.fov);
      apertura = 0.01;
    } else if (camaraModo === 'cine') {
      tToma += dt;
      if (tomaFija < 0 && tToma > TOMAS[toma].dura) { toma = (toma + 1) % TOMAS.length; tToma = 0; }
      const T = TOMAS[toma];
      camara.position.set(...T.pos(tToma));
      // Pulso de cámara al hombro, apenas perceptible.
      const pulso = quietud ? 0 : 1;
      camara.position.x += pulso * 0.010 * Math.sin(t * 1.3) + pulso * 0.006 * Math.sin(t * 2.9 + 1.0);
      camara.position.y += pulso * 0.008 * Math.sin(t * 1.7 + 2.0) + pulso * 0.006 * k * Math.sin(fase * 2.0);
      mira.set(...T.mira);
      camara.lookAt(mira);
      ponerFov(vertical() ? T.fov + 14 : T.fov);
      apertura = T.apertura;
    } else {
      control.update();
      apertura = 9;
    }
    camara.updateMatrixWorld();
    colocarObjetos(recorrido);

    solVista.value.copy(solDir).transformDirection(camara.matrixWorldInverse);
    // 1. escena en alto rango dinámico, a resolución completa
    render.setRenderTarget(rtEscena);
    render.clear();
    render.render(escena, camara);
    // 2. copia a media resolución y, sobre ella, la profundidad de campo con el foco en el personaje
    const conFoco = nivel.dof > 0 && ver.foco, alto = tam.y / recorte;        // alto que tendría la ventana entera
    matMitad.uniforms.uFoco.value = matFinal.uniforms.uFoco.value = camara.position.distanceTo(foco);
    matFoco.uniforms.uApertura.value = matFinal.uniforms.uApertura.value = apertura * alto / 1080;
    matFoco.uniforms.uTope.value = apertura * 1.4 * alto / 1080;
    render.setRenderTarget(rtMitad);
    cuadroMitad.render(render);
    if (conFoco) { render.setRenderTarget(rtFoco); cuadroFoco.render(render); }
    // 3. resplandor de lo que brilla de verdad (sol, contraluz)
    if (ver.resplandor) resplandor.render(render, null, conFoco ? rtFoco : rtMitad, dt, false);
    // 4. mezcla de nítido y desenfocado, tono de cine, color y grano
    matFinal.uniforms.uMezcla.value = conFoco ? 1 : 0;
    matFinal.uniforms.uBrillo.value = ver.resplandor ? 1 : 0;
    matFinal.uniforms.uTiempo.value = quietud || congelado ? 0 : t;
    render.setRenderTarget(null);
    cuadroFinal.render(render);
  }

  if (q.has('medir') && location.hostname === '127.0.0.1') {      // solo en desarrollo: costo por cuadro con la GPU real
    const { medir } = await import('./medir.js');
    await medir({ render, fotograma, ponerNivel, ver, tam, capas: { pasto, suelo: [suelo], objetos: objetos.map(o => o.m), heroe: [heroe], cielo: [boveda] } });
    return;
  }

  // ---------------- nivel de calidad: se mide el equipo antes de mostrar nada ----------------
  // readPixels obliga a la tarjeta a terminar el cuadro: lo cronometrado es lo que de verdad tarda.
  const gl = render.getContext(), pixel = new Uint8Array(4);
  const terminar = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  // Se toma la mediana de hasta siete cuadros: un tirón suelto (un programa que termina de compilarse, otra
  // pestaña) no cambia el resultado. En un equipo muy lento basta el primer cuadro.
  const medidas = [];
  function cronometrar() {
    fotograma(0); fotograma(0); terminar();                        // compila programas y sube texturas de este nivel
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
  const HOLGURA = 11.5;                       // milisegundos por cuadro que dejan margen para ir a 60
  if (!calidadPedida) {
    let ms = cronometrar();
    if (ms < 8 && !tactil) {                                       // va sobrado: se prueba el nivel alto
      ponerNivel('alta');
      if (cronometrar() > HOLGURA) ponerNivel('media');
    } else if (ms > HOLGURA) {
      ponerNivel('baja');
      ms = ms > 60 ? ms * 0.4 : cronometrar();                     // si va muy lento no se gasta tiempo en medir otra vez
      if (ms > HOLGURA) cuadrosPorSegundo = 30;                    // 30 parejos se ven mejor que 40 a tirones
      if (ms > 26) { escalaRes = Math.max(0.6, Math.sqrt(26 / ms)); ajustar(); }
    }
  }
  document.documentElement.dataset.calidad = nivelNombre;
  document.documentElement.dataset.medida = medidas.join(', ');     // para diagnosticar desde la consola

  // Si con el tiempo el equipo deja de sostener el ritmo (calor, batería, otro programa usando la tarjeta),
  // se baja un escalón. Cada 150 cuadros se cronometra uno igual que al cargar; hacen falta dos lentos seguidos.
  let lentos = 0;
  function revisar(ms) {
    lentos = ms > 750 / cuadrosPorSegundo ? lentos + 1 : 0;        // más de tres cuartos del tiempo de un cuadro
    if (lentos < 2) return;
    lentos = 0;
    if (escalaRes > 0.85) escalaRes = 0.8;
    else if (nivelNombre !== 'baja') { escalaRes = 1; ponerNivel(nivelNombre === 'alta' ? 'media' : 'baja'); }
    else if (cuadrosPorSegundo > 30) cuadrosPorSegundo = 30;
    else if (escalaRes > 0.6) escalaRes = 0.6;
    else return;
    ajustar();
    document.documentElement.dataset.calidad = nivelNombre;
  }

  // Tope de cuadros: en pantallas de 120 Hz o más se pinta un refresco de cada dos (o tres). Se ve igual y
  // la tarjeta trabaja la mitad. `refresco` es la mediana de lo que tarda la pantalla entre dos llamadas.
  const pausas = new Float32Array(60), vigila = !calidadPedida && !congelado;
  let llamada = 0, ultimaLlamada = 0, ultimoCuadro = 0, refresco = 16.7, pintados = 0;
  function bucle(ahora) {
    requestAnimationFrame(bucle);
    pausas[llamada % 60] = ahora - ultimaLlamada; ultimaLlamada = ahora;
    if (++llamada % 60 === 0) refresco = Math.max(4, Float32Array.from(pausas).sort()[30]);
    const cada = Math.max(1, Math.floor(1000 / refresco / cuadrosPorSegundo + 0.25));   // refrescos por cuadro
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
      if (turno === 149) terminar();                               // deja la tarjeta sin trabajo pendiente para la medida
    }
  }
  requestAnimationFrame(bucle);
  aviso.classList.add('listo');
  document.body.dataset.listo = '1';
}

iniciar().catch(e => {
  aviso.textContent = 'No se pudo cargar la escena. Recarga la página.';
  console.error(e);
});
