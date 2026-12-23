// Combate, recolección y cinemáticas de Valle de Ámbar.
//
// La espada se llama Clave. Antes fue el arpa del valle: al perder sus siete cuerdas se cerró sobre sí misma
// y quedó como una hoja. Cada piedra liberada le devuelve una cuerda. Los enemigos son las Sordinas, piedras
// que apagan la música; Clave no las corta, las hace sonar hasta que se rompen y sueltan las notas que guardaban.
//
// mundo.js llama, en este orden y en cada cuadro: antes() (mandos y golpes), pose() (brazos, arma y boca),
// despues() (enemigos, objetos, efectos) y camara() (que manda solo durante una cinemática).
import * as THREE from 'three';
import { avanzarGesto, canalGesto } from './gestos.js';
import { crearMusicos, COLORES } from './musicos.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const AMBAR = [3.4, 1.55, 0.36];
const LARGO = 0.98;                                                  // de la empuñadura a la punta

const TIPOS = {
  comun:  { esc: 1.0,  vida: 8,  dano: 12, v: 3.5, alcance: 1.9, aviso: 0.62, notas: 3 },
  menuda: { esc: 0.66, vida: 4,  dano: 7,  v: 5.0, alcance: 1.35, aviso: 0.42, notas: 2 },
  honda:  { esc: 0.88, vida: 5,  dano: 9,  v: 2.9, alcance: 13, aviso: 0.8, notas: 3, lejos: true },
  coloso: { esc: 1.5,  vida: 24, dano: 21, v: 2.7, alcance: 2.6, aviso: 0.85, notas: 7 },
  gran:   { esc: 2.7,  vida: 80, dano: 18, v: 2.3, alcance: 4.3, aviso: 0.95, notas: 20 },
  // Villanos de la música (musicos.js los dibuja)
  corchea:   { esc: 1.15, vida: 4,  dano: 8,  v: 4.4, alcance: 2.6, aviso: 0.5,  notas: 2, forma: 'corchea' },
  metronomo: { esc: 1.0,  vida: 9,  dano: 13, v: 2.7, alcance: 2.5, aviso: 0.7,  notas: 4, forma: 'metronomo' },
  estrella:  { esc: 1.45, vida: 7,  dano: 8,  v: 3.2, alcance: 12,  aviso: 0.8,  notas: 4, forma: 'estrella', lejos: true },
  // Golems musicales: piedra de laca negra con un pentagrama de luz que vibra; los forja la música distorsionada.
  eco:     { esc: 1.0,  vida: 8,  dano: 12, v: 3.8, alcance: 1.9, aviso: 0.58, notas: 3, musical: true },
  bombo:   { esc: 1.65, vida: 26, dano: 20, v: 2.8, alcance: 2.7, aviso: 0.8,  notas: 7, musical: true },
  volador: { esc: 0.78, vida: 5,  dano: 8,  v: 4.4, alcance: 11,  aviso: 0.7,  notas: 3, musical: true, vuela: true, lejos: true },
};
const GRUPOS = {
  origen: ['menuda', 'comun', 'menuda', 'menuda'], mirador: ['comun', 'comun', 'menuda', 'menuda', 'honda'], arco: ['comun', 'honda', 'comun', 'menuda', 'menuda'],
  isla: ['menuda', 'menuda', 'menuda', 'honda', 'comun'], arboleda: ['comun', 'comun', 'honda', 'menuda', 'menuda', 'comun'], cumbre: ['coloso', 'comun', 'honda', 'menuda', 'menuda'],
  orilla: ['coloso', 'comun', 'comun', 'menuda', 'menuda', 'honda'],
};
// Bandas sueltas: las primeras rodean el punto de partida. Vuelven a formarse un rato después si el héroe se aleja.
const SUELTOS = [[-4, 52, ['menuda', 'comun', 'menuda']], [4.5, 51, ['comun', 'menuda', 'menuda']], [0, 44, ['comun', 'honda', 'menuda']], [15, 45, ['comun', 'menuda', 'comun']], [-22, 27, ['comun', 'honda', 'menuda', 'menuda']], [27, 14, ['menuda', 'menuda', 'comun', 'menuda']],
  [-5, 4, ['coloso', 'menuda', 'menuda']], [38, 66, ['comun', 'comun', 'menuda']], [-32, 64, ['menuda', 'menuda', 'comun', 'honda']], [-6, 88, ['comun', 'menuda', 'menuda']],
  [-62, 60, ['comun', 'menuda', 'comun']], [82, 40, ['menuda', 'menuda', 'comun']], [90, 190, ['honda', 'comun', 'comun']], [-120, 130, ['comun', 'comun', 'menuda']], [-200, 90, ['coloso', 'menuda', 'menuda']],
  [230, 20, ['menuda', 'menuda', 'honda']], [-90, -70, ['comun', 'menuda', 'menuda']], [62, 96, ['comun', 'honda', 'menuda']], [120, 80, ['comun', 'comun', 'menuda']]];
// La Laguna de Colores: casi todo es música y estrellas, con alguna Sordina suelta.
const GRUPOS_LAGUNA = {
  origen: ['eco', 'eco', 'bombo', 'eco'], mirador: ['estrella', 'bombo', 'eco', 'eco', 'estrella'], arco: ['bombo', 'estrella', 'eco', 'comun', 'eco'],
  isla: ['estrella', 'estrella', 'eco', 'eco', 'bombo'], arboleda: ['eco', 'bombo', 'estrella', 'eco', 'menuda', 'eco'], cumbre: ['coloso', 'estrella', 'estrella', 'bombo', 'eco'],
  orilla: ['bombo', 'bombo', 'estrella', 'eco', 'eco', 'estrella'],
};
const SUELTOS_LAGUNA = [[-5, 37, ['eco', 'eco', 'bombo']], [6, 31, ['eco', 'estrella', 'eco']], [18, 40, ['bombo', 'eco', 'eco']], [-22, 22, ['estrella', 'estrella', 'eco']],
  [30, 12, ['corchea', 'corchea', 'metronomo', 'corchea']], [-40, 50, ['estrella', 'corchea', 'menuda']], [60, 62, ['corchea', 'metronomo', 'estrella']], [-80, 8, ['corchea', 'corchea', 'estrella']],
  [100, 84, ['metronomo', 'corchea', 'corchea']], [-120, -6, ['estrella', 'metronomo', 'corchea']], [200, 40, ['corchea', 'estrella', 'comun']], [-150, 120, ['estrella', 'corchea', 'corchea']]];
const CALMA = 4.5;                                                   // segundos sin pelea antes de que broten más junto al héroe
const VUELVEN = 70, LEJOS_PARA_VOLVER = 34;
const VERSOS = [
  'Clave no nació espada. Fue un arpa, y el valle cantaba con ella.',
  'La tocaban dos. Aprendían juntos, y todo el valle con ellos.',
  'Un día, uno quiso sonar solo. Su nota se torció y nadie dijo nada.',
  'Ese silencio se volvió piedra. Así nacieron las Sordinas.',
  'Sin cuerdas, el arpa se cerró sobre sí misma. Por eso parece una hoja.',
  'Clave no corta: hace sonar lo que toca. Quien la lleva, devuelve.',
  'Las siete cuerdas han vuelto. La Gran Sordina espera en el Mirador.',
];
// Golpes de espada: [segundo, mano, dirección de la hoja, giro del torso, inclinación]. x es la izquierda del héroe.
// polo: hacia dónde apunta el codo. Las poses están medidas contra la malla (piel del brazo estirada más de
// 1,5 veces, en cm²): levantar el brazo de lado la estira el triple que levantarlo hacia delante, y por encima
// de 110° se dispara. Por eso el codo va abajo en los tajos de lado y adelante en el de arriba, y la mano no
// sube de la frente: antes llegaba a 1,96 m con el brazo a 175° (1.727 cm² estirados; ahora 237).
// Cuánta cintura y espalda pone el héroe al golpear: 0 = como antes, 1 = la cadena cinética entera (?flex= para comparar).
const FLEX = +(new URLSearchParams(location.search).get('flex') ?? 1);
const GOLPES = [
  { dura: 0.50, activo: [0.13, 0.31], sigue: 0.27, dano: 1, eje: 'y', polo: [0.2, -1, 0], cuadros: [
    [0.11, [0.44, 1.26, -0.10], [0.62, 0.70, -0.40], 0.65, 0.02], [0.21, [0.10, 1.14, 0.62], [0.10, 0.05, 1], 0, 0.14],
    [0.30, [-0.36, 0.98, 0.34], [-0.92, -0.28, 0.25], -0.65, 0.16], [0.42, [-0.36, 0.96, 0.26], [-0.90, -0.40, -0.10], -0.55, 0.10]] },
  { dura: 0.50, activo: [0.10, 0.28], sigue: 0.25, dano: 1, eje: 'y', polo: [0.2, -1, 0], cuadros: [
    [0.08, [-0.36, 0.94, 0.26], [-0.90, -0.42, -0.05], -0.72, 0.10], [0.18, [0.08, 1.16, 0.62], [0.05, 0.12, 1], 0, 0.12],
    [0.27, [0.50, 1.40, 0.18], [0.86, 0.48, 0.05], 0.62, 0.02], [0.40, [0.52, 1.36, 0.05], [0.70, 0.66, -0.25], 0.50, 0.0]] },
  { dura: 0.78, activo: [0.24, 0.42], sigue: 0.60, dano: 2, eje: 'x', polo: [0.25, -0.8, 0.55], cuadros: [
    [0.20, [0.20, 1.58, 0.28], [0.02, 0.60, -0.80], 0.20, -0.16], [0.30, [0.06, 1.40, 0.60], [0, 0.55, 0.85], 0.02, 0.18],
    [0.38, [0.02, 0.86, 0.56], [0, -0.42, 0.92], -0.05, 0.42], [0.60, [0.02, 0.84, 0.54], [0, -0.45, 0.90], -0.05, 0.36]] },
];

