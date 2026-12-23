// Villanos hechos de música: Corcheas que saltan, Metrónomos que barren con su péndulo y Constelaciones,
// estrellas unidas por hilos de luz que bajan del cielo. Este archivo solo los dibuja; cómo piensan y
// pelean está en combate.js, igual que las Sordinas.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// Colores de las corcheas: vivos y alegres.
export const COLORES = [[1.0, 0.22, 0.58], [0.18, 0.78, 1.0], [1.0, 0.70, 0.18], [0.60, 0.38, 1.0]];
// Figuras de las constelaciones: puntos (x a la derecha, y hacia arriba, en metros) y los hilos entre ellos.
export const FIGURAS = [
  { nombre: 'Lira', p: [[0, 0.95], [-0.42, 0.42], [0.42, 0.42], [-0.32, -0.42], [0.32, -0.42], [0, 1.35]], l: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 4], [1, 2], [0, 5]] },
  { nombre: 'Cisne', p: [[0, 1.0], [0, 0.35], [0, -0.45], [-0.75, 0.45], [0.75, 0.45], [-1.1, 0.75], [1.1, 0.75]], l: [[0, 1], [1, 2], [1, 3], [1, 4], [3, 5], [4, 6]] },
  { nombre: 'Corona', p: [[-0.9, 0.2], [-0.6, -0.25], [-0.2, -0.45], [0.2, -0.45], [0.6, -0.25], [0.9, 0.2], [0, 0.55]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [3, 6]] },
  { nombre: 'Osa', p: [[-1.0, 0.5], [-0.55, 0.35], [-0.15, 0.2], [0.25, 0.1], [0.3, -0.4], [0.95, -0.45], [0.95, 0.12]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
];

export function crearMusicos({ escena, comun, sonido }) {
  const sombra = o => { o.castShadow = true; o.frustumCulled = false; return o; };
  // Laca negra de piano, oro y vetas de luz: elegantes y amenazantes, no de juguete.
  const luces = new Map();
  const luz = (rgb, f = 1) => {
    const k = rgb.join(',') + f;
    if (!luces.has(k)) luces.set(k, new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb.map(v => v * f)) }));
    return luces.get(k);
  };
  const laca = new THREE.MeshStandardMaterial({ color: 0x08080d, roughness: 0.13, metalness: 0.15, envMapIntensity: 2.6 });
  const oro = new THREE.MeshStandardMaterial({ color: 0xe0a640, metalness: 0.95, roughness: 0.22, envMapIntensity: 2.4 });

  // ---------------- Disonante: una corchea esculpida, cabeza de laca con un anillo de luz y una ranura por ojo
  const gCabeza = new THREE.SphereGeometry(0.30, 32, 20).scale(1.28, 0.86, 1.0);
  const gAnillo = new THREE.TorusGeometry(0.34, 0.016, 8, 48).scale(1.22, 1.0, 1.0);
  const gPlica = new THREE.CylinderGeometry(0.032, 0.05, 1.05, 12).translate(0, 0.525, 0);
  const gVeta = new THREE.CylinderGeometry(0.011, 0.011, 0.95, 6).translate(0, 0.475, 0);
  const forma = new THREE.Shape();
  forma.moveTo(0, 0); forma.bezierCurveTo(0.20, -0.08, 0.40, -0.26, 0.30, -0.62); forma.bezierCurveTo(0.27, -0.40, 0.14, -0.26, 0, -0.20); forma.lineTo(0, 0);
  const gBandera = new THREE.ExtrudeGeometry(forma, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.0175);
  const gRanura = new THREE.BoxGeometry(0.20, 0.028, 0.02);
  function hacerCorchea() {
    const g = new THREE.Group(), cuerpo = new THREE.Group();
    g.add(cuerpo);
    const cabeza = new THREE.Group(); cabeza.position.set(0, 0.30, 0); cabeza.rotation.z = 0.32; cuerpo.add(cabeza);
    cabeza.add(sombra(new THREE.Mesh(gCabeza, laca)));
    const anillo = new THREE.Mesh(gAnillo, luz([1, 1, 1])); anillo.rotation.x = Math.PI / 2; cabeza.add(anillo);
    const ojo = new THREE.Mesh(gRanura, luz([1, 1, 1])); ojo.position.set(0, 0.04, 0.27); ojo.rotation.z = -0.32; cabeza.add(ojo);
    const plica = sombra(new THREE.Mesh(gPlica, laca)); plica.position.set(0.33, 0.32, 0); cuerpo.add(plica);
    const veta = new THREE.Mesh(gVeta, luz([1, 1, 1])); veta.position.set(0.33, 0.36, 0.04); cuerpo.add(veta);
    const b1 = sombra(new THREE.Mesh(gBandera, oro)); b1.position.set(0.34, 1.36, 0); cuerpo.add(b1);
    const b2 = sombra(new THREE.Mesh(gBandera, oro)); b2.position.set(0.34, 1.14, 0); cuerpo.add(b2);
    escena.add(g);
    return { g, cuerpo, anillo, ojo, veta, b1, b2 };
  }
  // ---------------- Metrónomo: obelisco de laca con filos de oro; el péndulo es una cuchilla de luz
  const gCaja = new THREE.CylinderGeometry(0.15, 0.50, 1.55, 4, 1).rotateY(Math.PI / 4).translate(0, 0.90, 0);
  const gBase = new THREE.BoxGeometry(0.92, 0.12, 0.92).translate(0, 0.06, 0);
  const gVara = new THREE.CylinderGeometry(0.02, 0.02, 1.15, 8).translate(0, 0.575, 0);
  const gPesa = new THREE.OctahedronGeometry(0.11).scale(1.3, 0.8, 0.45);
  const gMarca = new THREE.BoxGeometry(0.18, 0.012, 0.01), gTapa = new THREE.OctahedronGeometry(0.11);
  function hacerMetronomo() {
    const g = new THREE.Group(), cuerpo = new THREE.Group();
    g.add(cuerpo);
    cuerpo.add(sombra(new THREE.Mesh(gCaja, laca)), sombra(new THREE.Mesh(gBase, oro)));
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(gMarca, oro); m.position.set(0, 0.34 + i * 0.13, 0.30 - i * 0.031); m.rotation.x = -0.24; m.scale.x = 1 - i * 0.09; cuerpo.add(m); }
    const tapa = sombra(new THREE.Mesh(gTapa, oro)); tapa.position.y = 1.72; cuerpo.add(tapa);
    const ojo = new THREE.Mesh(gRanura, luz([1, 1, 1])); ojo.position.set(0, 1.36, 0.13); ojo.rotation.x = -0.24; ojo.scale.set(0.75, 1, 1); cuerpo.add(ojo);
    const pendulo = new THREE.Group(); pendulo.position.set(0, 0.24, 0.42); cuerpo.add(pendulo);
    const vara = sombra(new THREE.Mesh(gVara, oro)); pendulo.add(vara);
    const pesa = new THREE.Mesh(gPesa, luz([1, 1, 1])); pesa.position.y = 0.80; pendulo.add(pesa);
    escena.add(g);
    return { g, cuerpo, pendulo, vara, pesa, ojo };
  }
  const pools = { corchea: [], metronomo: [] }, usados = { corchea: 0, metronomo: 0 };
  const hacer = { corchea: hacerCorchea, metronomo: hacerMetronomo };
  const tomar = forma => { const l = pools[forma]; if (usados[forma] >= l.length) l.push(hacer[forma]()); const o = l[usados[forma]++]; o.g.visible = true; return o; };

  // ---------------- hilos de luz de las constelaciones (cintas que miran a la cámara)
  const MAXR = 220, geo = new THREE.BufferGeometry();
  const posR = new Float32Array(MAXR * 12), dirR = new Float32Array(MAXR * 12), ladoR = new Float32Array(MAXR * 8), colR = new Float32Array(MAXR * 12), idx = [];
  for (let i = 0; i < MAXR; i++) { const v = i * 4; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); ladoR.set([-1, 1, 1, 1, -1, 1, 1, 1], i * 8); }
  geo.setAttribute('position', new THREE.BufferAttribute(posR, 3)); geo.setAttribute('aDir', new THREE.BufferAttribute(dirR, 3));
  geo.setAttribute('aL', new THREE.BufferAttribute(ladoR, 2)); geo.setAttribute('aCol', new THREE.BufferAttribute(colR, 3)); geo.setIndex(idx);
  const rayas = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aDir, aCol; attribute vec2 aL; varying vec2 vL; varying vec3 vC;
      void main(){ vec3 ojo = cameraPosition - position; vec3 lado = normalize(cross(normalize(aDir + vec3(1e-5)), ojo));
        vL = aL; vC = aCol; gl_Position = projectionMatrix * viewMatrix * vec4(position + lado * aL.x * (0.024 + 0.0022 * length(ojo)), 1.0); }`,
    fragmentShader: 'varying vec2 vL; varying vec3 vC; void main(){ float x = clamp(1.0 - abs(vL.x), 0.0, 1.0); gl_FragColor = vec4(vC * (x * x + 1.5 * pow(x, 8.0)), 1.0); }' }));
  rayas.frustumCulled = false; rayas.renderOrder = 8; escena.add(rayas);
  let nr = 0;
  function raya(a, b, col) {
    if (nr >= MAXR) return;
    const v = nr * 4, d = [b.x - a.x, b.y - a.y, b.z - a.z];
    for (let k = 0; k < 4; k++) { const p = k < 2 ? a : b; posR.set([p.x, p.y, p.z], (v + k) * 3); dirR.set(d, (v + k) * 3); colR.set(col, (v + k) * 3); }
    nr++;
  }

  const a1 = V(), a2 = V(), puntos = Array.from({ length: 8 }, () => V());
  const tics = new WeakMap();
  return {
    empezar() { usados.corchea = usados.metronomo = 0; nr = 0; },
    terminar() {
      for (const f of ['corchea', 'metronomo']) for (let i = usados[f]; i < pools[f].length; i++) pools[f][i].g.visible = false;
      rayas.visible = nr > 0; geo.setDrawRange(0, nr * 6);
      if (nr) for (const n of ['position', 'aDir', 'aCol']) geo.attributes[n].needsUpdate = true;
    },
    // e: el enemigo (combate.js); gema(x, y, z, sx, sy, sz, giro, color, fuerza) dibuja una luz facetada.
    pintar(e, gema, J) {
      const t = comun.uTiempo.value, roto = e.estado === 'rota', fin = roto ? Math.max(0, 1 - e.t / 0.35) : 1;
      const dormida = e.estado === 'dormida', late = e.destello;
      if (e.T.forma === 'corchea') {
        const o = tomar('corchea'), col = COLORES[Math.floor(e.semilla) % COLORES.length];
        const brilla = late > 0.3 ? luz([3, 3, 3]) : luz(col, dormida ? 0.6 : 2.4 + 1.6 * e.brazos);
        o.anillo.material = o.ojo.material = o.veta.material = brilla;
        o.anillo.rotation.z = t * 1.5 + e.semilla;
        o.b2.visible = e.esc > 0.8;
        const salto = Math.abs(Math.sin(e.fase * 0.9)) * 0.30 * Math.min(1, e.paso || 0) + (dormida ? Math.abs(Math.sin(t * 2 + e.semilla)) * 0.06 : 0);
        o.g.position.set(e.x, e.y + e.alza + salto, e.z); o.g.rotation.set(0, e.rumbo, 0);
        const aplasta = 1 - 0.28 * e.brazos + 0.12 * e.baja, s = e.esc * fin * (roto ? 1 + (1 - fin) * 0.6 : 1);
        o.g.scale.set(s / Math.sqrt(aplasta), s * aplasta, s / Math.sqrt(aplasta));
        o.cuerpo.rotation.x = -0.35 * e.brazos + 0.25 * e.baja + Math.sin(t * 3 + e.semilla) * 0.05;
        o.cuerpo.rotation.z = Math.sin(t * 2.3 + e.semilla) * 0.08;
        o.b1.rotation.z = Math.sin(t * 9 + e.semilla) * 0.15; o.b2.rotation.z = Math.sin(t * 9 + e.semilla + 0.6) * 0.15;
        o.ojo.scale.y = dormida ? 0.3 : 1 + 0.6 * e.brazos;
        return;
      }
      if (e.T.forma === 'metronomo') {
        const o = tomar('metronomo');
        o.g.position.set(e.x, e.y + e.alza, e.z); o.g.rotation.set(0, e.rumbo, 0);
        const s = e.esc * fin; o.g.scale.set(s, s, s);
        o.cuerpo.rotation.z = Math.sin(e.fase * 1.4) * 0.06 * Math.min(1, e.paso || 0);
        // Quieto marca el tiempo; al atacar, echa el péndulo a un lado y barre con la vara estirada.
        const tic = Math.sin(t * 4.4 + e.semilla) * (dormida ? 0.2 : 0.55), arma = 1.35 * (e.lado || 1);
        const ang = e.baja > 0.02 ? arma * (1 - 2 * e.baja) : tic * (1 - e.brazos) + arma * e.brazos;
        o.pendulo.rotation.z = ang; o.pendulo.scale.set(1, 1 + 0.9 * e.baja + 0.4 * e.brazos, 1);
        const col = COLORES[Math.floor(e.semilla) % COLORES.length];
        o.pesa.material = o.ojo.material = late > 0.3 ? luz([3, 3, 3]) : luz(col, dormida ? 0.6 : 2.6 + 1.8 * e.brazos + 2 * e.baja);
        o.pesa.rotation.y = t * 3;
        const signo = Math.sign(Math.sin(t * 4.4 + e.semilla));
        if (!dormida && !roto && tics.get(e) !== undefined && tics.get(e) !== signo && sonido && Math.hypot(e.x - J.x, e.z - J.z) < 16) sonido.tic(signo > 0);
        tics.set(e, signo);
        return;
      }
      // Constelación: flota a la altura del héroe y mira hacia él. Herida, sus estrellas se separan.
      const F = FIGURAS[Math.floor(e.semilla) % FIGURAS.length], s = e.esc * (1 + 0.35 * e.brazos), abre = 1 + late * 0.6 + (roto ? (1 - fin) * 3 : 0);
      const cx = Math.cos(e.rumbo), sx = -Math.sin(e.rumbo), base = e.y + e.alza + 1.25;
      const brillo = (dormida ? 0.45 : 1) * fin * (1 + 0.8 * e.brazos + late);
      F.p.forEach(([x, y], i) => {
        const ox = Math.sin(t * 1.7 + i * 1.3 + e.semilla) * 0.05, oy = Math.cos(t * 1.3 + i * 2.1 + e.semilla) * 0.05;
        puntos[i].set(e.x + (x * s * abre + ox) * cx, base + (y * s * abre + oy), e.z + (x * s * abre + ox) * sx);
        const parpadeo = 0.8 + 0.35 * Math.sin(t * 6 + i * 2.7 + e.semilla), r = (i === 0 ? 0.13 : 0.085) * s * parpadeo;
        gema(puntos[i].x, puntos[i].y, puntos[i].z, r, r * 1.3, r, t * 1.5 + i, i === 0 ? [3.4, 2.6, 1.4] : [2.2, 2.6, 3.6], brillo);
      });
      if (!roto) for (const [a, b] of F.l) raya(puntos[a], puntos[b], [0.9 * brillo, 1.3 * brillo, 2.8 * brillo]);
    },
    figura: e => FIGURAS[Math.floor(e.semilla) % FIGURAS.length].nombre,
  };
}
