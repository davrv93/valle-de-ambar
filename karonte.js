// Karonte: el rival. Comparte el esqueleto del héroe para poder animarse, pero su cuerpo, su cabeza y su ropa
// salen de un retrato propio (klein → TripoSR → cabeza.py → espalda.py, en datos/karonte/).
// Lleva dos espadas violetas, forja golems musicales con ondas oscuras y pelea a duelo: se acerca de lado,
// embiste, corta con las dos hojas y salta hacia atrás. Si los dos tajos coinciden, las hojas chocan.
import { activarDQ } from './dqs.js';
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const VIOLETA = [1.7, 0.45, 3.4], OSCURO = [0.55, 0.12, 1.25];
// Colores de las hojas: violeta mientras su nota está torcida, ámbar cuando el Acorde final se la devuelve.
const ESTELA_V = [1.1, 0.30, 2.4], ESTELA_A = [2.4, 1.15, 0.28];
const FILO_V = [0.85, 0.22, 1.8], FILO_A = [2.1, 1.0, 0.24];

export function crearKaronte(d) {
  const { escena, meta, bin, cabezaMeta, binCabeza, tCuerpo, tCabeza, tDolor, material, mundo, J, combate, sonido, chispas, polvo, comun, vientoAire, acotar, suavizar } = d;
  const C = combate.C;

  // ---------------- malla con su propio esqueleto ----------------
  const bloque = (n, T) => new T(bin, meta.bloques[n][0], meta.bloques[n][1] / T.BYTES_PER_ELEMENT);
  const bloqueC = (n, T) => new T(binCabeza, cabezaMeta.bloques[n][0], cabezaMeta.bloques[n][1] / T.BYTES_PER_ELEMENT);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(bloque('posicion', Float32Array), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(bloque('normal', Int8Array), 4, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(bloque('uv', Float32Array), 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(bloque('hueso', Uint8Array)), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(bloque('peso', Uint8Array), 4, true));
  {
    // Las dos espadas que trajo la malla eran bultos: se quitan y se modelan aparte.
    const ind = bloqueC('cuerpo_indice', Uint32Array), pos = geo.attributes.position, hueso = geo.attributes.skinIndex, peso = geo.attributes.skinWeight;
    // Lo que cuelga de una mano y se aleja más de 11 cm de la muñeca no es puño: es hoja o empuñadura.
    const manos = ['mano_d', 'mano_i'].map(n => meta.huesos.findIndex(h => h.nombre === n)), quedan = [];
    const muneca = manos.map(i => V(...meta.huesos[i].pos)), pv = V();
    const deHoja = v => {
      let de = 0, cual = -1;
      for (let k = 0; k < 4; k++) { const j = manos.indexOf(hueso.getComponent(v, k)); if (j >= 0) { de += peso.getComponent(v, k); cual = j; } }
      if (de <= 0.5) return false;
      pv.fromBufferAttribute(pos, v);
      return pos.getY(v) < 0.76 || pv.distanceTo(muneca[cual]) > 0.11;
    };
    for (let i = 0; i < ind.length; i += 3) if (!(deHoja(ind[i]) || deHoja(ind[i + 1]) || deHoja(ind[i + 2]))) quedan.push(ind[i], ind[i + 1], ind[i + 2]);
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(quedan), 1));
  }
  const H = {};
  const huesos = meta.huesos.map(h => { const b = new THREE.Bone(); b.name = h.nombre; H[h.nombre] = b; return b; });
  meta.huesos.forEach((h, i) => {
    const p = V(...h.pos);
    if (h.padre >= 0) { p.sub(V(...meta.huesos[h.padre].pos)); huesos[h.padre].add(huesos[i]); }
    huesos[i].position.copy(p);
  });
  const raiz = huesos[0], alturaCadera = raiz.position.y;
  const vientoCuerpo = { value: V() }, vientoCabeza = { value: V() }, fundido = { value: 1 };
  const cuerpo = new THREE.SkinnedMesh(geo, material(tCuerpo, 0.62, false, { viento: vientoCuerpo, fundido }));
  cuerpo.castShadow = true; cuerpo.receiveShadow = true; cuerpo.frustumCulled = false; cuerpo.renderOrder = -30;
  cuerpo.add(raiz); escena.add(cuerpo); cuerpo.updateMatrixWorld(true); cuerpo.bind(new THREE.Skeleton(huesos)); activarDQ(cuerpo);
  const geoC = new THREE.BufferGeometry();
  geoC.setAttribute('position', new THREE.BufferAttribute(bloqueC('posicion', Float32Array), 3));
  geoC.setAttribute('normal', new THREE.BufferAttribute(bloqueC('normal', Int8Array), 4, true));
  geoC.setAttribute('uv', new THREE.BufferAttribute(bloqueC('uv', Float32Array), 2));
  geoC.setAttribute('color', new THREE.BufferAttribute(bloqueC('color', Uint8Array), 4, true));
  geoC.setIndex(new THREE.BufferAttribute(bloqueC('indice', Uint32Array), 1));
  const dolor = { value: 0 };          // 0 cara serena, 1 mueca de dolor (cabeza_dolor.jpg)
  const cabeza = new THREE.Mesh(geoC, material(tCabeza, 0.55, true, { viento: vientoCabeza, fundido, dolor, tDolor }));
  cabeza.castShadow = true; cabeza.receiveShadow = true; cabeza.frustumCulled = false; cabeza.renderOrder = -30;
  cabeza.position.fromArray(meta.huesos.find(h => h.nombre === cabezaMeta.hueso).pos).negate();
  H[cabezaMeta.hueso].add(cabeza);

  // ---------------- dos espadas violetas, de hoja curva ----------------
  const acero = new THREE.MeshStandardMaterial({ color: 0x2a1640, metalness: 0.9, roughness: 0.22, emissive: 0x3c0f78, emissiveIntensity: 0.55, flatShading: true });
  const filoM = new THREE.MeshBasicMaterial({ color: new THREE.Color(...FILO_V), fog: false });
  const negro = new THREE.MeshStandardMaterial({ color: 0x120b18, metalness: 0.6, roughness: 0.4 });
  const LARGO = 0.98;
  function geoHoja(ancho) {
    const n = 10, p = [];
    const corte = t => { const y = 0.10 + t * (LARGO - 0.10), w = ancho * (1 - 0.92 * t ** 2.2), cx = 0.05 * Math.sin(t * Math.PI * 0.9); return [V(cx + w, y, 0), V(cx, y, 0.008 * (1 - t)), V(cx - w * 0.35, y, 0), V(cx, y, -0.008 * (1 - t))]; };
    for (let i = 0; i < n; i++) {
      const a = corte(i / n), b = corte((i + 1) / n);
      for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; for (const v of [a[k], b[k], a[m], a[m], b[k], b[m]]) p.push(v.x, v.y, v.z); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  }
  const espadas = ['d', 'i'].map(l => {
    const g = new THREE.Group(), s = l === 'd' ? 1 : -1;
    const hoja = new THREE.Mesh(geoHoja(0.034), acero); g.add(hoja);
    const filo = new THREE.Mesh(geoHoja(0.036).scale(1, 1, 0.2), filoM); filo.position.x = 0.002; g.add(filo);
    const guarda = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 6, 18, Math.PI), negro); guarda.position.y = 0.09; guarda.rotation.z = Math.PI; g.add(guarda);
    g.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.17, 8).translate(0, -0.01, 0), negro)));
    const gema = new THREE.Mesh(new THREE.OctahedronGeometry(0.018), filoM); gema.position.y = -0.105; g.add(gema);
    g.traverse(o => { o.castShadow = true; o.frustumCulled = false; o.renderOrder = -29; });
    const eje = V(0.15 * s, -0.58, 0.27).normalize(), a = V().crossVectors(eje, V(1, 0, 0)).normalize(), b = V().crossVectors(a, eje).normalize();
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, eje, b));
    g.position.set(-0.026 * s, -0.062, 0.034);
    H['mano_' + l].add(g);
    return g;
  });

  // ---------------- estela violeta de las dos hojas ----------------
  const NE = 14;
  const estelas = espadas.map(esp => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NE * 6), 3));
    g.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(NE * 4), 2));
    g.setIndex(Array.from({ length: NE - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    // El color va en un uniforme para poder pasar la estela de violeta a ámbar en el Acorde final (purificar).
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: V(...ESTELA_V) } },
      vertexShader: 'attribute vec2 aE; varying vec2 vE; void main(){ vE = aE; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uCol; varying vec2 vE; void main(){ float f = pow(clamp(vE.y, 0.0, 1.0), 2.2) + 0.8 * smoothstep(0.92, 1.0, vE.y); gl_FragColor = vec4(uCol * f * vE.x * vE.x * vE.x * 0.7, 1.0); }' }));
    m.frustumCulled = false; m.renderOrder = 8; m.visible = false; escena.add(m);
    return { esp, g, m, pts: [] };
  });
  function pintarEstelas(activa) {
    for (const e of estelas) {
      if (activa) { e.esp.updateWorldMatrix(true, false); e.pts.unshift({ a: V(0, 0.2, 0).applyMatrix4(e.esp.matrixWorld), b: V(0, LARGO * 0.95, 0).applyMatrix4(e.esp.matrixWorld), v: 1 }); }
      for (const p of e.pts) p.v -= activa ? 0.08 : 0.14;
      while (e.pts.length && (e.pts.length > NE || e.pts.at(-1).v <= 0)) e.pts.pop();
      e.m.visible = cuerpo.visible && e.pts.length > 1;
      if (!e.m.visible) continue;
      const pos = e.g.attributes.position.array, ae = e.g.attributes.aE.array;
      for (let i = 0; i < NE; i++) { const p = e.pts[Math.min(i, e.pts.length - 1)], v = i < e.pts.length ? Math.max(0, p.v) : 0; p.a.toArray(pos, i * 6); p.b.toArray(pos, i * 6 + 3); ae.set([v, 0, v, 1], i * 4); }
      e.g.attributes.position.needsUpdate = e.g.attributes.aE.needsUpdate = true;
    }
  }

  // ---------------- aura: anillos de sonido distorsionado alrededor de él ----------------
  const aura = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.4, 40, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: comun.uTiempo, uF: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT, uF; varying vec2 vU;
      void main(){ float y = vU.y, a = vU.x * 6.2832;
        float ola = sin(a * 7.0 + uT * 5.0 + sin(y * 9.0 - uT * 3.0) * 2.0) * 0.5 + 0.5;
        float bandas = smoothstep(0.90, 1.0, sin((y * 14.0 - uT * 2.6 + ola * 0.8) * 3.1416) * 0.5 + 0.5);
        float f = bandas * (1.0 - y) * smoothstep(0.0, 0.08, y) * uF;
        gl_FragColor = vec4(mix(vec3(0.5, 0.08, 1.2), vec3(1.6, 0.5, 2.4), ola) * f, 1.0); }` }));
  aura.frustumCulled = false; aura.renderOrder = 7; escena.add(aura);

  // ---------------- estado ----------------
  const K = { x: 0, z: 0, y: 0, alto: 0, rumbo: 0, vx: 0, vz: 0, vy: 0, estado: 'fuera', t: 0, vida: 60, fase: 0, k: 0, tg: 0, giro: 0, lado: 1,
    espera: 1.5, forjaCada: 9, forjaT: 4, herido: 0, destello: 0, tocado: null, duelo: false, persigue: false, auraF: 0, golpeDado: false, salida: 0, flota: 0, invulnerable: 0,
    // Lo que usa la partida (rival.js); con los valores de partida Karonte se porta igual que siempre:
    // ritmo multiplica sus esperas (0.7 = un 30 % más rápido), puro va de 0 (aura y hojas violetas) a 1 (sin aura,
    // hojas ámbar), rinde es la rodilla en tierra ya suavizada y rumboPaz hacia dónde mira cuando está en paz.
    ritmo: 1, puro: 0, rinde: 0, rumboPaz: 0 };
  // Avisos para quien dirige la pelea: choque() al chocar las hojas; sinVida() al quedarse sin vida (si devuelve
  // true, quien avisa decide qué pasa; si no, se repliega y vuelve con la vida llena, como siempre).
  const al = { choque: null, sinVida: null };
  cuerpo.visible = cabeza.visible = false; aura.visible = false;
  const hacia = () => Math.atan2(J.x - K.x, J.z - K.z);
  const dist = () => Math.hypot(J.x - K.x, J.z - K.z);
  const sueloEn = (x, z) => Math.max(mundo.altura(x, z), d.nivelAgua ?? -99);   // sobre el agua camina: es su magia
  const giroHacia = (obj, dt, v = 9) => { let a = obj - K.rumbo; a = Math.atan2(Math.sin(a), Math.cos(a)); K.rumbo += a * (1 - Math.exp(-dt * v)); };
  const poner = (estado) => { K.estado = estado; K.t = 0; };

  function aparecer(x, z, rumbo = null) {
    K.x = x; K.z = z; K.y = sueloEn(x, z); K.rumbo = rumbo ?? hacia(); K.vx = K.vz = 0; K.vida = 60; K.herido = 0;
    K.puro = 0; K.ritmo = 1; K.rinde = 0;                             // vuelve con su nota torcida, aunque antes estuviera en paz
    cuerpo.visible = cabeza.visible = true; aura.visible = true; poner('aparece');
    combate.explotar(x, K.y + 0.4, z, { col: VIOLETA, r: 1.6, dura: 0.7, ecos: false });
    combate.onda(x, z, 9, 11, { col: OSCURO });
    polvo.soltar(x, K.y + 0.05, z, 18, { fuerza: 1.4, abre: 3, sube: 1.1, radio: 0.6 });
    sonido.rugir && sonido.rugir(1.4);
  }
  function quitar() { cuerpo.visible = cabeza.visible = aura.visible = false; K.estado = 'fuera'; K.duelo = K.persigue = false; for (const e of estelas) { e.pts.length = 0; e.m.visible = false; } }
  // Forja: levanta los brazos, la tierra vibra con ondas oscuras y los golems se arman alrededor del héroe.
  let pendientes = [];
  function forjar(n = 5, tipos = ['eco', 'eco', 'bombo', 'volador']) {
    if (K.estado === 'fuera') return [];
    poner('forja'); K.vx = K.vz = 0;
    const salen = [];
    for (let i = 0; i < n; i++) {
      const a = hacia() + Math.PI + (i / Math.max(1, n - 1) - 0.5) * 4.2 + (Math.random() - 0.5) * 0.3, r = 4.5 + Math.random() * 3;
      salen.push({ tipo: tipos[i % tipos.length], x: J.x + Math.sin(a) * r, z: J.z + Math.cos(a) * r, cuando: 0.75 + i * 0.13 });
    }
    pendientes = pendientes.concat(salen);
    return salen;
  }
  function brotar(p) {
    const e = combate.nueva(p.tipo, p.x, p.z, 'karonte');
    e.estado = 'despertando'; e.t = -0.05; e.brota = true; e.despierta = 1; e.paciencia = 0.4 + Math.random() * 0.6;
    combate.explotar(e.x, mundo.altura(e.x, e.z) + 0.5, e.z, { col: [VIOLETA, OSCURO.map(v => v * 2.4), [2.6, 0.5, 1.8]][Math.floor(Math.random() * 3)], r: 0.9 + 0.3 * e.esc, ecos: false });
    polvo.soltar(e.x, mundo.altura(e.x, e.z) + 0.05, e.z, 10, { fuerza: 1.2, abre: 1.8, sube: 0.9, radio: 0.5 });
    return e;
  }

  // ---------------- choque de hojas y daño ----------------
  function choque() {
    const mx = (K.x + J.x) / 2, mz = (K.z + J.z) / 2, my = (K.y + J.y) / 2 + 1.25;
    chispas.soltar(mx, my, mz, 60, { fuerza: 0.35, abre: 9, sube: 3.2, vida: 0.7, radio: 0.15 });
    combate.explotar(mx, my, mz, { col: [2.6, 1.2, 3.2], r: 0.9, dura: 0.35, ecos: false });
    combate.onda(mx, mz, 6, 16, { col: [2.4, 1.6, 0.6] });
    C.sacude = Math.max(C.sacude, 0.8); C.freno = Math.max(C.freno, 0.09);
    const a = hacia(); J.vx += Math.sin(a) * 6; J.vz += Math.cos(a) * 6; K.vx -= Math.sin(a) * 8; K.vz -= Math.cos(a) * 8;
    sonido.impacto && sonido.impacto(2, 3);
    poner('retrocede'); K.vy = 4.5; K.invulnerable = 0.3;
    // Al final: así quien escucha puede cambiarle el estado (rendirlo) sin que esto lo pise.
    if (al.choque) { try { al.choque(); } catch (err) { console.error('karonte: choque', err); } }
  }
  function recibe(G) {
    if (K.invulnerable > 0) return;
    if (K.estado === 'tajo' && K.t > 0.12 && K.t < 0.40) { choque(); return; }
    K.vida -= (G.dano || 1) * 6; K.destello = 1; K.herido = 0.35; K.duele = 0.9; K.invulnerable = 0.22;
    const a = Math.atan2(K.x - J.x, K.z - J.z); K.vx += Math.sin(a) * 6; K.vz += Math.cos(a) * 6;
    chispas.soltar(K.x, K.y + 1.2, K.z, 26, { fuerza: 0.25, abre: 6, sube: 2.6, vida: 0.55, radio: 0.2 });
    combate.explotar(K.x, K.y + 1.2, K.z, { col: VIOLETA, r: 0.7, dura: 0.35, ecos: false });
    C.freno = Math.max(C.freno, 0.06); C.sacude = Math.max(C.sacude, 0.4);
    if (K.vida <= 0) {
      let decide = false;
      if (al.sinVida) { try { decide = al.sinVida() === true; } catch (err) { console.error('karonte: sinVida', err); } }
      if (decide) { K.vida = Math.max(0, K.vida); return; }        // quien avisa ya le puso estado (rendido, por ejemplo)
      K.vida = 60; poner('retrocede'); K.vy = 6; K.forjaT = K.forjaCada;                       // no cae: se repliega y vuelve
    }
    else poner('herido');
  }

  // ---------------- decidir ----------------
  function pensar(dt) {
    K.t += dt; K.invulnerable -= dt; K.destello = Math.max(0, K.destello - dt * 5);
    const dd = dist(), obj = hacia();
    let vx = 0, vz = 0, k = 0;
    // El héroe le pega: se mira la ventana activa del tajo y el ángulo de la hoja.
    const G = C.golpe;
    if (G && C.tg >= G.activo[0] && C.tg <= G.activo[1] + 0.02 && dd < 2.4 + (C.paso === 2 ? 0.4 : 0) && K.tocado !== G) {
      const frente = Math.sin(J.rumbo) * (K.x - J.x) + Math.cos(J.rumbo) * (K.z - J.z);
      // Rendido o en paz ya no pelea: Clave lo atraviesa sin hacerle nada.
      if (frente > -0.2 && K.estado !== 'aparece' && K.estado !== 'fuera' && K.estado !== 'rendido' && K.estado !== 'paz') { K.tocado = G; recibe(G); }
    }
    if (!G) K.tocado = null;
    for (let i = pendientes.length - 1; i >= 0; i--) { pendientes[i].cuando -= dt; if (pendientes[i].cuando <= 0) { brotar(pendientes[i]); pendientes.splice(i, 1); } }

    switch (K.estado) {
      case 'aparece':
        giroHacia(obj, dt, 4);
        if (K.t > 1.3) poner(K.duelo ? 'ronda' : 'quieto');
        break;
      case 'quieto':
        giroHacia(obj, dt, 3);
        if (K.duelo) poner('ronda');
        if (K.persigue) poner('persigue');
        break;
      case 'ronda': {                                                // de lado, a media distancia, sin quitarle los ojos de encima
        giroHacia(obj, dt, 8);
        const lejos = dd - 4.2, lat = K.lado * 2.4;
        const fx = Math.sin(obj), fz = Math.cos(obj);
        vx = fx * lejos * 1.6 + fz * lat; vz = fz * lejos * 1.6 - fx * lat;
        K.espera -= dt; K.forjaT -= dt;
        if (K.t > 1.4 && Math.random() < dt * 0.6) K.lado = -K.lado;
        if (K.forjaT <= 0) { K.forjaT = K.forjaCada; forjar(3 + Math.floor(Math.random() * 3)); }
        else if (K.espera <= 0) { K.espera = (1.4 + Math.random() * 1.4) * K.ritmo; poner('carga'); sonido.avisa && sonido.avisa(1.2); }
        if (!K.duelo) poner(K.persigue ? 'persigue' : 'quieto');
        break;
      }
      case 'carga': {                                                // embestida
        giroHacia(obj, dt, 14);
        const v = K.t < 0.18 ? 2 : 12.5;
        vx = Math.sin(K.rumbo) * v; vz = Math.cos(K.rumbo) * v;
        if (K.t > 0.18 && Math.random() < 0.6) polvo.soltar(K.x, K.y + 0.05, K.z, 1, { fuerza: 0.8, abre: 1, sube: 0.4 });
        if (dd < 1.75 || K.t > 1.1) { poner('tajo'); K.golpeDado = false; }
        break;
      }
      case 'tajo': {                                                 // dos hojas: de arriba a la derecha y de la izquierda abajo
        giroHacia(obj, dt, 6);
        const avance = K.t < 0.28 ? 4 : 0;
        vx = Math.sin(K.rumbo) * avance; vz = Math.cos(K.rumbo) * avance;
        if (!K.golpeDado && K.t > 0.22 && K.t < 0.40 && dd < 2.3) {
          K.golpeDado = true;
          const heroeCorta = C.golpe && C.tg > C.golpe.activo[0] - 0.08 && C.tg < C.golpe.activo[1] + 0.05;
          if (heroeCorta || C.esquiva > 0.05) { if (heroeCorta) choque(); }
          else combate.recibir(14, K.x, K.z);
        }
        if (K.t > 0.62) { poner('retrocede'); K.vy = 4; const a = obj + Math.PI; K.vx = Math.sin(a) * 7; K.vz = Math.cos(a) * 7; }
        break;
      }
      case 'retrocede':
        giroHacia(obj, dt, 6);
        if (K.t > 0.55 && K.alto <= 0.001) poner(K.duelo ? 'ronda' : K.persigue ? 'persigue' : 'quieto');
        break;
      case 'herido':
        if (K.t > 0.38) poner(K.duelo ? 'ronda' : 'quieto');
        break;
      case 'forja':
        giroHacia(obj, dt, 3);
        if (K.t < 1.4 && Math.floor(K.t / 0.35) !== Math.floor((K.t - dt) / 0.35)) {
          combate.onda(K.x, K.z, 12, 9, { col: OSCURO });
          C.sacude = Math.max(C.sacude, 0.22);
        }
        if (K.t > 1.7) poner(K.duelo ? 'ronda' : K.persigue ? 'persigue' : 'quieto');
        break;
      case 'persigue': {                                             // va tras el héroe sin alcanzarlo del todo
        giroHacia(obj, dt, 7);
        const v = Math.max(0, Math.min(J.velocidad + 1.5, 10.5)) * acotar((dd - 3.5) / 2, 0, 1.2);
        vx = Math.sin(K.rumbo) * v; vz = Math.cos(K.rumbo) * v;
        if (!K.persigue) poner(K.duelo ? 'ronda' : 'quieto');
        break;
      }
      case 'rendido':                                                // rodilla en tierra: ni ataca ni se mueve
        break;
      case 'paz':                                                    // quieto; si el héroe se acerca, lo mira
        giroHacia(dd < 7 ? obj : K.rumboPaz, dt, 1.5);
        break;
    }
    K.rinde += ((K.estado === 'rendido' ? 1 : 0) - K.rinde) * (1 - Math.exp(-dt * (K.estado === 'rendido' ? 5 : 2.2)));
    // velocidad: lo pedido más el empuje que se apaga
    const fr = Math.exp(-dt * 6);
    K.vx = K.vx * fr + vx * (1 - fr) * (K.estado === 'carga' ? 3 : 1); K.vz = K.vz * fr + vz * (1 - fr) * (K.estado === 'carga' ? 3 : 1);
    if (K.estado === 'carga') { K.vx = vx; K.vz = vz; }
    K.x += K.vx * dt; K.z += K.vz * dt;
    // nunca dentro del héroe
    const d2 = dist();
    if (d2 < 0.95 && d2 > 1e-4) { const p = (0.95 - d2) / d2; K.x -= (J.x - K.x) * p; K.z -= (J.z - K.z) * p; }
    // altura: salto hacia atrás y la forja lo levanta un poco
    if (K.vy !== 0 || K.alto > 0) { K.vy -= 18 * dt; K.alto = Math.max(0, K.alto + K.vy * dt); if (K.alto === 0) K.vy = 0; }
    K.flota += ((K.estado === 'forja' ? 0.35 : 0) - K.flota) * (1 - Math.exp(-dt * 4));
    const sp = Math.hypot(K.vx, K.vz);
    k = Math.min(1.25, sp / 7.5);
    K.k += (k - K.k) * (1 - Math.exp(-dt * 8));
    K.fase += dt * (1.6 + 4.6 * Math.min(1, K.k)) * (K.k > 0.04 ? 1 : 0);
    const suelo = sueloEn(K.x, K.z);
    K.y = suelo + K.alto + K.flota + (K.estado === 'aparece' ? -1.9 * (1 - suavizar(0, 0.9, K.t)) : 0);
  }

  // ---------------- posar ----------------
  const lerp = (a, b, t) => a + (b - a) * t;
  function posar(t) {
    const p = K.fase, s = Math.sin(p), c = Math.cos(p), k = K.k, trote = Math.min(1, k * 1.6);
    const respiro = Math.sin(t * 1.9) * (1 - Math.min(1, k));
    // guardia: rodillas dobladas, hombros abiertos, hojas bajas hacia afuera
    const guardia = K.estado === 'ronda' || K.estado === 'quieto' || K.estado === 'persigue' ? 1 : 0;
    raiz.position.y = alturaCadera - 0.045 * k * Math.cos(2 * p) - 0.02 * k - 0.06 * guardia * (1 - trote);
    raiz.rotation.set(0.14 * k, 0.11 * trote * s, 0.03 * trote * c);
    H.columna.rotation.set(0.06 * k + 0.012 * respiro, -0.09 * trote * s, 0);
    H.pecho.rotation.set(0.05 * k + 0.02 * respiro - 0.05 * guardia, -0.14 * trote * s, 0);
    H.cabeza.rotation.set(-0.16 * k + 0.06 * guardia, 0.12 * trote * s, 0);
    const z = 0.34 + 0.42 * k, ai = Math.max(0, -c), ad = Math.max(0, c), cede = 0.5 * Math.min(1, k) + 0.25 * guardia;
    H.muslo_i.rotation.set(trote * (-0.12 * k - z * s) - 0.5 * cede * ai - 0.18 * guardia, 0, -0.06 * guardia);
    H.muslo_d.rotation.set(trote * (-0.12 * k + z * s) - 0.5 * cede * ad - 0.18 * guardia, 0, 0.06 * guardia);
    H.rodilla_i.rotation.x = trote * (0.12 + (0.55 + 0.75 * k) * Math.max(0, c) ** 1.2) + cede * ai + 0.36 * guardia;
    H.rodilla_d.rotation.x = trote * (0.12 + (0.55 + 0.75 * k) * Math.max(0, -c) ** 1.2) + cede * ad + 0.36 * guardia;
    H.pie_i.rotation.x = trote * (0.10 - 0.30 * s) - 0.18 * guardia; H.pie_d.rotation.x = trote * (0.10 + 0.30 * s) - 0.18 * guardia;
    const braceo = 0.30 + 0.55 * Math.min(1.15, k);
    H.hombro_i.rotation.set(trote * braceo * s * 0.6 - 0.25 * guardia, 0, -0.10 * trote - 0.38 * guardia);
    H.hombro_d.rotation.set(-trote * braceo * s * 0.6 - 0.25 * guardia, 0, 0.10 * trote + 0.38 * guardia);
    H.codo_i.rotation.set(-trote * 0.6 - 0.45 * guardia, 0, 0); H.codo_d.rotation.set(-trote * 0.6 - 0.45 * guardia, 0, 0);
    H.mano_i.rotation.set(0.3 * guardia, 0, 0); H.mano_d.rotation.set(0.3 * guardia, 0, 0);

    if (K.estado === 'carga') {                                      // hojas atrás, cuerpo tendido
      const e = suavizar(0, 0.18, K.t);
      raiz.rotation.x += 0.28 * e; H.pecho.rotation.x += 0.12 * e; H.cabeza.rotation.x -= 0.3 * e;
      H.hombro_i.rotation.set(lerp(H.hombro_i.rotation.x, 0.9, e), 0, -0.55 * e); H.hombro_d.rotation.set(lerp(H.hombro_d.rotation.x, 0.9, e), 0, 0.55 * e);
      H.codo_i.rotation.x = H.codo_d.rotation.x = -0.25;
    }
    if (K.estado === 'tajo') {                                       // cruce en X: sube, cruza, abre
      const u = K.t, alza = suavizar(0, 0.16, u) * (1 - suavizar(0.18, 0.30, u)), corta = suavizar(0.16, 0.32, u), vuelve = suavizar(0.42, 0.62, u);
      const g = (1 - vuelve);
      H.columna.rotation.y += (0.35 * alza - 0.55 * corta) * g; H.pecho.rotation.y += (0.3 * alza - 0.5 * corta) * g;
      H.pecho.rotation.x += (-0.25 * alza + 0.35 * corta) * g; raiz.rotation.x += 0.22 * corta * g;
      H.cabeza.rotation.y -= (0.3 * alza - 0.5 * corta) * 0.8 * g;
      H.hombro_d.rotation.set(lerp(-2.6, 0.2, corta) * g, 0, lerp(0.3, -0.9, corta) * g);
      H.hombro_i.rotation.set(lerp(-1.9, 0.5, corta) * g, 0, lerp(-0.2, 0.9, corta) * g);
      H.codo_d.rotation.x = H.codo_i.rotation.x = -0.25 * g;
      H.muslo_d.rotation.x -= 0.5 * corta * g; H.rodilla_d.rotation.x += 0.5 * corta * g; H.rodilla_i.rotation.x += 0.35 * corta * g;
    }
    if (K.estado === 'forja' || K.estado === 'aparece') {            // brazos al cielo, pecho abierto
      const e = K.estado === 'forja' ? suavizar(0, 0.3, K.t) * (1 - suavizar(1.4, 1.7, K.t)) : suavizar(0.3, 1.0, K.t) * (1 - suavizar(1.0, 1.3, K.t));
      H.hombro_i.rotation.set(lerp(H.hombro_i.rotation.x, -2.7, e), 0, lerp(H.hombro_i.rotation.z, -0.5, e));
      H.hombro_d.rotation.set(lerp(H.hombro_d.rotation.x, -2.7, e), 0, lerp(H.hombro_d.rotation.z, 0.5, e));
      H.codo_i.rotation.x = lerp(H.codo_i.rotation.x, -0.15, e); H.codo_d.rotation.x = lerp(H.codo_d.rotation.x, -0.15, e);
      H.pecho.rotation.x -= 0.25 * e; H.cabeza.rotation.x -= 0.35 * e;
      H.muslo_i.rotation.x = lerp(H.muslo_i.rotation.x, -0.1, e); H.muslo_d.rotation.x = lerp(H.muslo_d.rotation.x, 0.15, e);
      H.rodilla_i.rotation.x = lerp(H.rodilla_i.rotation.x, 0.35, e); H.rodilla_d.rotation.x = lerp(H.rodilla_d.rotation.x, 0.25, e);
    }
    if (K.estado === 'retrocede' || K.alto > 0) {
      const e = Math.min(1, K.alto * 1.5 + 0.3);
      H.muslo_i.rotation.x -= 0.7 * e; H.muslo_d.rotation.x -= 0.4 * e; H.rodilla_i.rotation.x += 1.1 * e; H.rodilla_d.rotation.x += 0.8 * e;
      H.hombro_i.rotation.z -= 0.6 * e; H.hombro_d.rotation.z += 0.6 * e; H.pecho.rotation.x -= 0.15 * e;
    }
    if (K.estado === 'herido') { const e = Math.sin(Math.min(1, K.t / 0.38) * Math.PI); H.pecho.rotation.x -= 0.4 * e; H.cabeza.rotation.x -= 0.35 * e; raiz.rotation.x -= 0.15 * e; }
    if (K.estado === 'paz') {                                        // de pie, hombros sueltos, las hojas colgando hacia el suelo
      H.hombro_i.rotation.z -= 0.10; H.hombro_d.rotation.z += 0.10; H.codo_i.rotation.x -= 0.12; H.codo_d.rotation.x -= 0.12;
    }
    if (K.rinde > 0.001) {                                           // una rodilla en tierra, la cabeza baja, las hojas al suelo
      const e = K.rinde;                                             // (el mismo esqueleto que el héroe: la pose de su caída)
      raiz.position.y -= 0.44 * e; raiz.rotation.x = lerp(raiz.rotation.x, 0.06, e);
      H.columna.rotation.x += 0.22 * e; H.pecho.rotation.x += 0.10 * e; H.cabeza.rotation.x += 0.34 * e;
      H.muslo_i.rotation.x = lerp(H.muslo_i.rotation.x, -1.5, e); H.rodilla_i.rotation.x = lerp(H.rodilla_i.rotation.x, 1.6, e);
      H.muslo_d.rotation.x = lerp(H.muslo_d.rotation.x, 0.05, e); H.rodilla_d.rotation.x = lerp(H.rodilla_d.rotation.x, 1.55, e);
      H.pie_i.rotation.x = lerp(H.pie_i.rotation.x, -0.1, e); H.pie_d.rotation.x = lerp(H.pie_d.rotation.x, 0.7, e);
      H.hombro_i.rotation.set(lerp(H.hombro_i.rotation.x, -0.35, e), 0, lerp(H.hombro_i.rotation.z, -0.16, e));
      H.hombro_d.rotation.set(lerp(H.hombro_d.rotation.x, -0.35, e), 0, lerp(H.hombro_d.rotation.z, 0.16, e));
      H.codo_i.rotation.x = lerp(H.codo_i.rotation.x, -0.5, e); H.codo_d.rotation.x = lerp(H.codo_d.rotation.x, -0.5, e);
      H.mano_i.rotation.x = lerp(H.mano_i.rotation.x, 0.2, e); H.mano_d.rotation.x = lerp(H.mano_d.rotation.x, 0.2, e);
    }
  }
  // Resortes en la espalda y el cuello, como los del héroe: el cuerpo sigue a la pose con retraso.
  const RES = [['columna', 24, 0.55], ['pecho', 20, 0.48], ['cabeza', 16, 0.40]].map(([n, w, z]) => ({ h: H[n], w, z, x: 0, vx: 0, y: 0, vy: 0, zz: 0, vz: 0, listo: false }));
  function muelles(dt) {
    for (const r of RES) {
      const ox = r.h.rotation.x, oy = r.h.rotation.y, oz = r.h.rotation.z;
      if (!r.listo) { r.x = ox; r.y = oy; r.zz = oz; r.listo = true; continue; }
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        r.vx += (r.w * r.w * (ox - r.x) - 2 * r.z * r.w * r.vx) * h; r.x += r.vx * h;
        r.vy += (r.w * r.w * (oy - r.y) - 2 * r.z * r.w * r.vy) * h; r.y += r.vy * h;
        r.vz += (r.w * r.w * (oz - r.zz) - 2 * r.z * r.w * r.vz) * h; r.zz += r.vz * h;
      }
      const w = K.estado === 'tajo' ? 0.35 : 1;
      r.h.rotation.x = ox + (r.x - ox) * w; r.h.rotation.y = oy + (r.y - oy) * w; r.h.rotation.z = oz + (r.zz - oz) * w;
    }
  }
  const vSuave = V(), vVel = V(), vObj = V(), vDif = V(), q = new THREE.Quaternion();
  function viento(dt) {                                              // mismas cuentas de siempre, sin crear vectores por cuadro
    vObj.copy(vientoAire); vObj.x -= K.vx * 0.16; vObj.y += (K.alto > 0 ? -K.vy * 0.07 : 0) + 0.04 + 0.25 * K.auraF; vObj.z -= K.vz * 0.16;
    vVel.addScaledVector(vDif.copy(vSuave).sub(vObj), -90 * dt).multiplyScalar(Math.exp(-dt * 9)); vSuave.addScaledVector(vVel, dt);
    vientoCabeza.value.copy(vSuave).applyQuaternion(H.cabeza.getWorldQuaternion(q).invert());
    vientoCuerpo.value.copy(vSuave).applyQuaternion(cuerpo.getWorldQuaternion(q).invert());
  }

  // Hojas, filo, gemas y estela: de violeta (puro = 0) a ámbar (puro = 1). Solo se recalcula cuando cambia.
  const cFiloV = new THREE.Color(...FILO_V), cFiloA = new THREE.Color(...FILO_A);
  const cAceroV = new THREE.Color(0x2a1640), cAceroA = new THREE.Color(0x3a2610), cEmV = new THREE.Color(0x3c0f78), cEmA = new THREE.Color(0x8a4a0c);
  const vEstV = V(...ESTELA_V), vEstA = V(...ESTELA_A);
  let puroVisto = 0;
  function colorear(p) {
    puroVisto = p;
    filoM.color.copy(cFiloV).lerp(cFiloA, p); acero.color.copy(cAceroV).lerp(cAceroA, p); acero.emissive.copy(cEmV).lerp(cEmA, p);
    for (const e of estelas) e.m.material.uniforms.uCol.value.copy(vEstV).lerp(vEstA, p);
  }

  function avanzar(dt, t) {
    if (K.estado === 'fuera' || !dt) { pintarEstelas(false); return; }
    pensar(dt);
    cuerpo.position.set(K.x, K.y, K.z); cuerpo.rotation.y = K.rumbo; cuerpo.updateMatrixWorld(true);
    posar(t); muelles(dt); cuerpo.updateMatrixWorld(true);
    viento(dt);
    pintarEstelas(K.estado === 'tajo' && K.t > 0.14 && K.t < 0.40);
    // el aura crece con la forja y late con la pelea
    const af = K.estado === 'forja' ? 1 : K.estado === 'aparece' ? 1 - suavizar(0.6, 1.3, K.t) : 0.12;
    K.auraF += (af - K.auraF) * (1 - Math.exp(-dt * 5));
    // Purificar: el aura (su nota torcida) sube, se abre y se apaga; con puro = 0 todo queda como siempre.
    const p = K.puro, sube = p * p * 2.8, abre = 1 + 0.9 * p, apaga = (1 - p) * (1 - p);
    aura.visible = cuerpo.visible && p < 0.995;
    aura.position.set(K.x, K.y - K.flota + 1.15 + sube, K.z); aura.scale.set((0.62 + 0.55 * K.auraF) * abre, 1 + 0.6 * p, (0.62 + 0.55 * K.auraF) * abre); aura.material.uniforms.uF.value = (0.10 + 0.55 * K.auraF) * apaga;
    if (p !== puroVisto) colorear(p);
    // La cara acusa el golpe enseguida y tarda en recomponerse.
    K.duele = Math.max(0, (K.duele || 0) - dt); const duele = K.duele > 0 || K.estado === 'herido' ? 1 : 0;
    dolor.value += (duele - dolor.value) * (1 - Math.exp(-dt * (duele > dolor.value ? 30 : 5)));
    acero.emissiveIntensity = 0.55 + 1.6 * K.destello + (K.estado === 'tajo' ? 1.0 : 0);
    if (K.estado === 'forja' && Math.random() < dt * 30) chispas.soltar(K.x + (Math.random() - 0.5), K.y + 1.6 + Math.random() * 0.8, K.z + (Math.random() - 0.5), 1, { fuerza: 0.2, abre: 1.5, sube: 3, vida: 0.9 });
  }

  return { K, H, cuerpo, cabeza, espadas, aparecer, quitar, forjar, avanzar, choque, al,
    // ---- para la partida (rival.js); quien no los llama no nota nada ----
    // Rodilla en tierra: deja de atacar y Clave ya no lo toca. rendir(false) lo pone de pie en guardia.
    rendir(si = true) {
      if (K.estado === 'fuera') return;
      if (si) { K.duelo = K.persigue = false; pendientes.length = 0; K.vx = K.vz = 0; poner('rendido'); }
      else if (K.estado === 'rendido') poner('quieto');
    },
    // En paz: quieto, sin aura, hojas ámbar y bajas. Con x, z lo deja ahí sin destello (para el Mirador al cargar).
    paz(si = true, x, z, rumbo) {
      if (!si) { if (K.estado === 'paz') poner('quieto'); return; }
      if (x !== undefined) { K.x = x; K.z = z; K.y = sueloEn(x, z); }
      if (rumbo !== undefined) K.rumbo = rumbo;
      K.rumboPaz = K.rumbo; K.duelo = K.persigue = false; pendientes.length = 0; K.vx = K.vz = K.vy = 0; K.alto = 0; K.vida = 60; K.puro = 1;
      cuerpo.visible = cabeza.visible = true; poner('paz');
    },
    ritmo(f = 1) { K.ritmo = f; },                                   // 0.7: sus esperas duran un 30 % menos
    purificar(p) { K.puro = Math.min(1, Math.max(0, p)); },          // 0 aura y hojas violetas … 1 sin aura, hojas ámbar
    olvidarForja() { pendientes.length = 0; },                       // los golems que iban a brotar ya no brotan
    duelo(si = true) { K.duelo = si; if (si) { K.persigue = false; K.espera = 0.8 * K.ritmo; } },
    perseguir(si = true) { K.persigue = si; if (si) K.duelo = false; },
    atacar() { if (K.estado !== 'fuera') { poner('carga'); K.espera = 1.6; } },
    ir(x, z, rumbo) { K.x = x; K.z = z; if (rumbo !== undefined) K.rumbo = rumbo; } };
}
