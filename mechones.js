// Mechones con física: pelo y colas de tela que se mueven de verdad.
// Cada mechón es una cinta de pocos puntos (Verlet): la raíz va pegada a un hueso, el resto tiene peso,
// inercia, viento y un resorte suave hacia su forma de reposo (el peinado). No atraviesa la cabeza ni la espalda.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Raíces de pelo sacadas de la propia cabeza: vértices cuyo color en la textura pasa el filtro.
export function raicesDePelo(geo, textura, filtro, { cuantas = 160, desplaza = V(), semilla = 3 } = {}) {
  const img = textura.image, w = img.width, h = img.height;
  const lienzo = document.createElement('canvas'); lienzo.width = w; lienzo.height = h;
  const cx = lienzo.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, w, h).data;
  const pos = geo.attributes.position, uv = geo.attributes.uv, nor = geo.attributes.normal, cand = [];
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), x = Math.min(w - 1, Math.max(0, Math.floor(u * w))), y = Math.min(h - 1, Math.max(0, Math.floor((1 - v) * h)));
    const k = (y * w + x) * 4, c = [px[k] / 255, px[k + 1] / 255, px[k + 2] / 255];
    const p = V(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (filtro(c, p)) cand.push({ p: p.add(desplaza), n: V(nor.getX(i), nor.getY(i), nor.getZ(i)).normalize(), c });
  }
  let s = semilla; const azar = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const salen = [];
  // repartidas: se toma una de cada tramo, no las primeras
  for (let i = 0; i < Math.min(cuantas, cand.length); i++) salen.push(cand[Math.floor((i + azar()) / Math.min(cuantas, cand.length) * cand.length) % cand.length]);
  return salen;
}

