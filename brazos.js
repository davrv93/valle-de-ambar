// Brazos modelados aparte, pegados rígidos a los huesos.
//
// Los brazos que salen de TripoSR en pose A vienen fundidos con el torso a la altura de la axila y planos
// (4 cm de ancho por 10 de fondo, medido): con cualquier peso que se les dé, al bracear se estiran en una
// placa clara. Aquí se quitan de la malla y se arman con piezas simples que no se deforman: deltoides,
// brazo desnudo, codo, brazal de cuero con correas y guante sin dedos con el pulgar aparte. Cada pieza
// cuelga de su hueso (hombro, codo, mano), así que gira con él tal cual, como un muñeco articulado.
// Los colores se leen de la propia textura del héroe (la foto de frente), para que empalmen con el resto.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Qué triángulos son del brazo: los que tienen más de la mitad de su peso en hombro, codo o mano y quedan
// por debajo del hombrera. Los vértices de torso que aún tenían algo de brazo pasan enteros al pecho.
export function quitarBrazos(geo, nombres, yHombro) {
  const id = n => nombres.indexOf(n);
  const deBrazo = new Set(['hombro_i', 'codo_i', 'mano_i', 'hombro_d', 'codo_d', 'mano_d'].map(id)), pecho = id('pecho');
  const h = geo.attributes.skinIndex, w = geo.attributes.skinWeight, pos = geo.attributes.position, n = pos.count;
  const brazo = new Float32Array(n);
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) if (deBrazo.has(h.getComponent(v, k))) brazo[v] += w.getComponent(v, k);
  const ind = geo.index.array, quedan = [];
  for (let i = 0; i < ind.length; i += 3) {
    const a = ind[i], b = ind[i + 1], c = ind[i + 2];
    const fuera = Math.min(brazo[a], brazo[b], brazo[c]) > 0.35 && Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) < yHombro + 0.005;
    if (!fuera) quedan.push(a, b, c);
  }
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(quedan), 1));
  // el resto no se estira: lo que quedaba del brazo se lo lleva el pecho
  for (let v = 0; v < n; v++) {
    if (brazo[v] <= 0) continue;
    for (let k = 0; k < 4; k++) if (deBrazo.has(h.getComponent(v, k))) { h.setComponent(v, k, pecho); }
  }
  h.needsUpdate = true;
  return (ind.length - quedan.length) / 3;
}

// Color mediano de la textura en los vértices de un hueso que miran de frente, entre dos alturas.
function colorDe(geo, img, nombres, hueso, y0, y1) {
  const lienzo = document.createElement('canvas'), W = img.width, Hh = img.height; lienzo.width = W; lienzo.height = Hh;
  const cx = lienzo.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, W, Hh).data;
  const h = geo.attributes.skinIndex, w = geo.attributes.skinWeight, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, k0 = nombres.indexOf(hueso);
  const r = [], g = [], b = [];
  for (let v = 0; v < pos.count; v++) {
    let m = 0; for (let k = 0; k < 4; k++) if (h.getComponent(v, k) === k0) m += w.getComponent(v, k);
    if (m < 0.6 || nor.getZ(v) < 0.55 || pos.getY(v) < y0 || pos.getY(v) > y1) continue;
    const x = Math.min(W - 1, Math.floor(uv.getX(v) * W)), y = Math.min(Hh - 1, Math.floor((1 - uv.getY(v)) * Hh)), i = (y * W + x) * 4;
    r.push(px[i]); g.push(px[i + 1]); b.push(px[i + 2]);
  }
  const med = a => { a.sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 128; };
  return [med(r), med(g), med(b)];
}

