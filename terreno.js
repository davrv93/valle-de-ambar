// El Valle de Ámbar: alturas, senderos, piedras, árboles y la sombra del sol. Todo se calcula al cargar,
// a partir de una semilla, y es igual en cada visita. Este archivo no dibuja nada: entrega los datos que
// usan por igual la tarjeta gráfica (texturas) y el juego (dónde pisa el personaje, contra qué choca).

export const MUNDO = 512;                       // medio lado del mundo, en metros
export const PASO = 2;                          // metros entre dos muestras de altura
export const LADO = 2 * MUNDO / PASO + 1;       // muestras por lado (513), en las esquinas de la cuadrícula
export const LADO_MAPA = 1024;                  // mapa de senderos y sombra: un metro por texel
export const NIVEL_AGUA = 0;

const suavizar = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mezclar = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ azar y ruido repetibles
function crearAzar(semilla) {
  let s = semilla >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function crearRuido(semilla) {
  const azar = crearAzar(semilla), perm = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  const orden = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = orden[i & 255];
  for (let i = 0; i < 256; i++) { const a = azar() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const curva = t => t * t * t * (t * (t * 6 - 15) + 10);
  // Ruido de gradiente: entre -1 y 1, suave, sin escalones.
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = curva(xf), v = curva(yf);
    const a = perm[(xi & 255) + perm[yi & 255]], b = perm[((xi + 1) & 255) + perm[yi & 255]];
    const c = perm[(xi & 255) + perm[(yi + 1) & 255]], d = perm[((xi + 1) & 255) + perm[(yi + 1) & 255]];
    const n00 = gx[a] * xf + gy[a] * yf, n10 = gx[b] * (xf - 1) + gy[b] * yf;
    const n01 = gx[c] * xf + gy[c] * (yf - 1), n11 = gx[d] * (xf - 1) + gy[d] * (yf - 1);
    return 1.5 * (n00 + (n10 - n00) * u + (n01 + (n11 - n01) * u - n00 - (n10 - n00) * u) * v);
  };
}

// ------------------------------------------------------------------ el lugar
// Las siete piedras por descubrir. La primera queda a la vista al empezar.
export const HITOS = [
  { id: 'origen',   nombre: 'Piedra del Origen',   x: 7,    z: 30 },
  { id: 'mirador',  nombre: 'Piedra del Mirador',  x: 150,  z: 110 },
  { id: 'arco',     nombre: 'Piedra del Arco',     x: -172, z: -34 },
  { id: 'isla',     nombre: 'Piedra de la Isla',   x: -70,  z: -292 },
  { id: 'arboleda', nombre: 'Piedra de la Arboleda', x: 38, z: 258 },
  { id: 'cumbre',   nombre: 'Piedra de la Cumbre', x: -300, z: 210 },
  { id: 'orilla',   nombre: 'Piedra de la Orilla', x: 314,  z: -108 },
];
export const INICIO = { x: 0, z: 58, rumbo: Math.PI };          // mira hacia el lago y el sol

// Senderos de tierra: unen las piedras. Cada uno es una curva que pasa por sus puntos.
const SENDEROS = [
  [[2, 86], [0, 58], [5, 33], [-4, -30], [-20, -100], [-36, -150], [-46, -205], [-62, -262], [-68, -286]],
  [[5, 33], [50, 52], [100, 82], [146, 107]],
  [[5, 33], [-55, 22], [-115, -8], [-168, -30]],
  [[146, 107], [142, 172], [96, 226], [42, 254]],
  [[42, 254], [-50, 272], [-160, 252], [-236, 226], [-296, 208]],
  [[146, 107], [205, 44], [262, -40], [310, -102]],
  [[42, 254], [112, 292], [176, 314], [242, 320]],
  [[-168, -30], [-226, 58], [-276, 140], [-296, 208]],
];
const VADO = [[-28, -112], [-37, -155], [-47, -206], [-62, -262]];             // banco de arena que lleva a la isla

// Dos lugares comparten las mismas lomas: el Valle de Ámbar, dorado y seco, y la Laguna de Colores, donde
// el agua llega casi hasta la primera piedra y hay islas a las que se llega nadando.
const LUGARES = {
  valle: { hitos: HITOS, inicio: INICIO, senderos: SENDEROS, vado: VADO, lago: 0, semilla: 20261221,
    islas: [{ x: -70, z: -292, r: 62, arboles: [[-80, -284, 3.6, 0], [-60, -301, 4.2, 1], [-86, -302, 3.1, 2], [-55, -282, 2.8, 0]], rocas: [[-92, -290, 1.5], [-49, -296, 1.1], [-73, -314, 1.8]] }] },
  laguna: {
    hitos: [
      { id: 'origen',   nombre: 'Piedra de la Playa',      x: 9,    z: 22 },
      { id: 'mirador',  nombre: 'Piedra del Mirador',      x: 150,  z: 110 },
      { id: 'arco',     nombre: 'Piedra del Arco',         x: -172, z: -34 },
      { id: 'isla',     nombre: 'Piedra de la Isla Grande', x: 12,  z: -150 },
      { id: 'arboleda', nombre: 'Piedra de la Arboleda',   x: 38,   z: 258 },
      { id: 'cumbre',   nombre: 'Piedra de la Cumbre',     x: -300, z: 210 },
      { id: 'orilla',   nombre: 'Piedra del Coral',        x: 296,  z: 22 },
    ],
    inicio: { x: 0, z: 46, rumbo: Math.PI },
    senderos: [
      [[2, 80], [0, 46], [9, 22]],
      [[9, 22], [50, 52], [100, 82], [146, 107]],
      [[9, 22], [-55, 16], [-115, -12], [-168, -30]],
      [[146, 107], [142, 172], [96, 226], [42, 254]],
      [[42, 254], [-50, 272], [-160, 252], [-236, 226], [-296, 208]],
      [[146, 107], [205, 64], [254, 36], [296, 22]],
      [[42, 254], [112, 292], [176, 314], [242, 320]],
      [[-168, -30], [-226, 58], [-276, 140], [-296, 208]],
    ],
    vado: [], lago: 92, semilla: 5150,
    islas: [
      { x: 12, z: -150, r: 64, arboles: [[0, -140, 3.4, 1], [24, -160, 3.9, 0], [-4, -164, 3.0, 2], [28, -138, 2.9, 1]], rocas: [[-6, -146, 1.3], [22, -170, 1.0]] },
      { x: -62, z: -78, r: 34, arboles: [[-64, -76, 3.2, 0], [-56, -84, 2.6, 2]], rocas: [[-70, -82, 0.9]] },
      { x: 78, z: -64, r: 30, arboles: [[80, -62, 3.0, 1]], rocas: [[74, -70, 1.1]] },
      { x: -150, z: -190, r: 44, arboles: [[-152, -186, 3.6, 0], [-140, -196, 3.1, 1]], rocas: [] },
      { x: 150, z: -170, r: 40, arboles: [[148, -168, 3.3, 2], [158, -176, 2.8, 0]], rocas: [[142, -164, 1.2]] },
    ] },
};

// `aMedio` y `deMedio` convierten un número a media precisión y de vuelta (los da three.js).
export function crearMundo({ solX, solZ, tanSol, aMedio, deMedio, lugar = 'valle' }) {
  const L = LUGARES[lugar] || LUGARES.valle, INICIO = L.inicio, VADO = L.vado, SENDEROS = L.senderos;
  const ruido = crearRuido(L.semilla), ruidoB = crearRuido(77123), azar = crearAzar(4401977);
  const fbm = (x, y, octavas) => {
    let suma = 0, amp = 0.5, total = 0;
    for (let i = 0; i < octavas; i++) { suma += amp * ruido(x, y); total += amp; x = x * 2.03 + 17.1; y = y * 2.03 - 9.4; amp *= 0.5; }
    return suma / total;
  };
  // Loma de cima plana: sube suave, sin pendientes que el personaje no pueda caminar.
  const mesa = (x, z, cx, cz, alto, radio) => alto * (1 - suavizar(0.1, 1, Math.hypot(x - cx, z - cz) / radio));
  const orilla = x => L.lago - 150 + 42 * Math.sin(x / 130 + 0.6) + 20 * Math.sin(x / 47 + 1.3);
  const aSegmento = (x, z, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  };

  function alturaCruda(x, z) {
    const s = z - orilla(x);                                       // metros tierra adentro desde la orilla del lago
    let t = 8.5 + 16 * fbm(x / 250 + 3.1, z / 250 - 1.7, 4) + 2.6 * ruidoB(x / 88 + 5, z / 88) + 0.45 * ruidoB(x / 23, z / 23);
    t += mesa(x, z, 150, 110, 24, 125) + mesa(x, z, -300, 210, 40, 175) + mesa(x, z, -172, -34, 9, 72)
       + mesa(x, z, 196, 292, 21, 88) + mesa(x, z, 292, 342, 23, 92) + mesa(x, z, 314, -106, 3.5, 46);
    t = t > 3.4 ? t : 1.2 + 2.2 * Math.exp((t - 3.4) / 2.2);       // nunca baja del metro: sin charcos tierra adentro
    // Cordillera en tres lados; el cuarto es el lago. Arriba es demasiado empinada para subir.
    const borde = Math.min(MUNDO - Math.abs(x), MUNDO - z), c = Math.min(1, Math.max(0, (170 - borde) / 140));
    t += 98 * c * c * (0.82 + 0.4 * fbm(x / 95 - 4.2, z / 95 + 2.6, 3));
    const playa = Math.max(-9, s * 0.055) + (s > 0 ? 0.25 * ruidoB(x / 31 + 9, z / 31) * Math.min(1, s / 20) : 0);
    let h = mezclar(playa, t, suavizar(0, 78, s));
    // La isla y el banco de arena por el que se llega a pie, con el agua a la pantorrilla.
    for (const i of L.islas) h = Math.max(h, -9 + 13.6 * (1 - suavizar(0.08, 1, Math.hypot(x - i.x, z - i.z) / i.r)));
    for (let i = 0; i + 1 < VADO.length; i++) {
      const d = aSegmento(x, z, VADO[i][0], VADO[i][1], VADO[i + 1][0], VADO[i + 1][1]);
      if (d < 16) h = Math.max(h, -0.42 - 0.035 * d * d + 0.05 * ruidoB(x / 3, z / 3));
    }
    return h;
  }

  // ---------------- alturas: una muestra cada dos metros ----------------
  // Se guardan ya redondeadas a media precisión, que es como las lee la tarjeta: así el pasto, el suelo
  // y los pies del personaje usan exactamente el mismo número.
  const alturas = new Float32Array(LADO * LADO), medio = new Uint16Array(LADO * LADO);
  for (let j = 0; j < LADO; j++) for (let i = 0; i < LADO; i++) {
    const k = j * LADO + i, v = alturaCruda(-MUNDO + i * PASO, -MUNDO + j * PASO);
    medio[k] = aMedio(v);
    alturas[k] = deMedio(medio[k]);
  }
  function altura(x, z) {
    let fx = (x + MUNDO) / PASO, fz = (z + MUNDO) / PASO;
    fx = fx < 0 ? 0 : fx > LADO - 1.001 ? LADO - 1.001 : fx; fz = fz < 0 ? 0 : fz > LADO - 1.001 ? LADO - 1.001 : fz;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * LADO + i;
    const a = alturas[k], b = alturas[k + 1], c = alturas[k + LADO], d = alturas[k + LADO + 1];
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  }
  // Pendiente: cuánto sube el suelo por metro hacia +x y hacia +z.
  function pendiente(x, z, salida) {
    salida.x = (altura(x + 0.6, z) - altura(x - 0.6, z)) / 1.2;
    salida.z = (altura(x, z + 0.6) - altura(x, z - 0.6)) / 1.2;
    return salida;
  }

  // ---------------- senderos: distancia de cada metro cuadrado al sendero más cercano ----------------
  const M = LADO_MAPA, lejos = new Float32Array(M * M).fill(8);
  const senderos = SENDEROS.map(puntos => {
    const linea = [], p = i => puntos[Math.min(puntos.length - 1, Math.max(0, i))];
    for (let i = 0; i + 1 < puntos.length; i++) {
      const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)], pasos = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]));
      for (let k = 0; k < pasos; k++) {
        const t = k / pasos, t2 = t * t, t3 = t2 * t;
        const eje = n => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t2 + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t3);
        const x = eje(0), z = eje(1);
        linea.push([x + 2.2 * ruidoB(x / 19, z / 19 + 40), z + 2.2 * ruidoB(x / 19 + 40, z / 19)]);     // serpentea un poco
      }
    }
    linea.push(puntos[puntos.length - 1]);
    return linea;
  });
  for (const linea of senderos) for (const [x, z] of linea) {
    const ci = Math.floor(x + MUNDO), cj = Math.floor(z + MUNDO);
    for (let j = Math.max(0, cj - 8); j <= Math.min(M - 1, cj + 8); j++) for (let i = Math.max(0, ci - 8); i <= Math.min(M - 1, ci + 8); i++) {
      const d = Math.hypot(i + 0.5 - MUNDO - x, j + 0.5 - MUNDO - z), k = j * M + i;
      if (d < lejos[k]) lejos[k] = d;
    }
  }
  const texel = (x, z) => Math.min(M - 1, Math.max(0, Math.floor(z + MUNDO))) * M + Math.min(M - 1, Math.max(0, Math.floor(x + MUNDO)));
  const aSendero = (x, z) => lejos[texel(x, z)];

  // ---------------- piedras, rocas, árboles y arbustos ----------------
  const hitos = L.hitos.map(h => ({ ...h, y: altura(h.x, h.z) }));
  const aHito = (x, z) => { let d = 1e9; for (const h of hitos) d = Math.min(d, Math.hypot(x - h.x, z - h.z)); return d; };
  const entre = (a, b) => a + (b - a) * azar();
  const objetos = { penon: [], roca: [[], [], [], [], [], []], arbol: [[], [], []], arbusto: [[], [], []] };
  const choques = [];                                              // círculos que el personaje no atraviesa
  const sombras = [];                                              // lo que da sombra larga al atardecer
  const inclinacion = (x, z) => Math.hypot(altura(x + 1.5, z) - altura(x - 1.5, z), altura(x, z + 1.5) - altura(x, z - 1.5)) / 3;

  // Menhires: el de cada piedra, y los conjuntos que hacen reconocible cada lugar desde lejos.
  const menhir = (x, z, alto, grueso, ry, caida = 0) => {
    const y = altura(x, z);
    objetos.penon.push({ x, y: y - 0.25, z, sx: grueso, sy: alto, sz: grueso * entre(0.75, 1.0), rx: caida * Math.cos(ry), ry, rz: caida * Math.sin(ry) });
    choques.push({ x, z, r: 1.02 * grueso, tope: y + alto * 1.3 });
    sombras.push({ x, z, alto: alto * 1.35, radio: grueso * 1.0, fuerza: 0.95 });
  };
  for (const h of hitos) menhir(h.x, h.z, 2.1, 0.5, entre(0, 6.28));
  for (let i = 0; i < 7; i++) {                                    // corro de piedras en el mirador
    const a = i / 7 * Math.PI * 2 + 0.3;
    menhir(150 + 7.5 * Math.cos(a), 110 + 7.5 * Math.sin(a), entre(1.2, 1.9), entre(0.36, 0.5), entre(0, 6.28), entre(-0.12, 0.12));
  }
  {   // el arco: dos pilares y un dintel
    const ax = -172, az = -34 - 6.5, y = altura(ax, az);
    for (const lado of [-1, 1]) {
      objetos.penon.push({ x: ax + lado * 2.5, y: y - 0.3, z: az, sx: 0.8, sy: 3.3, sz: 0.85, rx: 0, ry: 1.3 + lado, rz: -lado * 0.05 });
      choques.push({ x: ax + lado * 2.5, z: az, r: 0.95, tope: y + 4.6 });
      sombras.push({ x: ax + lado * 2.5, z: az, alto: 4.6, radio: 1.0, fuerza: 0.95 });
    }
    objetos.penon.push({ x: ax, y: y + 4.05, z: az, sx: 2.6, sy: 0.75, sz: 0.85, rx: 0.04, ry: 0.1, rz: 0.03 });
    sombras.push({ x: ax, z: az, alto: 5.6, radio: 3.0, fuerza: 0.9 });
  }
  for (const [x, z] of [[-306, 216], [-293, 203], [-309, 201]]) menhir(x, z, entre(2.4, 3.4), entre(0.5, 0.7), entre(0, 6.28), entre(-0.1, 0.1));   // la cumbre
  for (const [x, z] of [[236, 311], [250, 329]]) menhir(x, z, entre(2.6, 3.2), 0.62, entre(0, 6.28), entre(-0.08, 0.08));                        // el paso entre lomas

  // Peñones sueltos por las laderas.
  for (let n = 0; n < 2600 && objetos.penon.length < 78; n++) {
    const x = entre(-470, 470), z = entre(-150, 470), y = altura(x, z), s = entre(0.5, 2.3) ** 1.0;
    if (y < 1 || y > 60 || aSendero(x, z) < 3 + s || aHito(x, z) < 14 || Math.hypot(x - INICIO.x, z - INICIO.z) < 9) continue;
    if (azar() > 0.25 + 1.6 * inclinacion(x, z)) continue;
    objetos.penon.push({ x, y: y - 0.22 * s, z, sx: s, sy: s * entre(0.8, 1.2), sz: s, rx: entre(-0.15, 0.15), ry: entre(0, 6.28), rz: entre(-0.15, 0.15) });
    choques.push({ x, z, r: 1.15 * s, tope: y + 1.3 * s });
    sombras.push({ x, z, alto: 1.25 * s, radio: 1.2 * s, fuerza: 0.95 });
  }
  // Árboles: en arboledas (donde el ruido lo decide) y alguno suelto en los prados.
  const arboleda = (x, z) => Math.max(fbm(x / 140 + 11.3, z / 140 + 4.9, 2) * 2.2 - 0.25, 1.1 - Math.hypot(x - 46, z - 262) / 95);
  for (let cz = -140; cz < 480; cz += 8) for (let cx = -480; cx < 480; cx += 8) {
    const x = cx + entre(0, 8), z = cz + entre(0, 8), y = altura(x, z), m = arboleda(x, z), r = azar();
    if (r > (m > 0 ? 0.09 + 0.32 * Math.min(1, m * 2) : 0.01)) continue;
    if (y < 1.6 || y > 44 || inclinacion(x, z) > 0.5 || aSendero(x, z) < 4.5 || aHito(x, z) < 15 || Math.hypot(x - INICIO.x, z - INICIO.z) < 14) continue;
    const tipo = Math.floor(azar() * 3), s = entre(2.6, 4.3);
    objetos.arbol[tipo].push({ x, y: y - 0.06 * s, z, s, ry: entre(0, 6.28), rx: entre(-0.04, 0.04), rz: entre(-0.04, 0.04) });
    choques.push({ x, z, r: 0.14 * s });
    sombras.push({ x, z, alto: [2.3, 2.0, 1.66][tipo] * s, radio: 0.72 * s, fuerza: 0.62, copa: true });
  }
  // Cada isla tiene sus propios árboles y rocas, para que se la reconozca desde la orilla.
  for (const isla of L.islas) {
    for (const [x, z, s, tipo] of isla.arboles) {
      const y = altura(x, z);
      objetos.arbol[tipo].push({ x, y: y - 0.06 * s, z, s, ry: entre(0, 6.28), rx: 0, rz: 0 });
      choques.push({ x, z, r: 0.14 * s });
      sombras.push({ x, z, alto: [2.3, 2.0, 1.66][tipo] * s, radio: 0.72 * s, fuerza: 0.62, copa: true });
    }
    for (const [x, z, s] of isla.rocas) {
      const y = altura(x, z);
      objetos.penon.push({ x, y: y - 0.22 * s, z, sx: s, sy: s, sz: s, rx: entre(-0.15, 0.15), ry: entre(0, 6.28), rz: entre(-0.15, 0.15) });
      choques.push({ x, z, r: 1.15 * s, tope: y + 1.3 * s });
      sombras.push({ x, z, alto: 1.25 * s, radio: 1.2 * s, fuerza: 0.95 });
    }
  }
  // Arbustos y rocas chicas: por todas partes, más junto a las arboledas y en las laderas.
  for (let cz = -150; cz < 490; cz += 7) for (let cx = -490; cx < 490; cx += 7) {
    const x = cx + entre(0, 7), z = cz + entre(0, 7), y = altura(x, z), r = azar();
    if (y < 0.7 || y > 62 || aSendero(x, z) < 2.6 || aHito(x, z) < 6 || Math.hypot(x - INICIO.x, z - INICIO.z) < 4) continue;
    if (r < 0.055 + 0.07 * Math.max(0, arboleda(x, z) + 0.3)) {
      const s = entre(1.3, 2.9);
      objetos.arbusto[Math.floor(azar() * 3)].push({ x, y: y - 0.02, z, s, ry: entre(0, 6.28), rx: 0, rz: 0 });
    } else if (r > 0.955 - 0.25 * inclinacion(x, z) - (y < 2.2 ? 0.05 : 0)) {
      const s = entre(0.14, 0.62) * (azar() < 0.2 ? 1.7 : 1);
      objetos.roca[Math.floor(azar() * 6)].push({ x, y: y + 0.2 * s, z, s, ry: entre(0, 6.28), rx: entre(-0.2, 0.2), rz: entre(-0.2, 0.2) });
      if (s > 0.42) choques.push({ x, z, r: 0.95 * s });
    }
  }
  // Rejilla para encontrar rápido los choques cercanos.
  const CELDA = 16, celdas = new Map();
  for (const c of choques) {
    const k = Math.floor(c.x / CELDA) * 4096 + Math.floor(c.z / CELDA);
    if (!celdas.has(k)) celdas.set(k, []);
    celdas.get(k).push(c);
  }
  function choquesCerca(x, z, visitar) {
    const ci = Math.floor(x / CELDA), cj = Math.floor(z / CELDA);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const lista = celdas.get(i * 4096 + j);
      if (lista) for (const c of lista) visitar(c);
    }
  }

  // ---------------- mapa: sendero, suelo desnudo y sombra del sol ----------------
  // La sombra se calcula una sola vez: desde cada metro cuadrado se camina hacia el sol y se mira si
  // alguna loma lo tapa. Las piedras y los árboles agregan la suya, alargada como corresponde a la hora.
  const mapa = new Uint8Array(M * M * 4), luz = new Float32Array(M * M);
  const dSol = Math.hypot(solX, solZ), ux = solX / dSol, uz = solZ / dSol;
  const tramos = [];
  for (let d = 2.5; d < 460; d *= 1.3) tramos.push(d);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i + 0.5 - MUNDO, z = j + 0.5 - MUNDO, h0 = altura(x, z) + 0.35;
    let s = 1;
    for (let n = 0; n < tramos.length && s > 0; n++) {
      const d = tramos[n], px = x + ux * d, pz = z + uz * d;
      if (px < -MUNDO || px > MUNDO || pz < -MUNDO || pz > MUNDO) break;
      const libre = (h0 + d * tanSol - altura(px, pz)) / (d * 0.03 + 0.4);
      if (libre < s) s = libre;
    }
    luz[j * M + i] = s <= 0 ? 0 : s * s * (3 - 2 * s);
  }
  for (const o of sombras) {
    const largo = Math.min(46, o.alto / tanSol), ancho = o.radio;
    const x0 = Math.floor(Math.min(o.x, o.x - ux * largo) - ancho - 2 + MUNDO), x1 = Math.ceil(Math.max(o.x, o.x - ux * largo) + ancho + 2 + MUNDO);
    const z0 = Math.floor(Math.min(o.z, o.z - uz * largo) - ancho - 2 + MUNDO), z1 = Math.ceil(Math.max(o.z, o.z - uz * largo) + ancho + 2 + MUNDO);
    for (let j = Math.max(0, z0); j < Math.min(M, z1); j++) for (let i = Math.max(0, x0); i < Math.min(M, x1); i++) {
      const dx = i + 0.5 - MUNDO - o.x, dz = j + 0.5 - MUNDO - o.z;
      const a = -(dx * ux + dz * uz), c = Math.abs(dx * uz - dz * ux);       // a lo largo de la sombra y a través
      if (a < -ancho || a > largo) continue;
      // La copa de un árbol empieza a dar sombra lejos del tronco; la de una piedra, desde su base.
      const desde = o.copa ? suavizar(0.12, 0.3, a / largo) + 0.35 * (1 - suavizar(0, ancho * 0.5, Math.hypot(dx, dz))) : 1;
      const borde = (1 - suavizar(ancho * 0.55, ancho * (1.0 + 0.6 * a / largo), c)) * (1 - suavizar(0.7, 1, a / largo)) * suavizar(-ancho, 0, a);
      const k = j * M + i, v = 1 - o.fuerza * Math.min(1, desde) * borde;
      if (v < luz[k]) luz[k] = v;
    }
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i + 0.5 - MUNDO, z = j + 0.5 - MUNDO, k = j * M + i, h = altura(x, z);
    let desnudo = 1 - suavizar(0.4, 1.3, h);                                  // arena de la orilla
    desnudo = Math.max(desnudo, 1 - suavizar(2.5, 6, aHito(x, z)));           // claro alrededor de cada piedra
    mapa[k * 4] = Math.round(Math.min(1, lejos[k] / 8) * 255);
    mapa[k * 4 + 1] = Math.round(desnudo * 255);
    mapa[k * 4 + 2] = Math.round(luz[k] * 255);
    mapa[k * 4 + 3] = 255;
  }
  const enMapa = canal => (x, z) => mapa[texel(x, z) * 4 + canal] / 255;

  return { alturas, medio, mapa, altura, pendiente, hitos, objetos, senderos, choquesCerca, inicio: INICIO, lugar: L === LUGARES.laguna ? 'laguna' : 'valle',
    aSendero, desnudo: enMapa(1), luzSol: enMapa(2), total: { choques: choques.length, sombras: sombras.length } };
}
