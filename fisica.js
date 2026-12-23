// Física con Rapier (vendor/rapier, Apache-2.0): cuerpos sólidos y escombros que caen de verdad.
//
// - El héroe es una cápsula cinemática. Su movimiento de cada cuadro (correr, esquivar, el avance del tajo)
//   se barre con el controlador de personaje de Rapier contra las piedras de cada Sordina: no las atraviesa
//   aunque vaya a 10 m/s. Después del paso, si una Sordina se le metió encima, el contacto lo saca.
// - Cada Sordina cercana tiene una esfera por cada piedra de su cuerpo, puesta donde se dibuja la piedra.
//   Así choca con la forma real (brazos, cabeza, piernas), no con un círculo.
// - Al romperse, sus piedras pasan a ser cuerpos rígidos: rebotan, ruedan y se apilan en el suelo.
// - derrumbe(), grieta() y roca() sirven a la persecución: peñascos que caen, losas que saltan y una
//   piedra fija para saltar por encima.
// El suelo es una malla de triángulos local (64 m de lado) que se rehace donde haga falta.
import * as THREE from 'three';
import * as RAPIER from './vendor/rapier/rapier.mjs';

const G_HEROE = 1, G_SUELO = 2, G_CUERPO = 4, G_ESCOMBRO = 8, G_ROCA = 16;
const grupos = (soy, choco) => (soy << 16) | choco;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const MEDIA = 0.5, RADIO = 0.27, CENTRO = 0.88;                    // cápsula del héroe: media altura, radio, altura del centro

