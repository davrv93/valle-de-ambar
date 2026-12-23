// El mapa del valle (GUION.md, secciones 3, 7 y 8). Pantalla completa, norte arriba, dibujado como un mapa de
// papel: relieve con sombreado de laderas, lago, senderos, arboledas y cordillera, las siete piedras con su
// estado, el jugador, el objetivo y los lugares que otros módulos marquen con `marcar`.
//
// Orientación: el norte es +x y el este es +z, así que con el norte arriba la pantalla usa
//   pantallaX = (z + 512) / 1024 · lado        pantallaY = (512 − x) / 1024 · lado
// y el rumbo del personaje (sin r, cos r) en (x, z) apunta en pantalla hacia (cos r, −sin r).
//
// Rendimiento: el terreno (1 millón de metros cuadrados) se pinta UNA vez, la primera vez que se abre, en
// rebanadas de pocos milisegundos sobre un lienzo fuera de pantalla. Con el mapa cerrado no se dibuja nada.
// Abierto hay dos lienzos apilados: uno fijo (terreno, borde, rosa de los vientos) y otro con lo que cambia
// (piedras, jugador, objetivo, nombres), que se repinta como mucho 30 veces por segundo y solo cuando algo late
// o cambia. Con `modo.pausa` el juego deja de llamarnos, así que mientras está abierto corremos nuestro propio
// requestAnimationFrame.

const MUNDO = 512;                                   // medio lado del mundo, en metros
const LADO_MUNDO = 2 * MUNDO;
const SERIFA = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Times New Roman",serif';
const FASES_SIN_MAPA = ['llegada', 'galaxias', 'duelo', 'acorde', 'epilogo'];     // Karonte en el vacío
const MAX_PX = 1536;                                 // tope del lienzo en píxeles de dispositivo: ~9 MB por lienzo
const VIOLETA = '#c9a8ff', AMBAR = '#ffb54d', TINTA = '#2a170a';
// Teclas del juego que no deben llegarle mientras el mapa está abierto (no se acumulan golpes ni saltos).
const TECLAS_DEL_JUEGO = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
  'KeyC', 'KeyJ', 'KeyE', 'KeyK', 'KeyQ', 'KeyL', 'KeyR', 'KeyF', 'KeyT']);

// Lugares con nombre que no son piedra (GUION.md §3). En la laguna solo se nombran las piedras.
const LUGARES_NOMBRADOS = {
  valle: [
    { id: 'claro', nombre: 'Claro del Despertar', x: 0, z: 58, estilo: 'lugar' },
    { id: 'vado', nombre: 'El Vado', x: -45, z: -190, estilo: 'agua' },
    { id: 'lago', nombre: 'Lago del Poniente', x: 0, z: -380, estilo: 'agua', esp: 2 },
  ],
  laguna: [],
};

// ------------------------------------------------------------------ paletas
// valle: dorados y ámbar de atardecer. laguna: verdes, rosas y agua turquesa.
// `tierra` va por altura (m) y `agua` por profundidad (m): las paradas se interpolan en una tabla.
export const PALETAS = {
  valle: {
    titulo: 'Mapa del Valle de Ámbar', papel: '#e8d4a2',
    tierra: [[0, '#efd9a0'], [1.5, '#e9cd88'], [5, '#dcbd6e'], [11, '#cda458'], [19, '#bb8f50'], [32, '#a67a48'], [48, '#96704c'], [66, '#8d6c5c'], [86, '#b5a595'], [106, '#e6ded0']],
    agua: [[0, '#cfe5cb'], [0.5, '#a6d1c0'], [1.4, '#7bb4af'], [4, '#4f8f9c'], [9, '#336a82'], [18, '#214766']],
    contorno: [74, 46, 20], costa: [58, 40, 24],
    senderoBorde: 'rgba(70,40,14,.62)', senderoCentro: '#f7e7bd',
    arbol: 'rgba(76,88,36,.86)', arbolLuz: 'rgba(168,170,86,.7)', arbolSombra: 'rgba(40,30,10,.3)',
    roca: 'rgba(104,88,76,.95)', rocaLuz: 'rgba(235,220,200,.8)',
    halo: 'rgba(250,238,212,.9)', aguaTexto: '#f3f0e2', aguaHalo: 'rgba(18,48,64,.85)', rosaFondo: 'rgba(244,228,194,.82)',
  },
  laguna: {
    titulo: 'Mapa de la Laguna de Colores', papel: '#dcead2',
    tierra: [[0, '#f4dcd2'], [1.5, '#ead9b8'], [3, '#c6e4a6'], [8, '#a4d28c'], [16, '#80bd78'], [28, '#5fa66b'], [44, '#4c9172'], [62, '#7a8a80'], [84, '#b8a4b2'], [106, '#f0e0e8']],
    agua: [[0, '#c8f1e4'], [0.5, '#9ae6d6'], [1.4, '#5fd3c6'], [4, '#2fb5b0'], [9, '#1f8fa0'], [18, '#176a8a']],
    contorno: [30, 72, 52], costa: [20, 96, 100],
    senderoBorde: 'rgba(110,56,70,.55)', senderoCentro: '#fff0ee',
    arbol: 'rgba(30,110,70,.88)', arbolLuz: 'rgba(140,210,120,.7)', arbolSombra: 'rgba(10,50,40,.3)',
    roca: 'rgba(120,100,120,.95)', rocaLuz: 'rgba(245,230,240,.8)',
    halo: 'rgba(246,252,240,.9)', aguaTexto: '#ffffff', aguaHalo: 'rgba(10,70,90,.85)', rosaFondo: 'rgba(252,236,238,.84)',
  },
};

const acotar = (v, a, b) => (v < a ? a : v > b ? b : v);
const seguro = (fn, otro = null) => { try { const v = fn(); return v === undefined ? otro : v; } catch { return otro; } };
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Tabla de colores: una entrada cada 1/`porMetro` de metro, interpolando entre las paradas.
export function tablaDeColor(paradas, tope, porMetro) {
  const n = Math.ceil(tope * porMetro) + 1, tabla = new Uint8Array(n * 3), p = paradas.map(([h, c]) => [h, ...hexRgb(c)]);
  for (let k = 0, j = 0; k < n; k++) {
    const h = k / porMetro;
    while (j < p.length - 2 && h > p[j + 1][0]) j++;
    const A = p[j], B = p[j + 1], u = acotar((h - A[0]) / (B[0] - A[0]), 0, 1);
    for (let c = 0; c < 3; c++) tabla[k * 3 + c] = Math.round(A[c + 1] + (B[c + 1] - A[c + 1]) * u);
  }
  return { tabla, n };
}

