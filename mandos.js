// Mandos del juego: teclado y ratón, pantalla táctil (palanca a la izquierda, cámara a la derecha) y
// control de consola. Los tres llegan al juego con la misma forma, así que da igual con cuál se juegue.
//
// leer(dt) devuelve: x, y (palanca de movimiento, de -1 a 1; y positivo es hacia donde mira la cámara),
// correr (mantener), caminar (alternar), saltar (solo en el cuadro en que se pulsa), camX y camY
// (giro de cámara de este cuadro, en radianes) y zoom (pasos de rueda). Las acciones de combate (atacar, arpa,
// esquivar, final, comer) valen true solo en el cuadro en que se piden.
//
// Ratón: con el cursor capturado, mover gira la cámara y el clic golpea. Si el navegador no deja capturarlo,
// arrastrar gira la cámara y un clic corto golpea.

const TECLAS = {
  adelante: ['KeyW', 'ArrowUp'], atras: ['KeyS', 'ArrowDown'], izquierda: ['KeyA', 'ArrowLeft'], derecha: ['KeyD', 'ArrowRight'],
  correr: ['ShiftLeft', 'ShiftRight'], saltar: ['Space'], caminar: ['KeyC'],
  atacar: ['KeyJ'], arpa: ['KeyE', 'KeyK'], esquivar: ['KeyQ', 'KeyL'], final: ['KeyR'], comer: ['KeyF'], fijar: ['KeyT', 'Tab'],
};