export function crearMechones({ escena, hueso, mechones, segmentos = 5, viento, camara, esferas = [], mapa = null }) {
  const n = segmentos + 1, total = mechones.length;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(total * n * 2 * 3), col = new Float32Array(total * n * 2 * 3), uvs = new Float32Array(total * n * 2 * 2), idx = [];
  mechones.forEach((m, i) => {
    for (let k = 0; k < n; k++) {
      const v = (i * n + k) * 2, sombra = 0.72 + 0.28 * (k / segmentos);          // la raíz, más oscura
      for (let j = 0; j < 2; j++) { col.set(m.color.map(c => c * sombra), (v + j) * 3); uvs.set([j, k / segmentos], (v + j) * 2); }
      if (k < segmentos) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(total * n * 2 * 3), 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.25, transparent: false, alphaTest: 0.5 });
  // borde de la cinta afinado hacia la punta: se descarta lo que queda fuera de una punta de lanza
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
      { float ancho = 1.0 - 0.85 * vUv2.y; if (abs(vUv2.x - 0.5) * 2.0 > ancho) discard; }`)
      .replace('#include <common>', '#include <common>\nvarying vec2 vUv2;');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vUv2;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUv2 = uv;');
  };
  mat.customProgramCacheKey = () => 'mechones';
  const malla = new THREE.Mesh(geo, mat);
  malla.frustumCulled = false; malla.castShadow = false; malla.renderOrder = -28;
  escena.add(malla);

  // estado: puntos en el mundo, anteriores, y la forma de reposo en el espacio del hueso
  const P = mechones.map(m => {
    const reposo = [];
    for (let k = 0; k < n; k++) {
      const t = k / segmentos, d = m.dir.clone().addScaledVector(V(0, -1, 0), m.cae * t * t).normalize();
      reposo.push(k === 0 ? m.raiz.clone() : reposo[k - 1].clone().addScaledVector(d, m.largo / segmentos));
    }
    return { m, reposo, x: reposo.map(p => p.clone()), x0: reposo.map(p => p.clone()), largoSeg: m.largo / segmentos, listo: false, radio: 0 };
  });
  const centro = esferas[0] ? esferas[0].c : V();
  for (const s of P) s.radio = s.m.raiz.distanceTo(centro) + 0.004;
  const mw = new THREE.Matrix4(), q = new THREE.Quaternion(), a = V(), b = V(), t = V(), lado = V(), ojo = V(), g = V(0, -9.8, 0), vw = V(), cen = V();
  const esfMundo = esferas.map(e => ({ c: V(), r: e.r }));
  function avanzar(dt) {
    if (!malla.visible) return;
    hueso.updateWorldMatrix(true, false); mw.copy(hueso.matrixWorld); hueso.getWorldQuaternion(q);
    esferas.forEach((e, i) => esfMundo[i].c.copy(e.c).applyMatrix4(mw));
    cen.copy(centro).applyMatrix4(mw);
    const h = Math.min(dt, 1 / 30), sub = 2, hs = h / sub;
    vw.copy(viento ? viento() : V());
    for (const s of P) {
      const R = s.reposo.map(p => p.clone().applyMatrix4(mw));
      if (!s.listo || !dt) { for (let k = 0; k < n; k++) { s.x[k].copy(R[k]); s.x0[k].copy(R[k]); } s.listo = true; continue; }
      for (let paso = 0; paso < sub; paso++) {
        s.x[0].copy(R[0]); s.x0[0].copy(R[0]);
        for (let k = 1; k < n; k++) {
          const x = s.x[k], x0 = s.x0[k];
          a.subVectors(x, x0).multiplyScalar(1 - s.m.freno);                     // inercia con algo de aire que frena
          b.copy(g).multiplyScalar(s.m.peso).addScaledVector(vw, s.m.vuela * (0.7 + 0.6 * Math.sin(k * 1.7 + s.m.fase + performance.now() * 0.011)));
          b.addScaledVector(t.subVectors(R[k], x), s.m.rigidez);                 // vuelve hacia el peinado
          x0.copy(x); x.add(a).addScaledVector(b, hs * hs);
        }
        for (let it = 0; it < 3; it++) for (let k = 1; k < n; k++) {             // largo de cada tramo
          t.subVectors(s.x[k], s.x[k - 1]); const d = t.length() || 1e-6;
          s.x[k].addScaledVector(t, (s.largoSeg - d) / d * (k === 1 ? 1 : 0.5));
          if (k > 1) s.x[k - 1].addScaledVector(t, -(s.largoSeg - d) / d * 0.5);
        }
        for (let k = 1; k < n; k++) {                                            // fuera de la cabeza y de la espalda
          if (esfMundo[0]) { t.subVectors(s.x[k], esfMundo[0].c); const d = t.length(), r = Math.max(esfMundo[0].r, s.radio); if (d < r) s.x[k].addScaledVector(t, (r - d) / (d || 1e-6)); }
          for (let e = 1; e < esfMundo.length; e++) { t.subVectors(s.x[k], esfMundo[e].c); const d = t.length(); if (d < esfMundo[e].r) s.x[k].addScaledVector(t, (esfMundo[e].r - d) / (d || 1e-6)); }
        }
      }
    }
    // cintas mirando a la cámara
    camara.getWorldPosition(ojo);
    P.forEach((s, i) => {
      for (let k = 0; k < n; k++) {
        const p = s.x[k]; t.subVectors(s.x[Math.min(n - 1, k + 1)], s.x[Math.max(0, k - 1)]).normalize();
        lado.crossVectors(t, b.subVectors(ojo, p)).normalize().multiplyScalar(s.m.ancho * 0.5);
        const v = (i * n + k) * 2;
        pos[v * 3] = p.x - lado.x; pos[v * 3 + 1] = p.y - lado.y; pos[v * 3 + 2] = p.z - lado.z;
        pos[v * 3 + 3] = p.x + lado.x; pos[v * 3 + 4] = p.y + lado.y; pos[v * 3 + 5] = p.z + lado.z;
      }
    });
    // Normal de cada punto = hacia fuera de la cabeza: el mechón se ilumina como el pelo pintado de al lado.
    // Con la normal de la cinta, cada mechón de canto al sol se veía blanco.
    const nor = geo.attributes.normal.array;
    for (let v = 0; v < pos.length; v += 3) { t.set(pos[v] - cen.x, pos[v + 1] - cen.y, pos[v + 2] - cen.z).normalize(); nor[v] = t.x; nor[v + 1] = t.y; nor[v + 2] = t.z; }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
  }
  return { malla, avanzar, set visible(v) { malla.visible = v; }, get visible() { return malla.visible; } };
}