// ------------------------------------------------------------------ el terreno, píxel a píxel
// Pura (sin DOM) para poder probarla en Node. Pinta las filas j0..j1 de un cuadro de N×N píxeles que cubre todo
// el mundo: la fila 0 es el norte (x = +512) y la columna 0 el oeste (z = −512).
//   · color por altura, y por profundidad bajo el agua (con la orilla clara y el vado pálido);
//   · sombreado de laderas con la luz desde el noroeste, como en los mapas de papel;
//   · curvas de nivel cada 6 m (más marcada cada 30) y una línea fina en la orilla.
export function colorearFilas(o, j0, j1) {
  const { N, altura, datos, tierra, agua, contorno, costa, aSendero, senderoRgb } = o, paso = LADO_MUNDO / N;
  const lx = Math.SQRT1_2, lz = -Math.SQRT1_2;               // hacia la luz: norte (+x) y oeste (−z)
  for (let j = j0; j < j1; j++) {
    const x = MUNDO - (j + 0.5) * paso;
    for (let i = 0; i < N; i++) {
      const z = -MUNDO + (i + 0.5) * paso;
      const h = altura(x, z), hn = altura(x + paso, z), he = altura(x, z + paso);
      let r, g, b;
      if (h >= 0) {
        const k = Math.min(tierra.n - 1, (h * 10) | 0) * 3;
        r = tierra.tabla[k]; g = tierra.tabla[k + 1]; b = tierra.tabla[k + 2];
        // Derivada hacia la luz: negativa = ladera que mira al sol. Se comprime para que los riscos no se vuelvan negros.
        const luz = -((hn - h) * lx + (he - h) * lz) / paso * 3.2, t = luz / (1 + Math.abs(luz));
        if (t >= 0) { const a = t * 0.65; r += (255 - r) * a; g += (255 - g) * a; b += (255 - b) * a; }
        else { const m = 1 + t * 0.52; r *= m; g *= m; b *= m; }
        if (h > 0.8) {
          const c0 = Math.floor(h / 6);
          if (c0 !== Math.floor(hn / 6) || c0 !== Math.floor(he / 6)) {
            const a = c0 % 5 === 0 ? 0.3 : 0.15;
            r += (contorno[0] - r) * a; g += (contorno[1] - g) * a; b += (contorno[2] - b) * a;
          }
        }
        if (aSendero && aSendero(x, z) < 1.25) { r += (senderoRgb[0] - r) * 0.8; g += (senderoRgb[1] - g) * 0.8; b += (senderoRgb[2] - b) * 0.8; }
        if (hn < 0 || he < 0) { r += (costa[0] - r) * 0.55; g += (costa[1] - g) * 0.55; b += (costa[2] - b) * 0.55; }
      } else {
        const k = Math.min(agua.n - 1, (-h * 10) | 0) * 3;
        r = agua.tabla[k]; g = agua.tabla[k + 1]; b = agua.tabla[k + 2];
        if (hn >= 0 || he >= 0) { r += (costa[0] - r) * 0.55; g += (costa[1] - g) * 0.55; b += (costa[2] - b) * 0.55; }
      }
      const p = (j * N + i) * 4;
      datos[p] = r; datos[p + 1] = g; datos[p + 2] = b; datos[p + 3] = 255;
    }
  }
}

// ------------------------------------------------------------------ figuras (las usan el mapa y la leyenda)
function camino(c, puntos) { c.beginPath(); puntos.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }

// Piedra: tres siluetas distintas, para que se distingan también sin color.
//   guardada: rombo oscuro con núcleo de ámbar y un aro de guardianas a trazos
//   libre: rombo claro y hueco con cuatro destellos (se puede tocar)
//   recuperada: círculo de ámbar con una marca de visto
function dibujarPiedra(c, estado, x, y, r) {
  c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
  const rombo = k => camino(c, [[x, y - r * k], [x + r * k, y], [x, y + r * k], [x - r * k, y]]);
  if (estado === 'recuperada') {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = AMBAR; c.fill(); c.lineWidth = 2; c.strokeStyle = TINTA; c.stroke();
    c.beginPath(); c.moveTo(x - r * 0.45, y + r * 0.02); c.lineTo(x - r * 0.1, y + r * 0.4); c.lineTo(x + r * 0.5, y - r * 0.38);
    c.lineWidth = Math.max(2, r * 0.26); c.strokeStyle = TINTA; c.stroke();
  } else if (estado === 'libre') {
    for (let a = 0; a < 4; a++) {                                    // destellos en cruz
      const dx = Math.cos(a * Math.PI / 2), dy = Math.sin(a * Math.PI / 2);
      c.beginPath(); c.moveTo(x + dx * r * 1.3, y + dy * r * 1.3); c.lineTo(x + dx * r * 1.75, y + dy * r * 1.75);
      c.lineWidth = 3.6; c.strokeStyle = 'rgba(255,255,255,.85)'; c.stroke(); c.lineWidth = 1.8; c.strokeStyle = TINTA; c.stroke();
    }
    rombo(1.12); c.fillStyle = '#fff1cf'; c.fill(); c.lineWidth = 2; c.strokeStyle = TINTA; c.stroke();
    c.beginPath(); c.arc(x, y, r * 0.3, 0, Math.PI * 2); c.fillStyle = AMBAR; c.fill();
  } else {
    c.beginPath(); c.arc(x, y, r * 1.62, 0, Math.PI * 2);
    c.lineWidth = 3.4; c.strokeStyle = 'rgba(255,255,255,.7)'; c.stroke();
    c.setLineDash([3, 3.4]); c.lineWidth = 1.7; c.strokeStyle = TINTA; c.stroke(); c.setLineDash([]);
    rombo(1.12); c.fillStyle = '#3a2c26'; c.fill(); c.lineWidth = 1.8; c.strokeStyle = '#f1ece4'; c.stroke();
    c.beginPath(); c.arc(x, y, r * 0.28, 0, Math.PI * 2); c.fillStyle = AMBAR; c.fill();
  }
  c.restore();
}