// Textura de 512×128 en tres franjas: piel, brazal y guante. Detalle pintado (correas, costuras, remaches).
function lienzoBrazo(piel, cuero, guante) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d'), css = (a, f = 1) => `rgb(${a.map(v => Math.round(Math.min(255, v * f))).join(',')})`;
  // piel: algo más clara arriba (luz del hombro), sin brillo
  let gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, css(piel, 1.06)); gr.addColorStop(1, css(piel, 0.93));
  x.fillStyle = gr; x.fillRect(0, 0, 170, 128);
  // brazal: cuero con tres correas, costura arriba y abajo y remaches
  x.fillStyle = css(cuero); x.fillRect(170, 0, 172, 128);
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; x.fillRect(170 + Math.random() * 172, Math.random() * 128, 2, 2); }
  for (const y of [22, 62, 100]) {
    x.fillStyle = css(cuero, 0.62); x.fillRect(170, y, 172, 10);
    x.fillStyle = css(cuero, 1.25); x.fillRect(170, y, 172, 2);
    x.fillStyle = 'rgb(150,140,128)'; for (let k = 0; k < 4; k++) x.fillRect(180 + k * 42, y + 3, 4, 4);
  }
  x.strokeStyle = css(cuero, 1.4); x.setLineDash([3, 4]); x.lineWidth = 1.2;
  for (const y of [5, 123]) { x.beginPath(); x.moveTo(170, y); x.lineTo(342, y); x.stroke(); }
  // guante: cuero oscuro, nudillos marcados
  x.fillStyle = css(guante); x.fillRect(342, 0, 170, 128);
  x.fillStyle = css(guante, 0.7); for (let k = 0; k < 4; k++) x.fillRect(350 + k * 40, 90, 30, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Una pieza: tubo cónico de `largo` a lo largo de +dir, en el espacio del hueso, con la franja u0..u1.
function tubo(r0, r1, largo, u0, u1, { lados = 20, anillos = 6, aplana = 1, comba = 0 } = {}) {
  const g = new THREE.CylinderGeometry(1, 1, 1, lados, anillos, false);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i);                                         // 0 arriba (articulación), 1 abajo
    const r = r0 + (r1 - r0) * t, abult = 1 + comba * Math.sin(Math.PI * Math.min(1, t * 1.25));   // músculo
    p.setXYZ(i, p.getX(i) * r * abult, -t * largo, p.getZ(i) * r * aplana * abult);
    uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), uv.getY(i));
  }
  g.computeVertexNormals();
  return g;
}
function bola(r, u, { aplana = 1 } = {}) {
  const g = new THREE.SphereGeometry(r, 18, 12);
  g.scale(1, 1, aplana);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u + 0.01 * uv.getX(i), 0.3 + 0.4 * uv.getY(i));
  return g;
}

export function crearBrazos({ geo, img, nombres, H, material, alto = 1.75 }) {
  const yHombro = H.hombro_i.getWorldPosition(V()).y;
  // la piel del brazo en la foto de frente sale lavada por la luz; se acerca al tono de la cara
  const piel = colorDe(geo, img, nombres, 'hombro_i', yHombro - 0.26, yHombro - 0.07).map((v, i) => 0.45 * v + 0.55 * [176, 128, 104][i]);
  const cuero = colorDe(geo, img, nombres, 'codo_i', yHombro - 0.52, yHombro - 0.35);
  const guante = colorDe(geo, img, nombres, 'mano_i', 0, yHombro - 0.60);
  const mat = material(lienzoBrazo(piel, cuero, guante));
  const piezas = [];
  const pegar = (hueso, g, hacia, extra = null) => {
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = -30;
    if (hacia) m.quaternion.setFromUnitVectors(V(0, -1, 0), hacia.clone().normalize());
    if (extra) extra(m);
    hueso.add(m); piezas.push(m); return m;
  };
  for (const s of ['i', 'd']) {
    const hombro = H['hombro_' + s], codo = H['codo_' + s], mano = H['mano_' + s];
    const dBrazo = codo.position.clone(), dAnte = mano.position.clone(), lBrazo = dBrazo.length(), lAnte = dAnte.length();
    const k = alto / 1.75;
    // deltoides bajo la hombrera y brazo desnudo con algo de bíceps
    pegar(hombro, bola(0.052 * k, 0.02, { aplana: 0.9 }), null, m => m.position.set(0, -0.012, 0));
    pegar(hombro, tubo(0.047 * k, 0.036 * k, lBrazo, 0.0, 0.32, { aplana: 0.92, comba: 0.10 }), dBrazo);
    pegar(codo, bola(0.037 * k, 0.05), null);
    // brazal: empieza un poco bajo el codo, se ensancha arriba como un puño de cuero
    pegar(codo, tubo(0.043 * k, 0.035 * k, lAnte * 0.98, 0.335, 0.665, { aplana: 0.88 }), dAnte, m => m.position.copy(dAnte).multiplyScalar(0.04));
    // mano enguantada: palma algo plana, dedos juntos doblados, pulgar aparte
    const dir = dAnte.clone().normalize();
    pegar(mano, tubo(0.030 * k, 0.026 * k, 0.085 * k, 0.67, 1.0, { lados: 14, anillos: 3, aplana: 0.62 }), dir);
    pegar(mano, tubo(0.024 * k, 0.017 * k, 0.065 * k, 0.67, 1.0, { lados: 12, anillos: 3, aplana: 0.55 }), dir.clone().add(V(0, 0, 0.55)).normalize(), m => m.position.copy(dir).multiplyScalar(0.08 * k));
    const lado = s === 'i' ? -1 : 1;
    pegar(mano, tubo(0.011 * k, 0.009 * k, 0.05 * k, 0.67, 1.0, { lados: 10, anillos: 2 }), dir.clone().add(V(-lado * 0.2, 0, 0.9)).normalize(), m => m.position.set(-lado * 0.012 * k, 0, 0.012 * k).addScaledVector(dir, 0.025 * k));
  }
  return { piezas, colores: { piel, cuero, guante } };
}
