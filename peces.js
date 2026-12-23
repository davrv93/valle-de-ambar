// Peces de colores: cardúmenes chiquitos que nadan en el agua honda cerca de la cámara y se apartan cuando el
// héroe nada hacia ellos. No hay otros animales en el agua. Cada pez es una instancia; la cola se mueve en la
// tarjeta gráfica, así que cuestan casi nada.
import * as THREE from 'three';

const BANCOS = 18, POR_BANCO = 11, N = BANCOS * POR_BANCO;
// Colores vivos: naranja con franjas blancas, azul con cola amarilla, amarillo, fucsia, turquesa y lima.
const PALETA = [
  [[1.0, 0.36, 0.04], [1.0, 1.0, 1.0], 1], [[0.05, 0.30, 1.0], [1.0, 0.85, 0.05], 0], [[1.0, 0.82, 0.05], [1.0, 0.55, 0.05], 0],
  [[1.0, 0.16, 0.55], [1.0, 0.75, 0.90], 1], [[0.02, 0.85, 0.80], [0.10, 0.25, 1.0], 0], [[0.55, 1.0, 0.12], [1.0, 0.95, 0.30], 1],
];

function geoPez() {
  // Cuerpo: una esfera estirada hacia +z (la cabeza) y aplanada de costado; cola: dos aletas en V.
  const cuerpo = new THREE.SphereGeometry(1, 12, 8).toNonIndexed();
  cuerpo.scale(0.34, 0.62, 1.0);
  const pos = [...cuerpo.attributes.position.array], nor = [...cuerpo.attributes.normal.array];
  const cola = [[0, 0, -0.82], [0, 0.62, -1.55], [0, 0.05, -1.25], [0, 0, -0.82], [0, -0.05, -1.25], [0, -0.62, -1.55],
    [0, 0.3, 0.0], [0, 0.78, -0.35], [0, 0.42, -0.62]];                     // la última es la aleta de arriba
  for (const v of cola) { pos.push(...v); nor.push(1, 0, 0); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export function crearPeces({ escena, mundo, comun, J, camara, solDir, solLuz, cieloLuz, gotas, laguna }) {
  const g = geoPez();
  const color = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), color2 = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  const datos = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
  g.setAttribute('aColor', color); g.setAttribute('aColor2', color2); g.setAttribute('aDatos', datos);
  const m = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTiempo: { value: 0 }, uSolDir: { value: solDir }, uSolLuz: { value: solLuz }, uCieloLuz: { value: cieloLuz } }]),
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec3 aColor, aColor2;
      attribute vec2 aDatos;                     // fase del coleteo y si lleva franjas
      uniform float uTiempo;
      varying vec3 vN, vColor, vColor2, vLocal;
      varying float vFranjas;
      void main() {
        vec3 p = position;
        float cola = smoothstep(0.2, -1.5, p.z);
        p.x += sin(uTiempo * 13.0 + aDatos.x - p.z * 2.3) * 0.30 * cola;
        vLocal = position; vColor = aColor; vColor2 = aColor2; vFranjas = aDatos.y;
        vN = normalize(mat3(instanceMatrix) * normal);
        vec4 mvPosition = viewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSolDir, uSolLuz, uCieloLuz;
      varying vec3 vN, vColor, vColor2, vLocal;
      varying float vFranjas;
      void main() {
        vec3 c = vLocal.z < -0.8 ? vColor2 : vColor;
        if (vFranjas > 0.5 && vLocal.z > -0.8) { float f = abs(fract(vLocal.z * 1.15 + 0.15) - 0.5); c = mix(c, vColor2, 1.0 - smoothstep(0.08, 0.12, f)); }
        c = mix(c, vec3(1.0), 0.35 * smoothstep(-0.1, -0.5, vLocal.y));        // panza clara
        if (vLocal.z > 0.55 && abs(vLocal.y - 0.12) < 0.12 && abs(vLocal.x) > 0.18) c = vec3(0.02);   // ojitos
        vec3 n = normalize(vN);
        vec3 luz = uCieloLuz * 0.55 + uSolLuz * (0.18 + 0.22 * abs(dot(n, uSolDir)));
        gl_FragColor = vec4(c * luz * 0.3183, 1.0);
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uTiempo = comun.uTiempo;
  const peces = new THREE.InstancedMesh(g, m, N);
  peces.frustumCulled = false; peces.renderOrder = 1; peces.count = 0;
  escena.add(peces);

  let semilla = 99173;
  const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bancos = Array.from({ length: BANCOS }, (_, b) => ({ vivo: false, x: 0, z: 0, rumbo: 0, v: 0.8, susto: 0, fase: azar() * 9, tam: 0.06 + azar() * 0.045,
    pal: PALETA[b % PALETA.length], peces: Array.from({ length: POR_BANCO }, () => ({ a: azar() * 6.28, r: 0.25 + azar() * 1.3, y: azar(), f: azar() * 9, x: 0, z: 0, rumbo: 0 })) }));
  bancos.forEach((b, k) => b.peces.forEach((p, i) => {
    const j = k * POR_BANCO + i, tono = 0.85 + 0.3 * azar();
    color.array.set(b.pal[0].map(v => v * tono), j * 3); color2.array.set(b.pal[1], j * 3); datos.array.set([p.f, b.pal[2]], j * 2);
  }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), pos = new THREE.Vector3(), esc = new THREE.Vector3();
  const prof = (x, z) => -mundo.altura(x, z);
  const salto = { t: -1, x: 0, z: 0, rumbo: 0, banco: null };          // de vez en cuando un pez salta fuera del agua

  function ubicar(b) {
    const fx = -camara.matrixWorld.elements[8], fz = -camara.matrixWorld.elements[10], l = Math.hypot(fx, fz) || 1;
    for (let i = 0; i < 8; i++) {
      const a = Math.atan2(fx / l, fz / l) + (azar() - 0.5) * 2.6, r = 5 + azar() * 42;
      const x = camara.position.x + Math.sin(a) * r, z = camara.position.z + Math.cos(a) * r;
      if (prof(x, z) > 1.1) { Object.assign(b, { vivo: true, x, z, rumbo: azar() * 6.28, susto: 0 }); return; }
    }
  }
  return {
    get cuantos() { return peces.count; },
    ubicar,
    // Lleva un cardumen a un punto (para las tomas del video).
    llamar(x, z, cuantos = 3) { let n = 0; for (const b of bancos) if (n < cuantos) { Object.assign(b, { vivo: true, x: x + (azar() - 0.5) * 6, z: z + (azar() - 0.5) * 6, rumbo: azar() * 6.28 }); n++; } },
    saltar(x, z) { if (prof(x, z) > 0.8) Object.assign(salto, { t: 0, x, z, rumbo: azar() * 6.28 }); },
    avanzar(dt, t) {
      let n = 0;
      const cerca = 75;
      for (const b of bancos) {
        if (!b.vivo || Math.hypot(b.x - camara.position.x, b.z - camara.position.z) > cerca) { b.vivo = false; if (azar() < 0.08) ubicar(b); if (!b.vivo) continue; }
        // se aparta del héroe que nada o vadea cerca
        const hx = b.x - J.x, hz = b.z - J.z, hd = Math.hypot(hx, hz);
        if (J.y < 0.2 && hd < 4.5) { b.susto = 1; b.rumbo += Math.atan2(Math.sin(Math.atan2(hx, hz) - b.rumbo), Math.cos(Math.atan2(hx, hz) - b.rumbo)) * Math.min(1, dt * 8); }
        b.susto = Math.max(0, b.susto - dt * 0.6);
        b.rumbo += Math.sin(t * 0.37 + b.fase) * dt * 0.5;
        const v = 0.7 + 2.6 * b.susto, nx = b.x + Math.sin(b.rumbo) * v * dt * 3, nz = b.z + Math.cos(b.rumbo) * v * dt * 3;
        if (prof(nx, nz) < 0.9) b.rumbo += dt * 2.5;                     // poca agua: gira
        else { b.x += Math.sin(b.rumbo) * v * dt; b.z += Math.cos(b.rumbo) * v * dt; }
        const hondo = prof(b.x, b.z);
        for (const p of b.peces) {
          if (n >= N) break;
          const a = p.a + t * (0.35 + 0.5 * b.susto), r = p.r * (1 - 0.35 * b.susto);
          const x = b.x + Math.cos(a) * r * 1.4 - Math.sin(b.rumbo) * 0, z = b.z + Math.sin(a) * r;
          const y = -0.22 - p.y * Math.min(1.4, hondo * 0.45) + Math.sin(t * 1.3 + p.f) * 0.05;
          const dx = x - p.x, dz = z - p.z;
          const giro = dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : b.rumbo;
          p.rumbo += Math.atan2(Math.sin(giro - p.rumbo), Math.cos(giro - p.rumbo)) * Math.min(1, dt * 6);
          p.x = x; p.z = z;
          const s = b.tam * (0.85 + 0.3 * p.y);
          m4.compose(pos.set(x, y, z), q.setFromEuler(eu.set(0, p.rumbo, 0)), esc.set(s, s, s)).toArray(peces.instanceMatrix.array, n * 16);
          n++;
        }
      }
      if (salto.t >= 0 && n < N) {
        salto.t += dt;
        const k = salto.t / 0.9, y = -0.2 + 4.2 * k * (1 - k) * 1.1, x = salto.x + Math.sin(salto.rumbo) * k * 2.2, z = salto.z + Math.cos(salto.rumbo) * k * 2.2;
        m4.compose(pos.set(x, y, z), q.setFromEuler(eu.set(-1.6 * (k - 0.5), salto.rumbo, 0)), esc.set(0.1, 0.1, 0.1)).toArray(peces.instanceMatrix.array, n * 16);
        color.array.set([1.0, 0.45, 0.05], n * 3); color2.array.set([1, 1, 1], n * 3); color.needsUpdate = color2.needsUpdate = true;
        n++;
        if (salto.t < dt * 1.5 || (k >= 1 && salto.t - dt < 0.9)) gotas.soltar(x, 0.02, z, 10, { fuerza: 0.18, abre: 1.4, sube: 2.2, vida: 0.7 });
        if (k >= 1) salto.t = -1;
      }
      peces.count = n;
      if (n) peces.instanceMatrix.needsUpdate = true;
    },
  };
}
