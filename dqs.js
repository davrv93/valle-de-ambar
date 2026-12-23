// Skinning de cuaternión dual (DQS) para los personajes.
// El skinning lineal de three.js promedia matrices: al girar mucho un hombro o un codo, los vértices que
// reparten peso entre dos huesos se acercan al eje y la piel se aplasta en una «tabla» o se retuerce como
// un caramelo. Promediando cuaterniones duales la rotación se mezcla como rotación y el volumen se conserva.
// Uso: activarDQ(malla) antes del primer render; el material debe llamar parcheDQ(sh, material.userData.dq)
// en su onBeforeCompile (matPersonaje ya lo hace).
import * as THREE from 'three';

export function activarDQ(malla) {
  const n = malla.skeleton.bones.length;
  const dq = { uDQr: { value: Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 1)) }, uDQd: { value: Array.from({ length: n }, () => new THREE.Vector4()) }, n };
  malla.material.userData.dq = dq;
  const L = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  // q y −q son el mismo giro, pero al mezclarlos no da igual cuál se use. El signo se decide aquí, hueso a
  // hueso: cada uno en el hemisferio de su padre, de la raíz hacia las puntas. Así la mezcla de un vértice
  // sigue el camino que hizo el esqueleto. Decidirlo en el vértice (cada hueso contra el primero de la
  // lista) falla en cuanto dos de sus huesos distan más de 180°: con el brazo levantado 113° y el codo
  // doblado 77°, la piel que reparte entre pecho y antebrazo daba la vuelta por el otro lado y el brazo se
  // abría en picos (634 cm² de piel estirada frente a 277, medido).
  const { bones } = malla.skeleton, padre = bones.map(h => bones.indexOf(h.parent));
  const orden = []; { const visto = new Set(), entra = i => { if (visto.has(i)) return; if (padre[i] >= 0) entra(padre[i]); visto.add(i); orden.push(i); }; bones.forEach((_, i) => entra(i)); }
  const anterior = malla.onBeforeRender;
  malla.onBeforeRender = function (...args) {
    anterior?.apply(this, args);
    const { boneInverses } = malla.skeleton;
    for (const i of orden) {
      // transformación del hueso en el espacio de la malla: bindInv · mundo · inversa de reposo · bind
      L.multiplyMatrices(malla.bindMatrixInverse, bones[i].matrixWorld).multiply(boneInverses[i]).multiply(malla.bindMatrix);
      L.decompose(p, q, s);
      const r = dq.uDQr.value[i], d = dq.uDQd.value[i];
      r.set(q.x, q.y, q.z, q.w);
      // parte dual = ½ · (t, 0) · q
      d.set(0.5 * (p.x * q.w + p.y * q.z - p.z * q.y), 0.5 * (-p.x * q.z + p.y * q.w + p.z * q.x), 0.5 * (p.x * q.y - p.y * q.x + p.z * q.w), -0.5 * (p.x * q.x + p.y * q.y + p.z * q.z));
      if (padre[i] >= 0 && r.dot(dq.uDQr.value[padre[i]]) < 0) { r.negate(); d.negate(); }
    }
  };
  return dq;
}

export function parcheDQ(sh, dq) {
  sh.uniforms.uDQr = dq.uDQr; sh.uniforms.uDQd = dq.uDQd;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>
      uniform vec4 uDQr[${dq.n}];
      uniform vec4 uDQd[${dq.n}];`)
    .replace('#include <skinnormal_vertex>', `
      vec4 dqR0 = uDQr[int(skinIndex.x)], dqD0 = uDQd[int(skinIndex.x)];
      vec4 dqR1 = uDQr[int(skinIndex.y)], dqD1 = uDQd[int(skinIndex.y)];
      vec4 dqR2 = uDQr[int(skinIndex.z)], dqD2 = uDQd[int(skinIndex.z)];
      vec4 dqR3 = uDQr[int(skinIndex.w)], dqD3 = uDQd[int(skinIndex.w)];
      // los signos ya vienen puestos de activarDQ (cada hueso en el hemisferio de su padre)
      vec4 dqR = skinWeight.x * dqR0 + skinWeight.y * dqR1 + skinWeight.z * dqR2 + skinWeight.w * dqR3;
      vec4 dqD = skinWeight.x * dqD0 + skinWeight.y * dqD1 + skinWeight.z * dqD2 + skinWeight.w * dqD3;
      float dqN = length(dqR); dqR /= dqN; dqD /= dqN;
      objectNormal += 2.0 * cross(dqR.xyz, cross(dqR.xyz, objectNormal) + dqR.w * objectNormal);
      #ifdef USE_TANGENT
        objectTangent += 2.0 * cross(dqR.xyz, cross(dqR.xyz, objectTangent) + dqR.w * objectTangent);
      #endif`)
    .replace('#include <skinning_vertex>', `
      transformed += 2.0 * cross(dqR.xyz, cross(dqR.xyz, transformed) + dqR.w * transformed);
      transformed += 2.0 * (dqR.w * dqD.xyz - dqD.w * dqR.xyz + cross(dqR.xyz, dqD.xyz));`);
}