export async function crearFisica({ escena, mundo, J, camara = null, conSombraMapa, tRoca, polvo, sonido, alGolpe = () => {} }) {
  await RAPIER.init();
  const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  w.timestep = 1 / 60;

  // ---------------- el héroe
  const cuerpoHeroe = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(J.x, J.y + CENTRO, J.z));
  const colHeroe = w.createCollider(RAPIER.ColliderDesc.capsule(MEDIA, RADIO).setCollisionGroups(grupos(G_HEROE, G_CUERPO | G_ESCOMBRO | G_ROCA))
    .setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL), cuerpoHeroe);
  const kcc = w.createCharacterController(0.02);
  kcc.setUp({ x: 0, y: 1, z: 0 }); kcc.setSlideEnabled(true); kcc.setApplyImpulsesToDynamicBodies(true);
  const FILTRO_HEROE = grupos(G_HEROE, G_CUERPO | G_ROCA);           // al barrer, los escombros sueltos no lo frenan: los patea

  // ---------------- suelo local
  let suelo = null, sueloX = 1e9, sueloZ = 1e9;
  function asegurarSuelo(x, z) {
    if (Math.hypot(x - sueloX, z - sueloZ) < 18 && suelo) return;
    if (suelo) w.removeCollider(suelo, false);
    const L = 64, P = 1, n = L / P + 1, x0 = Math.round(x) - L / 2, z0 = Math.round(z) - L / 2;
    const v = new Float32Array(n * n * 3), ix = new Uint32Array((n - 1) * (n - 1) * 6);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3, px = x0 + i * P, pz = z0 + j * P; v[k] = px; v[k + 1] = mundo.altura(px, pz); v[k + 2] = pz; }
    let t = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; ix.set([a, c, b, b, c, d], t); t += 6; }
    suelo = w.createCollider(RAPIER.ColliderDesc.trimesh(v, ix).setCollisionGroups(grupos(G_SUELO, G_ESCOMBRO)).setFriction(0.9));
    sueloX = x0 + L / 2; sueloZ = z0 + L / 2;
  }

  // ---------------- piedras talladas: cuatro formas, dibujadas con instancias
  let semilla = 17; const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 4294967296), entre = (a, b) => a + (b - a) * azar();
  function tallada() {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, a = V(), planos = Array.from({ length: 11 }, () => [V(entre(-1, 1), entre(-0.7, 1), entre(-1, 1)).normalize(), entre(0.62, 0.88)]);
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i); for (const [d, o] of planos) { const e = a.dot(d) - o; if (e > 0) a.addScaledVector(d, -e); } p.setXYZ(i, a.x, a.y, a.z); }
    g.computeVertexNormals();
    const puntos = new Float32Array(p.array);                          // para el casco convexo
    return { g, puntos };
  }
  const MAX = 160;
  const mat = new THREE.MeshStandardMaterial({ map: tRoca || null, color: 0xffffff, roughness: 0.94, metalness: 0 });
  if (conSombraMapa) conSombraMapa(mat);
  const formas = Array.from({ length: 4 }, () => {
    const f = tallada(), m = new THREE.InstancedMesh(f.g, mat, MAX);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; escena.add(m);
    return { ...f, m, lista: [] };
  });
  const piedras = [];                                                 // { cuerpo, forma, esc, color, vida, fija, cae }
  function casco(forma, sx, sy, sz) {
    const p = formas[forma].puntos, q = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) { q[i] = p[i] * sx; q[i + 1] = p[i + 1] * sy; q[i + 2] = p[i + 2] * sz; }
    return RAPIER.ColliderDesc.convexHull(q) || RAPIER.ColliderDesc.cuboid(sx * 0.75, sy * 0.75, sz * 0.75);
  }
  function piedra({ x, y, z, sx, sy, sz, v = V(), giro = V(), q = null, color = [0.62, 0.56, 0.50], vida = 9, fija = false, densidad = 2.4 }) {
    if (piedras.length >= MAX * 3) quitar(piedras[0]);
    asegurarSuelo(x, z);
    const forma = Math.floor(azar() * 4);
    const desc = (fija ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic().setLinvel(v.x, v.y, v.z).setAngvel({ x: giro.x, y: giro.y, z: giro.z }).setCcdEnabled(true)
      .setLinearDamping(0.05).setAngularDamping(0.35)).setTranslation(x, y, z);
    if (q) desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const cuerpo = w.createRigidBody(desc);
    const vestir = d => d.setDensity(densidad).setFriction(0.85).setRestitution(0.18)
      .setCollisionGroups(grupos(fija ? G_ROCA : G_ESCOMBRO, G_SUELO | G_CUERPO | G_ESCOMBRO | G_HEROE | G_ROCA));
    // Con cientos de piedras vivas, Rapier a veces no logra el casco convexo («expected instance of p») y el error
    // tumbaba el cuadro entero. Falla antes de tocar el mundo, así que se reintenta con una caja.
    try { w.createCollider(vestir(casco(forma, sx, sy, sz)), cuerpo); }
    catch { w.createCollider(vestir(RAPIER.ColliderDesc.cuboid(sx * 0.75, sy * 0.75, sz * 0.75)), cuerpo); }
    const s = { cuerpo, forma, esc: V(sx, sy, sz), color, vida, edad: 0, fija, vy: v.y, golpeo: false };
    piedras.push(s); return s;
  }
  function quitar(s) {
    const i = piedras.indexOf(s); if (i < 0) return;
    piedras.splice(i, 1); w.removeRigidBody(s.cuerpo);
  }

  // ---------------- Sordinas: una esfera por piedra del cuerpo
  const atadas = new Map();                                           // enemigo -> { cols, visto }
  const deColider = new Map();                                        // handle -> enemigo
  let partes = null, cuerpoDe = null;
  function sincronizar(enemigos) {
    for (const r of atadas.values()) r.visto = false;
    for (const e of enemigos) {
      if (e.estado === 'rota' || e.estado === 'fin' || Math.hypot(e.x - J.x, e.z - J.z) > 11) continue;
      let r = atadas.get(e);
      const formaMusical = !!e.T.forma;
      if (!r && !formaMusical && !e.sale) continue;                   // aún no se dibujó: no se sabe dónde están sus piedras
      if (!r) {
        const cols = [];
        if (formaMusical) {
          const rad = cuerpoDe ? cuerpoDe(e) : 0.6 * e.esc;
          cols.push(w.createCollider(RAPIER.ColliderDesc.capsule(0.55 * e.esc, rad).setCollisionGroups(grupos(G_CUERPO, G_HEROE | G_ESCOMBRO)).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL)));
        } else {
          for (const P of partes) {
            const rad = 0.5 * (P[3] + P[5]) * e.esc * 1.12 * 0.92;
            cols.push(w.createCollider(RAPIER.ColliderDesc.ball(rad).setCollisionGroups(grupos(G_CUERPO, G_HEROE | G_ESCOMBRO)).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL)));
          }
        }
        r = { cols, musical: formaMusical }; atadas.set(e, r);
        for (const c of cols) deColider.set(c.handle, e);
      }
      r.visto = true;
      if (r.musical) r.cols[0].setTranslation({ x: e.x, y: e.y + (e.alza || 0) + 1.0 * e.esc, z: e.z });
      else r.cols.forEach((c, i) => { const p = e.sale[i].p; c.setTranslation({ x: p.x, y: p.y, z: p.z }); });
    }
    for (const [e, r] of atadas) if (!r.visto) { for (const c of r.cols) { deColider.delete(c.handle); w.removeCollider(c, false); } atadas.delete(e); }
  }

  // ---------------- barrido del movimiento propio del héroe
  const quiere = { x: 0, y: 0, z: 0 };
  function barrer(x0, z0) {
    if (J.nado > 0.5) return;
    cuerpoHeroe.setTranslation({ x: x0, y: J.y + CENTRO, z: z0 }, false);
    w.propagateModifiedBodyPositionsToColliders();
    quiere.x = J.x - x0; quiere.z = J.z - z0;
    if (Math.abs(quiere.x) + Math.abs(quiere.z) < 1e-5) return;
    kcc.computeColliderMovement(colHeroe, quiere, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, FILTRO_HEROE);
    const m = kcc.computedMovement();
    const bx = quiere.x - m.x, bz = quiere.z - m.z, b = Math.hypot(bx, bz);
    J.x = x0 + m.x; J.z = z0 + m.z;
    if (b > 1e-4) { const nx = bx / b, nz = bz / b, vn = J.vx * nx + J.vz * nz; if (vn > 0) { J.vx -= nx * vn; J.vz -= nz * vn; } }
  }

  // ---------------- un paso de simulación, después de que los enemigos se movieron
  const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), pos = V(), col = new THREE.Color();
  let acumulado = 0;
  function paso(dt, enemigos) {
    if (dt <= 0) return;
    sincronizar(enemigos);
    cuerpoHeroe.setNextKinematicTranslation({ x: J.x, y: J.y + CENTRO, z: J.z });
    acumulado = Math.min(acumulado + dt, 1 / 15);
    while (acumulado >= 1 / 120) { w.timestep = Math.min(acumulado, 1 / 60); w.step(); acumulado -= w.timestep; }
    // Lo que quedó metido en el héroe (una Sordina que avanzó sobre él) lo empuja afuera.
    if (J.nado < 0.5) w.contactPairsWith(colHeroe, otro => {
      const e = deColider.get(otro.handle), fija = !e && otro.parent() && otro.parent().isFixed();
      if (!e && !fija) return;
      w.contactPair(colHeroe, otro, (mf, volteado) => {
        let hondo = 0; for (let i = 0; i < mf.numContacts(); i++) hondo = Math.min(hondo, mf.contactDist(i));
        if (hondo > -0.004) return;
        const n = mf.normal(), s = volteado ? -1 : 1, h = Math.hypot(n.x, n.z) || 1;
        const sale = -hondo, parte = e ? 0.65 : 1;                   // la Sordina también cede un poco
        J.x -= n.x / h * s * sale * parte; J.z -= n.z / h * s * sale * parte;
        if (e && e.tipo !== 'gran' && e.tipo !== 'coloso') { e.x += n.x / h * s * sale * (1 - parte); e.z += n.z / h * s * sale * (1 - parte); }
        const vn = (J.vx * n.x + J.vz * n.z) / h * s; if (vn > 0) { J.vx -= n.x / h * s * vn; J.vz -= n.z / h * s * vn; }
      });
    });
    // piedras sueltas: golpe al caer, vida, dibujo
    for (const f of formas) f.m.count = 0;
    for (let i = piedras.length - 1; i >= 0; i--) {
      const s = piedras[i]; s.edad += dt;
      const t = s.cuerpo.translation(), r = s.cuerpo.rotation(), lv = s.fija ? { y: 0 } : s.cuerpo.linvel();
      if (!s.fija) {
        if (s.vy < -3.5 && lv.y > s.vy * 0.4) { const f = Math.min(1, -s.vy / 12) * Math.min(1.6, s.esc.x + s.esc.y); polvo.soltar(t.x, t.y - s.esc.y * 0.6, t.z, Math.round(4 + 10 * f), { fuerza: 0.6 + f, abre: 1.4 + f, sube: 0.6, radio: 0.3 }); if (f > 0.35) { sonido.pisoton(0.25 + 0.6 * f); alGolpe(t.x, t.y, t.z, f); } }
        s.vy = lv.y;
        if (t.y < mundo.altura(t.x, t.z) - 2 || s.edad > s.vida) { quitar(s); continue; }
      }
      const fin = s.fija ? 1 : Math.min(1, (s.vida - s.edad) / 0.8);          // al final se hunde y se achica
      // pegada a la cámara no se dibuja: una piedra a un palmo del lente tapaba media toma
      if (camara && camara.position.distanceTo(pos.set(t.x, t.y, t.z)) < 0.7 + 1.6 * Math.max(s.esc.x, s.esc.y, s.esc.z)) continue;
      const F = formas[s.forma];
      if (F.m.count >= MAX) continue;
      m4.compose(pos.set(t.x, t.y - (1 - fin) * 0.3, t.z), q.set(r.x, r.y, r.z, r.w), V().copy(s.esc).multiplyScalar(Math.max(0.02, fin)));
      F.m.setMatrixAt(F.m.count, m4); F.m.setColorAt(F.m.count, col.setRGB(...s.color)); F.m.count++;
    }
    for (const f of formas) { f.m.visible = f.m.count > 0; if (f.m.count) { f.m.instanceMatrix.needsUpdate = true; f.m.instanceColor.needsUpdate = true; } }
  }

  // ---------------- lo que se le pide desde el combate y el guion
  // Las piedras de una Sordina rota pasan a ser cuerpos rígidos (combate.js las lee de aquí).
  function soltarRestos(e) {
    if (!e.restos || !partes) return;
    asegurarSuelo(e.x, e.z);
    e.restos.forEach((r, i) => {
      const P = partes[i], k = e.esc * 1.12;
      const cuerpo = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(r.p.x, r.p.y, r.p.z).setRotation({ x: r.q.x, y: r.q.y, z: r.q.z, w: r.q.w })
        .setLinvel(r.v.x, r.v.y, r.v.z).setAngvel({ x: r.g.x * 0.6, y: r.g.y * 0.6, z: r.g.z * 0.6 }).setCcdEnabled(true).setAngularDamping(0.4));
      w.createCollider(RAPIER.ColliderDesc.roundCuboid(P[3] * k * 0.62, P[4] * k * 0.62, P[5] * k * 0.62, 0.12 * Math.min(P[3], P[4], P[5]) * k)
        .setDensity(2.4).setFriction(0.9).setRestitution(0.15).setCollisionGroups(grupos(G_ESCOMBRO, G_SUELO | G_ESCOMBRO | G_ROCA | G_CUERPO)), cuerpo);
      r.cuerpo = cuerpo;
    });
  }
  function leerResto(r) {
    const t = r.cuerpo.translation(), o = r.cuerpo.rotation();
    r.p.set(t.x, t.y, t.z); r.q.set(o.x, o.y, o.z, o.w);
  }
  function soltarCuerpo(r) { if (r.cuerpo) { w.removeRigidBody(r.cuerpo); r.cuerpo = null; } }

  // Peñascos que caen del cielo o de una ladera sobre un punto.
  function derrumbe(x, z, { n = 7, radio = 4, alto = 8, tam = [0.25, 0.75], hacia = null } = {}) {
    for (let i = 0; i < n; i++) {
      const a = entre(0, Math.PI * 2), d = Math.sqrt(azar()) * radio, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, t = entre(...tam);
      const v = V(entre(-1.5, 1.5), entre(-4, -1), entre(-1.5, 1.5)); if (hacia) { v.x += hacia.x; v.z += hacia.z; }
      const g = entre(0.48, 0.62);
      piedra({ x: px, y: mundo.altura(px, pz) + alto + entre(0, 4), z: pz, sx: t * entre(0.9, 1.3), sy: t * entre(0.7, 1.0), sz: t * entre(0.9, 1.3), v,
        giro: V(entre(-3, 3), entre(-3, 3), entre(-3, 3)), color: [1.45 * g + 0.10, 1.45 * g, 1.45 * g - 0.08], vida: entre(7, 11) });
    }
  }
  // Losas del suelo que se quiebran y saltan a lo largo de una línea: el paisaje se rompe.
  function grieta(x, z, { largo = 9, rumbo = 0, fuerza = 1 } = {}) {
    const dx = Math.sin(rumbo), dz = Math.cos(rumbo);
    for (let i = 0; i < largo / 0.75; i++) {
      const u = (i * 0.75 - largo / 2), lado = entre(-0.9, 0.9), px = x + dx * u + dz * lado, pz = z + dz * u - dx * lado, y = mundo.altura(px, pz);
      const t = entre(0.28, 0.45);
      piedra({ x: px, y: y + 0.05, z: pz, sx: t * 1.3, sy: t * 0.42, sz: t * 1.1, v: V(dz * lado * 1.5, entre(2.5, 6.5) * fuerza, -dx * lado * 1.5), giro: V(entre(-6, 6), entre(-2, 2), entre(-6, 6)),
        color: [0.86, 0.66, 0.46], vida: entre(5, 8), densidad: 1.8 });
      polvo.soltar(px, y + 0.05, pz, 5, { fuerza: 1.2 * fuerza, abre: 1.0, sube: 1.0, radio: 0.35 });
    }
    sonido.pisoton(1.2 * fuerza);
  }
  // Una piedra fija: choca con el héroe (hay que saltarla) y los escombros se apilan contra ella.
  function roca(x, z, { r = 0.9, alto = 0.8, giro = 0 } = {}) {
    const y = mundo.altura(x, z) + alto * 0.45;
    return piedra({ x, y, z, sx: r, sy: alto, sz: r * 0.85, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, giro, 0)), fija: true, color: [1.05, 0.96, 0.85], vida: 1e9 });
  }
  function limpiar() { for (const s of [...piedras]) quitar(s); }

  return {
    rapier: RAPIER.version(), mundo: w, barrer, paso, soltarRestos, leerResto, soltarCuerpo, derrumbe, grieta, roca, limpiar, piedras,
    usar({ PARTES, cuerpo }) { partes = PARTES; cuerpoDe = cuerpo; },
  };
}