export function crearMandos(lienzo, { alUsar = () => {} } = {}) {
  const abajo = new Set();
  const estado = { camX: 0, camY: 0, zoom: 0, saltar: false, caminar: false, tocoCamara: 0 };
  const ACCIONES = ['atacar', 'arpa', 'esquivar', 'final', 'comer', 'fijar'], pide = {};
  const pulsada = accion => TECLAS[accion].some(c => abajo.has(c));
  const forzada = { x: 0, y: 0, correr: false, activa: false };     // para pruebas automáticas

  // ---------------- teclado ----------------
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const propia = Object.values(TECLAS).some(l => l.includes(e.code));
    if (!propia) return;
    if (e.code === 'Tab' && !capturado()) return;                    // sin el cursor capturado, Tab sigue sirviendo para moverse por la página
    if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName) && e.code === 'Space') return;
    e.preventDefault();
    if (e.repeat) return;
    abajo.add(e.code);
    if (TECLAS.saltar.includes(e.code)) estado.saltar = true;
    if (TECLAS.caminar.includes(e.code)) estado.caminar = !estado.caminar;
    for (const a of ACCIONES) if (TECLAS[a].includes(e.code)) pide[a] = true;
    alUsar('teclado');
  });
  addEventListener('keyup', e => abajo.delete(e.code));
  addEventListener('blur', () => abajo.clear());

  // ---------------- ratón y dedos sobre la imagen ----------------
  const palanca = document.getElementById('palanca'), perilla = document.getElementById('perilla');
  const RADIO = 56;                                                  // píxeles de recorrido de la palanca
  const dedoPalanca = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, arrastres = new Map();
  const capturado = () => document.pointerLockElement === lienzo;
  const capturar = () => { try { const p = lienzo.requestPointerLock && lienzo.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* sin captura: se arrastra */ } };
  // El botón derecho pulsado junto con el izquierdo llega como pointermove, no como pointerdown: por eso mousedown.
  lienzo.addEventListener('mousedown', e => { if (e.button === 2) pide.arpa = true; else if (e.button === 1) { e.preventDefault(); pide.fijar = true; } else if (e.button === 0 && capturado()) pide.atacar = true; });
  addEventListener('mousemove', e => {
    if (!capturado()) return;
    estado.camX += acotado(e.movementX) * 0.0024; estado.camY += acotado(e.movementY) * 0.0024; estado.tocoCamara = performance.now();
  });
  const acotado = v => Math.max(-160, Math.min(160, v || 0));        // algunos navegadores mandan saltos enormes al capturar
  lienzo.addEventListener('pointerdown', e => {
    if (capturado() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    lienzo.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && dedoPalanca.id === null && e.clientX < innerWidth * 0.45) {
      Object.assign(dedoPalanca, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
      if (palanca) { palanca.style.left = e.clientX + 'px'; palanca.style.top = e.clientY + 'px'; palanca.classList.add('viva'); }
      alUsar('tactil');
    } else {
      arrastres.set(e.pointerId, { x: e.clientX, y: e.clientY, tipo: e.pointerType, desde: performance.now(), recorrido: 0 });
      alUsar(e.pointerType === 'touch' ? 'tactil' : 'raton');
    }
  });
  lienzo.addEventListener('pointermove', e => {
    if (e.pointerId === dedoPalanca.id) {
      let dx = e.clientX - dedoPalanca.x0, dy = e.clientY - dedoPalanca.y0;
      const d = Math.hypot(dx, dy);
      if (d > RADIO) { dx *= RADIO / d; dy *= RADIO / d; }
      dedoPalanca.x = dx / RADIO; dedoPalanca.y = -dy / RADIO;
      if (perilla) perilla.style.transform = `translate(${dx}px, ${dy}px)`;
      return;
    }
    const a = arrastres.get(e.pointerId);
    if (!a) return;
    const sens = a.tipo === 'touch' ? 0.0062 : 0.0044;
    estado.camX += (e.clientX - a.x) * sens; estado.camY += (e.clientY - a.y) * sens;
    estado.tocoCamara = performance.now();
    a.recorrido += Math.abs(e.clientX - a.x) + Math.abs(e.clientY - a.y);
    a.x = e.clientX; a.y = e.clientY;
  });
  const soltar = e => {
    if (e.pointerId === dedoPalanca.id) {
      dedoPalanca.id = null; dedoPalanca.x = dedoPalanca.y = 0;
      if (palanca) palanca.classList.remove('viva');
      if (perilla) perilla.style.transform = '';
    }
    const a = arrastres.get(e.pointerId);
    if (a && a.tipo === 'mouse' && e.type === 'pointerup' && a.recorrido < 7 && performance.now() - a.desde < 260) { pide.atacar = true; capturar(); }
    arrastres.delete(e.pointerId);
  };
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  lienzo.addEventListener('wheel', e => { e.preventDefault(); estado.zoom += Math.sign(e.deltaY); }, { passive: false });
  lienzo.addEventListener('contextmenu', e => e.preventDefault());

  // ---------------- botones táctiles ----------------
  let botonCorrer = false;
  const boton = (id, alBajar, alSubir) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('pulsado'); alBajar(); alUsar('tactil'); });
    const fin = () => { b.classList.remove('pulsado'); alSubir && alSubir(); };
    b.addEventListener('pointerup', fin); b.addEventListener('pointercancel', fin);
    b.addEventListener('contextmenu', e => e.preventDefault());
  };
  boton('b-saltar', () => { estado.saltar = true; });
  for (const [id, a] of [['b-atacar', 'atacar'], ['b-arpa', 'arpa'], ['b-esquivar', 'esquivar'], ['b-final', 'final'], ['b-baya', 'comer']]) boton(id, () => { pide[a] = true; });
  boton('b-correr', () => { botonCorrer = true; }, () => { botonCorrer = false; });

  // ---------------- control de consola ----------------
  let saltoControl = false;
  const BOTONES = { atacar: 2, arpa: 3, esquivar: 1, final: 4, comer: 12, fijar: 11 }, antesControl = {};
  const muerta = v => Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84;

  return {
    forzada, pide, capturar,
    soltarCursor: () => { if (capturado()) document.exitPointerLock(); },
    get caminar() { return estado.caminar; },
    ultimoGiroManual: () => estado.tocoCamara,
    leer(dt) {
      let x = (pulsada('derecha') ? 1 : 0) - (pulsada('izquierda') ? 1 : 0), y = (pulsada('adelante') ? 1 : 0) - (pulsada('atras') ? 1 : 0);
      let correr = pulsada('correr') || botonCorrer, saltar = estado.saltar, camX = estado.camX, camY = estado.camY;
      if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
      if (dedoPalanca.id !== null) { x = dedoPalanca.x; y = dedoPalanca.y; }
      const control = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find(c => c && c.connected && c.axes.length >= 2);
      if (control) {
        const cx = muerta(control.axes[0]), cy = -muerta(control.axes[1]);
        if (cx || cy) { x = cx; y = cy; alUsar('control'); }
        if (control.axes.length >= 4) {
          const gx = muerta(control.axes[2]), gy = muerta(control.axes[3]);
          if (gx || gy) { camX += gx * 2.6 * dt; camY += gy * 1.8 * dt; estado.tocoCamara = performance.now(); }
        }
        const b = i => control.buttons[i] && control.buttons[i].pressed;
        if (b(5) || b(7) || b(10)) correr = true;
        if (b(0) && !saltoControl) saltar = true;
        saltoControl = !!b(0);
        for (const a of ACCIONES) { const v = !!b(BOTONES[a]); if (v && !antesControl[a]) { pide[a] = true; alUsar('control'); } antesControl[a] = v; }
      }
      if (forzada.activa) { x = forzada.x; y = forzada.y; correr = forzada.correr; if (forzada.saltar) { saltar = true; forzada.saltar = false; } }
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      const zoom = estado.zoom;
      estado.camX = estado.camY = estado.zoom = 0; estado.saltar = false;
      const orden = {};
      for (const a of ACCIONES) { orden[a] = !!pide[a]; pide[a] = false; }
      return { x, y, correr, caminar: estado.caminar, saltar, camX, camY, zoom, ...orden };
    },
  };
}
