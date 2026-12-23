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
  const anterior = malla.onBeforeRender;
  malla.onBeforeRender = function (...args) {
    anterior?.apply(this, args);
    const { bones, boneInverses } = malla.skeleton;
    for (let i = 0; i < n; i++) {
      // transformación del hueso en el espacio de la malla: bindInv · mundo · inversa de reposo · bind
      L.multiplyMatrices(malla.bindMatrixInverse, bones[i].matrixWorld).multiply(boneInverses[i]).multiply(malla.bindMatrix);
      L.decompose(p, q, s);
      const r = dq.uDQr.value[i], d = dq.uDQd.value[i];
      r.set(q.x, q.y, q.z, q.w);
      // parte dual = ½ · (t, 0) · q
      d.set(0.5 * (p.x * q.w + p.y * q.z - p.z * q.y), 0.5 * (-p.x * q.z + p.y * q.w + p.z * q.x), 0.5 * (p.x * q.y - p.y * q.x + p.z * q.w), -0.5 * (p.x * q.x + p.y * q.y + p.z * q.z));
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
      // mismo hemisferio que el primero, si no la mezcla toma el camino largo
      float dqS1 = dot(dqR0, dqR1) < 0.0 ? -1.0 : 1.0, dqS2 = dot(dqR0, dqR2) < 0.0 ? -1.0 : 1.0, dqS3 = dot(dqR0, dqR3) < 0.0 ? -1.0 : 1.0;
      vec4 dqR = skinWeight.x * dqR0 + skinWeight.y * dqS1 * dqR1 + skinWeight.z * dqS2 * dqR2 + skinWeight.w * dqS3 * dqR3;
      vec4 dqD = skinWeight.x * dqD0 + skinWeight.y * dqS1 * dqD1 + skinWeight.z * dqS2 * dqD2 + skinWeight.w * dqS3 * dqD3;
      float dqN = length(dqR); dqR /= dqN; dqD /= dqN;
      objectNormal += 2.0 * cross(dqR.xyz, cross(dqR.xyz, objectNormal) + dqR.w * objectNormal);
      #ifdef USE_TANGENT
        objectTangent += 2.0 * cross(dqR.xyz, cross(dqR.xyz, objectTangent) + dqR.w * objectTangent);
      #endif`)
    .replace('#include <skinning_vertex>', `
      transformed += 2.0 * cross(dqR.xyz, cross(dqR.xyz, transformed) + dqR.w * transformed);
      transformed += 2.0 * (dqR.w * dqD.xyz - dqD.w * dqR.xyz + cross(dqR.xyz, dqD.xyz));`);
}