export function crearCombate(c) {
  const faciales = Object.fromEntries(['boca', 'fuerza', 'grito', 'sereno', 'golpe'].map(k => [k, canalGesto()]));
  const { escena, camara, mundo, J, H, heroe, raiz, cam, sonido, comun, conSombraMapa, particulas, chispas, polvo, hitos, halladas, partida, boca, esfuerzo, grito, sereno, golpeRecibido, tactil, quietud, acotar, envolver, suavizar } = c;
  const LAGUNA = mundo.lugar === 'laguna';
  const musicos = crearMusicos({ escena, comun, sonido });
  const el = id => document.getElementById(id);
  let semilla = 771203;
  const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 4294967296);
  const entre = (a, b) => a + (b - a) * azar();
  const m4 = new THREE.Matrix4(), base4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), eu = new THREE.Euler();
  const a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), ARRIBA = V(0, 1, 0);

  // ================================================================ estado del héroe
  const C = { vida: 100, reso: 40, ambar: 0, bayas: partida.bayas ?? 3, golpe: null, tg: 0, paso: -1, espera: 0, pide: 0, arpa: 0, tArpa: 0, esquiva: 0, ex: 0, ez: 0, intocable: 0, herido: 0,
    freno: 0, sacude: 0, boca: 0, bocaObj: 0, fuerza: 0, fuerzaObj: 0, tFuerza: 0, grito: 0, gritoObj: 0, tGrito: 0, despiertas: 0, caido: 0, venci: !!partida.venci, cine: null, gana: 0, tocadas: new Set(), aire: false, foco: 0, voz: 0, remate: -99, aereos: 0, picado: false, giro: 0, salto: 0, dash: false, fija: null, blanco: null, sinPelea: 9 };
  const nivelClave = () => Math.min(5, Math.floor(C.ambar / 10));

  // ================================================================ Clave: hoja, guarda en forma de lira y arpa
  const metal = conSombraMapa(new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.92, roughness: 0.27, envMapIntensity: 2.4, flatShading: true }));
  const oro = conSombraMapa(new THREE.MeshStandardMaterial({ color: 0xd59a3c, metalness: 0.95, roughness: 0.34, envMapIntensity: 2.6 }));
  const cuero = conSombraMapa(new THREE.MeshStandardMaterial({ color: 0x3a1f16, roughness: 0.8 }));
  function geoHoja() {
    const niveles = [[0.10, 0.026], [0.16, 0.036], [0.62, 0.031], [0.86, 0.024], [LARGO, 0.0008]], p = [];
    const anillo = ([y, w]) => [V(w, y, 0), V(w * 0.35, y, 0.0085 * Math.min(1, w / 0.02)), V(-w * 0.35, y, 0.0085 * Math.min(1, w / 0.02)), V(-w, y, 0), V(-w * 0.35, y, -0.0085 * Math.min(1, w / 0.02)), V(w * 0.35, y, -0.0085 * Math.min(1, w / 0.02))];
    for (let i = 0; i < niveles.length - 1; i++) {
      const a = anillo(niveles[i]), b = anillo(niveles[i + 1]);
      for (let k = 0; k < 6; k++) { const n = (k + 1) % 6; for (const v of [a[k], b[k], a[n], a[n], b[k], b[n]]) p.push(v.x, v.y, v.z); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
    return g;
  }
  const tubo = (pts, r, n = 28) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), n, r, 7);
  const malla = (g, m, padre) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.frustumCulled = false; o.renderOrder = -29; padre.add(o); return o; };
  const espada = new THREE.Group(), hojaG = geoHoja();
  malla(hojaG, metal, espada);
  for (const s of [1, -1]) malla(tubo([[0, 0.075, 0], [s * 0.055, 0.070, 0], [s * 0.105, 0.105, 0], [s * 0.088, 0.175, 0], [s * 0.062, 0.215, 0], [s * 0.082, 0.245, 0]], 0.0075), oro, espada);
  malla(new THREE.CylinderGeometry(0.0135, 0.0155, 0.19, 9).translate(0, -0.02, 0), cuero, espada);
  malla(new THREE.SphereGeometry(0.022, 12, 9).translate(0, -0.125, 0), oro, espada);
  // siete engastes en la hoja: se encienden con cada cuerda recuperada
  const luzViva = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(...AMBAR), fog: false });
  const matGema = Array.from({ length: 7 }, luzViva), gema = new THREE.OctahedronGeometry(0.0125).scale(0.75, 1.35, 0.95);
  matGema.forEach((m, i) => { const o = new THREE.Mesh(gema, m); o.position.y = 0.245 + i * 0.082; o.frustumCulled = false; espada.add(o); });
  // La malla del héroe trae la mano cerrada sobre la empuñadura: Clave ocupa el lugar de la espada original.
  const manoEspada = H.mano_d, ejeHoja = V(0.15, -0.58, 0.27).normalize();
  const baseDe = (dir, ref, sale) => { a4.crossVectors(dir, ref).normalize(); a5.crossVectors(a4, dir).normalize(); return sale.setFromRotationMatrix(m4.makeBasis(a4, dir, a5)); };
  baseDe(ejeHoja, V(1, 0, 0), espada.quaternion);
  const qLocal = espada.quaternion.clone(), qLocalInv = qLocal.clone().invert();
  espada.position.set(-0.026, -0.062, 0.034);
  manoEspada.add(espada);

  const arpa = new THREE.Group();
  malla(geoHoja().scale(1, 1, 1.3), metal, arpa).position.set(0.27, -0.12, 0);
  const CUELLO = [[0.27, 0.84, 0], [0.20, 0.885, 0], [0.10, 0.85, 0], [0.0, 0.77, 0], [-0.10, 0.71, 0], [-0.19, 0.70, 0], [-0.26, 0.68, 0], [-0.285, 0.62, 0], [-0.27, 0.56, 0]];
  const CAJA = [[0.27, -0.04, 0], [0.16, 0.05, 0], [0.03, 0.18, 0], [-0.10, 0.33, 0], [-0.20, 0.46, 0], [-0.27, 0.56, 0]];
  const alturaEn = (pts, x) => { const n = 200, k = new THREE.CatmullRomCurve3(pts.map(p => V(...p))); let y = 0, d = 9; for (let i = 0; i <= n; i++) { k.getPoint(i / n, a1); if (Math.abs(a1.x - x) < d) { d = Math.abs(a1.x - x); y = a1.y; } } return y; };
  malla(tubo(CUELLO, 0.0115, 60), oro, arpa); malla(tubo(CAJA, 0.019, 40), oro, arpa);
  malla(tubo([[0.27, 0.84, 0], [0.315, 0.885, 0], [0.355, 0.862, 0], [0.342, 0.818, 0], [0.315, 0.825, 0]], 0.0085, 30), oro, arpa);
  const matCuerda = Array.from({ length: 7 }, luzViva), cuerdasArpa = matCuerda.map((m, i) => {
    const x = 0.215 - i * 0.064, abajo = alturaEn(CAJA, x), arriba = alturaEn(CUELLO, x);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0017, arriba - abajo, 5), m);
    o.position.set(x, (arriba + abajo) / 2, 0); o.userData = { x, viva: 0 }; o.frustumCulled = false; arpa.add(o); return o;
  });
  arpa.visible = false; escena.add(arpa);
  function encender() {
    const n = halladas.size, fuerza = 0.75 + 0.18 * nivelClave();
    matGema.forEach((m, i) => m.color.setRGB(...(i < n ? AMBAR.map(v => v * fuerza) : [0.10, 0.075, 0.05])));
    matCuerda.forEach((m, i) => m.color.setRGB(...(i < n ? AMBAR : [0.9, 0.62, 0.30]).map(v => v * (i < n ? 1.1 : 0.55))));
  }

  // ================================================================ estela de la hoja
  const ESTELA = 16, geoEstela = new THREE.BufferGeometry(), puntosEstela = [];
  geoEstela.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ESTELA * 6), 3));
  geoEstela.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(ESTELA * 4), 2));
  geoEstela.setIndex(Array.from({ length: ESTELA - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const estela = new THREE.Mesh(geoEstela, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uF: { value: 1 } },
    vertexShader: 'attribute vec2 aE; varying vec2 vE; void main(){ vE = aE; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uF; varying vec2 vE; void main(){ float filo = pow(clamp(vE.y, 0.0, 1.0), 2.4) + 0.9 * smoothstep(0.93, 1.0, vE.y);
      gl_FragColor = vec4(vec3(3.6, 1.7, 0.5) * filo * vE.x * vE.x * uF, 1.0); }` }));
  estela.frustumCulled = false; estela.renderOrder = 8; escena.add(estela);
  function pintarEstela(activa) {
    if (activa) {
      espada.updateWorldMatrix(true, false);
      puntosEstela.unshift({ a: V(0, 0.20, 0).applyMatrix4(espada.matrixWorld), b: V(0, LARGO + 0.08, 0).applyMatrix4(espada.matrixWorld), v: 1 });
    }
    for (const p of puntosEstela) p.v -= activa ? 0.075 : 0.13;
    while (puntosEstela.length && (puntosEstela.length > ESTELA || puntosEstela.at(-1).v <= 0)) puntosEstela.pop();
    estela.visible = puntosEstela.length > 1;
    if (!estela.visible) return;
    const pos = geoEstela.attributes.position.array, e = geoEstela.attributes.aE.array;
    for (let i = 0; i < ESTELA; i++) {
      const p = puntosEstela[Math.min(i, puntosEstela.length - 1)], v = i < puntosEstela.length ? Math.max(0, p.v) : 0;
      p.a.toArray(pos, i * 6); p.b.toArray(pos, i * 6 + 3); e.set([v, 0, v, 1], i * 4);
    }
    geoEstela.attributes.position.needsUpdate = geoEstela.attributes.aE.needsUpdate = true;
  }

  // ================================================================ cuerdas de luz que salen del arpa
  const NC = 12, NP = 44;
  const geoLazo = new THREE.BufferGeometry(), posL = new Float32Array(NC * NP * 6), sigL = new Float32Array(NC * NP * 6), ladL = new Float32Array(NC * NP * 4), idxL = [];
  for (let k = 0; k < NC; k++) for (let i = 0; i < NP; i++) {
    const v = (k * NP + i) * 2; ladL.set([-1, 0, 1, 0], v * 2);
    if (i < NP - 1) idxL.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  geoLazo.setAttribute('position', new THREE.BufferAttribute(posL, 3)); geoLazo.setAttribute('aSig', new THREE.BufferAttribute(sigL, 3)); geoLazo.setAttribute('aL', new THREE.BufferAttribute(ladL, 2)); geoLazo.setIndex(idxL);
  const mallaLazo = new THREE.Mesh(geoLazo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aSig; attribute vec2 aL; varying vec2 vL; void main(){ vec3 t = normalize(aSig - position + vec3(1e-5)); vec3 ojo = cameraPosition - position;
      float lejos = length(ojo); vec3 lado = normalize(cross(t, ojo)); vL = aL; gl_Position = projectionMatrix * viewMatrix * vec4(position + lado * aL.x * (0.007 + 0.0017 * lejos), 1.0); }`,
    fragmentShader: 'varying vec2 vL; void main(){ float x = clamp(1.0 - abs(vL.x), 0.0, 1.0); gl_FragColor = vec4((vec3(1.5, 0.62, 0.13) * x + vec3(3.4, 2.7, 1.5) * pow(x, 6.0)) * vL.y, 1.0); }' }));
  mallaLazo.frustumCulled = false; mallaLazo.renderOrder = 8; mallaLazo.visible = false; escena.add(mallaLazo);
  const lazos = Array.from({ length: NC }, () => ({ e: null, t: 0, vida: 0, brillo: 0, fase: 0, hilo: 0 }));
  const origenLazo = V();
  function lanzarLazo(e, dura, demora = 0) {
    const l = lazos.find(x => !x.e) || lazos[0];
    Object.assign(l, { e, t: -demora, vida: dura, brillo: 1, fase: Math.random() * 9, hilo: Math.floor(Math.random() * 7) });
  }
  function pintarLazos(dt) {
    let alguno = false;
    lazos.forEach((l, k) => {
      if (!l.e) { if (l.brillo !== -1) { for (let i = 0; i < NP; i++) ladL[(k * NP + i) * 4 + 1] = ladL[(k * NP + i) * 4 + 3] = 0; l.brillo = -1; alguno = true; } return; }
      alguno = true; l.t += dt;
      const e = l.e, llega = acotar(l.t / 0.20, 0, 1), sobra = l.vida - l.t;
      if (sobra <= 0 || e.estado === 'rota') l.brillo -= dt * 3.5; else l.brillo = 1;
      if (l.brillo <= 0) { l.e = null; return; }
      const alto = 1.15 * e.esc, radio = 0.62 * e.esc, tiembla = 0.10 * Math.exp(-Math.max(0, l.t) * 1.6) + 0.012;
      const vueltas = NP - 14;                                       // primeros 14 puntos: el tendido; el resto se enrosca
      a2.set(e.x, e.y + e.alza + alto, e.z);
      for (let i = 0; i < NP; i++) {
        if (i < 14) {
          const f = i / 13 * llega;
          a1.lerpVectors(origenLazo, a2, f); const o = Math.sin(f * 21 + l.t * 46 + l.fase) * tiembla * Math.sin(Math.PI * f);
          a1.y += o + 0.25 * Math.sin(Math.PI * f) * (1 - llega); a1.x += o * 0.7;
        } else {
          const f = (i - 14) / (vueltas - 1), g = f * acotar((l.t - 0.18) / 0.35, 0, 1), an = l.fase + g * TAU * 2.6 + l.t * 0.8;
          a1.set(e.x + Math.cos(an) * radio * (1 - 0.15 * g), e.y + e.alza + alto + (0.45 - g * 0.95) * e.esc, e.z + Math.sin(an) * radio * (1 - 0.15 * g));
          if (i === 14) a1.lerp(a2, 0.5);
        }
        const v = (k * NP + i) * 6; a1.toArray(posL, v); a1.toArray(posL, v + 3);
        if (i) { a1.toArray(sigL, v - 6); a1.toArray(sigL, v - 3); }
        if (i === NP - 1) { a1.x += 0.01; a1.toArray(sigL, v); a1.toArray(sigL, v + 3); }
        const br = Math.max(0, l.brillo) * (i > NP - 6 ? (NP - 1 - i) / 5 : 1) * (l.t < 0 ? 0 : 1); ladL[(k * NP + i) * 4 + 1] = ladL[(k * NP + i) * 4 + 3] = br;
      }
    });
    mallaLazo.visible = lazos.some(l => l.e);
    if (alguno) for (const n of ['position', 'aSig', 'aL']) geoLazo.attributes[n].needsUpdate = true;
  }

  // ================================================================ ondas en el suelo
  const ondas = Array.from({ length: 6 }, () => {
    const g = new THREE.RingGeometry(0.5, 1, 72, 5).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { ...c.uniformesMundo, uC: { value: V() }, uR: { value: 0 }, uF: { value: 0 }, uCol: { value: V(...AMBAR) } },
      vertexShader: `#define MUESTRA(t, uv) textureLod(t, uv, 0.0)\n${c.GLSL_MUNDO}\nuniform vec3 uC; uniform float uR; varying float vR;
        void main(){ vR = length(position.xz); vec2 p = uC.xz + normalize(position.xz) * uR * (0.82 + 0.18 * (vR - 0.5) * 2.0);
        float h = max(textureLod(tAltura, uvAltura(p), 0.0).r, 0.0) + 0.10 + 0.5 * sin(3.1416 * (vR - 0.5) * 2.0) * min(1.0, uR * 0.2); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, h, p.y, 1.0); }`,
      fragmentShader: 'uniform float uF; uniform vec3 uCol; varying float vR; void main(){ float x = clamp((vR - 0.5) * 2.0, 0.0, 1.0); gl_FragColor = vec4(uCol * pow(x, 2.0) * (1.0 - smoothstep(0.85, 1.0, x)) * uF, 1.0); }' });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 8; o.visible = false; escena.add(o);
    return { o, u: m.uniforms, r: 0, tope: 0, v: 0, dana: 0 };
  });
  function onda(x, z, tope, v, { dana = 0, col = AMBAR } = {}) {
    const n = ondas.find(w => !w.o.visible) || ondas[0];
    Object.assign(n, { r: 0.3, tope, v, dana }); n.o.visible = true; n.u.uC.value.set(x, 0, z); n.u.uCol.value.set(...col);
  }

  // ================================================================ explosiones de luz y color
  // Una bola que se abre y se apaga, chispas, una nube de polvo y la sacudida de la cámara.
  const geoBola = new THREE.IcosahedronGeometry(1, 3);
  const bolas = Array.from({ length: 22 }, () => {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: V() }, uF: { value: 0 }, uT: { value: 0 }, tR: comun.tRuido },
      vertexShader: `uniform float uT; uniform sampler2D tR; varying vec3 vN, vV, vP;
        void main(){ float n = texture2D(tR, position.xy * 0.42 + position.z * 0.23 + uT * 0.25).r;
          vec4 w = modelMatrix * vec4(position * (0.78 + 0.6 * n), 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vP = position;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uF, uT; uniform sampler2D tR; varying vec3 vN, vV, vP;
        void main(){ float f = abs(dot(normalize(vN), vV));
          float n = texture2D(tR, vP.xy * 0.55 + vP.z * 0.31 + uT * 0.8).r, n2 = texture2D(tR, vP.yz * 1.4 - uT * 0.5).r;
          float q = f * 0.75 + n * 0.45 + n2 * 0.3, corte = 0.38 + uT * 0.9;
          float a = smoothstep(corte, corte + 0.22, q); if (a < 0.01) discard;
          float calor = clamp((q - corte) * 1.7 + (1.0 - uT) * 0.55, 0.0, 1.0);
          vec3 c = mix(uCol * 0.8, vec3(3.4, 1.35, 0.3), smoothstep(0.15, 0.5, calor));
          c = mix(c, vec3(3.8, 2.7, 1.5), smoothstep(0.62, 0.97, calor));
          gl_FragColor = vec4(c * a * uF * 0.78, 1.0); }` });
    const o = new THREE.Mesh(geoBola, m); o.visible = false; o.frustumCulled = false; o.renderOrder = 9; escena.add(o);
    return { o, m, t: 1, dura: 0.5, r: 1 };
  });
  // Lo que estalla después: ecos alrededor de la bola grande y la onda que alcanza a los vecinos.
  const pendientes = [];
  const TONOS = [[3.4, 1.4, 0.35], [3.2, 2.4, 0.6], [3.0, 0.9, 1.6], [1.2, 2.2, 3.4], [3.4, 2.0, 0.9]];
  function luego(t, fn) { pendientes.push({ t, fn }); }
  function avanzarPendientes(dt) {
    for (let i = pendientes.length - 1; i >= 0; i--) { const p = pendientes[i]; p.t -= dt; if (p.t <= 0) { pendientes.splice(i, 1); p.fn(); } }
  }
  function explotar(x, y, z, { col = [3.2, 1.5, 0.45], r = 1.5, dura = 0.55, ondaR = 0, ecos = r >= 1.1, rompe = 0 } = {}) {
    if (ecos) {                                                        // dos a cuatro estallidos menores, de otros colores
      const n = 2 + Math.floor(Math.random() * (r > 3 ? 4 : 3));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = r * (0.7 + Math.random() * 0.9), c = TONOS[Math.floor(Math.random() * TONOS.length)];
        luego(0.07 + i * 0.07 + Math.random() * 0.12, () => explotar(x + Math.cos(a) * d, y + (Math.random() - 0.2) * r * 0.8, z + Math.sin(a) * d, { col: c, r: r * (0.35 + Math.random() * 0.3), dura: 0.4, ecos: false }));
      }
    }
    if (rompe) {                                                       // la onda empuja y hiere a las que están cerca: cadena
      const alcance = 1.6 + r * 1.5;
      for (const e of enemigos) {
        if (!vivas(e)) continue; const d = Math.hypot(e.x - x, e.z - z);
        if (d < alcance) luego(0.06 + d * 0.05, () => herir(e, rompe * (1 - 0.5 * d / alcance), { empuje: 6 + r * 2, desde: { x, z } }));
      }
    }
    const b = bolas.find(k => k.t >= 1) || bolas.reduce((a, k) => (k.t > a.t ? k : a));
    Object.assign(b, { t: 0, dura, r }); b.o.position.set(x, y, z); b.m.uniforms.uCol.value.set(...col); b.o.visible = true; b.o.scale.setScalar(0.01);
    chispas.soltar(x, y, z, Math.round(30 + r * 18), { fuerza: 0.35, abre: 4 + r * 3, sube: 2.5 + r, vida: 0.9, radio: 0.3 * r });
    if (y < -0.25 && c.burbujas) c.burbujas.soltar(x, y, z, 30 + Math.round(20 * r), { fuerza: 1.1, abre: 2.2 * r, sube: 2.4, vida: 1.5, radio: 0.4 * r });   // bajo el agua: burbujas, no polvo
    else polvo.soltar(x, Math.max(mundo.altura(x, z), 0) + 0.1, z, 10 + Math.round(6 * r), { fuerza: 1.6 * r, abre: 2.6 * r, sube: 1.2, radio: 0.5 * r });
    if (ondaR) onda(x, z, ondaR, ondaR * 2.6, { col });
    C.sacude = Math.max(C.sacude, Math.min(1.1, 0.2 + 0.18 * r)); sonido.pisoton(0.7 + 0.25 * r);
  }
  function avanzarBolas(dt) {
    for (const b of bolas) if (b.t < 1) {
      b.t = Math.min(1, b.t + dt / b.dura); const k = 1 - Math.pow(1 - b.t, 3);
      b.o.scale.setScalar(b.r * (0.2 + 0.8 * k)); b.m.uniforms.uF.value = Math.pow(1 - b.t, 1.4); b.m.uniforms.uT.value = b.t; b.o.visible = b.t < 1;
    }
  }

  // ================================================================ Sordinas: piedras sueltas alrededor de un núcleo
  const PARTES = [                                                   // posición de pie y tamaño, para un cuerpo de 1,9 m
    [0, 1.16, 0, 0.50, 0.44, 0.38], [0, 0.70, 0, 0.29, 0.20, 0.25], [0, 1.68, 0.12, 0.20, 0.17, 0.20],
    [0.53, 1.32, 0, 0.18, 0.25, 0.18], [-0.53, 1.32, 0, 0.18, 0.25, 0.18], [0.64, 0.80, 0.10, 0.25, 0.32, 0.25], [-0.64, 0.80, 0.10, 0.25, 0.32, 0.25],
    [0.21, 0.30, 0, 0.17, 0.32, 0.20], [-0.21, 0.30, 0, 0.17, 0.32, 0.20],
  ];
  function piedraTallada() {
    const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, n = V(), v = V(), planos = Array.from({ length: 15 }, () => [V(entre(-1, 1), entre(-1, 1), entre(-1, 1)).normalize(), entre(0.70, 0.90)]);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [d, o] of planos) { const e = v.dot(d) - o; if (e > 0) v.addScaledVector(n.copy(d), -e); } p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g;
  }
  const enemigos = [], MAXP = 720, DURAN_RESTOS = 3.4;              // con física, las piedras quedan un rato en el suelo
  const geoPieza = piedraTallada(), estadoPieza = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4);
  estadoPieza.setUsage(THREE.DynamicDrawUsage); geoPieza.setAttribute('aEstado', estadoPieza);
  const matPieza = new THREE.MeshStandardMaterial({ color: 0x776e64, roughness: 0.93, metalness: 0, envMapIntensity: 1.5 });
  matPieza.onBeforeCompile = sh => {
    sh.uniforms.tRuidoP = comun.tRuido; sh.uniforms.uHeroeP = comun.uHeroe; sh.uniforms.uTiempoP = comun.uTiempo;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aEstado;\nvarying vec4 vEstado;\nvarying vec3 vLocal, vLugar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEstado = aEstado; vLocal = position; vLugar = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vEstado;\nvarying vec3 vLocal, vLugar;\nuniform sampler2D tRuidoP;\nuniform vec3 uHeroeP;\nuniform float uTiempoP;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        {
          // Entre la cámara y el héroe la piedra se deshace en trama: nunca lo tapa.
          vec3 eje = uHeroeP + vec3(0.0, 1.0, 0.0) - cameraPosition; float largo = length(eje); eje /= largo;
          vec3 q = vLugar - cameraPosition; float a = dot(q, eje), r = length(q - eje * a);
          float deja = max(smoothstep(0.55, 1.15, r), smoothstep(largo - 0.9, largo - 0.4, a)) * smoothstep(0.7, 1.6, length(q));
          if (deja < 0.98 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > deja * 0.88 + 0.12) discard;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= 0.45 + 0.75 * texture2D(tRuidoP, vLocal.xy * 0.21 + vLocal.z * 0.17 + vEstado.w * 0.3).r + 0.35 * (texture2D(tRuidoP, vLocal.zy * 0.7 + vLocal.x * 0.5).g - 0.5);
        if (vEstado.w > 500.0) diffuseColor.rgb = vec3(0.035, 0.03, 0.06) + diffuseColor.rgb * 0.05;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (vEstado.w > 500.0) roughnessFactor = 0.16;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec2 d = vec2(vEstado.w * 0.37, vEstado.w * 0.71);
          float n = texture2D(tRuidoP, vLocal.xy * 0.030 + vLocal.z * 0.021 + d).r * 0.6 + texture2D(tRuidoP, vLocal.zy * 0.037 - vLocal.x * 0.017 + d).g * 0.4;
          float veta = 1.0 - smoothstep(0.0, 0.004 + 0.016 * vEstado.x, abs(n - 0.5));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.84, 0.66) * 0.55 * saturate(dot(normal, normalize(vec3(-0.3, 0.45, 0.84))));
          totalEmissiveRadiance += vec3(2.6, 1.05, 0.22) * veta * vEstado.x + vec3(0.42, 0.20, 0.06) * vEstado.y * vEstado.y;
          if (vEstado.w > 500.0) {                      // golem musical: líneas de pentagrama que suben, del color de cada uno
            float k = floor(mod(vEstado.w - 1000.0, 4.0));
            vec3 tinte = k < 0.5 ? vec3(2.8, 0.5, 2.2) : k < 1.5 ? vec3(0.4, 2.2, 3.0) : k < 2.5 ? vec3(3.0, 2.0, 0.5) : vec3(1.7, 0.7, 3.2);
            float f = fract(vLugar.y * 4.2 - uTiempoP * 0.9 + 0.08 * sin(vLugar.x * 5.0 + uTiempoP * 6.0));
            float linea = 1.0 - smoothstep(0.0, 0.07, abs(f - 0.5));
            totalEmissiveRadiance = totalEmissiveRadiance * 0.25 + tinte * (linea * (0.55 + vEstado.x * 0.9) + veta * vEstado.x * 0.6) + tinte * 0.05;
          }
          if (vEstado.z > 0.0) { float borde = texture2D(tRuidoP, vLocal.xy * 0.16 + vLocal.z * 0.11 + d).r - 0.18 - vEstado.z * 0.66; if (borde < 0.0) discard; totalEmissiveRadiance += vec3(3.0, 1.3, 0.3) * (1.0 - smoothstep(0.0, 0.05, borde)); }
        }`);
  };
  conSombraMapa(matPieza);
  const piezas = new THREE.InstancedMesh(geoPieza, matPieza, MAXP);
  piezas.frustumCulled = false; piezas.castShadow = true; piezas.renderOrder = -12; piezas.count = 0; escena.add(piezas);
  // núcleos, ojos, ámbar, bayas y notas comparten una gema facetada que brilla con su propio color
  const MAXG = 380, geoGema = new THREE.OctahedronGeometry(1, 0), colGema = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 3), 3);
  colGema.setUsage(THREE.DynamicDrawUsage); geoGema.setAttribute('aCol', colGema);
  const gemas = new THREE.InstancedMesh(geoGema, new THREE.ShaderMaterial({
    vertexShader: 'attribute vec3 aCol; varying vec3 vC, vN, vP; void main(){ vC = aCol; vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vN = mat3(instanceMatrix) * normal; vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'varying vec3 vC, vN, vP; void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vP); float f = min(abs(dot(n, v)), 1.0); gl_FragColor = vec4(vC * (0.45 + 0.75 * f * f) + vC.r * 0.35 * pow(1.0 - f, 3.0), 1.0); }' }), MAXG);
  gemas.frustumCulled = false; gemas.renderOrder = -11; gemas.count = 0; escena.add(gemas);
  let np = 0, ng = 0;
  const ponerGema = (x, y, z, sx, sy, sz, giro, col, f = 1) => {
    if (ng >= MAXG) return;
    m4.compose(a1.set(x, y, z), q1.setFromEuler(eu.set(0, giro, 0)), a2.set(sx, sy, sz)).toArray(gemas.instanceMatrix.array, ng * 16);
    colGema.array.set([col[0] * f, col[1] * f, col[2] * f], ng++ * 3);
  };

  const seco = (x, z) => mundo.altura(x, z) > -0.35;
  function nueva(tipo, x, z, grupo) {
    for (let i = 0; i < 24 && !seco(x, z); i++) { const h = hitos.find(k => k.id === grupo); x += ((h ? h.x : 0) - x) * 0.12; z += ((h ? h.z : 60) - z) * 0.12; }
    const T = TIPOS[tipo];
    const e = { tipo, T, grupo, x, z, x0: x, z0: z, y: mundo.altura(x, z), vx: 0, vz: 0, esc: T.esc * (tipo === 'gran' ? 1 : T.forma === 'corchea' ? entre(0.85, 1.08) : entre(0.94, 1.08)), vida: T.vida, rumbo: entre(0, TAU), estado: 'dormida', t: 0, despierta: 0, fase: entre(0, 9),
      brazos: 0, baja: 0, destello: 0, atada: 0, alza: 0, alzaObj: 0, empuja: 0, lado: azar() < 0.5 ? 1 : -1, paciencia: entre(0.1, 1.0), pego: false, semilla: entre(0, 50), restos: null,
      monton: PARTES.map((p, i) => ({ p: V(entre(-0.55, 0.55), p[4] * 0.55 + (i < 2 ? 0 : 0.05), entre(-0.5, 0.5)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(entre(-2, 2), entre(-3, 3), entre(-2, 2))) })) };
    enemigos.push(e); return e;
  }
  for (const h of hitos) if (!halladas.has(h.id)) ((LAGUNA ? GRUPOS_LAGUNA : GRUPOS)[h.id] || []).forEach((t, i, l) => { const a = i / l.length * TAU + entre(0, 0.8), r = entre(5.5, 8.5); nueva(t, h.x + Math.cos(a) * r, h.z + Math.sin(a) * r, h.id); });
  const bandas = (LAGUNA ? SUELTOS_LAGUNA : SUELTOS).map(([x, z, tipos], k) => ({ x, z, tipos, id: 'suelto' + k, vacia: 0 }));
  const formar = b => b.tipos.forEach((t, i) => { const a = i / b.tipos.length * TAU + entre(0, 0.9), r = entre(1.8, 4.2); nueva(t, b.x + Math.cos(a) * r, b.z + Math.sin(a) * r, b.id); });
  bandas.forEach(formar);
  function repoblar(dt) {
    for (const b of bandas) {
      if (quedan(b.id)) { b.vacia = 0; continue; }
      b.vacia += dt;
      if (b.vacia > VUELVEN && Math.hypot(b.x - J.x, b.z - J.z) > LEJOS_PARA_VOLVER) { b.vacia = 0; formar(b); }
    }
  }
  let jefe = null, calma = CALMA - 1.2;
  // Emboscada: si alrededor hay menos de tres despiertas, brotan más del suelo, casi todas por delante.
  function emboscar(dt) {
    let cerca = 0;
    for (const e of enemigos) if (vivas(e) && Math.hypot(e.x - J.x, e.z - J.z) < 13) cerca++;
    const enJefe = jefe && vivas(jefe) && Math.hypot(jefe.x - J.x, jefe.z - J.z) < 40;
    if (cerca >= 3 || enJefe || C.cine || C.caido > 0 || (c.modo && c.modo.sinEmboscadas)) { calma = 0; return; }
    calma += dt;
    if (calma < (C.venci ? CALMA * 3 : CALMA)) return;
    calma = 0;
    const n = 3 + Math.min(2, Math.floor(halladas.size / 3)), frente = J.velocidad > 1 ? Math.atan2(J.vx, J.vz) : cam.yaw;
    for (let i = 0; i < n; i++) {
      const a = frente + (i / (n - 1) - 0.5) * 3.0 + entre(-0.2, 0.2), r = entre(4.5, 7) + Math.min(3, J.velocidad * 0.5), x = J.x + Math.sin(a) * r, z = J.z + Math.cos(a) * r;
      if (!seco(x, z)) continue;
      const u = azar(), e = nueva(LAGUNA ? (u < 0.5 ? 'corchea' : u < 0.75 ? 'metronomo' : 'estrella') : (u < 0.45 ? 'menuda' : u < 0.76 ? 'comun' : u < 0.88 ? 'honda' : 'corchea'), x, z, 'suelto-emboscada');
      e.estado = 'despertando'; e.t = -i * 0.12; e.brota = true;
      polvo.soltar(e.x, e.y + 0.05, e.z, 8, { fuerza: 1.2, abre: 1.6, sube: 0.9, radio: 0.4 });
    }
    sonido.despertar(1);
  }
  const quedan = id => enemigos.filter(e => e.grupo === id && e.estado !== 'rota' && e.estado !== 'fin').length;
  function llamarJefe() {
    if (jefe || C.venci) return;
    const h = hitos.find(k => k.id === 'mirador');
    jefe = nueva('gran', h.x - 1, h.z + 13, 'jefe'); jefe.rumbo = Math.PI;
    if (c.eventos) c.eventos.emitir('jefe-llamado', { jefe });
  }

  const vivas = e => e.estado !== 'rota' && e.estado !== 'fin';
  const despierta = e => vivas(e) && e.estado !== 'dormida';
  function herir(e, dano, { empuje = 3, desde = J } = {}) {
    if (!vivas(e)) return false;
    if (e.estado === 'dormida') despertar(e);
    e.vida -= dano; e.destello = 1;
    const d = Math.hypot(e.x - desde.x, e.z - desde.z) || 1, f = empuje / Math.max(0.8, e.esc * e.esc);
    e.vx += (e.x - desde.x) / d * f; e.vz += (e.z - desde.z) / d * f;
    // Si ya está descargando el golpe no se la interrumpe: hay que esquivar, atarla o darle el tercer tajo.
    const lanzada = (e.estado === 'avisa' && e.t > 0.22) || e.estado === 'golpea';
    if (e.tipo !== 'gran' && e.tipo !== 'coloso' && !e.atada && (!lanzada || dano >= 2)) { e.estado = 'aturdida'; e.t = 0; }
    chispas.soltar(e.x, e.y + e.alza + 1.1 * e.esc, e.z, 16, { fuerza: 0.20, abre: 5, sube: 2.2, vida: 0.5, radio: 0.2 });
    if (e.vida <= 0) { romper(e); return true; }
    return false;
  }
  function despertar(e) {
    for (const o of enemigos) if (o.grupo === e.grupo && o.estado === 'dormida' && Math.hypot(o.x - e.x, o.z - e.z) < 24) { o.estado = 'despertando'; o.t = -Math.random() * 0.4; }
    sonido.despertar(e.esc);
  }
  function romper(e) {
    e.estado = 'rota'; e.t = 0; e.atada = 0;
    if (c.eventos) c.eventos.emitir('roto', { e });
    if (e.T.forma) {                                                  // la música no se rompe en piedras: estalla en luz y notas
      e.restos = []; sonido.romper(0.7); sonido.estrella();
      explotar(e.x, e.y + e.alza + 0.9 * e.esc + (e.T.forma === 'estrella' ? 1.0 : 0), e.z, { col: e.T.forma === 'estrella' ? [1.4, 2.0, 3.6] : COLORES[Math.floor(e.semilla) % COLORES.length].map(v => v * 3), r: 1.5 * e.esc, rompe: 2 });
      chispas.soltar(e.x, e.y + e.alza + 0.9 * e.esc + (e.T.forma === 'estrella' ? 0.6 : 0), e.z, 46, { fuerza: 0.32, abre: 6, sube: 4, vida: 1.0, radio: 0.5 });
      for (let i = 0; i < e.T.notas; i++) soltarNota(e.x, e.y + e.alza + 1.1 * e.esc, e.z);
      if (e.grupo && !e.grupo.startsWith('suelto') && quedan(e.grupo) === 0) c.avisar('Piedra libre', 'Tócala para recuperar una cuerda', 3.5);
      return;
    }
    e.restos = PARTES.map((p, i) => { colocarParte(e, i, a1, q1); const s = e.sale[i]; return { p: s.p.clone(), q: s.q.clone(), v: V((s.p.x - e.x) * 2.4 + (Math.random() - 0.5) * 2.5 + e.vx * 0.4, 2.2 + Math.random() * 3.2, (s.p.z - e.z) * 2.4 + (Math.random() - 0.5) * 2.5 + e.vz * 0.4), g: V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9) }; });
    if (c.fisica) c.fisica.soltarRestos(e);                            // con Rapier: ruedan, chocan entre sí y se apilan
    sonido.romper(e.esc);
    explotar(e.x, e.y + e.alza + 1.0 * e.esc, e.z, { r: 1.3 * e.esc, dura: e.tipo === 'gran' ? 1.1 : 0.55, rompe: e.tipo === 'gran' ? 4 : 2, ...(e.T.musical ? { col: COLORES[Math.floor(e.semilla) % COLORES.length].map(v => v * 3) } : {}) });
    chispas.soltar(e.x, e.y + e.alza + 1.1 * e.esc, e.z, e.tipo === 'gran' ? 120 : 34, { fuerza: 0.34, abre: 6, sube: 4, vida: 0.9, radio: 0.4 });
    polvo.soltar(e.x, e.y + 0.3, e.z, 14, { fuerza: 1.5 * e.esc, abre: 2.4, sube: 0.8, radio: 0.4 });
    for (let i = 0; i < e.T.notas; i++) soltarNota(e.x, e.y + e.alza + 1.1 * e.esc, e.z);
    if (e.tipo === 'gran') { C.venci = true; el('jefe').classList.remove('visto'); if (c.eventos) c.eventos.emitir('jefe-vencido', { e }); else setTimeout(() => iniciarCine('cancion'), 1700); c.guardar(); }   // lo que sigue lo decide rival.js
    else if (e.grupo && !e.grupo.startsWith('suelto') && quedan(e.grupo) === 0) c.avisar('Piedra libre', 'Tócala para recuperar una cuerda', 3.5);
  }

  // ---------------- posición de cada piedra del cuerpo según lo que hace
  function colocarParte(e, i, p, q) {
    const P = PARTES[i], s = Math.sin(e.fase), lado = P[0] >= 0 ? 1 : -1, corre = e.paso || 0, br = e.brazos, ba = e.baja, r = Math.sin(comun.uTiempo.value * 1.8 + e.semilla) * 0.02;
    p.set(P[0], P[1] + r * (i < 7 ? 1 : 0), P[2]); eu.set(0, e.semilla * (i + 1) * 1.7 % 0.7, 0);
    if (i >= 7) { p.z += s * lado * 0.26 * corre; p.y += Math.max(0, Math.cos(e.fase) * lado) * 0.16 * corre; eu.x = -s * lado * 0.5 * corre; }
    else {
      p.y += Math.abs(Math.cos(e.fase)) * 0.05 * corre;
      p.z += 0.10 * corre * P[1]; eu.x = 0.10 * corre;
      if (i >= 3) { p.z -= s * lado * 0.20 * corre * (i >= 5 ? 1.4 : 0.6); }
      if (i >= 5) { p.x += (lado * 0.36 - p.x) * br; p.y += (2.12 - p.y) * br; p.z += (-0.05 - p.z) * br; p.x += (lado * 0.24 - p.x) * ba; p.y += (0.40 - p.y) * ba; p.z += (1.05 - p.z) * ba; }
      else if (i >= 3) { p.y += 0.24 * br - 0.22 * ba; p.z += 0.42 * ba; }
      else { p.z += -0.10 * br + 0.30 * ba * (P[1] - 0.5); p.y -= 0.12 * ba; eu.x += -0.20 * br + 0.55 * ba; }
      if (e.atada > 0) { const k = Math.min(1, e.atada * 4); if (i >= 5) { p.x += (lado * 0.44 - p.x) * k; p.y += (0.96 - p.y) * k; p.z += (0.02 - p.z) * k; } p.x += Math.sin(comun.uTiempo.value * 47 + i) * 0.014; p.z += Math.cos(comun.uTiempo.value * 41 + i * 2) * 0.014; }
    }
    q.setFromEuler(eu);
    const d = e.despierta;
    if (d < 1) { const f = suavizar(0, 1, acotar(d * 1.7 - i * 0.075, 0, 1)); p.lerpVectors(e.monton[i].p, a3.copy(p), f); p.y += Math.sin(Math.PI * f) * 0.25; q.slerp(e.monton[i].q, 1 - f); }
    p.multiplyScalar(e.esc).applyAxisAngle(ARRIBA, e.rumbo); p.x += e.x; p.y += e.y + e.alza; p.z += e.z;
    q.premultiply(q2.setFromAxisAngle(ARRIBA, e.rumbo));
    e.sale ??= PARTES.map(() => ({ p: V(), q: new THREE.Quaternion() }));
    e.sale[i].p.copy(p); e.sale[i].q.copy(q);
  }
  function pintarEnemigo(e) {
    if (e.T.forma) { musicos.pintar(e, ponerGema, J); return; }
    const dano = 1 - acotar(e.vida / e.T.vida, 0, 1), late = 0.5 + 0.5 * Math.sin(comun.uTiempo.value * 4 + e.semilla), roto = e.estado === 'rota';
    const veta = e.estado === 'dormida' ? 0.05 : 0.22 + 0.7 * dano + 0.7 * e.brazos + (e.atada > 0 ? 0.5 : 0);
    for (let i = 0; i < 9 && np < MAXP; i++) {
      if (roto) { a1.copy(e.restos[i].p); q3.copy(e.restos[i].q); } else { colocarParte(e, i, a1, q3); }
      const P = PARTES[i];
      m4.compose(a1, q3, a2.set(P[3], P[4], P[5]).multiplyScalar(e.esc * 1.12)).toArray(piezas.instanceMatrix.array, np * 16);
      estadoPieza.array.set([roto ? 0.6 : veta, e.destello, roto ? acotar((e.t - (e.restos[0]?.cuerpo ? DURAN_RESTOS - 1.0 : 0.35)) / 0.9, 0, 1) : 0, e.T.musical ? 1000 + Math.floor(e.semilla) % 4 + 4 * (i + 1) : e.semilla + i * 3.1], np++ * 4);
    }
    if (roto || e.despierta < 0.4) return;
    const f = (1.0 + 0.35 * late + 1.6 * e.brazos + e.destello) * suavizar(0.4, 1, e.despierta), s = Math.sin(e.rumbo), k = Math.cos(e.rumbo), t = e.sale[0].p, h = e.sale[2].p, z = e.esc;
    const ojo = e.T.musical ? COLORES[Math.floor(e.semilla) % COLORES.length] : AMBAR;
    ponerGema(t.x + s * 0.37 * z, t.y + 0.04 * z, t.z + k * 0.37 * z, 0.11 * z, 0.16 * z, 0.09 * z, e.rumbo, ojo, f);
    ponerGema(h.x + s * 0.19 * z, h.y + 0.02 * z, h.z + k * 0.19 * z, 0.13 * z, 0.022 * z, 0.05 * z, e.rumbo, ojo, f * 1.1);
    if (e.T.musical) {                                                 // vibraciones: chispas que giran alrededor del cuerpo
      const tt = comun.uTiempo.value * (2.2 + e.brazos * 4) + e.semilla;
      for (let j = 0; j < 5; j++) { const an = tt + j * 1.2566, rr = (0.75 + 0.12 * Math.sin(tt * 1.7 + j)) * z;
        ponerGema(t.x + Math.cos(an) * rr, t.y + (0.15 * Math.sin(tt * 2 + j * 2) - 0.1) * z, t.z + Math.sin(an) * rr, 0.05 * z, 0.05 * z, 0.05 * z, tt, ojo, 1.6); }
      if (e.T.vuela) { const pie = e.y + e.alza; for (let j = 0; j < 10; j++) { const an = j * 0.628 - tt * 0.8; ponerGema(e.x + Math.cos(an) * 0.55 * z, pie + 0.12 * z, e.z + Math.sin(an) * 0.55 * z, 0.06 * z, 0.015 * z, 0.06 * z, an, ojo, 1.4); } }
    }
  }

  // ================================================================ proyectiles de las Sordinas de honda
  const tiros = [];
  function tirar(e) {
    const d = Math.hypot(J.x - e.x, J.z - e.z), v = 10.5, t = d / v;
    const alto = e.T.vuela ? e.alza + 1.1 * e.esc : e.T.forma === 'estrella' ? e.alza + 2.2 : 1.7 * e.esc;
    tiros.push({ col: e.T.forma === 'estrella' ? [1.6, 2.2, 3.6] : e.T.musical ? COLORES[Math.floor(e.semilla) % COLORES.length].map(v => v * 1.6) : null, x: e.x + Math.sin(e.rumbo) * 0.7, y: e.y + alto, z: e.z + Math.cos(e.rumbo) * 0.7, vx: (J.x + J.vx * t * 0.5 - e.x) / t, vz: (J.z + J.vz * t * 0.5 - e.z) / t, vy: (J.y + 1.1 - e.y - alto) / t + 3 * t, t: 0, mio: false, dano: e.T.dano, de: e });
    if (e.T.forma === 'estrella') sonido.estrella(); else sonido.honda();
  }

  // ================================================================ lo que se recolecta
  const cogidos = new Set(partida.cogidos || []);
  C.ambar = partida.ambar ?? cogidos.size;
  const ambares = [];
  {
    const poner = (x, z) => { if (mundo.altura(x, z) > 0.15) ambares.push({ id: ambares.length, x, z, y: mundo.altura(x, z) }); };
    for (const h of hitos) for (let i = 0; i < 4; i++) { const a = entre(0, TAU), r = entre(7, 13); poner(h.x + Math.cos(a) * r, h.z + Math.sin(a) * r); }
    mundo.objetos.penon.forEach((p, i) => { if (i % 2 === 0) { const a = entre(0, TAU); poner(p.x + Math.cos(a) * (p.sx * 1.7 + 1), p.z + Math.sin(a) * (p.sx * 1.7 + 1)); } });
  }
  const arbustos = mundo.objetos.arbusto.flat(), bayas = [];
  for (let i = 0; i < arbustos.length; i += 13) bayas.push({ x: arbustos[i].x, y: arbustos[i].y, z: arbustos[i].z, s: arbustos[i].s || 1, vuelve: 0 });
  const notas = [];
  const soltarNota = (x, y, z) => { if (notas.length < 46) notas.push({ x, y, z, vx: (Math.random() - 0.5) * 5, vy: 3 + Math.random() * 3, vz: (Math.random() - 0.5) * 5, t: 0, g: Math.random() * 6 }); };

  // ================================================================ brazos: cada mano va a un punto y la hoja mira a donde se le pide
  const eslabon = (hueso, dir, peso) => { hueso.parent.getWorldQuaternion(q1); a5.copy(dir).applyQuaternion(q1.invert()); q2.setFromUnitVectors(a4.copy(hueso.children[0].position).normalize(), a5); hueso.quaternion.slerp(q2, peso); hueso.updateMatrixWorld(true); };
  function brazo(hombro, codo, mano, meta, polo, peso) {              // meta y polo, en el espacio del héroe
    const S = hombro.getWorldPosition(V()), M = heroe.localToWorld(meta.clone()), l1 = codo.position.length(), l2 = mano.position.length();
    const d = V().subVectors(M, S), largo = acotar(d.length(), 0.08, l1 + l2 - 0.004); d.normalize();
    const p = polo.clone().transformDirection(heroe.matrixWorld); p.addScaledVector(d, -p.dot(d)).normalize();
    const co = (l1 * l1 + largo * largo - l2 * l2) / (2 * l1 * largo), se = Math.sqrt(Math.max(0, 1 - co * co));
    const u = d.clone().multiplyScalar(co).addScaledVector(p, se), E = S.clone().addScaledVector(u, l1), K = S.clone().addScaledVector(d, largo);
    eslabon(hombro, u, peso); eslabon(codo, K.sub(E).normalize(), peso);
  }
  function orientarHoja(dir, ref, peso) {
    const D = dir.clone().transformDirection(heroe.matrixWorld), R = ref.clone().transformDirection(heroe.matrixWorld);
    if (Math.abs(D.dot(R)) > 0.98) R.set(R.y, R.z, R.x);
    baseDe(D, R, q3).multiply(qLocalInv);
    manoEspada.parent.getWorldQuaternion(q1); q3.premultiply(q1.invert()); manoEspada.quaternion.slerp(q3, peso); manoEspada.updateMatrixWorld(true);
  }
  const P0 = [0.30, 0.90, 0.10], D0 = [0.22, -0.82, 0.45], POLO = [0.7, -0.6, -0.4];   // POLO: hacia dónde apunta el codo si el golpe no dice otra cosa
  const mM = V(), mD = V(), polo = V(), REF = { y: V(0, 1, 0), x: V(1, 0, 0) };
  // De dónde parte el golpe en curso: del reposo (P0, D0) o, si viene encadenado, de donde iba el anterior.
  const parte = { m: V(...P0), d: V(...D0), giro: 0, inclina: 0 };
  function cuadro(G, t) {
    const l = G.cuadros; let i = 0; while (i < l.length && t > l[i][0]) i++;
    if (i === 0) { const f = suavizar(0, 1, t / l[0][0]); mM.copy(parte.m).lerp(a1.set(...l[0][1]), f); mD.copy(parte.d).lerp(a1.set(...l[0][2]), f).normalize(); return [parte.giro + (l[0][3] - parte.giro) * f, parte.inclina + (l[0][4] - parte.inclina) * f]; }
    if (i === l.length) { mM.set(...l.at(-1)[1]); mD.set(...l.at(-1)[2]).normalize(); return [l.at(-1)[3], l.at(-1)[4]]; }
    const A = l[i - 1], B = l[i], f = (t - A[0]) / (B[0] - A[0]);
    mM.set(...A[1]).lerp(a1.set(...B[1]), f); mD.set(...A[2]).normalize().lerp(a1.set(...B[2]).normalize(), f).normalize();
    return [A[3] + (B[3] - A[3]) * f, A[4] + (B[4] - A[4]) * f];
  }

  const local = V();
  function pose(dt) {
    // Al acabar el golpe su peso (C.gana) aún no ha llegado a cero: el brazo sigue en la última pose mientras se
    // apaga. Si se soltara en cuanto C.golpe queda vacío, la mano saltaría de golpe (22 cm medidos) a la marcha.
    const G = C.golpe || (C.gana > 0.01 ? C.ultimo : null), cine = C.cine, tG = C.golpe ? C.tg : G ? G.dura : 0;
    let meta = 0;
    if (C.golpe) meta = C.tg < G.dura - 0.14 ? 1 : acotar((G.dura - C.tg) / 0.14, 0, 1);
    C.gana += (meta - C.gana) * (1 - Math.exp(-dt * (meta > C.gana ? 38 : 16)));
    if (G && C.gana > 0.01) {
      const [giro, inclina] = cuadro(G, tG), g = C.gana;
      // Cadena cinética: la cadera arranca primero, la cintura la sigue, el pecho y el brazo llegan al final y el
      // cuello compensa para que la mirada quede fija en el blanco. Cada eslabón lee el mismo golpe un poco adelantado.
      const [gR, iR] = cuadro(G, Math.min(G.dura, tG + 0.075 + 0.03 * FLEX)), [gC, iC] = cuadro(G, Math.min(G.dura, tG + 0.04 + 0.015 * FLEX));
      cuadro(G, tG);                                                     // deja mM y mD en el instante actual para el brazo
      // Cuánto pone cada eslabón. Con FLEX = 1 el tronco gira 51° entre cadera y hombros (antes 38°), se dobla de
      // lado hacia el tajo (13°, antes 6°) y se arquea más al cargar y al descargar el golpe de arriba abajo.
      const kR = 0.22 + 0.10 * FLEX, kC = 0.30 + 0.14 * FLEX, kP = 0.50 + 0.10 * FLEX;          // giro: cadera, cintura, pecho
      const xR = 0.12 + 0.04 * FLEX, xC = 0.55 + 0.10 * FLEX, xP = 0.45 + 0.08 * FLEX;          // inclinación
      const zC = 0.10 + 0.10 * FLEX, zP = 0.07 + 0.07 * FLEX;                                   // doblez lateral
      raiz.rotation.y += gR * kR * g; raiz.rotation.x += iR * xR * g;
      // lo que la cadera gira de más no se lo llevan los pies: los muslos lo devuelven
      H.muslo_i.rotation.y -= gR * 0.10 * FLEX * g; H.muslo_d.rotation.y -= gR * 0.10 * FLEX * g;
      H.columna.rotation.y += gC * kC * g; H.columna.rotation.x += iC * xC * g; H.columna.rotation.z -= gC * zC * g;
      H.pecho.rotation.y += giro * kP * g; H.pecho.rotation.x += inclina * xP * g; H.pecho.rotation.z -= giro * zP * g;
      H.cabeza.rotation.y -= (gR * kR + gC * kC + giro * kP) * 0.85 * g; H.cabeza.rotation.x -= (iR * xR + iC * xC + inclina * xP) * 0.7 * g;
      H.cabeza.rotation.z += (gC * zC + giro * zP) * 0.6 * g;
      raiz.updateMatrixWorld(true);
      brazo(H.hombro_d, H.codo_d, H.mano_d, mM, polo.set(...(G.polo || POLO)), g);
      orientarHoja(mD, REF[G.eje], g);
      brazo(H.hombro_i, H.codo_i, H.mano_i, a3.set(-0.36 - 0.1 * giro, 1.10, -0.02 + 0.2 * giro).clone(), V(-0.7, -0.5, -0.5), 0.75 * g);
    }
    // arpa: la mano de la espada la sostiene y la otra pulsa las cuerdas
    const objetivo = C.arpa > 0 || (cine && cine.arpa) ? 1 : 0;
    C.tArpa += (objetivo - C.tArpa) * (1 - Math.exp(-dt * (objetivo ? 13 : 9)));
    const abre = C.tArpa;
    arpa.visible = abre > 0.03; espada.visible = abre < 0.55 && J.nado < 0.5;
    if (arpa.visible) {
      H.columna.rotation.x -= 0.05 * abre; H.pecho.rotation.y += 0.12 * abre; H.cabeza.rotation.x += (cine ? -0.02 : 0.05) * abre;
      if (cine && cine.canta && cine.tipo === 'acorde') { H.columna.rotation.x += 0.06 * cine.canta; H.pecho.rotation.x += 0.08 * cine.canta; H.cabeza.rotation.x += 0.09 * cine.canta; }
      raiz.updateMatrixWorld(true);
      const t = comun.uTiempo.value, p = cine ? cine.t : 1 - C.arpa, pulso = Math.sin(p * 17) * Math.exp(-((p * 17) % TAU) * 0.15);
      brazo(H.hombro_d, H.codo_d, H.mano_d, a3.set(0.34, cine ? 0.92 : 0.98, 0.30).clone(), V(0.8, -0.6, -0.1), abre);
      brazo(H.hombro_i, H.codo_i, H.mano_i, a3.set(0.0 + 0.09 * Math.sin(p * 9), 1.10 + 0.09 * Math.sin(p * 9 + 1), 0.37 + 0.05 * pulso).clone(), V(-0.8, -0.35, -0.3), abre);
      local.set(0.17, cine ? 0.70 : 0.78, 0.36); heroe.localToWorld(local);
      arpa.position.copy(local); arpa.quaternion.copy(heroe.quaternion).multiply(q1.setFromEuler(eu.set(-0.06, cine ? 0.22 * cine.lado - 0.12 : -0.72, -0.10)));
      arpa.scale.set(0.35 + 0.65 * abre, 0.6 + 0.4 * abre, 1).multiplyScalar(0.86);
      for (const [i, o] of cuerdasArpa.entries()) { const u = o.userData; u.viva *= Math.exp(-dt * 5); o.position.x = u.x + Math.sin(t * 90 + i) * 0.006 * u.viva; const g = 1 + 2.2 * u.viva; o.scale.set(g, 1, g); }
      arpa.updateMatrixWorld(true);
      origenLazo.set(0.02, 0.48, 0).applyMatrix4(arpa.matrixWorld);
    }
    if (C.esquiva > 0) { const k = Math.sin(Math.PI * acotar(1 - C.esquiva / 0.42, 0, 1)); raiz.position.y -= 0.22 * k; H.columna.rotation.x += 0.45 * k; H.rodilla_i.rotation.x += 0.7 * k; H.rodilla_d.rotation.x += 0.7 * k; H.muslo_i.rotation.x -= 0.5 * k; H.muslo_d.rotation.x -= 0.5 * k; }
    if (C.herido > 0) { const k = C.herido / 0.4; H.pecho.rotation.x -= 0.35 * k; H.cabeza.rotation.x += 0.3 * k; }
    if (C.caido > 0) { const k = suavizar(0, 0.6, C.caido); raiz.position.y -= 0.46 * k; H.columna.rotation.x += 0.5 * k; H.cabeza.rotation.x += 0.5 * k; H.muslo_i.rotation.x -= 1.5 * k; H.rodilla_i.rotation.x += 1.6 * k; H.rodilla_d.rotation.x += 1.55 * k; H.pie_d.rotation.x += 0.7 * k; }
    // El golpe tiene prioridad: una boca apenas abierta, sin convertir el dolor en grito.
    if (!cine) {
      C.tFuerza = Math.max(0, C.tFuerza - dt); C.tGrito = Math.max(0, C.tGrito - dt);
      const anticipando = G && C.tg < 0.10 && C.tGrito > 0;
      C.gritoObj = C.tGrito > 0 && !anticipando ? 1 : 0;
      C.fuerzaObj = anticipando ? 0.25 : C.gritoObj ? 0 : C.tFuerza > 0 ? 1 : 0;
      C.bocaObj = 0.95 * C.gritoObj;
    }
    const gesto = C.gestoFacial; // Control explícito para cine y pruebas; null devuelve el mando al juego.
    let sObj = cine && !cine.canta && !C.gritoObj && !C.fuerzaObj ? 1 : 0;
    let gObj = C.herido > 0 ? 1 : 0;
    if (gesto) {
      sObj = gesto === 'sereno' ? 1 : 0; gObj = gesto === 'golpe' ? 1 : 0;
      C.fuerzaObj = gesto === 'esfuerzo' ? 1 : 0; C.gritoObj = gesto === 'grito' ? 1 : 0;
      C.bocaObj = gesto === 'grito' ? 0.95 : gesto === 'canto' ? 0.25 + 0.07 * Math.sin(comun.uTiempo.value * 4) : 0;
    }
    if (gObj) { sObj = 0; C.fuerzaObj = 0; C.gritoObj = 0; C.bocaObj = 0.20; }
    C.grito = avanzarGesto(faciales.grito, C.gritoObj, dt); grito.value = C.grito;
    C.fuerza = avanzarGesto(faciales.fuerza, C.fuerzaObj, dt); esfuerzo.value = C.fuerza;
    sereno.value = avanzarGesto(faciales.sereno, sObj, dt);
    golpeRecibido.value = avanzarGesto(faciales.golpe, gObj, dt);
    C.boca = avanzarGesto(faciales.boca, C.bocaObj, dt); boca.value = C.boca;
  }

  // ================================================================ mandos y golpes
  const quieto = { x: 0, y: 0, correr: false, caminar: false, saltar: false, camX: 0, camY: 0, zoom: 0 };
  function blanco(alcance, cono = 1.5) {
    let mejor = null, nota = Infinity;
    for (const e of enemigos) {
      if (!vivas(e) || (e.estado === 'dormida' && alcance > 8)) continue;
      const d = Math.hypot(e.x - J.x, e.z - J.z) - 0.4 * e.esc; if (d > alcance) continue;
      const an = Math.abs(envolver(Math.atan2(e.x - J.x, e.z - J.z) - (C.quiere ?? J.rumbo))); if (an > cono) continue;
      const n = d + an * 1.6; if (n < nota) { nota = n; mejor = e; }
    }
    return mejor;
  }
  const otraCercana = menos => enemigos.filter(e => e !== menos && despierta(e) && Math.hypot(e.x - J.x, e.z - J.z) < 18).sort((a, b) => Math.hypot(a.x - J.x, a.z - J.z) - Math.hypot(b.x - J.x, b.z - J.z))[0] || null;
  function empezarGolpe(paso) {
    // El golpe nuevo sigue desde donde iban la mano, la hoja y el torso del anterior (encadenado, o si aún se
    // estaba apagando). Antes partía siempre del reposo: la mano saltaba 55 cm en un cuadro (medido) y, camino
    // del tajo de arriba, pasaba por el hombro con el codo cerrado del todo.
    const antes = C.golpe || (C.gana > 0.01 ? C.ultimo : null);
    if (antes) { const [giro, inclina] = cuadro(antes, C.golpe ? C.tg : antes.dura); parte.m.copy(mM); parte.d.copy(mD); parte.giro = giro; parte.inclina = inclina; }
    else { parte.m.set(...P0); parte.d.set(...D0); parte.giro = 0; parte.inclina = 0; }
    C.paso = paso; C.golpe = C.ultimo = GOLPES[paso]; C.tg = 0; C.tocadas.clear(); C.pide = 0; C.sinPelea = 0;
    if (C.quiere !== null && C.quiere !== undefined) J.rumbo += envolver(C.quiere - J.rumbo) * 0.8;
    C.obj = C.fija && Math.hypot(C.fija.x - J.x, C.fija.z - J.z) < 7 && C.quiere === null ? C.fija : blanco(5.2); C.aire = !J.enSuelo;
    if (C.obj) J.rumbo = Math.atan2(C.obj.x - J.x, C.obj.z - J.z);
    else if (c.modo && c.modo.blanco) {                               // un rival que no está entre las Sordinas (Karonte): el tajo lo encara
      const b = c.modo.blanco(), bx = b ? b.x - J.x : 0, bz = b ? b.z - J.z : 0;
      if (b && Math.hypot(bx, bz) < 6 && Math.abs(envolver(Math.atan2(bx, bz) - (C.quiere ?? J.rumbo))) < 1.5) J.rumbo = Math.atan2(bx, bz);
    }
    sonido.tajo(paso); if (paso === 2) { C.tGrito = 0.55; sonido.grito(); }
    C.picado = false;
    if (C.aire) {                                                     // en el aire: tajo, giro completo y picado
      C.aereos++;
      if (paso === 2) { C.picado = true; J.vy = Math.max(J.vy, 2.2); } else J.vy = Math.max(J.vy, 2.6);
    }
  }
  function tocarArpa() {
    if (C.arpa > 0 || C.golpe && C.tg < C.golpe.sigue) return;
    if (C.reso < 15) { c.avisar('', 'Sin resonancia: golpea con Clave o recoge notas', 2); return; }
    const cuantos = 2 + Math.floor(halladas.size / 2), lista = cercanas(16, 1.35).slice(0, cuantos);
    C.reso -= 15; C.arpa = 1; C.golpe = null; C.sinPelea = 0; C.lista = lista; C.lanzo = false; C.tFuerza = 0.6;
    if (lista[0]) J.rumbo = Math.atan2(lista[0].x - J.x, lista[0].z - J.z);
    sonido.arpegio(halladas.size);
  }
  const cercanas = (r, cono = 9) => enemigos.filter(e => vivas(e) && Math.hypot(e.x - J.x, e.z - J.z) < r && Math.abs(envolver(Math.atan2(e.x - J.x, e.z - J.z) - J.rumbo)) < cono).sort((a, b) => Math.hypot(a.x - J.x, a.z - J.z) - Math.hypot(b.x - J.x, b.z - J.z));
  function acorde() {
    if (C.cine || C.caido) return;
    if (c.modo && c.modo.acorde && c.modo.acorde()) return;        // la historia se queda con el Acorde (el final con Karonte)
    if (C.reso < 100) { c.avisar('', 'El Acorde necesita la resonancia completa', 2); return; }
    const lista = cercanas(20).slice(0, 8);
    if (!lista.length) { c.avisar('', 'No hay Sordinas cerca', 1.8); return; }
    C.reso = 0; iniciarCine('acorde', lista);
  }
  function comer() { if (C.bayas > 0 && C.vida < 100 && !C.caido) { C.bayas--; C.vida = Math.min(100, C.vida + 35); sonido.recoger(2); c.guardar(); } }

  function antes(dt, ent, jugando) {
    if (!jugando) return ent;
    C.intocable = Math.max(0, C.intocable - dt); C.herido = Math.max(0, C.herido - dt);
    if (C.cine) { if (ent.final && C.cine.t > 0.6 && C.cine.tipo !== 'remate') C.cine.salta = true; if (C.golpe) { C.tg += dt; if (C.tg >= C.golpe.dura) C.golpe = null; } J.vx *= 0.8; J.vz *= 0.8; return { ...quieto }; }
    if (C.caido > 0) { J.vx = J.vz = 0; return { ...quieto, camX: ent.camX, camY: ent.camY }; }
    if (J.nado > 0.5) { C.golpe = null; C.arpa = 0; C.esquiva = 0; C.picado = false; J.flota = 1; C.giro = 0; C.pide = 0; return { ...ent, saltar: false }; }
    const mag = Math.hypot(ent.x, ent.y), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    C.quiere = mag > 0.2 ? Math.atan2(fx * ent.y - fz * ent.x, fz * ent.y + fx * ent.x) : null;
    if (ent.comer) comer();
    if (ent.fijar) C.fija = C.fija ? null : blanco(22, 1.2) || otraCercana(null);
    if (ent.final) { acorde(); if (C.cine) return { ...quieto }; }
    if (ent.esquivar && C.esquiva <= 0 && (J.enSuelo || !C.dash) && !J.agotado && (!C.golpe || C.tg > C.golpe.sigue * 0.8)) {
      const r = C.quiere ?? J.rumbo + Math.PI; C.esquiva = 0.42; C.intocable = Math.max(C.intocable, 0.40); C.ex = Math.sin(r); C.ez = Math.cos(r); C.golpe = null; C.picado = false; C.arpa = 0; J.aguante = Math.max(0, J.aguante - 0.16);
      if (!J.enSuelo) { C.dash = true; J.vy = Math.max(J.vy, 1.5); } J.sinCorrer = 0;
      sonido.tajo(1); polvo.soltar(J.x, J.y + 0.05, J.z, 8, { fuerza: 0.9, abre: 1.2, sube: 0.4 });
    }
    if (ent.arpa) tocarArpa();
    if (J.enSuelo) { C.aereos = 0; C.dash = false; }
    C.salto = ent.saltar ? 0.15 : Math.max(0, C.salto - dt);
    if (ent.atacar) C.pide = 0.28; else C.pide = Math.max(0, C.pide - dt);
    if (C.pide > 0 && C.arpa <= 0.35 && C.esquiva <= 0.08 && C.herido <= 0.15) {
      if (!C.golpe) empezarGolpe(!J.enSuelo ? Math.min(2, C.aereos) : C.espera > 0 ? (C.paso + 1) % 3 : 0);
      else if (C.tg > C.golpe.sigue && !C.picado) empezarGolpe(!J.enSuelo ? Math.min(2, C.aereos) : (C.paso + 1) % 3);
    }
    C.espera = Math.max(0, C.espera - dt);
    // Saltar vale también a mitad de un tajo: el golpe sigue en el aire. Pulsado un instante antes de caer, se recuerda.
    const salta = C.salto > 0 && J.enSuelo && !C.picado;
    if (salta) { C.salto = 0; if (C.golpe) { C.aire = true; C.aereos = Math.max(C.aereos, 1); } }
    let sale = { ...ent, saltar: salta };
    J.flota = 1; C.giro = 0;
    if (C.golpe) {
      const G = C.golpe, previo = C.tg; C.tg += dt;
      if (C.picado) {
        if (C.tg < 0.22) J.flota = 0.25;
        else if (!J.enSuelo) { J.vy = Math.min(J.vy, -15); C.tg = Math.min(C.tg, 0.36); }
        else { C.picado = false; caerConTodo(); }
      } else if (!J.enSuelo) J.flota = J.vy < 0 ? 0.30 : 0.75;
      if (C.aire && C.paso === 1) C.giro = -TAU * suavizar(0.02, 0.36, C.tg);
      // el golpe avanza: justo hasta tener al enemigo al alcance de la hoja
      if (C.tg < G.activo[1]) {
        let v = J.enSuelo ? (C.paso === 2 ? 3.4 : 2.6) : Math.max(2.6, Math.hypot(J.vx, J.vz));
        if (C.obj && vivas(C.obj)) { const d = Math.hypot(C.obj.x - J.x, C.obj.z - J.z), falta = d - 0.55 - 0.62 * C.obj.esc; v = acotar(falta / Math.max(0.05, G.activo[1] - C.tg), 0, 13); J.rumbo += envolver(Math.atan2(C.obj.x - J.x, C.obj.z - J.z) - J.rumbo) * (1 - Math.exp(-dt * 20)); }
        J.vx = Math.sin(J.rumbo) * v; J.vz = Math.cos(J.rumbo) * v;
      }
      if (C.tg >= G.activo[0] && previo < G.activo[1]) tocar(G);
      if (C.paso === 2 && previo < 0.38 && C.tg >= 0.38 && J.enSuelo) { polvo.soltar(J.x + Math.sin(J.rumbo) * 1.2, J.y + 0.05, J.z + Math.cos(J.rumbo) * 1.2, 12, { fuerza: 1.2, abre: 2, sube: 0.5 }); C.sacude = Math.max(C.sacude, 0.35); }
      if (C.tg >= G.dura) { C.golpe = null; C.espera = 0.35; }
      sale = { ...sale, x: J.enSuelo ? 0 : ent.x, y: J.enSuelo ? 0 : ent.y };
    } else if (C.arpa > 0) {
      C.arpa = Math.max(0, C.arpa - dt / 0.95);
      if (!C.lanzo && C.arpa < 0.66) { C.lanzo = true; cuerdasArpa.forEach(o => { o.userData.viva = 1; }); C.sacude = Math.max(C.sacude, 0.15);
        C.lista.forEach((e, i) => { lanzarLazo(e, 3.0, i * 0.05); if (e.estado === 'dormida') despertar(e); e.despierta = Math.max(e.despierta, 0.9); if (!herir(e, 1, { empuje: 0 })) { e.atada = e.tipo === 'gran' ? 1.3 : 2.8; e.estado = 'atada'; e.t = 0; } }); }
      sale = { ...ent, x: ent.x * 0.25, y: ent.y * 0.25, correr: false, saltar: salta };
      if (C.lista[0] && vivas(C.lista[0])) J.rumbo += envolver(Math.atan2(C.lista[0].x - J.x, C.lista[0].z - J.z) - J.rumbo) * 0.2;
    }
    if (C.esquiva > 0) { C.esquiva = Math.max(0, C.esquiva - dt); const v = 9.5 * Math.min(1, C.esquiva * 5 + 0.3); J.vx = C.ex * v; J.vz = C.ez * v; sale = { ...ent, x: 0, y: 0, saltar: false }; }
    return sale;
  }
  function caerConTodo() {                                             // el picado termina en una onda que levanta a los de alrededor
    C.sacude = 0.95; C.freno = 0.06; onda(J.x, J.z, 5.5, 15); explotar(J.x + Math.sin(J.rumbo) * 0.8, J.y + 0.3, J.z + Math.cos(J.rumbo) * 0.8, { r: 2.0, dura: 0.45, rompe: 2 }); C.tGrito = Math.max(C.tGrito, 0.5); sonido.pisoton(1.7); sonido.impacto(2, halladas.size);
    polvo.soltar(J.x, J.y + 0.05, J.z, 22, { fuerza: 1.8, abre: 3.4, sube: 0.7, radio: 0.4 });
    for (const e of enemigos) if (vivas(e) && Math.hypot(e.x - J.x, e.z - J.z) - 0.4 * e.esc < 3.3) { if (!herir(e, 2 * (1 + 0.2 * nivelClave()), { empuje: 7 }) && e.tipo !== 'gran') e.alza = 0.7 / e.esc; C.reso = Math.min(100, C.reso + 3); }
  }
  function tocar(G) {
    const r = 2.05 + (C.paso === 2 ? 0.25 : 0), fuerza = G.dano * (1 + 0.2 * nivelClave()) * (C.aire ? 1.25 : 1);
    for (const e of enemigos) {
      if (!vivas(e) || C.tocadas.has(e)) continue;
      const dx = e.x - J.x, dz = e.z - J.z, d = Math.hypot(dx, dz) - 0.55 * e.esc;
      if (d > r || Math.abs(envolver(Math.atan2(dx, dz) - J.rumbo)) > (C.aire && C.paso === 1 ? 4 : C.paso === 2 ? 0.95 : 1.25) || Math.abs(e.y - J.y) > 2.6) continue;
      C.tocadas.add(e);
      const ultima = e.vida - fuerza * (e.atada > 0 ? 1.5 : 1) <= 0 && e.tipo !== 'gran' && !enemigos.some(o => o !== e && despierta(o) && Math.hypot(o.x - J.x, o.z - J.z) < 22);
      herir(e, fuerza * (e.atada > 0 ? 1.5 : 1), { empuje: C.paso === 2 ? 6 : 3 });
      C.reso = Math.min(100, C.reso + 3); C.freno = Math.max(C.freno, C.paso === 2 ? 0.095 : 0.055); C.sacude = Math.max(C.sacude, C.paso === 2 ? 0.55 : 0.28);
      sonido.impacto(C.paso, halladas.size);
      if (ultima && C.enPelea > 1.2 && comun.uTiempo.value - C.remate > 22) { C.remate = comun.uTiempo.value; iniciarCine('remate', [e]); }
    }
    for (const b of tiros) if (!b.mio && Math.hypot(b.x - J.x, b.z - J.z) < 2.3) { b.mio = true; const o = b.de, d = Math.hypot(o.x - b.x, o.z - b.z) || 1; b.vx = (o.x - b.x) / d * 20; b.vz = (o.z - b.z) / d * 20; b.vy = (o.y + 1.1 - b.y) / d * 20 + 3 * d / 20; b.t = 0; sonido.impacto(0, 7); C.freno = 0.05; }
  }
  function recibir(dano, x, z) {
    if (C.intocable > 0 || C.cine || C.caido > 0) return;
    C.vida -= dano; C.herido = 0.4; C.tGrito = 0; C.tFuerza = 0; C.intocable = 0.75; C.golpe = null; C.picado = false; C.giro = 0; C.arpa = 0; C.sacude = 0.7; C.freno = 0.05; C.sinPelea = 0;
    const d = Math.hypot(J.x - x, J.z - z) || 1; J.vx = (J.x - x) / d * 7; J.vz = (J.z - z) / d * 7;
    sonido.herido(); el('golpeado').classList.remove('ve'); void el('golpeado').offsetWidth; el('golpeado').classList.add('ve');
    if (C.vida <= 0) { C.vida = 0; C.caido = 0.001; sonido.caer(); document.body.classList.add('caido'); if (c.eventos) c.eventos.emitir('caida', {}); }
  }
  function levantarse() {
    const h = hitos.filter(k => halladas.has(k.id)).sort((a, b) => Math.hypot(a.x - J.x, a.z - J.z) - Math.hypot(b.x - J.x, b.z - J.z))[0];
    const donde = c.modo && c.modo.reaparecer ? c.modo.reaparecer() : null;      // la historia puede decidir dónde (en el vacío, por ejemplo)
    const x = donde ? donde.x : h ? h.x + 2.2 : 0, z = donde ? donde.z : h ? h.z + 4 : 58;
    J.x = x; J.z = z; J.y = mundo.altura(x, z); J.vx = J.vz = 0; cam.pivote.set(x, J.y + 1.5, z);
    if (!(donde && donde.conservar)) for (let i = enemigos.length - 1; i >= 0; i--) if (enemigos[i].brota) enemigos.splice(i, 1);
    C.caido = 0; C.vida = 100; C.reso = Math.max(C.reso, 40); C.intocable = 2; document.body.classList.remove('caido');
    if (!(donde && donde.conservar)) for (const e of enemigos) if (despierta(e)) { e.x = e.x0; e.z = e.z0; e.y = mundo.altura(e.x, e.z); e.vida = e.tipo === 'gran' ? Math.min(e.T.vida, e.vida + 15) : e.T.vida; e.estado = 'dormida'; e.despierta = 0; e.atada = 0; e.brazos = e.baja = 0; }
    if (c.eventos) c.eventos.emitir('levantarse', { donde });
  }

  // ================================================================ cinemáticas
  function iniciarCine(tipo, lista = []) {
    const cx = lista.length ? lista.reduce((s, e) => s + e.x, 0) / lista.length : J.x + Math.sin(J.rumbo) * 6, cz = lista.length ? lista.reduce((s, e) => s + e.z, 0) / lista.length : J.z + Math.cos(J.rumbo) * 6;
    J.rumbo = tipo === 'cancion' ? Math.atan2(c.solDir.x, c.solDir.z) + 0.35 : Math.atan2(cx - J.x, cz - J.z);
    // Entre los dos perfiles se elige el que da al sol: la cara se ve mejor.
    const lado = Math.sin(Math.atan2(c.solDir.x, c.solDir.z) - J.rumbo) >= 0 ? 1 : -1;
    C.cine = { tipo, t: 0, lista, cx, cz, lado, arpa: tipo !== 'remate', canta: 0, hechos: new Set(), dura: { acorde: 4.7, remate: 1.15, cancion: 9 }[tipo] };
    C.golpe = tipo === 'remate' ? C.golpe : null; C.arpa = 0; C.esquiva = 0; J.vx = J.vz = 0;
    document.body.classList.add('cine');
    if (tipo === 'remate') sonido.grito(1.2); else sonido.arpegio(7);
    for (const e of lista) if (tipo === 'acorde') { if (e.estado === 'dormida') e.estado = 'despertando'; e.despierta = Math.max(e.despierta, 0.95); e.brazos = 0; e.baja = 0; }
  }
  const una = (k, cuando, f) => { const s = C.cine; if (s.t >= cuando && !s.hechos.has(k)) { s.hechos.add(k); f(); } };
  function avanzarCine(dt) {
    const s = C.cine; if (!s) return;
    s.t += dt;
    if (s.tipo === 'acorde') {
      una('pulsa', 0.45, () => { cuerdasArpa.forEach(o => { o.userData.viva = 1; }); sonido.arpegio(7, 1.5); });
      una('lazos', 1.12, () => { s.lista.forEach((e, i) => { lanzarLazo(e, 9, i * 0.05); if (i < 4) lanzarLazo(e, 9, 0.1 + i * 0.05); e.atada = 9; e.estado = 'atada'; e.alzaObj = 1.0 + 0.25 * Math.sin(i * 2); }); sonido.lazo(); });
      una('canta', 2.18, () => { cuerdasArpa.forEach(o => { o.userData.viva = 1; }); });
      s.canta = suavizar(2.15, 2.45, s.t) * (1 - suavizar(3.42, 3.7, s.t));
      C.fuerzaObj = Math.max(s.canta, 0.85 * suavizar(0.95, 1.12, s.t) * (1 - suavizar(1.4, 1.7, s.t)));
      C.gritoObj = suavizar(3.38, 3.5, s.t) * (1 - suavizar(4.25, 4.6, s.t)); C.fuerzaObj *= 1 - C.gritoObj; C.bocaObj = 0.95 * C.gritoObj;
      una('rompe', 3.46, () => { sonido.final(); sonido.grito(1.1); C.sacude = 1.2; onda(J.x, J.z, 24, 26); explotar(J.x, J.y + 1.1, J.z, { r: 7, dura: 1.0, col: [3.4, 2.3, 1.5] }); for (const l of lazos) if (l.e) l.vida = 0;
        for (const e of s.lista) { e.atada = 0; e.alzaObj = 0; if (!herir(e, 10, { empuje: 7 })) { e.estado = 'aturdida'; e.t = -0.6; } } });
    } else if (s.tipo === 'remate') { C.gritoObj = 1 - suavizar(0.75, 1.1, s.t); C.fuerzaObj = 0; C.bocaObj = 0.95 * C.gritoObj; }
    else {
      s.canta = suavizar(1.6, 2.2, s.t) * (1 - suavizar(7.4, 8.2, s.t)); C.bocaObj = s.canta * (0.18 + 0.16 * Math.abs(Math.sin(s.t * 2.1))); C.fuerzaObj = 0; C.gritoObj = 0;
      una('voz', 1.7, () => { sonido.cantar(5.6); c.avisar('El valle vuelve a cantar', 'Clave ya no necesita ser espada', 7); });
      for (const [i, k] of [0.4, 1.7, 3.1, 4.5, 5.9].entries()) una('a' + i, k, () => { sonido.arpegio(7, 1 + (i % 2) * 0.5); cuerdasArpa.forEach(o => { o.userData.viva = 1; }); chispas.soltar(J.x, J.y + 1.3, J.z, 24, { fuerza: 0.3, abre: 4, sube: 2.6, vida: 2, radio: 0.7 }); onda(J.x, J.z, 30, 9); });
    }
    if (s.t >= s.dura || s.salta) {
      if (s.salta && s.tipo === 'acorde' && !s.hechos.has('rompe')) { s.t = 3.5; una('rompe', 3.46, () => { sonido.final(); for (const l of lazos) if (l.e) l.vida = 0; for (const e of s.lista) { e.atada = 0; e.alzaObj = 0; if (!herir(e, 10, { empuje: 7 })) { e.estado = 'aturdida'; e.t = 0; } } }); }
      C.cine = null; C.bocaObj = 0; C.voz = 0; C.fuerzaObj = 0; C.gritoObj = 0; document.body.classList.remove('cine'); C.intocable = 0.8; if (s.tipo !== 'remate') { cam.yaw = J.rumbo; cam.pitch = 0.2; cam.real = 3; C.espera = 0; }   // tras el remate la cámara vuelve a donde estaba
    }
  }
  const ojo = V(), mirada = V(), cabezaW = V();
  function encuadre() {                                              // devuelve true si la cinemática lleva la cámara
    const s = C.cine; if (!s) return false;
    H.cabeza.getWorldPosition(cabezaW); cabezaW.y += 0.095;
    const f = J.rumbo, F = (r, d, h) => ojo.set(cabezaW.x + Math.sin(f + r) * d, cabezaW.y + h, cabezaW.z + Math.cos(f + r) * d);
    let fov = 40; C.abre = 6;
    if (s.tipo === 'remate') { const k = s.t / s.dura; F(s.lado * (0.62 - 0.16 * k), 1.16 - 0.16 * k, -0.05); mirada.copy(cabezaW).add(a1.set(0, -0.04, 0)); fov = 36; C.foco = ojo.distanceTo(cabezaW); }
    else if (s.tipo === 'cancion') { const k = s.t / s.dura, cerca = suavizar(1.4, 2.6, s.t) * (1 - suavizar(5.2, 6.6, s.t)); F(s.lado * (0.9 - 1.1 * k), 3.6 - 2.5 * cerca + 2.6 * suavizar(6.4, 9, s.t), 0.12 - 0.1 * cerca + 1.2 * suavizar(6.4, 9, s.t)); mirada.copy(cabezaW).add(a1.set(0, -0.28 * (1 - cerca) - 0.05, 0)); fov = 36; C.foco = ojo.distanceTo(cabezaW); }
    else if (s.t < 1.12) { const k = s.t / 1.12; F(s.lado * (0.85 - 0.35 * k), 2.15 - 0.45 * k, -0.18 + 0.05 * k); mirada.copy(cabezaW).add(a1.set(0, -0.30, 0)); fov = 38; C.foco = ojo.distanceTo(mirada); }
    else if (s.t < 2.15) {                                           // detrás de las Sordinas: las cuerdas vienen hacia la cámara
      const k = (s.t - 1.12) / 1.03, d = Math.hypot(s.cx - J.x, s.cz - J.z); a1.set(Math.sin(f), 0, Math.cos(f)); const l = s.lado * (4.6 - 0.8 * k);
      ojo.set(s.cx + a1.x * 3.6 + a1.z * l, 0, s.cz + a1.z * 3.6 - a1.x * l); ojo.y = Math.max(mundo.altura(ojo.x, ojo.z), 0) + 1.35;
      mirada.set(s.cx - a1.x * d * 0.5, mundo.altura(s.cx, s.cz) + 1.7, s.cz - a1.z * d * 0.35); fov = 50; C.foco = Math.hypot(ojo.x - s.cx, ojo.z - s.cz);
    } else if (s.t < 3.42) { const k = (s.t - 2.15) / 1.27; F(s.lado * (0.40 - 0.10 * k), 0.90 - 0.24 * k, -0.085); mirada.copy(cabezaW).add(a1.set(0, -0.025, 0)); fov = 31; C.foco = ojo.distanceTo(cabezaW) - 0.06; }
    else { const k = suavizar(3.42, 4.7, s.t); F(Math.PI + s.lado * (0.55 + 0.25 * k), 4.2 + 1.6 * k, 0.75 + 0.5 * k); mirada.set((J.x * 0.55 + s.cx * 0.45), J.y + 1.35, (J.z * 0.55 + s.cz * 0.45)); fov = 54; C.foco = Math.hypot(J.x - ojo.x, J.z - ojo.z) * 1.25; C.abre = 2; }
    if (innerWidth < innerHeight * 0.9) fov = Math.min(74, fov * 1.45);
    ojo.y = Math.max(ojo.y, Math.max(mundo.altura(ojo.x, ojo.z), 0) + 0.45);
    temblar(ojo, s.t);
    camara.position.copy(ojo); camara.lookAt(mirada);
    if (Math.abs(camara.fov - fov) > 0.01) { camara.fov = cam.fov = fov; camara.updateProjectionMatrix(); }
    camara.updateMatrixWorld(); return true;
  }
  function temblar(p) { if (quietud || C.sacude < 0.01) return; const t = comun.uTiempo.value * 1.0 + performance.now() * 0.001, a = C.sacude * C.sacude * 0.14; p.x += Math.sin(t * 61) * a; p.y += Math.sin(t * 73 + 1) * a; p.z += Math.sin(t * 67 + 2) * a; }

  // ================================================================ enemigos: acechar, avisar, golpear
  function pensar(e, dt) {
    const dx = J.x - e.x, dz = J.z - e.z, d = Math.hypot(dx, dz) || 1, T = e.T, hacia = Math.atan2(dx, dz);
    e.t += dt; e.destello = Math.max(0, e.destello - dt * 6); let vx = 0, vz = 0, mira = null, br = 0, ba = 0;
    if (e.estado === 'dormida') { if (d < (e.tipo === 'gran' ? 22 : 19) && C.caido <= 0 && Math.abs(J.y - e.y) < 9 && !(c.modo && c.modo.sinMandos)) despertar(e); }   // en una escena sin mandos nadie despierta
    else if (e.estado === 'despertando') { if (e.t > 0) e.despierta = Math.min(1, e.despierta + dt / (e.tipo === 'gran' ? 1.9 : 0.65)); if (e.despierta >= 1) { e.estado = 'acecha'; e.t = 0; if (e.tipo === 'gran') { sonido.rugir(); C.sacude = 0.9; el('jefe').classList.add('visto'); } } }
    else if (e.estado === 'atada') { e.atada -= dt; if (e.atada <= 0) { e.atada = 0; e.estado = 'acecha'; e.t = 0; } }
    else if (e.estado === 'aturdida') { if (e.t > 0.42) { e.estado = 'acecha'; e.t = 0; e.paciencia = 0.05 + Math.random() * 0.35; } }
    else if (e.estado === 'acecha') {
      mira = hacia; const turno = enemigos.filter(o => o !== e && (o.estado === 'avisa' || o.estado === 'golpea')).length < (C.despiertas > 5 ? 3 : 2), cerca = T.lejos ? 8 : T.alcance * 0.85, quiere = e.t > e.paciencia && turno;
      if (d > 46 || C.caido > 0) { const ox = e.x0 - e.x, oz = e.z0 - e.z, o = Math.hypot(ox, oz); if (o > 1) { vx = ox / o * T.v * 0.6; vz = oz / o * T.v * 0.6; mira = Math.atan2(ox, oz); } }
      else if (T.lejos ? d > 13 : quiere ? d > cerca : d > cerca + 0.7) { vx = dx / d * T.v; vz = dz / d * T.v; }
      else if (T.lejos && d < 6) { vx = -dx / d * T.v; vz = -dz / d * T.v; }
      else if (!quiere) { vx = dz / d * e.lado * T.v * 0.38; vz = -dx / d * e.lado * T.v * 0.38; }
      if (quiere && d < T.alcance * (T.lejos ? 1 : 0.95) + 0.4) { e.estado = 'avisa'; e.t = 0; e.pego = false; e.salta = (e.tipo === 'gran' && Math.random() < 0.45) || (T.forma === 'estrella' && Math.random() < 0.45); if (!T.forma) sonido.avisa(e.esc); }
    } else if (e.estado === 'avisa') { br = suavizar(0, T.aviso * 0.7, e.t); mira = e.t < T.aviso * 0.75 ? hacia : null; if (e.t > T.aviso) { e.estado = 'golpea'; e.t = 0; if (T.forma === 'corchea') sonido.brinco(e.esc); } }
    else if (e.estado === 'golpea' && T.forma === 'corchea') {
      // Salta hacia el héroe y cae con una onda de color: se esquiva saltando.
      const dura = 0.42;
      if (e.t < dura) { const v = Math.min(7.5, Math.max(0, d - 0.6) / dura + 1); vx = Math.sin(e.rumbo) * v; vz = Math.cos(e.rumbo) * v; e.alzaObj = 0; e.alza = 1.25 * Math.sin(Math.PI * e.t / dura); ba = suavizar(0.25, 0.4, e.t); }
      else if (!e.pego) { e.pego = true; e.alza = 0; const col = COLORES[Math.floor(e.semilla) % COLORES.length].map(v => v * 2.6);
        onda(e.x, e.z, 3.4, 9, { dana: T.dano, col }); explotar(e.x, e.y + 0.2, e.z, { col, r: 0.8, dura: 0.35 }); polvo.soltar(e.x, e.y + 0.05, e.z, 8, { fuerza: 0.8, abre: 1.6, sube: 0.5, radio: 0.3 }); sonido.pisoton(0.6);
        if (d < 1.0 && J.y - e.y < 1.2) recibir(T.dano, e.x, e.z); }
      if (e.t > 0.85) { e.estado = 'acecha'; e.t = 0; e.paciencia = 0.5 + Math.random() * 1.2; e.lado *= -1; }
    } else if (e.estado === 'golpea' && T.forma === 'estrella' && e.salta) {
      // Se lanza en picada como una estrella fugaz y vuelve a subir.
      if (e.t < 0.45) { const v = Math.min(14, Math.max(0, d - 0.3) / Math.max(0.05, 0.45 - e.t)); vx = dx / d * v; vz = dz / d * v; e.alzaObj = -0.6; ba = 1; mira = hacia; }
      if (!e.pego && d < 1.4) { e.pego = true; recibir(T.dano, e.x, e.z); }
      if (e.t > 0.8) { e.estado = 'acecha'; e.t = 0; e.paciencia = 1.4 + Math.random(); e.lado *= -1; }
    }
    else if (e.estado === 'golpea') {
      ba = suavizar(0, 0.12, e.t); br = 1 - ba;
      if (!T.lejos && !e.salta && e.t < 0.16) { vx = Math.sin(e.rumbo) * 5.5; vz = Math.cos(e.rumbo) * 5.5; }
      if (!e.pego && e.t > 0.10) {
        e.pego = true;
        if (T.lejos) tirar(e);
        else { const fx = e.x + Math.sin(e.rumbo) * 0.9 * e.esc, fz = e.z + Math.cos(e.rumbo) * 0.9 * e.esc; polvo.soltar(fx, e.y + 0.1, fz, 10, { fuerza: 1.2 * e.esc, abre: 2, sube: 0.6, radio: 0.3 }); sonido.pisoton(e.esc);
          if (Math.hypot(J.x - fx, J.z - fz) < T.alcance * 0.62 + 0.45 && J.y - e.y < 1.3 * e.esc) recibir(T.dano, e.x, e.z);
          if (e.T.musical) { const col = COLORES[Math.floor(e.semilla) % COLORES.length].map(v => v * 2.4); onda(fx, fz, 2.6 * e.esc, 9, { col }); explotar(fx, e.y + 0.4, fz, { col, r: 0.55 * e.esc, dura: 0.3, ecos: false }); }
          if (e.tipo === 'gran') { C.sacude = Math.max(C.sacude, 0.7); if (e.salta || e.vida < T.vida * 0.5) onda(fx, fz, 13, 9, { dana: 11, col: [2.4, 0.7, 0.25] }); } }
      }
      if (e.t > (e.tipo === 'gran' ? 0.75 : 0.5)) { e.estado = 'acecha'; e.t = 0; e.paciencia = (T.lejos ? 1.6 : 0.7) + Math.random() * (e.tipo === 'gran' ? 0.7 : 1.4); e.lado *= -1; }
    }
    const k = 1 - Math.exp(-dt * 14); e.brazos += (br - e.brazos) * k; e.baja += (ba - e.baja) * (1 - Math.exp(-dt * (ba > e.baja ? 40 : 7)));
    if (mira !== null) e.rumbo += envolver(mira - e.rumbo) * (1 - Math.exp(-dt * 6));
    for (const o of enemigos) if (o !== e && vivas(o)) { const ox = e.x - o.x, oz = e.z - o.z, q = Math.hypot(ox, oz), min = 0.75 * (e.esc + o.esc); if (q < min && q > 1e-3) { vx += ox / q * 2.4; vz += oz / q * 2.4; } }
    const mz = 1 - Math.exp(-dt * 7); e.vx += (vx - e.vx) * mz; e.vz += (vz - e.vz) * mz;
    let nx = e.x + e.vx * dt, nz = e.z + e.vz * dt;
    if (e.tipo !== 'gran') mundo.choquesCerca(nx, nz, s => { const ox = nx - s.x, oz = nz - s.z, q = Math.hypot(ox, oz), min = s.r + 0.45 * e.esc; if (q < min && q > 1e-3) { nx += ox * (min - q) / q; nz += oz * (min - q) / q; } });
    if (seco(nx, nz)) { e.x = nx; e.z = nz; }
    if (e.estado !== 'dormida') { const ox = J.x - e.x, oz = J.z - e.z, q = Math.hypot(ox, oz), min = 0.55 * e.esc + 0.3; if (q < min && q > 1e-3 && C.esquiva <= 0) { J.x += ox / q * (min - q); J.z += oz / q * (min - q); } }
    if (T.vuela && e.estado !== 'atada' && e.estado !== 'dormida') e.alzaObj = 1.45 + 0.25 * Math.sin(e.t * 1.6 + e.semilla) - 0.6 * e.baja;
    if (T.forma === 'estrella' && e.estado !== 'atada' && !(e.estado === 'golpea' && e.salta)) e.alzaObj = 0.35 + 0.25 * Math.sin(e.t * 1.3 + e.semilla) + 0.3 * e.brazos;
    if (T.forma !== 'corchea' || e.estado !== 'golpea') e.alza += (e.alzaObj - e.alza) * (1 - Math.exp(-dt * 6));
    e.y += (mundo.altura(e.x, e.z) - e.y) * (1 - Math.exp(-dt * 12));
    const v = Math.hypot(e.vx, e.vz); e.paso = (e.paso || 0) + (Math.min(1, v / 2.2) - (e.paso || 0)) * (1 - Math.exp(-dt * 9)); e.fase += v * dt * 3.0 / e.esc;
  }

  // Cuerpos sólidos: después de que todos se movieron, nadie queda dentro de nadie. Dos pasadas bastan
  // para un grupo apretado. Los colosos pesan más: empujan y casi no se dejan empujar.
  const cuerpo = e => (e.T.forma === 'estrella' ? 0.45 : e.tipo === 'gran' || e.tipo === 'coloso' ? 0.95 : e.tipo === 'bombo' ? 0.80 : 0.66) * e.esc;
  const masa = e => e.tipo === 'gran' || e.tipo === 'coloso' ? 4 : 1;
  const enElAire = e => e.alza > 0.8 || (e.estado === 'golpea' && e.salta);
  function separar() {
    const vivos = enemigos.filter(e => vivas(e) && e.estado !== 'dormida' && !enElAire(e));
    for (let paso = 0; paso < 2; paso++) {
      for (let a = 0; a < vivos.length; a++) for (let b = a + 1; b < vivos.length; b++) {
        const A = vivos[a], B = vivos[b], dx = A.x - B.x, dz = A.z - B.z, d = Math.hypot(dx, dz), min = cuerpo(A) + cuerpo(B);
        if (d >= min || d < 1e-4) continue;
        const entra = min - d, wa = masa(B) / (masa(A) + masa(B)), nx = dx / d, nz = dz / d;
        A.x += nx * entra * wa; A.z += nz * entra * wa; B.x -= nx * entra * (1 - wa); B.z -= nz * entra * (1 - wa);
      }
      // El héroe choca con todo cuerpo que ocupe su misma altura: también los que flotan o vuelan, y también al esquivar.
      if (J.nado < 0.5) for (const e of enemigos) {
        if (!vivas(e) || e.estado === 'dormida') continue;
        const dx = J.x - e.x, dz = J.z - e.z, d = Math.hypot(dx, dz), min = cuerpo(e) + 0.34;
        const pie = e.y + (e.alza || 0), cabeza = pie + 2.0 * e.esc;
        if (J.y > cabeza - 0.25 || J.y + 1.7 < pie + 0.15 || d >= min || d < 1e-4) continue;   // por encima o por debajo: no se tocan
        const entra = min - d, w = masa(e) / (masa(e) + 1.5);
        J.x += dx / d * entra * w; J.z += dz / d * entra * w; e.x -= dx / d * entra * (1 - w); e.z -= dz / d * entra * (1 - w);
      }
    }
  }

  // ================================================================ un cuadro
  function despues(dt, real, jugando) {
    avanzarCine(real);
    avanzarBolas(dt); avanzarPendientes(dt);
    C.sacude = Math.max(0, C.sacude - real * 2.6); C.sinPelea += dt;
    np = ng = 0; let cuantas = 0; const t = comun.uTiempo.value;
    musicos.empezar();
    for (let i = enemigos.length - 1; i >= 0; i--) {
      const e = enemigos[i], d = Math.hypot(e.x - J.x, e.z - J.z);
      if (e.brota && d > 55) { enemigos.splice(i, 1); continue; }     // las de emboscada que quedaron lejos se van
      if (e.estado === 'rota') {
        const fisicos = e.restos && e.restos.length && e.restos[0].cuerpo;
        e.t += dt; e.destello = Math.max(0, e.destello - dt * 7); if (e.t > (fisicos ? DURAN_RESTOS : 1.3)) { if (fisicos) for (const r of e.restos) c.fisica.soltarCuerpo(r); enemigos.splice(i, 1); continue; }
        if (e.T.forma) { if (d < 120) pintarEnemigo(e); continue; }
        if (fisicos) { for (const r of e.restos) { c.fisica.leerResto(r); if (e.t < 1.2 && Math.random() < 0.08) chispas.soltar(r.p.x, r.p.y, r.p.z, 1, { fuerza: 0.05, abre: 0.4, sube: 0.3, vida: 0.45, radio: 0.05 }); } if (d < 120) pintarEnemigo(e); continue; }
        for (const r of e.restos) { if (e.t < 1.2 && r.v.lengthSq() > 6 && Math.random() < 0.5) chispas.soltar(r.p.x, r.p.y, r.p.z, 1, { fuerza: 0.05, abre: 0.4, sube: 0.3, vida: 0.45, radio: 0.05 }); r.v.y -= 15 * dt; r.p.addScaledVector(r.v, dt); const h = mundo.altura(r.p.x, r.p.z) + 0.15; if (r.p.y < h) { r.p.y = h; r.v.y *= -0.3; r.v.x *= 0.6; r.v.z *= 0.6; r.g.multiplyScalar(0.6); } r.q.premultiply(q1.setFromEuler(eu.set(r.g.x * dt, r.g.y * dt, r.g.z * dt))); }
      } else if (jugando && d < 75 && dt > 0) pensar(e, C.cine && C.cine.tipo === 'acorde' && !C.cine.lista.includes(e) ? 0 : dt);
      if (despierta(e) && d < 40) cuantas++;
      if (d < 120) { a1.set(e.x - camara.position.x, 0, e.z - camara.position.z); const m = camara.matrixWorld.elements; if (d < 14 || -(a1.x * m[8] + a1.z * m[10]) > -4) pintarEnemigo(e); }
    }
    separar();
    C.enPelea = cuantas ? (C.enPelea || 0) + dt : Math.max(0, (C.enPelea || 0) - dt * 3); C.despiertas = cuantas;
    if (C.fija && (!vivas(C.fija) || Math.hypot(C.fija.x - J.x, C.fija.z - J.z) > 30)) C.fija = otraCercana(C.fija);
    C.blanco = C.fija || (C.golpe && C.obj && vivas(C.obj) ? C.obj : cuantas ? otraCercana(null) : null);
    let abarca = 0;                                                   // qué tan repartidas están: abre el plano
    if (cuantas) for (const e of enemigos) if (despierta(e)) { const d = Math.hypot(e.x - J.x, e.z - J.z); if (d < 12) abarca = Math.max(abarca, d); }
    cam.extra = (cam.extra || 0) + ((cuantas ? 0.7 + 0.11 * abarca : 0) + (jefe && despierta(jefe) ? 2.4 : 0) - (cam.extra || 0)) * (1 - Math.exp(-dt * 1.8));
    if (C.fija) { const f = C.fija; ponerGema(f.x, f.y + f.alza + 2.25 * f.esc + 0.05 * Math.sin(t * 4), f.z, 0.09, 0.16, 0.09, t * 2, [3.2, 2.6, 1.7], 1); }
    if (jugando && dt > 0) { repoblar(dt); emboscar(dt); }
    // tiros
    for (let i = tiros.length - 1; i >= 0; i--) {
      const b = tiros[i]; b.t += dt; b.vy -= 6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; let fuera = b.t > 4 || b.y < mundo.altura(b.x, b.z);
      if (!b.mio && Math.hypot(b.x - J.x, b.z - J.z) < 0.55 && Math.abs(b.y - J.y - 1) < 1) { if (C.intocable <= 0) fuera = true; recibir(b.dano, b.x - b.vx, b.z - b.vz); }
      if (b.mio) for (const e of enemigos) if (vivas(e) && Math.hypot(b.x - e.x, b.z - e.z) < 0.8 * e.esc) { herir(e, 3, { empuje: 5 }); fuera = true; break; }
      if (fuera) { chispas.soltar(b.x, b.y, b.z, 10, { fuerza: 0.2, abre: 3, sube: 1.5, vida: 0.5 }); tiros.splice(i, 1); continue; }
      ponerGema(b.x, b.y, b.z, 0.15, 0.15, 0.15, t * 9, b.mio ? AMBAR : b.col || [2.6, 0.7, 0.3], 1.2);
    }
    // ondas
    for (const w of ondas) if (w.o.visible) { const antesR = w.r; w.r += w.v * dt; const f = 1 - w.r / w.tope; w.u.uR.value = w.r; w.u.uF.value = Math.max(0, f) * 1.4; if (f <= 0) w.o.visible = false;
      if (w.dana) { const d = Math.hypot(J.x - w.u.uC.value.x, J.z - w.u.uC.value.z); if (d > antesR - 0.3 && d < w.r + 0.3 && J.enSuelo) recibir(w.dana, w.u.uC.value.x, w.u.uC.value.z); } }
    // ámbar, bayas y notas
    for (const a of ambares) {
      if (cogidos.has(a.id)) continue; const d = Math.hypot(a.x - J.x, a.z - J.z); if (d > 95) continue;
      if (jugando && d < 1.35 && Math.abs(J.y - a.y) < 2) { cogidos.add(a.id); C.ambar++; sonido.recoger(0); chispas.soltar(a.x, a.y + 0.7, a.z, 18, { fuerza: 0.2, abre: 2, sube: 2, vida: 0.8 });
        if (C.ambar % 10 === 0 && C.ambar <= 50) { c.avisar('Clave resuena más fuerte', `Nivel ${nivelClave()} · sus golpes hacen más daño`, 4); sonido.descubrir(1, false); encender(); } c.guardar(); continue; }
      const y = a.y + 0.62 + Math.sin(t * 1.7 + a.id) * 0.07; ponerGema(a.x, y, a.z, 0.11, 0.23, 0.11, t * 0.9 + a.id, [2.3, 1.0, 0.2], 0.9 + 0.2 * Math.sin(t * 3 + a.id));
    }
    for (const b of bayas) {
      const d = Math.hypot(b.x - J.x, b.z - J.z); if (d > 60 || b.vuelve > t) continue;
      if (jugando && d < 1.5 && C.bayas < 9) { b.vuelve = t + 150; C.bayas++; sonido.recoger(1); c.guardar(); continue; }
      for (let i = 0; i < 5; i++) { const an = i * 1.257 + b.x, r = 0.34 * b.s; ponerGema(b.x + Math.cos(an) * r, b.y + (0.45 + 0.13 * (i % 3)) * b.s, b.z + Math.sin(an) * r, 0.055, 0.055, 0.055, i, [0.85, 0.10, 0.06], 1); }
    }
    for (let i = notas.length - 1; i >= 0; i--) {
      const n = notas[i]; n.t += dt; const dx = J.x - n.x, dy = J.y + 1.1 - n.y, dz = J.z - n.z, d = Math.hypot(dx, dy, dz) || 1;
      if (n.t < 0.55) n.vy -= 9 * dt; else { const f = 34 * dt * Math.min(2, n.t); n.vx += dx / d * f; n.vy += dy / d * f; n.vz += dz / d * f; const k = Math.exp(-dt * 3); n.vx *= k; n.vy *= k; n.vz *= k; }
      n.x += n.vx * dt; n.y = Math.max(n.y + n.vy * dt, mundo.altura(n.x, n.z) + 0.15); n.z += n.vz * dt;
      if (n.t > 0.5 && (d < 0.7 || n.t > 5)) { notas.splice(i, 1); C.reso = Math.min(100, C.reso + 3.5); C.vida = Math.min(100, C.vida + 1.5); sonido.nota(i); continue; }
      ponerGema(n.x, n.y, n.z, 0.05, 0.10, 0.05, t * 5 + n.g, AMBAR, 1.5);
    }
    musicos.terminar();
    piezas.count = np; gemas.count = ng; piezas.visible = np > 0; gemas.visible = ng > 0;
    if (np) { piezas.instanceMatrix.needsUpdate = true; estadoPieza.needsUpdate = true; }
    if (ng) { gemas.instanceMatrix.needsUpdate = true; colGema.needsUpdate = true; }
    pintarEstela(!!C.golpe && C.tg > C.golpe.activo[0] - 0.02 && C.tg < C.golpe.activo[1] + 0.03 && dt > 0);
    pintarLazos(dt || 0.0001);
    if (C.caido > 0) { C.caido += real; if (C.caido > 2.6) levantarse(); }
    if (halladas.size === hitos.length && !C.venci) llamarJefe();
    sonido.pelea(cuantas > 0 && !C.cine, !!(jefe && despierta(jefe)));
    pintar();
  }

  // ================================================================ interfaz
  const hilos = Array.from({ length: 7 }, () => { const s = document.createElement('i'); el('resonancia').appendChild(s); return s; });
  const visto = {};
  const cambia = (k, v, f) => { if (visto[k] !== v) { visto[k] = v; f(v); } };
  function pintar() {
    cambia('vida', Math.round(C.vida), v => { el('vida-nivel').style.transform = `scaleX(${v / 100})`; el('vida').classList.toggle('poca', v < 35); });
    cambia('reso', Math.round(C.reso), v => { hilos.forEach((h, i) => h.style.setProperty('--n', acotar(v / 100 * 7 - i, 0, 1).toFixed(2))); el('resonancia').classList.toggle('llena', v >= 100); el('b-final').hidden = v < 100; });
    cambia('ambar', C.ambar, v => { el('n-ambar').textContent = v; }); cambia('bayas', C.bayas, v => { el('n-bayas').textContent = v; el('b-baya').disabled = v < 1; });
    if (jefe) cambia('jefe', Math.round(Math.max(0, jefe.vida) / jefe.T.vida * 100), v => { el('jefe-nivel').style.transform = `scaleX(${v / 100})`; });
  }
  encender(); pintar();

  return { C, enemigos, PARTES, cuerpo, antes, pose, despues, encuadre, temblar, encender, quedan, iniciarCine, lanzarLazo, herir, recibir, nueva, onda, musicos, explotar,
    get apertura() { return C.abre; },
    get giro() { return C.giro; },
    get foco() { return C.cine ? C.foco : 0; },
    // el tiempo se frena un instante con cada golpe y va lento en el remate
    escala(real) { if (C.freno > 0) { C.freno -= real; return 0.04; } if (C.cine) return C.cine.tipo === 'remate' ? 0.20 : 1; return C.caido > 0 ? 0.6 : 1; },
    verso: n => VERSOS[acotar(n - 1, 0, 6)],
    get jefe() { return jefe; }, get venci() { return C.venci; },
    datos: () => ({ bayas: C.bayas, ambar: C.ambar, cogidos: [...cogidos], venci: C.venci }) };
}
