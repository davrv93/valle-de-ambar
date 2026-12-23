// Galaxias que atacan en el vacío: discos en espiral que giran, se acercan en curva, disparan estrellas
// y se lanzan contra el héroe. Un tajo a tiempo las parte en un estallido de color.
import * as THREE from 'three';

const PALETAS = [
  [[1.0, 0.85, 0.65], [1.0, 0.30, 0.75], [0.35, 0.55, 1.0]],      // núcleo dorado, brazos magenta y azul
  [[0.9, 0.95, 1.0], [0.30, 0.85, 1.0], [0.55, 0.35, 1.0]],       // blanco, cian, violeta
  [[1.0, 0.80, 0.55], [1.0, 0.55, 0.25], [0.95, 0.25, 0.45]],     // ámbar, naranja, rosa
];

export function crearGalaxias({ escena, J, combate, chispas, comun, sonido }) {
  const C = combate.C;
  const mat = paleta => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uT: comun.uTiempo, tRuido: comun.tRuido, uGiro: { value: 0 }, uBrillo: { value: 1 }, uA: { value: new THREE.Vector3(...paleta[0]) }, uB: { value: new THREE.Vector3(...paleta[1]) }, uC: { value: new THREE.Vector3(...paleta[2]) }, uSemilla: { value: Math.random() * 9 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT, uGiro, uBrillo, uSemilla; uniform vec3 uA, uB, uC; uniform sampler2D tRuido; varying vec2 vP;
      void main(){
        float r = length(vP); if (r > 1.0) discard;
        float a = atan(vP.y, vP.x) + uGiro;
        float espiral = a - log(r + 0.02) * 2.6;
        float brazos = pow(0.5 + 0.5 * cos(2.0 * espiral), 5.0);
        float polvo = texture2D(tRuido, vec2(espiral * 0.12 + uSemilla, r * 0.8 - uT * 0.02)).r;
        float estrellas = pow(texture2D(tRuido, vP * 1.7 + uSemilla).g, 18.0) * 30.0;
        float borde = 1.0 - smoothstep(0.55, 1.0, r);
        float nucleo = exp(-r * r * 38.0) * 3.2 + exp(-r * 7.0) * 0.8;
        vec3 col = uA * nucleo + mix(uB, uC, smoothstep(0.15, 0.85, r)) * brazos * (0.45 + 0.9 * polvo) * borde * 1.6 + vec3(1.0) * estrellas * brazos * borde;
        gl_FragColor = vec4(col * uBrillo, 1.0);
      }` });
  const geo = new THREE.PlaneGeometry(1, 1);
  const lista = [];
  // estrellas que disparan: puntos que viajan hacia donde estaba el héroe
  const disparos = [];
  const geoTiro = new THREE.SphereGeometry(0.11, 10, 8);
  const matTiro = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3.2), fog: false });
  const pecho = new THREE.Vector3();                                 // a dónde apuntan los disparos; se reusa cada cuadro

  function lanzar(n = 5, { radio = 16, alto = 4, desde = null } = {}) {
    const base = desde ?? J.rumbo;
    for (let i = 0; i < n; i++) {
      const a = base + (i / n - 0.5) * 3.4 + (Math.random() - 0.5) * 0.4, r = radio + Math.random() * 6;
      const tam = 2.2 + Math.random() * 2.2;
      const m = new THREE.Mesh(geo, mat(PALETAS[i % PALETAS.length]));
      m.frustumCulled = false; m.renderOrder = 6; escena.add(m);
      lista.push({ m, x: J.x + Math.sin(a) * r, y: J.y + alto + Math.random() * 5, z: J.z + Math.cos(a) * r, tam, giro: (Math.random() < 0.5 ? 1 : -1) * (0.9 + Math.random()),
        inclina: 0.6 + Math.random() * 0.6, ang: a, t: -i * 0.35, estado: 'llega', vida: 1, dispara: 1.2 + Math.random() * 1.5, lado: Math.random() < 0.5 ? 1 : -1 });
    }
  }
  function estallar(g, partida) {
    g.estado = 'fin'; g.m.visible = false; escena.remove(g.m); g.m.material.dispose();
    const u = g.m.material.uniforms, col = [u.uB.value, u.uC.value, u.uA.value];
    combate.explotar(g.x, g.y, g.z, { col: col[0].toArray().map(v => v * 3.2), r: partida ? 2.2 : 1.4, dura: 0.7, ecos: true });
    for (let k = 1; k < 3; k++) combate.explotar(g.x + (Math.random() - 0.5) * 2, g.y + (Math.random() - 0.5) * 2, g.z + (Math.random() - 0.5) * 2, { col: col[k].toArray().map(v => v * 3), r: 0.9, dura: 0.5, ecos: false });
    chispas.soltar(g.x, g.y, g.z, 70, { fuerza: 0.4, abre: 10, sube: 4, vida: 1.2, radio: g.tam * 0.3 });
    if (partida) { C.freno = Math.max(C.freno, 0.07); C.sacude = Math.max(C.sacude, 0.6); }
  }
  function avanzar(dt) {
    if (!dt) return;
    for (const g of lista) {
      if (g.estado === 'fin') continue;
      g.t += dt; if (g.t < 0) { g.m.visible = false; continue; }
      g.m.visible = true;
      const dx = J.x - g.x, dz = J.z - g.z, d = Math.hypot(dx, dz) || 1, dy = J.y + 1.3 - g.y;
      if (g.estado === 'llega') {                                    // se acerca en espiral, cada vez más cerca
        const obj = 6 + 2 * Math.sin(g.t * 0.7);
        const v = (d - obj) * 0.9;
        g.x += (dx / d * v + (-dz / d) * g.lado * 3.0) * dt; g.z += (dz / d * v + (dx / d) * g.lado * 3.0) * dt;
        g.y += ((J.y + 3 + 1.5 * Math.sin(g.t * 1.3 + g.ang)) - g.y) * (1 - Math.exp(-dt * 1.2));
        g.dispara -= dt;
        if (g.dispara <= 0) { g.dispara = 1.1 + Math.random() * 1.4; tirar(g); }
        if (g.t > 3.2 + Math.random() * 3) { g.estado = 'embiste'; g.t2 = 0; }
      } else if (g.estado === 'embiste') {                           // se lanza girando a toda velocidad
        g.t2 += dt; const v = 9 + g.t2 * 10, n = Math.hypot(dx, dy, dz) || 1;
        g.x += dx / n * v * dt; g.y += dy / n * v * dt; g.z += dz / n * v * dt;
        if (n < 1.6 + g.tam * 0.25) {
          const corta = C.golpe && C.tg > C.golpe.activo[0] - 0.1 && C.tg < C.golpe.activo[1] + 0.1;
          if (!corta) combate.recibir(8, g.x, g.z);
          estallar(g, corta);
          continue;
        }
      }
      // al alcance de la espada también se parten
      const G = C.golpe;
      if (G && C.tg >= G.activo[0] && C.tg <= G.activo[1] && Math.hypot(dx, dy + 0.2, dz) < 2.0 + g.tam * 0.3) { estallar(g, true); continue; }
      g.m.position.set(g.x, g.y, g.z);
      g.m.scale.setScalar(g.tam * (0.3 + 0.7 * Math.min(1, g.t / 0.6)));
      g.m.lookAt(J.x, J.y + 1.2, J.z); g.m.rotateX(g.inclina);
      const u = g.m.material.uniforms; u.uGiro.value += dt * g.giro * (g.estado === 'embiste' ? 5 : 1.2); u.uBrillo.value = g.estado === 'embiste' ? 1.5 : 1;
    }
    for (let i = lista.length - 1; i >= 0; i--) if (lista[i].estado === 'fin') lista.splice(i, 1);
    for (let i = disparos.length - 1; i >= 0; i--) {
      const p = disparos[i]; p.t += dt;
      p.o.position.addScaledVector(p.v, dt);
      chispas.soltar(p.o.position.x, p.o.position.y, p.o.position.z, 1, { fuerza: 0.12, abre: 0.3, sube: 0.2, vida: 0.4 });
      const d = p.o.position.distanceTo(pecho.set(J.x, J.y + 1.1, J.z));
      if (d < 0.8 || p.t > 2.5) {
        if (d < 0.8) combate.recibir(5, p.o.position.x, p.o.position.z);
        combate.explotar(p.o.position.x, p.o.position.y, p.o.position.z, { col: [2.2, 2.4, 3.4], r: 0.5, dura: 0.3, ecos: false });
        escena.remove(p.o); disparos.splice(i, 1);
      }
    }
  }
  function tirar(g) {
    const o = new THREE.Mesh(geoTiro, matTiro); o.position.set(g.x, g.y, g.z); o.frustumCulled = false; escena.add(o);
    const v = new THREE.Vector3(J.x - g.x, J.y + 1.1 - g.y, J.z - g.z).normalize().multiplyScalar(11);
    disparos.push({ o, v, t: 0 });
    sonido.nota && sonido.nota(Math.floor(Math.random() * 7));
  }
  function quitar() { for (const g of lista) { escena.remove(g.m); g.m.material.dispose(); } lista.length = 0; for (const p of disparos) escena.remove(p.o); disparos.length = 0; }
  return { lanzar, avanzar, quitar, lista, embestir() { for (const g of lista) if (g.estado === 'llega' && g.t > 0) { g.estado = 'embiste'; g.t2 = 0; } } };
}