// Jugador: flecha con su rumbo (ang en pantalla, en radianes) sobre un halo.
function dibujarFlecha(c, x, y, ang, r) {
  const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
  c.save(); c.lineJoin = 'round';
  c.beginPath(); c.arc(x, y, r * 1.35, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,.4)'; c.fill();
  camino(c, [[x + ux * r * 1.25, y + uy * r * 1.25], [x - ux * r * 0.85 + vx * r * 0.85, y - uy * r * 0.85 + vy * r * 0.85],
    [x - ux * r * 0.35, y - uy * r * 0.35], [x - ux * r * 0.85 - vx * r * 0.85, y - uy * r * 0.85 - vy * r * 0.85]]);
  c.fillStyle = AMBAR; c.fill(); c.lineWidth = 2.2; c.strokeStyle = TINTA; c.stroke();
  c.restore();
}

// Lugar marcado (La Forja): un banderín. Rival (Karonte): estrella violeta de cuatro puntas.
function dibujarMarca(c, tipo, x, y, r) {
  c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
  if (tipo === 'rival') {
    const p = [];
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, d = k % 2 ? r * 0.5 : r * 1.35; p.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
    camino(c, p); c.fillStyle = VIOLETA; c.fill(); c.lineWidth = 2; c.strokeStyle = '#2c1a52'; c.stroke();
  } else {
    c.beginPath(); c.moveTo(x - r * 0.35, y + r * 0.95); c.lineTo(x - r * 0.35, y - r * 1.15);
    c.lineWidth = 2.2; c.strokeStyle = TINTA; c.stroke();
    camino(c, [[x - r * 0.35, y - r * 1.15], [x + r * 0.95, y - r * 0.65], [x - r * 0.35, y - r * 0.12]]);
    c.fillStyle = '#f1ece4'; c.fill(); c.lineWidth = 1.8; c.strokeStyle = TINTA; c.stroke();
    c.beginPath(); c.arc(x - r * 0.35, y + r * 0.95, r * 0.22, 0, Math.PI * 2); c.fillStyle = TINTA; c.fill();
  }
  c.restore();
}

function dibujarAnillo(c, x, y, r, fase) {
  c.save();
  if (fase > 0) { c.beginPath(); c.arc(x, y, r * (1 + 0.9 * fase), 0, Math.PI * 2); c.lineWidth = 2; c.strokeStyle = `rgba(255,226,122,${(1 - fase) * 0.85})`; c.stroke(); }
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
  c.lineWidth = 5.2; c.strokeStyle = 'rgba(42,23,10,.6)'; c.stroke();
  c.lineWidth = 3; c.strokeStyle = '#ffe27a'; c.stroke();
  c.restore();
}

// ------------------------------------------------------------------ estilos del mapa y sus botones
const CSS = `
.vda-mapa{position:fixed;inset:0;z-index:60;display:grid;place-items:center;color:#f1ece4;background:rgba(14,10,6,.86);
  padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  opacity:0;visibility:hidden;transition:opacity .18s ease,visibility 0s linear .18s;touch-action:none;-webkit-user-select:none;user-select:none}
.vda-mapa.abierto{opacity:1;visibility:visible;transition-delay:0s}
.vda-dialogo{display:grid;grid-template-areas:"cab" "hoja" "pie";gap:10px;justify-items:center;max-width:100%;
  --lado:min(calc(100vw - 20px),calc(100vh - 215px))}
@supports (height:100dvh){.vda-dialogo{--lado:min(calc(100vw - 20px),calc(100dvh - 215px))}}
.vda-cab{grid-area:cab;display:flex;align-items:center;justify-content:space-between;gap:10px 14px;width:var(--lado)}
.vda-cab h2{margin:0;font:500 clamp(17px,2.4vw,24px)/1.15 ${SERIFA};text-shadow:0 1px 10px rgba(0,0,0,.6)}
.vda-cierre{display:flex;align-items:center;gap:10px;flex:none}
.vda-tecla{font-size:12px;opacity:.7}
.vda-cerrar{border:1px solid rgba(255,255,255,.22);border-radius:10px;background:rgba(18,14,10,.72);padding:8px 16px;font:inherit;font-weight:600;font-size:14px;line-height:1.2;cursor:pointer;color:#f1ece4}
.vda-cerrar:hover{background:rgba(60,44,28,.9);border-color:rgba(255,181,77,.7)}
.vda-cerrar:focus-visible,#vda-b-mapa-pc:focus-visible,#vda-b-mapa:focus-visible{outline:2px solid #ffcf8a;outline-offset:3px}
.vda-hoja{grid-area:hoja;position:relative;width:var(--lado);height:var(--lado);border-radius:6px;overflow:hidden;background:#e8d4a2;
  box-shadow:0 12px 44px rgba(0,0,0,.6),0 0 0 1px rgba(255,214,150,.28)}
.vda-hoja canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.vda-pie{grid-area:pie;width:var(--lado);min-height:0}
.vda-objetivo{margin:0 0 8px;text-align:center;font:italic 500 15px/1.35 ${SERIFA};text-wrap:balance}
.vda-objetivo small{display:block;font:600 11px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.18em;text-transform:uppercase;opacity:.75;font-style:normal}
.vda-leyenda{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:5px 14px;font-size:12.5px}
.vda-leyenda li{display:flex;align-items:center;gap:6px}
.vda-leyenda canvas{position:static;inset:auto;width:24px;height:24px;flex:none;touch-action:auto}
.vda-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (min-aspect-ratio:6/5) and (min-width:700px){
  .vda-dialogo{grid-template-areas:"hoja cab" "hoja pie";grid-template-columns:var(--lado) 270px;grid-template-rows:auto 1fr;align-items:start;justify-items:stretch;column-gap:20px;
    --lado:min(calc(100vw - 330px),calc(100vh - 20px))}
  @supports (height:100dvh){.vda-dialogo{--lado:min(calc(100vw - 330px),calc(100dvh - 20px))}}
  .vda-cab{width:auto;flex-direction:column;align-items:flex-start;padding-top:6px}
  .vda-pie{width:auto;overflow:auto;max-height:calc(var(--lado) - 110px)}
  .vda-objetivo{text-align:left}
  .vda-leyenda{flex-direction:column;align-items:flex-start;flex-wrap:nowrap;gap:7px}
}
@media (pointer:coarse){.vda-tecla{display:none}#botones #vda-b-mapa-pc{display:none}}
#vda-b-mapa{right:var(--r);bottom:calc(var(--b) + 236px);width:50px;height:50px;font-size:12px}
@media (prefers-reduced-motion:reduce){.vda-mapa{transition:none}}
`;

// ------------------------------------------------------------------ el mapa
export function crearMapa(ctx) {
  const lugar = ctx.lugar === 'laguna' ? 'laguna' : 'valle', P = PALETAS[lugar];
  const marcas = new Map();                          // id → { x, z, nombre, tipo }
  let abierto = false, pausaPropia = false, capturadoAntes = false, raf = 0;
  let S = 0, D = 0, K = 1;                           // lado en px de CSS, en px de dispositivo, y su cociente
  let sucio = true, fondoSucio = true, etiquetasSucias = true, ultimaPintura = 0, ultimoEstado = 0, clavePie = '';
  let estados = [], etiquetas = [], rosa = null, escala = null, selectAntes = false;
  let terreno = null, terrenoCtx = null, terrenoImg = null, terrenoOpc = null, filaLista = 0, terrenoListo = false, leyendaLista = false;
  const mqReducido = seguro(() => matchMedia('(prefers-reduced-motion: reduce)'));        // se consulta en vivo: el jugador puede cambiarlo
  const reducido = () => !!(mqReducido && mqReducido.matches);
  let latir = false;                                 // hay objetivo con coordenadas: el anillo late (salvo movimiento reducido)

  // ---------------- HTML y estilos propios ----------------
  const h = (tag, atr = {}, ...hijos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(atr)) { if (k === 'class') e.className = v; else if (k === 'texto') e.textContent = v; else e.setAttribute(k, v); }
    for (const x of hijos) if (x) e.appendChild(x);
    return e;
  };
  const estilo = h('style', { texto: CSS }); document.head.appendChild(estilo);
  const cerrarBtn = h('button', { type: 'button', class: 'vda-cerrar', texto: 'Cerrar' });
  const lienzoFondo = h('canvas', { 'aria-hidden': 'true' });
  const lienzoMarcas = h('canvas', { role: 'img', 'aria-label': P.titulo });
  const hoja = h('div', { class: 'vda-hoja' }, lienzoFondo, lienzoMarcas);
  const pieObjetivoTxt = h('span');
  const pieObjetivo = h('p', { class: 'vda-objetivo' }, h('small', { texto: 'Objetivo' }), pieObjetivoTxt);
  pieObjetivo.hidden = true;
  const ICONOS = [['guardada', 'Guardada por Sordinas'], ['libre', 'Libre: tócala'], ['recuperada', 'Recuperada'], ['jugador', 'Tú'], ['objetivo', 'Objetivo']];
  const leyenda = h('ul', { class: 'vda-leyenda', 'aria-label': 'Leyenda' }, ...ICONOS.map(([ico, txt]) => h('li', {}, h('canvas', { 'data-ico': ico }), h('span', { texto: txt }))));
  const lista = h('ul', { class: 'vda-sr', 'aria-label': 'Piedras y su estado' });
  const dialogo = h('section', { class: 'vda-dialogo', role: 'dialog', 'aria-modal': 'true', 'aria-label': P.titulo },
    h('header', { class: 'vda-cab' }, h('h2', { texto: P.titulo }), h('div', { class: 'vda-cierre' }, h('span', { class: 'vda-tecla', texto: 'M o Esc' }), cerrarBtn)),
    hoja, h('footer', { class: 'vda-pie' }, pieObjetivo, leyenda, lista));
  const raiz = h('div', { class: 'vda-mapa', id: 'vda-mapa' }, dialogo);
  document.body.appendChild(raiz);
  const cFondo = lienzoFondo.getContext('2d'), cMarcas = lienzoMarcas.getContext('2d');

  // Botón «Mapa» para el ratón, junto a los de #botones; y uno redondo para los dedos, sobre la columna de
  // botones táctiles (por encima de «Acorde», sin tapar a ninguno). El de #botones se oculta en pantallas táctiles.
  const botones = document.getElementById('botones');
  const botonPc = h('button', { type: 'button', class: 'boton', id: 'vda-b-mapa-pc', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Mapa (M)', texto: 'Mapa' });
  const botonTactil = h('button', { type: 'button', class: 'tactil redondo', id: 'vda-b-mapa', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': 'Mapa', texto: 'Mapa' });
  if (botones) botones.insertBefore(botonPc, botones.firstChild);
  document.body.appendChild(botonTactil);
  const devolverFoco = () => { const l = document.getElementById('lienzo'); if (l) l.focus({ preventScroll: true }); };
  for (const b of [botonPc, botonTactil]) b.addEventListener('click', () => { alternar(); if (!abierto) devolverFoco(); });

  cerrarBtn.addEventListener('click', () => cerrar());
  raiz.addEventListener('click', e => { if (e.target === raiz) cerrar(); });           // tocar el fondo oscuro también cierra
  raiz.addEventListener('contextmenu', e => e.preventDefault());

  // Teclado. El juego ya llama a alternar() con la M; aquí solo se corta la repetición de la M (mantenerla
  // pulsada abriría y cerraría sin parar), se cierra con Esc, se retiene el foco y se retienen las teclas de acción.
  addEventListener('keydown', e => {
    if (e.code === 'KeyM' && e.repeat) { e.stopImmediatePropagation(); return; }
    if (!abierto) return;
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(); return; }
    if (e.code === 'Tab') { e.preventDefault(); cerrarBtn.focus({ preventScroll: true }); return; }
    if (TECLAS_DEL_JUEGO.has(e.code)) e.stopImmediatePropagation();
  }, true);

  // ---------------- proyección ----------------
  const posX = z => (z + MUNDO) / LADO_MUNDO * S;
  const posY = x => (MUNDO - x) / LADO_MUNDO * S;
  const radioMarca = () => acotar(S * 0.02, 7, 12);
  const tamTexto = () => acotar(Math.round(S / 30), 11, 17);

  // ---------------- terreno: una sola vez, en rebanadas ----------------
  function iniciarTerreno() {
    if (terreno) return;
    const N = ctx.tactil ? 768 : 1024, m = ctx.mundo;
    terreno = document.createElement('canvas'); terreno.width = terreno.height = N;
    terrenoCtx = terreno.getContext('2d'); terrenoImg = terrenoCtx.createImageData(N, N);
    const senderosOk = Array.isArray(m.senderos) && m.senderos.length > 0;
    terrenoOpc = { N, altura: m.altura, datos: terrenoImg.data, tierra: tablaDeColor(P.tierra, 110, 10), agua: tablaDeColor(P.agua, 20, 10),
      contorno: P.contorno, costa: P.costa,
      // Sin las curvas de los senderos, se marcan los píxeles que el juego considera sendero.
      aSendero: senderosOk ? null : m.aSendero, senderoRgb: hexRgb(P.senderoCentro) };
    filaLista = 0; terrenoListo = false;
  }
  function trabajarTerreno(presupuestoMs = 14) {
    if (terrenoListo || !terrenoOpc) return;
    const t0 = performance.now(), desde = filaLista, N = terrenoOpc.N;
    while (filaLista < N && performance.now() - t0 < presupuestoMs) {
      const j1 = Math.min(N, filaLista + 8);
      colorearFilas(terrenoOpc, filaLista, j1);
      filaLista = j1;
    }
    if (filaLista > desde) terrenoCtx.putImageData(terrenoImg, 0, 0, 0, desde, N, filaLista - desde);
    fondoSucio = sucio = true;
    if (filaLista >= N) { pintarObjetosDelTerreno(); terrenoListo = true; terrenoImg = null; terrenoOpc = null; }
  }
  // Senderos, árboles y peñones sobre el relieve ya coloreado.
  function pintarObjetosDelTerreno() {
    const c = terrenoCtx, N = terreno.width, k = N / LADO_MUNDO, m = ctx.mundo;
    const px = z => (z + MUNDO) * k, py = x => (MUNDO - x) * k;
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    const trazos = Array.isArray(m.senderos) ? m.senderos : [];
    for (const [ancho, color] of [[5.4 * k * 1.9, P.senderoBorde], [2.5 * k * 1.9, P.senderoCentro]]) {
      c.lineWidth = Math.max(1.2, ancho); c.strokeStyle = color;
      for (const linea of trazos) {
        if (!linea || linea.length < 2) continue;
        c.beginPath(); c.moveTo(px(linea[0][1]), py(linea[0][0]));
        for (let i = 1; i < linea.length; i++) c.lineTo(px(linea[i][1]), py(linea[i][0]));
        c.stroke();
      }
    }
    const arboles = [];
    for (const lista of (m.objetos && m.objetos.arbol) || []) for (const a of lista) arboles.push(a);
    const copa = a => Math.max(1.15, a.s * 0.55 * k);
    // sombra hacia el sureste (la luz viene del noroeste), copa y un brillo hacia el noroeste
    for (const [color, dx, dy, f] of [[P.arbolSombra, 0.9, 0.9, 1.05], [P.arbol, 0, 0, 1], [P.arbolLuz, -0.35, -0.35, 0.45]]) {
      c.fillStyle = color; c.beginPath();
      for (const a of arboles) { const x = px(a.z) + dx, y = py(a.x) + dy, r = copa(a) * f; c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
      c.fill();
    }
    const rocas = (m.objetos && m.objetos.penon) || [];
    for (const [color, dx, dy, f] of [[P.roca, 0, 0, 1], [P.rocaLuz, -0.5, -0.5, 0.42]]) {
      c.fillStyle = color; c.beginPath();
      for (const r0 of rocas) { const x = px(r0.z) + dx, y = py(r0.x) + dy, r = Math.max(1.3, (r0.sx || 1) * 0.9 * k) * f; c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
      c.fill();
    }
    c.restore();
  }

  // ---------------- medir y preparar los lienzos ----------------
  function medir() {
    const lado = Math.round(hoja.clientWidth);
    if (!lado) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), d = Math.min(Math.round(lado * dpr), MAX_PX);
    if (lado === S && d === D) return;
    S = lado; D = d; K = D / S;
    lienzoFondo.width = lienzoFondo.height = lienzoMarcas.width = lienzoMarcas.height = D;
    fondoSucio = sucio = etiquetasSucias = true;
  }

  // ---------------- lo fijo: terreno, retícula, borde, rosa de los vientos y escala ----------------
  function pintarFondo() {
    const c = cFondo;
    c.setTransform(K, 0, 0, K, 0, 0);
    c.fillStyle = P.papel; c.fillRect(0, 0, S, S);
    if (terreno && filaLista > 0) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(terreno, 0, 0, S, S); }
    c.save();                                          // retícula cada 256 m
    c.setLineDash([2, 5]); c.lineWidth = 1; c.strokeStyle = 'rgba(40,24,10,.22)';
    c.beginPath(); for (let i = 1; i < 4; i++) { const v = Math.round(S * i / 4) + 0.5; c.moveTo(v, 0); c.lineTo(v, S); c.moveTo(0, v); c.lineTo(S, v); } c.stroke();
    c.restore();
    const vi = c.createRadialGradient(S / 2, S / 2, S * 0.4, S / 2, S / 2, S * 0.78);
    vi.addColorStop(0, 'rgba(40,22,6,0)'); vi.addColorStop(1, 'rgba(40,22,6,.42)');
    c.fillStyle = vi; c.fillRect(0, 0, S, S);
    c.lineWidth = 2; c.strokeStyle = 'rgba(40,24,10,.92)'; c.strokeRect(1, 1, S - 2, S - 2);
    c.lineWidth = 1; c.strokeStyle = 'rgba(250,236,200,.6)'; c.strokeRect(5.5, 5.5, S - 11, S - 11);
    // rosa de los vientos, abajo a la derecha
    const R = acotar(S * 0.05, 17, 36), cx = S - R * 1.9, cy = S - R * 1.95;
    c.beginPath(); c.arc(cx, cy, R * 1.62, 0, Math.PI * 2); c.fillStyle = P.rosaFondo; c.fill(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(40,24,10,.7)'; c.stroke();
    const puntas = [];
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, d = k % 2 ? R * 0.3 : R; puntas.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d]); }
    camino(c, puntas); c.fillStyle = '#4a2f14'; c.fill();
    camino(c, [[cx, cy - R], [cx + R * 0.3 * Math.SQRT1_2, cy - R * 0.3 * Math.SQRT1_2], [cx - R * 0.3 * Math.SQRT1_2, cy - R * 0.3 * Math.SQRT1_2]]);
    c.fillStyle = '#e0912a'; c.fill();
    c.font = `700 ${Math.round(R * 0.62)}px ${SERIFA}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = TINTA;
    c.fillText('N', cx, cy - R * 1.06);
    rosa = { x0: cx - R * 1.7, y0: cy - R * 1.7, x1: cx + R * 1.7, y1: cy + R * 1.7 };
    // escala: 200 m
    const largo = 200 / LADO_MUNDO * S, ex = 14, ey = S - 16;
    c.lineCap = 'butt';
    for (const [ancho, color] of [[5, P.halo], [2, TINTA]]) {
      c.lineWidth = ancho; c.strokeStyle = color; c.beginPath();
      c.moveTo(ex, ey - 5); c.lineTo(ex, ey); c.lineTo(ex + largo, ey); c.lineTo(ex + largo, ey - 5); c.stroke();
    }
    c.font = `600 ${Math.max(10, tamTexto() - 2)}px ${SERIFA}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.lineJoin = 'round'; c.lineWidth = 3.4; c.strokeStyle = P.halo; c.strokeText('200 m', ex, ey - 8); c.fillStyle = TINTA; c.fillText('200 m', ex, ey - 8);
    escala = { x0: ex - 4, y0: ey - 8 - tamTexto() - 4, x1: ex + largo + 4, y1: ey + 4 };
    fondoSucio = false;
  }

  // ---------------- estado de las piedras, objetivo, jugador ----------------
  function actualizarEstados() {
    const hitos = Array.isArray(ctx.hitos) ? ctx.hitos : [];
    estados = hitos.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.z)).map(p => {
      const recuperada = !!(ctx.halladas && ctx.halladas.has(p.id));
      const guardianas = recuperada ? 0 : Number(seguro(() => ctx.combate.quedan(p.id), 0)) || 0;
      return { id: p.id, nombre: String(p.nombre || p.id), x: p.x, z: p.z, estado: recuperada ? 'recuperada' : guardianas > 0 ? 'guardada' : 'libre' };
    });
    ultimoEstado = performance.now();
    const txt = P.titulo + '. Piedras: ' + estados.map(e => `${e.nombre}, ${e.estado}`).join('; ') + '.';
    if (lienzoMarcas.getAttribute('aria-label') !== txt) {
      lienzoMarcas.setAttribute('aria-label', txt);
      lista.textContent = '';
      for (const e of estados) lista.appendChild(h('li', { texto: `${e.nombre}: ${e.estado}` }));
    }
  }
  function leerObjetivo() {
    const o = seguro(() => ctx.historia.objetivo());
    if (!o || typeof o !== 'object') return null;
    return { texto: typeof o.texto === 'string' ? o.texto : '', x: o.x, z: o.z, tiene: Number.isFinite(o.x) && Number.isFinite(o.z) };
  }
  const posJugador = () => {
    const J = ctx.J || {};
    const x = Number.isFinite(J.x) ? J.x : 0, z = Number.isFinite(J.z) ? J.z : 0, r = Number.isFinite(J.rumbo) ? J.rumbo : 0;
    return { x, z, ang: Math.atan2(-Math.sin(r), Math.cos(r)) };
  };

  // ---------------- nombres: colocados para que no se pisen entre sí ni con las figuras ----------------
  function fuenteDe(estiloNombre, fs) {
    return estiloNombre === 'piedra' || estiloNombre === 'rival' ? `600 ${fs}px ${SERIFA}` : `italic 500 ${fs}px ${SERIFA}`;
  }
  function calcularEtiquetas() {
    const c = cMarcas, fs = tamTexto(), rr = radioMarca(), pad = 6, hT = Math.round(fs * 1.25);
    const soportaEsp = 'letterSpacing' in c, corto = S < 560;
    const circulos = [], cajas = [];
    if (rosa) cajas.push(rosa);
    if (escala) cajas.push(escala);
    const piedras = estados.map(e => ({ ...e, px: posX(e.z), py: posY(e.x) }));
    for (const e of piedras) circulos.push({ x: e.px, y: e.py, r: rr * 1.75 });
    const lugares = [...marcas.entries()].map(([id, m]) => ({ id, ...m, px: acotar(posX(m.z), 0, S), py: acotar(posY(m.x), 0, S) }));
    for (const m of lugares) circulos.push({ x: m.px, y: m.py, r: rr * 1.45 });
    const yo = posJugador(), jx = acotar(posX(yo.z), 0, S), jy = acotar(posY(yo.x), 0, S);
    circulos.push({ x: jx, y: jy, r: rr * 1.5 });
    const obj = leerObjetivo();
    if (obj && obj.tiene) circulos.push({ x: acotar(posX(obj.z), 0, S), y: acotar(posY(obj.x), 0, S), r: rr * 2.3 });

    const items = [];
    for (const e of piedras) items.push({ x: e.px, y: e.py, r: rr * 1.75, textos: corto ? [e.nombre.replace(/^Piedra (?:de la |del |de los |de las |de )/i, '')] : [e.nombre, e.nombre.replace(/^Piedra (?:de la |del |de los |de las |de )/i, '')], estilo: 'piedra', obligatoria: true });
    for (const m of lugares) items.push({ x: m.px, y: m.py, r: rr * 1.45, textos: [m.nombre], estilo: m.tipo === 'rival' ? 'rival' : 'lugar', obligatoria: true });
    for (const n of LUGARES_NOMBRADOS[lugar]) {
      const x = posX(n.z), y = posY(n.x);
      const marcador = n.id === 'claro' && !circulos.some(ci => Math.hypot(ci.x - x, ci.y - y) < rr * 2.3);   // el punto del claro solo si no se encima con una piedra
      items.push({ x, y, r: marcador ? 4 : 0, textos: [n.nombre], estilo: n.estilo, esp: n.esp || 0, obligatoria: false, punto: marcador });
    }
    const chocan = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    const penal = rect => {
      let p = 0;
      for (const b of cajas) if (chocan(rect, b)) p += 1000;
      for (const ci of circulos) {
        const nx = acotar(ci.x, rect.x0, rect.x1), ny = acotar(ci.y, rect.y0, rect.y1);
        if (Math.hypot(nx - ci.x, ny - ci.y) < ci.r) p += 600;
      }
      return p;
    };
    etiquetas = [];
    for (const it of items) {
      let mejor = null;
      for (const texto of it.textos) {
        c.font = fuenteDe(it.estilo, fs);
        if (soportaEsp) c.letterSpacing = (it.esp || 0) + 'px';
        let w = c.measureText(texto).width + (soportaEsp ? 0 : (it.esp || 0) * texto.length);
        if (soportaEsp) c.letterSpacing = '0px';
        w = Math.ceil(w) + 2;
        const d = it.r + 3, cand = [];
        if (it.r === 0) {
          for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [0.35, 1], [-0.35, 1], [0.35, -1], [-0.35, -1], [0, 2], [0, -2]]) cand.push([dx * w, dy * hT]);
        } else {
          for (let tier = 0; tier < 3; tier++) {
            const dd = d + tier * hT * 0.9, dg = dd * 0.72;
            cand.push([dd + w / 2, 0], [-(dd + w / 2), 0], [0, -(dd + hT / 2)], [0, dd + hT / 2],
              [dg + w / 2, -(dg + hT / 2)], [dg + w / 2, dg + hT / 2], [-(dg + w / 2), -(dg + hT / 2)], [-(dg + w / 2), dg + hT / 2]);
          }
        }
        for (const [dx, dy] of cand) {
          const cx = acotar(it.x + dx, w / 2 + pad, S - w / 2 - pad), cy = acotar(it.y + dy, hT / 2 + pad, S - hT / 2 - pad);
          const rect = { x0: cx - w / 2 - 1, y0: cy - hT / 2 - 1, x1: cx + w / 2 + 1, y1: cy + hT / 2 + 1 };
          const p = penal(rect);
          if (!mejor || p < mejor.p) mejor = { p, cx, cy, rect, texto };
          if (p === 0) break;
        }
        if (mejor && mejor.p === 0) break;
      }
      if (!mejor || (!it.obligatoria && mejor.p > 0)) continue;
      cajas.push(mejor.rect);
      etiquetas.push({ texto: mejor.texto, cx: mejor.cx, cy: mejor.cy, estilo: it.estilo, esp: it.esp || 0, punto: it.punto ? { x: it.x, y: it.y } : null });
    }
    etiquetasSucias = false;
  }

  // ---------------- lo que cambia ----------------
  function pintarMarcas(ahora) {
    const c = cMarcas, rr = radioMarca(), fs = tamTexto();
    const quieto = reducido();
    c.setTransform(K, 0, 0, K, 0, 0);
    c.clearRect(0, 0, S, S);
    if (etiquetasSucias) calcularEtiquetas();
    const yo = posJugador(), jx = acotar(posX(yo.z), 0, S), jy = acotar(posY(yo.x), 0, S), obj = leerObjetivo();
    latir = !!(obj && obj.tiene);
    // objetivo: anillo que late, y un trazo discontinuo desde el jugador
    if (obj && obj.tiene) {
      const ox = acotar(posX(obj.z), 0, S), oy = acotar(posY(obj.x), 0, S);
      if (Math.hypot(ox - jx, oy - jy) > rr * 3) {
        c.save(); c.setLineDash([6, 6]); c.lineWidth = 3; c.strokeStyle = 'rgba(42,23,10,.35)'; c.beginPath(); c.moveTo(jx, jy); c.lineTo(ox, oy); c.stroke();
        c.lineWidth = 1.6; c.strokeStyle = 'rgba(255,226,122,.9)'; c.stroke(); c.restore();
      }
      const t = ahora / 1000, fase = quieto ? 0 : (t % 1.6) / 1.6, resp = quieto ? 0 : 0.07 * Math.sin(t * Math.PI * 2 / 1.6);
      dibujarAnillo(c, ox, oy, rr * 1.85 * (1 + resp), fase);
    }
    for (const m of marcas.values()) dibujarMarca(c, m.tipo, acotar(posX(m.z), 0, S), acotar(posY(m.x), 0, S), rr);
    for (const e of estados) dibujarPiedra(c, e.estado, posX(e.z), posY(e.x), rr);
    dibujarFlecha(c, jx, jy, yo.ang, rr * 1.05);
    // nombres: letra oscura con un halo claro, o al revés sobre el agua
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const soportaEsp = 'letterSpacing' in c;
    for (const e of etiquetas) {
      c.font = fuenteDe(e.estilo, fs);
      if (soportaEsp) c.letterSpacing = e.esp + 'px';
      const agua = e.estilo === 'agua', rival = e.estilo === 'rival';
      c.lineWidth = fs * 0.32; c.strokeStyle = agua ? P.aguaHalo : P.halo; c.strokeText(e.texto, e.cx, e.cy);
      c.fillStyle = agua ? P.aguaTexto : rival ? '#4a2a86' : TINTA; c.fillText(e.texto, e.cx, e.cy);
      if (soportaEsp) c.letterSpacing = '0px';
      if (e.punto) { c.beginPath(); c.arc(e.punto.x, e.punto.y, 2.6, 0, Math.PI * 2); c.fillStyle = TINTA; c.fill(); c.lineWidth = 1.4; c.strokeStyle = P.halo; c.stroke(); }
    }
    if (!terrenoListo) {
      c.font = `italic 500 ${fs + 3}px ${SERIFA}`; c.lineWidth = 4; c.strokeStyle = P.halo; c.strokeText('Dibujando el valle…', S / 2, S / 2); c.fillStyle = TINTA; c.fillText('Dibujando el valle…', S / 2, S / 2);
    }
    // el pie, en HTML (se lee con lector de pantalla y se ajusta solo)
    const pie = obj && obj.texto ? obj.texto : '';
    if (pie !== clavePie) { clavePie = pie; pieObjetivoTxt.textContent = pie; pieObjetivo.hidden = !pie; }
    sucio = false;
  }
  function pintarLeyenda() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), L = 24;
    for (const lienzo of leyenda.querySelectorAll('canvas')) {
      lienzo.width = lienzo.height = Math.round(L * dpr);
      const c = lienzo.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ico = lienzo.dataset.ico;
      if (ico === 'jugador') dibujarFlecha(c, L / 2, L / 2, -Math.PI / 4, 7);
      else if (ico === 'objetivo') dibujarAnillo(c, L / 2, L / 2, 8, 0);
      else dibujarPiedra(c, ico, L / 2, L / 2, ico === 'guardada' ? 6 : 7);
    }
    leyendaLista = true;
  }

  // ---------------- abrir y cerrar ----------------
  function sinMapaAhora() {
    if (seguro(() => ctx.combate.C.cine, null)) return true;               // cinemática del combate
    if (seguro(() => ctx.historia.enCine, false)) return true;             // secuencia de la historia
    return FASES_SIN_MAPA.includes(seguro(() => ctx.rival.fase, null));   // Karonte en el vacío
  }
  function abrir() {
    if (abierto) return;
    if (ctx.jugando === false) return;                                     // en la portada no hay nada que mirar
    if (sinMapaAhora()) { seguro(() => ctx.avisar('', 'Aquí no hay mapa', 2.2)); return; }
    abierto = true;
    if (ctx.modo && !ctx.modo.pausa) { ctx.modo.pausa = true; pausaPropia = true; }
    const lienzoJuego = document.getElementById('lienzo');
    capturadoAntes = !!lienzoJuego && document.pointerLockElement === lienzoJuego;
    seguro(() => ctx.mandos.soltarCursor());
    raiz.classList.add('abierto');
    botonPc.setAttribute('aria-expanded', 'true'); botonTactil.setAttribute('aria-expanded', 'true');
    iniciarTerreno();
    medir();
    if (!leyendaLista) pintarLeyenda();
    actualizarEstados();
    sucio = fondoSucio = etiquetasSucias = true; ultimaPintura = 0;
    cerrarBtn.focus({ preventScroll: true });
    cancelAnimationFrame(raf); raf = requestAnimationFrame(bucle);
  }
  function cerrar() {
    if (!abierto) return;
    abierto = false;
    cancelAnimationFrame(raf); raf = 0;
    if (pausaPropia && ctx.modo) { ctx.modo.pausa = false; pausaPropia = false; }   // quien enciende un modo lo apaga
    raiz.classList.remove('abierto');
    botonPc.setAttribute('aria-expanded', 'false'); botonTactil.setAttribute('aria-expanded', 'false');
    devolverFoco();
    // Solo se recaptura el cursor si lo teníamos capturado al abrir (y nunca en táctil). Si el navegador lo
    // niega (Esc no cuenta como gesto), basta un clic en el juego.
    if (capturadoAntes && !ctx.tactil) seguro(() => ctx.mandos.capturar());
    seguro(() => ctx.mandos.leer(0));                                      // descarta lo pulsado mientras el mapa estaba abierto
  }
  function alternar() { if (abierto) cerrar(); else abrir(); }

  // Control de consola: «Select/Back» (botón 8) abre y cierra.
  function leerControl() {
    if (!navigator.getGamepads) return;
    let pulsado = false;
    const lista = navigator.getGamepads();
    for (let i = 0; i < lista.length; i++) { const g = lista[i]; if (g && g.connected && g.buttons[8] && g.buttons[8].pressed) pulsado = true; }
    if (pulsado && !selectAntes && (abierto || ctx.jugando)) alternar();
    selectAntes = pulsado;
  }

  // Bucle propio mientras está abierto (el juego, en pausa, no nos llama).
  function bucle(ahora) {
    if (!abierto) return;
    raf = requestAnimationFrame(bucle);
    leerControl();
    if (!abierto) return;                                                  // el control pudo cerrarlo
    medir();
    trabajarTerreno();
    if (ahora - ultimoEstado > 500) { actualizarEstados(); sucio = true; }
    const late = latir && !reducido();
    if (fondoSucio) pintarFondo();
    if ((sucio || late) && ahora - ultimaPintura >= 33) { ultimaPintura = ahora; pintarMarcas(ahora); }
  }

  return {
    // Cerrado, el juego nos llama en cada cuadro: solo se vigila el botón del control.
    avanzar() { if (!abierto && ctx.jugando) leerControl(); },
    alternar, abrir, cerrar,
    get abierto() { return abierto; },
    marcar(id, datos = {}) {
      if (id === undefined || id === null || !datos || !Number.isFinite(datos.x) || !Number.isFinite(datos.z)) return;
      marcas.set(id, { x: datos.x, z: datos.z, nombre: String(datos.nombre || ''), tipo: datos.tipo === 'rival' ? 'rival' : 'lugar' });
      etiquetasSucias = sucio = true;
    },
    desmarcar(id) { if (marcas.delete(id)) etiquetasSucias = sucio = true; },
    // Para pruebas: estado plano y posición del jugador en píxeles del mapa (el lado actual, o 1024 si nunca se abrió).
    probar() {
      actualizarEstados();
      const lado = S || LADO_MUNDO, yo = posJugador();
      const px = acotar((yo.z + MUNDO) / LADO_MUNDO * lado, 0, lado), py = acotar((MUNDO - yo.x) / LADO_MUNDO * lado, 0, lado);
      return { abierto, marcas: [...marcas.keys()], piedras: estados.map(e => ({ id: e.id, estado: e.estado })),
        jugador: { px: Math.round(px * 10) / 10, py: Math.round(py * 10) / 10 }, lado, terrenoListo };
    },
  };
}
