// La historia de Valle de Ámbar: el estado de la historia (banderas guardadas), el prólogo, los objetivos, los
// subtítulos del narrador y de Karonte, las tarjetas de acto, La Forja como lugar y la pantalla de cierre.
// El diseño completo y los textos están en GUION.md (secciones 4, 5, 7 y 8); aquí no se inventa nada que no esté allí.
//
// Qué toca y qué no: este módulo crea su propio HTML y su propio <style> desde JavaScript y solo habla con el resto
// por el contexto `ctx` (eventos, modo, combate, dirigir, avisar…). No lee ni escribe localStorage: lo que hay que
// guardar viaja en datos(), que el juego mezcla en la partida cada vez que guarda.

// ---------------------------------------------------------------- textos (GUION.md, sección 5)
const T = {
  P1: 'Una nota sostuvo al mundo.',
  P2: 'Después, el valle calló.',
  P3: 'Hoy abres los ojos. Clave pesa en tu mano.',
  N1: 'El valle respira.',
  N3: 'Aquí afinaba su nota. Aquí se torció.',
  ACTO1: 'Acto I · Una nota sostuvo al mundo',
  ACTO2: 'Acto II · El valle respira',
  ACTO3: 'Acto III · Que responda el cielo',
  F1: 'No hay nada mejor que aprender juntos,',
  F2: 'pues el silencio se convierte en realidad,',
  F3: 'y entender la realidad restaura el bienestar.',
  A1: 'Mapa: tecla M',
  A1_TACTIL: 'Mapa: botón Mapa',
  CIERRE: 'El valle vuelve a cantar',
  SEGUIR: 'Seguir explorando',
  LAGUNA: 'Ir a la Laguna de Colores',
};

const FORJA = { x: 242, z: 320, radio: 9 };          // GUION.md §3 y §4.5
const FASES_CLIMAX = new Set(['llegada', 'galaxias', 'duelo', 'acorde', 'epilogo']);
const NOMBRES_PRUEBA = ['prologo', 'tarjetas', 'final', 'subtitulos', 'actos', 'cuerda', 'forja'];

const CSS = `
.hv-sub,.hv-tar,.hv-veil,.hv-obj,.hv-cierre{font-family:-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#f1ece4}
.hv-sub .hv-tx,.hv-tar .hv-ti,.hv-tar .hv-ba,.hv-cierre h2,.hv-cierre .hv-frases{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Times New Roman",serif}

/* ---------- subtítulos: abajo, centrados, sobre una banda oscura translúcida ---------- */
.hv-sub{position:fixed;left:50%;bottom:max(112px,calc(env(safe-area-inset-bottom) + 100px));transform:translateX(-50%);z-index:20;
  width:max-content;max-width:min(640px,calc(100vw - 32px));padding:9px 18px 10px;border-radius:12px;background:rgba(20,14,10,.6);
  text-align:center;font-size:clamp(16px,1.9vw,20px);line-height:1.38;text-shadow:0 1px 8px rgba(0,0,0,.6);text-wrap:balance;
  opacity:0;pointer-events:none;transition:opacity .25s ease}
.hv-sub.v{opacity:1}
.hv-sub .hv-tx{font-style:italic}
.hv-sub .hv-nom{display:none;margin-right:.75em;font:600 11.5px/1 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#c9a8ff;vertical-align:.14em}
.hv-sub.k .hv-nom{display:inline}
.hv-sub.k .hv-tx{font-style:normal}
/* En el celular los botones ocupan la parte baja de la pantalla: el subtítulo sube por encima de ellos. */
@media (pointer:coarse){.hv-sub{bottom:calc(max(20px,calc(env(safe-area-inset-bottom) + 12px)) + 198px)}}
/* Si choca con la columna de botones táctiles, historia.js lo pega a la izquierda y le fija ancho y altura. */
.hv-sub.lim{left:16px;transform:none;bottom:var(--hv-bot);max-width:var(--hv-w)}
/* En cine la franja negra mide 11vh: el subtítulo se queda por encima de ella. */
body.cine .hv-sub{bottom:max(112px,13vh)}
body.cine .hv-sub.sube{bottom:calc(15vh + 120px)}

/* ---------- tarjetas de acto y tarjetas finales ---------- */
.hv-veil{position:fixed;inset:0;z-index:28;pointer-events:none;opacity:0;transition:opacity .7s ease;
  background:radial-gradient(ellipse at center,rgba(8,5,3,.55),rgba(8,5,3,.3) 62%,rgba(8,5,3,.12))}
.hv-veil.solo{background:rgba(6,4,2,.8)}
.hv-veil.v{opacity:1}
.hv-tar{position:fixed;inset:0;z-index:30;display:grid;place-content:center;justify-items:center;padding:24px;text-align:center;
  pointer-events:none;opacity:0;transition:opacity .7s ease;text-shadow:0 2px 22px rgba(0,0,0,.7)}
.hv-tar.v{opacity:1}
.hv-tar .hv-ey{margin:0 0 14px;font-size:12px;font-weight:600;line-height:1.2;letter-spacing:.22em;text-transform:uppercase;color:#ffb54d}
.hv-tar .hv-ti{margin:0;max-width:min(22ch,88vw);font-size:clamp(26px,5.6vw,54px);font-weight:500;line-height:1.14;text-wrap:balance;
  transform:translateY(9px);transition:transform .9s ease}
.hv-tar.solo .hv-ti{max-width:min(30ch,88vw);font-size:clamp(24px,4.8vw,44px)}
.hv-tar.v .hv-ti{transform:none}
.hv-tar .hv-li{width:min(190px,44vw);height:1px;margin:20px auto 0;background:linear-gradient(90deg,transparent,#ffb54d,transparent);
  transform:scaleX(0);transition:transform 1s ease .25s}
.hv-tar.v .hv-li{transform:none}
.hv-tar .hv-ba{margin:16px 0 0;max-width:min(36ch,88vw);font-size:clamp(15px,2vw,19px);line-height:1.4;opacity:.88;text-wrap:balance}
.hv-tar [hidden]{display:none}

/* ---------- objetivo: una línea pequeña a la izquierda, junto a la cuenta de cuerdas ---------- */
.hv-obj{position:fixed;left:max(20px,env(safe-area-inset-left));top:calc(max(16px,env(safe-area-inset-top)) + 150px);
  max-width:min(300px,calc(100vw - 40px));font-size:12.5px;line-height:1.3;text-shadow:0 1px 8px rgba(0,0,0,.8)}
.hv-obj.vacio{display:none}
.hv-obj span::before{content:"";display:inline-block;width:7px;height:11px;margin-right:7px;background:#ffb54d;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%);vertical-align:-1px}
@media (max-width:640px){.hv-obj{font-size:11.5px;max-width:min(58vw,300px)}}

/* ---------- pantalla de cierre ---------- */
.hv-cierre{position:fixed;inset:0;z-index:40;display:flex;overflow-y:auto;
  padding:max(20px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left));
  background:rgba(8,5,3,.86);opacity:0;visibility:hidden;transition:opacity .8s ease,visibility 0s linear .8s}
.hv-cierre.abre{opacity:1;visibility:visible;transition-delay:0s}
.hv-cierre .hv-in{margin:auto;width:min(620px,100%);text-align:center}
.hv-cierre h2{margin:0 0 20px;font-size:clamp(30px,6vw,52px);font-weight:500;line-height:1.1;text-wrap:balance;text-shadow:0 2px 22px rgba(0,0,0,.6)}
.hv-cierre .hv-frases{margin:0;font-size:clamp(17px,2.4vw,22px);line-height:1.5}
.hv-cierre .hv-frases span{display:block;text-wrap:balance}
.hv-cierre .hv-li{width:min(190px,44vw);height:1px;margin:22px auto 16px;background:linear-gradient(90deg,transparent,#ffb54d,transparent)}
.hv-cierre .hv-cuenta{margin:0;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#ffcf8a}
.hv-cierre .hv-botones{display:flex;flex-direction:column;gap:12px;width:min(340px,100%);margin:28px auto 0}
.hv-b{font:inherit;font-size:16px;font-weight:600;min-height:46px;padding:12px 26px;border-radius:999px;cursor:pointer;
  border:1px solid rgba(255,255,255,.28);background:rgba(18,14,10,.72);color:#f1ece4;-webkit-tap-highlight-color:transparent}
.hv-b:hover{background:rgba(40,31,22,.86)}
.hv-b.hv-b1{border-color:transparent;background:#f1ece4;color:#1b140c}
.hv-b.hv-b1:hover{background:#fff}
.hv-b:focus-visible{outline:2px solid #ffcf8a;outline-offset:3px}

/* Con «reducir movimiento»: nada se desliza ni crece; las cosas solo aparecen y desaparecen. */
@media (prefers-reduced-motion:reduce){
  .hv-sub,.hv-veil,.hv-tar,.hv-tar .hv-ti,.hv-tar .hv-li,.hv-cierre{transition:none !important}
  .hv-tar .hv-ti,.hv-tar .hv-li{transform:none !important}
}
/* Con el mapa abierto el juego está en pausa: los textos esperan sin taparlo. */
.hv.pausa .hv-sub,.hv.pausa .hv-tar,.hv.pausa .hv-veil{visibility:hidden}
`;

export function crearHistoria(ctx) {
  const { hitos, halladas, combate, modo, eventos, J, cam, q } = ctx;
  const C = combate.C;
  const laguna = ctx.lugar === 'laguna';
  // Pruebas y grabaciones (GUION.md §8): con ?entrar=1 no corre nada automático salvo que venga ?historia=1;
  // ?historia=0 lo apaga siempre; en la laguna la historia no corre. Los objetivos y lo pedido a mano funcionan siempre.
  const auto = !laguna && q.get('historia') !== '0' && (!q.has('entrar') || q.get('historia') === '1');
  const quieto = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vertical = () => innerWidth / innerHeight < 0.9;
  const alisar = ctx.suavizar;

  // ---------------------------------------------------------------- banderas guardadas
  const guardado = ctx.partida.historia || {};
  const hechos = new Set(Array.isArray(guardado.hechos) ? guardado.hechos : []);
  // ctx.guardar() no mira ?noguardar (solo el guardado periódico lo hace): aquí sí, porque con él no se escribe nada.
  const guardarYa = () => { if (!q.has('noguardar')) ctx.guardar(); };
  function hecho(n) { return hechos.has(n); }
  function marcar(n) { if (hechos.has(n)) return; hechos.add(n); guardarYa(); }

  // ---------------------------------------------------------------- modos: quien enciende, apaga
  // Con cuenta por modo: si el prólogo y otra secuencia piden lo mismo a la vez, se apaga cuando ya nadie lo pide, y
  // solo si fuimos nosotros quienes lo encendimos (si ya venía encendido por otro módulo, no se toca).
  const pedidos = { sinMandos: 0, intocable: 0, sinEmboscadas: 0 }, mios = { sinMandos: false, intocable: false, sinEmboscadas: false };
  function pedir(n) { if (pedidos[n]++ === 0 && !modo[n]) { modo[n] = true; mios[n] = true; } }
  function soltar(n) { if (pedidos[n] > 0 && --pedidos[n] === 0 && mios[n]) { modo[n] = false; mios[n] = false; } }

  // ---------------------------------------------------------------- HTML y estilos propios
  const estilo = document.createElement('style');
  estilo.textContent = CSS;
  document.head.appendChild(estilo);
  const raiz = document.createElement('div');
  raiz.className = 'hv';
  raiz.innerHTML =
    '<div class="hv-sub" role="status" aria-live="polite"><span class="hv-nom">Karonte</span><span class="hv-tx"></span></div>' +
    '<div class="hv-veil" aria-hidden="true"></div>' +
    '<div class="hv-tar" role="status" aria-live="polite"><p class="hv-ey" hidden></p><p class="hv-ti"></p><div class="hv-li"></div><p class="hv-ba" hidden></p></div>' +
    '<div class="hud hv-obj vacio" aria-live="polite"><span></span></div>';
  document.body.appendChild(raiz);
  const $ = s => raiz.querySelector(s);
  const subEl = $('.hv-sub'), subTx = $('.hv-tx'), veil = $('.hv-veil'), tarEl = $('.hv-tar'), tarEy = $('.hv-ey'), tarTi = $('.hv-ti'),
    tarBa = $('.hv-ba'), objEl = $('.hv-obj'), objTx = $('.hv-obj span');
  const hallazgo = document.getElementById('hallazgo'), lienzo = document.getElementById('lienzo');
  const cuentaEl = document.getElementById('cuenta'), estadoEl = document.getElementById('estado'), brujulaEl = document.getElementById('brujula');
  const cuerpo = document.body;
  const avisoVisible = () => !!hallazgo && hallazgo.classList.contains('visto');   // el aviso central del juego (≈ 8 s)

  // ---------------------------------------------------------------- reloj propio y agenda
  // Todo corre con el tiempo de pared (`real`), no con el del juego: el combate frena y alenta `dt`, y un subtítulo
  // no debe alargarse porque el golpe se haya quedado en cámara lenta.
  let tiempo = 0;
  const agenda = [];
  function agendar(segundos, fn) { agenda.push({ en: tiempo + segundos, fn }); }
  // Espera a que el aviso central esté apagado (y un poco más, a que termine su fundido) antes de lanzar fn.
  function cuandoSinAviso(fn, desde) {
    let libreDesde = -1;
    const mirar = () => {
      if (avisoVisible()) { libreDesde = -1; agendar(0.3, mirar); }
      else if (libreDesde < 0) { libreDesde = tiempo; agendar(0.8, mirar); }
      else fn();
    };
    agendar(desde || 0, mirar);
  }

  // ---------------------------------------------------------------- subtítulos
  const cola = [];
  let sub = null, subT = 0, subHueco = 0, subSube = false, subClave = '';
  function decir(quien, texto, segundos) {
    return new Promise(ok => {
      if (!texto) { ok(); return; }
      const dur = Number.isFinite(segundos) && segundos > 0 ? segundos : 1.6 + 0.055 * texto.length;
      cola.push({ k: quien === 'karonte', texto, dur, ok });
    });
  }
  function mostrarSub(it) {
    sub = it; subT = it.dur;
    subTx.textContent = it.texto;
    subEl.classList.toggle('k', it.k);
    subClave = ''; acomodarSub();
    subEl.classList.add('v');
  }
  // En el celular los botones táctiles ocupan la columna derecha de la pantalla. Se miden los visibles (`button.tactil`,
  // también el de Mapa y el de Acorde cuando aparece) y el subtítulo se queda donde no los toque: primero centrado y
  // abajo como siempre; si choca, pegado a la izquierda con el borde derecho pegado al primer botón que estorbe, y si
  // así quedara demasiado angosto, por encima de ellos. Solo se recalcula si cambió el texto, la ventana o los botones.
  const tactilCoarse = typeof matchMedia === 'function' ? matchMedia('(pointer:coarse)') : { matches: false };
  function acomodarSub(forzar) {
    const enCine = cuerpo.classList.contains('cine');
    if (!sub || !tactilCoarse.matches || enCine) { if (subEl.classList.contains('lim')) subEl.classList.remove('lim'); subClave = ''; return; }
    const botones = document.querySelectorAll('button.tactil:not([hidden])');
    const clave = innerWidth + 'x' + innerHeight + '|' + botones.length + '|' + sub.texto + '|' + (sub.k ? 'k' : 'n');
    if (!forzar && clave === subClave) return;
    subClave = clave;
    const H = innerHeight, rs = [];
    for (const b of botones) {
      const r = b.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rs.push({ izq: r.left, der: r.right, aba: H - r.bottom, arr: H - r.top });
    }
    subEl.classList.remove('lim');
    const choca = (L, R, B, T) => rs.some(r => r.izq < R + 6 && r.der > L - 6 && r.aba < T + 6 && r.arr > B - 6);
    const cen = subEl.getBoundingClientRect(), natural = cen.width, B0 = H - cen.bottom;
    if (!choca(cen.left, cen.right, B0, H - cen.top)) return;                 // cabe centrado: todo igual que en escritorio
    const izq = 16;                                                           // el mismo margen izquierdo que fija `.hv-sub.lim`
    const candidatos = [B0];
    for (const r of rs) if (r.arr + 10 > B0) candidatos.push(Math.round(r.arr + 10));
    candidatos.sort((a, b) => a - b);
    subEl.classList.add('lim');
    let ancho = innerWidth - 2 * izq, bot = candidatos[candidatos.length - 1];
    for (const B of candidatos) {
      let w = innerWidth - 2 * izq;
      for (let i = 0; i < 3; i++) {                                           // al angostarse crece la altura: se vuelve a medir
        subEl.style.setProperty('--hv-bot', B + 'px'); subEl.style.setProperty('--hv-w', w + 'px');
        const alto = subEl.offsetHeight;
        let R = innerWidth - izq;
        for (const r of rs) if (r.aba < B + alto + 6 && r.arr > B - 6 && r.der > izq) R = Math.min(R, r.izq - 8);
        const nuevo = Math.max(0, Math.min(w, R - izq));
        if (nuevo >= w - 1) break;
        w = nuevo;
      }
      if (w >= Math.min(natural, 250)) { ancho = w; bot = B; break; }
    }
    subEl.style.setProperty('--hv-bot', bot + 'px'); subEl.style.setProperty('--hv-w', ancho + 'px');
  }
  function terminarSub() {
    const ok = sub.ok;
    sub = null; subEl.classList.remove('v');
    subHueco = cola.length ? 0.3 : 0;                                  // un respiro entre un texto y el siguiente
    ok();
  }
  function callar() {
    const pendientes = [];
    if (sub) { pendientes.push(sub.ok); sub = null; subEl.classList.remove('v'); }
    for (const it of cola) pendientes.push(it.ok);
    cola.length = 0; subHueco = 0;
    for (const ok of pendientes) ok();                                 // la promesa se cumple también si se corta
  }

  // ---------------------------------------------------------------- tarjetas
  // Acto: «Acto II · El valle respira» (o por separado: título «Acto II», bajada «El valle respira»).
  // Cualquier otro título es una tarjeta final: va sola en pantalla, sobre el juego bien oscurecido, y el velo se
  // mantiene entre una y otra para que las tres frases no parpadeen.
  const tarCola = [];
  let tar = null, tarT = 0, tarHueco = 0, tarEspera = 0, tarSale = false, velo = 0;
  function tarjeta(titulo, bajada, segundos) {
    return new Promise(ok => {
      titulo = String(titulo || ''); bajada = bajada ? String(bajada) : '';
      const solo = !/^Acto\b/i.test(titulo);
      let ey = '', ti = titulo, ba = bajada;
      if (!solo) {
        const i = ti.indexOf(' · ');
        if (i > 0) { ey = ti.slice(0, i); ti = ti.slice(i + 3); }
        else if (ba) { ey = ti; ti = ba; ba = ''; }
      }
      const dur = Number.isFinite(segundos) && segundos > 0 ? segundos : 3.2 + 0.05 * (titulo.length + bajada.length);
      tarCola.push({ solo, ey, ti, ba, dur, ok });
    });
  }
  function ponerTarjeta(it) {
    tar = it; tarT = 0; tarSale = false; tarEspera = 0; velo = 0;
    tarEy.textContent = it.ey; tarEy.hidden = !it.ey;
    tarTi.textContent = it.ti;
    tarBa.textContent = it.ba; tarBa.hidden = !it.ba;
    tarEl.classList.toggle('solo', it.solo);
    veil.classList.toggle('solo', it.solo);
    tarEl.classList.add('v'); veil.classList.add('v');
  }
  function avanzarTarjetas(real) {
    if (!tar) {
      if (velo && !tarCola.length && tiempo > velo) { veil.classList.remove('v'); velo = 0; }
      if (!tarCola.length) return;
      if (tarHueco > 0) { tarHueco -= real; return; }
      // Si el aviso central del juego sigue en pantalla, la tarjeta espera (hasta 12 s) para no pisarlo.
      if (avisoVisible() && tarEspera < 12) { tarEspera += real; return; }
      ponerTarjeta(tarCola.shift());
      return;
    }
    tarT += real;
    const fundido = Math.min(0.7, tar.dur * 0.3);
    if (!tarSale && tarT >= tar.dur - fundido) {
      tarSale = true; tarEl.classList.remove('v');
      if (!tar.solo) veil.classList.remove('v');
    }
    if (tarT >= tar.dur) {
      const ok = tar.ok, solo = tar.solo;
      tar = null; tarHueco = 0.3;
      velo = solo ? tiempo + 0.9 : 0;                                  // el velo de las finales espera a la siguiente
      ok();
    }
  }

  // ---------------------------------------------------------------- objetivo (GUION.md §5)
  const origen = hitos.find(h => h.id === 'origen') || null, mirador = hitos.find(h => h.id === 'mirador') || null;
  let fijo = null, cercano = null, pintado = '';
  const actual = { texto: null, x: undefined, z: undefined };
  // La piedra sin recuperar más cercana. Con un poco de histéresis: si el jugador va por el medio de dos, el punto
  // de la brújula no salta de una a otra a cada paso.
  function masCercano() {
    let mejor = null, dm = Infinity, dp = Infinity;
    for (const h of hitos) {
      if (halladas.has(h.id)) continue;
      const d = Math.hypot(h.x - J.x, h.z - J.z);
      if (d < dm) { dm = d; mejor = h; }
      if (h === cercano) dp = d;
    }
    if (cercano && dp <= dm + 8) return cercano;
    return (cercano = mejor);
  }
  function recalcular() {
    const total = hitos.length, n = halladas.size;
    let texto = null, meta = null;
    if (laguna) {
      if (n < total) { texto = `Afina la laguna: recupera las cuerdas (${n} de ${total})`; meta = masCercano(); }   // L1
    } else if (n === 0) { texto = 'Rompe a las Sordinas que guardan la Piedra del Origen y tócala'; meta = origen || masCercano(); }   // O1
    else if (n < total) { texto = `Recupera las cuerdas de Clave: faltan ${total - n}`; meta = masCercano(); }   // O2
    else if (!C.venci) { texto = 'Sube al Mirador: la Gran Sordina espera'; meta = mirador; }                   // O4
    else {
      const fase = ctx.rival ? ctx.rival.fase : null;
      if (fase && FASES_CLIMAX.has(fase)) texto = null;                // en pleno clímax manda rival.js (O7, O8, O9)
      else if (!hecho('climax')) { texto = 'Vuelve al Mirador'; meta = mirador; }                              // O5
      else texto = 'El valle canta. Explora a tu aire';                // O6
    }
    const x = meta ? meta.x : undefined, z = meta ? meta.z : undefined;
    if (texto !== actual.texto || x !== actual.x || z !== actual.z) { actual.texto = texto; actual.x = x; actual.z = z; }
    pintarObjetivo();
  }
  const objetivo = () => fijo || (actual.texto ? actual : null);
  function ponerObjetivo(o) {
    fijo = o && typeof o.texto === 'string' ? o : null;
    pintarObjetivo();
  }
  // El DOM solo se toca si el texto cambió (rival.js pone O3 cada segundo; el automático se recalcula cada cuarto de segundo).
  function pintarObjetivo() {
    const o = objetivo(), t = o ? o.texto : '';
    if (t === pintado) return;
    pintado = t; objTx.textContent = t; objEl.classList.toggle('vacio', !t);
    if (t) ubicarObjetivo();
  }
  // Bajo «Cuerdas N de 7» solo si entre ella y el bloque de vida hay hueco para la línea Y la línea no toca la brújula
  // (en el celular la brújula baja justo a esa altura); si no, justo debajo del bloque de vida, resonancia y bolsa.
  // Se decide con las cajas reales, solo al cambiar el texto, el tamaño de la ventana o la orientación.
  function ubicarObjetivo() {
    if (!cuentaEl || !estadoEl || objEl.classList.contains('vacio')) return;
    const c = cuentaEl.getBoundingClientRect(), e = estadoEl.getBoundingClientRect(), o = objEl.getBoundingClientRect();
    const alto = o.height || objEl.offsetHeight, b = brujulaEl ? brujulaEl.getBoundingClientRect() : null;
    const choca = top => !!b && b.width > 0 && o.left < b.right + 4 && o.right > b.left - 4 && top < b.bottom + 2 && top + alto > b.top - 2;
    let top = c.bottom + 1;
    if (e.top - c.bottom < alto + 2 || choca(top)) top = e.bottom + 6;
    objEl.style.top = Math.round(top) + 'px';
  }
  const reacomodar = () => { if (pintado) ubicarObjetivo(); subClave = ''; };
  addEventListener('resize', reacomodar);
  addEventListener('orientationchange', () => setTimeout(reacomodar, 200));    // algunos navegadores miden mal justo al girar

  // ---------------------------------------------------------------- mando de consola (saltar el prólogo, cerrar el cierre)
  const pad = { a: false, b: false, izq: false, der: false, algo: false }, padAntes = { a: false, b: false, izq: false, der: false, algo: false };
  const flanco = { a: false, b: false, izq: false, der: false, algo: false };
  function leerPad() {
    const gps = navigator.getGamepads ? navigator.getGamepads() : null;
    pad.a = pad.b = pad.izq = pad.der = pad.algo = false;
    if (gps) for (let i = 0; i < gps.length; i++) {
      const g = gps[i];
      if (!g || !g.connected) continue;
      const bt = g.buttons, p = k => !!(bt[k] && bt[k].pressed);
      if (p(0)) pad.a = true;
      if (p(1)) pad.b = true;
      if (p(14) || p(12) || (g.axes[0] || 0) < -0.6) pad.izq = true;
      if (p(15) || p(13) || (g.axes[0] || 0) > 0.6) pad.der = true;
      for (let k = 0; k < bt.length; k++) if (bt[k] && bt[k].pressed) { pad.algo = true; break; }
    }
    for (const k in pad) { flanco[k] = pad[k] && !padAntes[k]; padAntes[k] = pad[k]; }
    return flanco;
  }

  // ---------------------------------------------------------------- prólogo (GUION.md §4.1)
  // ~9,6 s: quien lleva a Clave de pie con los ojos cerrados, cámara cerca de la cara; al abrir los ojos la cámara
  // da la vuelta por detrás y se abre hacia el valle. Mientras dura: sin mandos, intocable y sin emboscadas.
  let pro = null;
  const cab = new ctx.THREE.Vector3(), ojo = new ctx.THREE.Vector3(), mira = new ctx.THREE.Vector3();
  const DUR_PROLOGO = 9.6, T_OJOS = 6.0;
  function iniciarPrologo(prueba) {
    if (pro) return pro.promesa;
    pro = { t: 0, ojos: false, prueba, pad: 0, lado: 1 };
    pro.promesa = new Promise(ok => { pro.ok = ok; });
    pedir('sinMandos'); pedir('intocable'); pedir('sinEmboscadas');
    cuerpo.classList.add('cine');
    C.gestoFacial = 'sereno';
    ctx.dirigir(dirigirPrologo);
    addEventListener('keydown', saltarPrologo, true);
    addEventListener('pointerdown', saltarPrologo, true);
    if (!prueba) marcar('prologo');                                    // desde ya: si se recarga a media escena, no se repite
    agendar(0.5, () => {
      if (!pro) return;
      decir('narrador', T.P1, 2.6); decir('narrador', T.P2, 2.4); decir('narrador', T.P3, 3.2);
    });
    return pro.promesa;
  }
  // Cualquier tecla, clic o toque, pasado el primer segundo (así el clic que entró al valle no lo salta).
  function saltarPrologo() { if (pro && pro.t > 1) terminarPrologo(); }
  function dirigirPrologo(camara) {
    if (!pro) return;
    const k = pro.t;
    // Parte 1 (hasta T_OJOS): primer plano de la cara, muy despacio. Parte 2: da la vuelta por detrás y se abre.
    // Con «reducir movimiento» no hay barrido: un plano fijo y, al abrir los ojos, un corte.
    const s1 = quieto ? 0 : alisar(0, T_OJOS, k), u = quieto ? (k >= T_OJOS ? 1 : 0) : alisar(T_OJOS - 0.6, DUR_PROLOGO, k);
    ctx.H.cabeza.getWorldPosition(cab); cab.y += 0.095;
    const f = J.rumbo, lado = pro.lado, retrato = vertical();
    const r = lado * (0.55 - 0.12 * s1) * (1 - u) + lado * Math.PI * u;       // de un tres cuartos al frente a justo detrás
    const d = (1.05 - 0.2 * s1) * (1 - u) + 3.4 * u;
    const h = (-0.02 * s1) * (1 - u) + 0.62 * u;
    ojo.set(cab.x + Math.sin(f + r) * d, cab.y + h, cab.z + Math.cos(f + r) * d);
    ojo.y = Math.max(ojo.y, Math.max(ctx.mundo.altura(ojo.x, ojo.z), 0) + 0.45);
    // Mira a la cara; a mitad de la vuelta se adelanta hacia el valle y al final vuelve al pecho, como la cámara del juego.
    const adelante = 10 * Math.sin(Math.PI * u);
    mira.set(cab.x + Math.sin(f) * adelante, cab.y - 0.03 - 0.25 * u, cab.z + Math.cos(f) * adelante);
    const fov = (32 * (retrato ? 1.45 : 1)) * (1 - u) + (retrato ? 64 : 50) * u;
    camara.position.copy(ojo); camara.lookAt(mira);
    if (Math.abs(camara.fov - fov) > 0.01) { camara.fov = cam.fov = fov; camara.updateProjectionMatrix(); }
  }
  function avanzarPrologo(real) {
    pro.t += real;
    if (!cuerpo.classList.contains('cine')) cuerpo.classList.add('cine');    // por si una cinemática del combate la quitó
    if (!pro.ojos && pro.t >= T_OJOS) { pro.ojos = true; if (C.gestoFacial === 'sereno') C.gestoFacial = null; }   // abre los ojos (P3)
    if (pro.t > 1 && (pro.pad -= real) <= 0) { pro.pad = 0.12; if (leerPad().algo) { terminarPrologo(); return; } }
    if (pro.t >= DUR_PROLOGO) terminarPrologo();
  }
  function terminarPrologo() {
    if (!pro) return;
    const p = pro; pro = null;
    removeEventListener('keydown', saltarPrologo, true);
    removeEventListener('pointerdown', saltarPrologo, true);
    ctx.dirigir(null);
    if (C.gestoFacial === 'sereno') C.gestoFacial = null;
    if (!C.cine) cuerpo.classList.remove('cine');
    // La cámara del juego retoma desde detrás del personaje, donde terminó la nuestra (igual que tras una cinemática).
    cam.yaw = J.rumbo; cam.pitch = 0.2; cam.real = 3.4;
    soltar('sinMandos'); soltar('intocable'); soltar('sinEmboscadas');
    callar();
    recalcular();                                                       // O1
    tarjeta(T.ACTO1);
    p.ok();
  }

  // ---------------------------------------------------------------- primera cuerda, forja visitada, Gran Sordina
  function primeraCuerda(forzar) {
    if (!forzar) marcar('primera-cuerda');
    agendar(1.4, () => decir('narrador', T.N1));                       // N1; O2 sale solo (recalcular) y A1, cuando el aviso de la piedra se apague
    cuandoSinAviso(() => ctx.avisar('', ctx.tactil ? T.A1_TACTIL : T.A1, 5), 3);
  }
  eventos.en('piedra', ({ cuantas }) => {
    recalcular();
    if (auto && cuantas === 1 && !hecho('primera-cuerda')) primeraCuerda(false);
  });
  eventos.en('entrar', ({ nueva }) => {
    if (auto && nueva && !hecho('prologo')) agendar(0.4, () => { if (!hecho('prologo')) iniciarPrologo(false); });
    agendar(0.2, ubicarObjetivo);
    recalcular();
  });
  function visitarForja(forzar) {
    C.bayas += 2; C.ambar += 10;                                       // GUION.md §4.5
    ctx.sonido.recoger(1);
    decir('narrador', T.N3);
    if (forzar) guardarYa(); else marcar('forja-visitada');
  }
  function acto3() { return tarjeta(T.ACTO3); }

  // ---------------------------------------------------------------- pantalla de cierre (GUION.md §5)
  let cierre = null, cierreOk = null, focoAntes = null;
  function construirCierre() {
    const el = document.createElement('div');
    el.className = 'hv-cierre';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'hv-cierre-t');
    el.innerHTML =
      '<div class="hv-in"><h2 id="hv-cierre-t"></h2>' +
      '<p class="hv-frases"><span></span><span></span><span></span></p>' +
      '<div class="hv-li"></div><p class="hv-cuenta"></p>' +
      '<div class="hv-botones"><button type="button" class="hv-b hv-b1"></button><button type="button" class="hv-b hv-b2"></button></div></div>';
    const e = s => el.querySelector(s);
    e('h2').textContent = T.CIERRE;
    const fr = el.querySelectorAll('.hv-frases span');
    fr[0].textContent = T.F1; fr[1].textContent = T.F2; fr[2].textContent = T.F3;
    const b1 = e('.hv-b1'), b2 = e('.hv-b2');
    b1.textContent = T.SEGUIR; b2.textContent = T.LAGUNA;
    b1.addEventListener('click', () => cerrarCierre(true));
    b2.addEventListener('click', irALaLaguna);
    // Dentro del diálogo el teclado es suyo: ninguna tecla llega al juego (M abriría el mapa, N apagaría el sonido…).
    // Los keyup sí siguen su camino, para que una tecla que ya estaba pulsada no se quede «pegada» en los mandos.
    el.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { ev.preventDefault(); cerrarCierre(true); }
      else if (ev.key === 'Tab' || ev.key.startsWith('Arrow')) {
        // Solo hay dos botones: Tab y las flechas alternan entre ellos (el foco no se escapa a la página de atrás).
        ev.preventDefault();
        (document.activeElement === b1 ? b2 : b1).focus({ preventScroll: true });
      }
    });
    // Un toque fuera de los botones no deja el foco perdido.
    el.addEventListener('pointerdown', ev => { if (!(ev.target instanceof HTMLButtonElement)) { ev.preventDefault(); (document.activeElement === b2 ? b2 : b1).focus({ preventScroll: true }); } });
    document.body.appendChild(el);
    return { el, b1, b2, cuenta: e('.hv-cuenta'), pad: 0 };
  }
  function final() {
    if (cierre && cierre.el.classList.contains('abre')) return cierreOk ? cierreOk.promesa : Promise.resolve();
    if (!cierre) cierre = construirCierre();
    cierre.cuenta.textContent = `Cuerdas ${halladas.size} de ${hitos.length} · Ámbar ${C.ambar}`;
    cierreOk = {}; cierreOk.promesa = new Promise(ok => { cierreOk.ok = ok; });
    pedir('sinMandos'); pedir('intocable');
    ctx.mandos.soltarCursor();                                         // sin cursor capturado no se pueden pulsar botones
    focoAntes = document.activeElement;
    cierre.el.classList.add('abre');
    cierre.pad = 0.4;
    cierre.b1.focus({ preventScroll: true });
    return cierreOk.promesa;
  }
  function cerrarCierre(recapturar) {
    if (!cierre || !cierre.el.classList.contains('abre')) return;
    cierre.el.classList.remove('abre');
    soltar('sinMandos'); soltar('intocable');
    // El clic (o la tecla) que cierra es el gesto que el navegador exige para volver a capturar el cursor.
    if (recapturar && !ctx.tactil && !q.has('entrar')) ctx.mandos.capturar();
    if (lienzo) lienzo.focus({ preventScroll: true }); else if (focoAntes && focoAntes.focus) focoAntes.focus({ preventScroll: true });
    const ok = cierreOk && cierreOk.ok; cierreOk = null;
    if (ok) ok();
  }
  function irALaLaguna() {
    guardarYa();                                                       // lo recuperado en el valle queda a salvo antes de irse
    const u = new URL(location.href);
    u.search = '?mundo=laguna'; u.hash = '';
    location.assign(u.toString());
  }
  function avanzarCierre(real) {
    if (cierre.pad > 0) { cierre.pad -= real; return; }
    const f = leerPad();
    if (f.b) cerrarCierre(true);
    else if (f.izq || f.der) { const otro = document.activeElement === cierre.b1 ? cierre.b2 : cierre.b1; otro.focus({ preventScroll: true }); }
    else if (f.a && document.activeElement instanceof HTMLButtonElement) document.activeElement.click();
  }

  // ---------------------------------------------------------------- un cuadro
  let tick = 0, enPausa = false;
  function avanzar(dt, real) {
    real = real > 0 ? real : 0;
    tiempo += real;
    for (let i = agenda.length - 1; i >= 0; i--) {
      if (agenda[i].en <= tiempo) { const fn = agenda[i].fn; agenda.splice(i, 1); try { fn(); } catch (err) { console.error('historia', err); } }
    }
    if (pro) avanzarPrologo(real);
    if (cierre && cierre.el.classList.contains('abre')) avanzarCierre(real);
    // subtítulos
    if (sub) { subT -= real; if (subT <= 0) terminarSub(); }
    else if (cola.length) { if (subHueco > 0) subHueco -= real; else mostrarSub(cola.shift()); }
    avanzarTarjetas(real);
    // lo que no hace falta mirar cada cuadro: cuatro veces por segundo
    tick -= real;
    if (tick <= 0) { tick = 0.25; vigilar(); }
  }
  function vigilar() {
    recalcular();
    // en cine, si el aviso central del juego baja a la parte de abajo, el subtítulo sube para no pisarlo
    if (sub) acomodarSub();                                            // salió el botón de Acorde, giró la pantalla…
    const sube = cuerpo.classList.contains('cine') && avisoVisible();
    if (sube !== subSube) { subSube = sube; subEl.classList.toggle('sube', sube); }
    if (!auto) return;
    const fase = ctx.rival ? ctx.rival.fase : null;
    // La Forja como lugar (§4.5): una sola vez, con la bandera `forja` puesta y sin cinemática ni persecución en curso.
    if (hecho('forja') && !hecho('forja-visitada') && !fase && !C.cine && C.caido <= 0 && !pro && Math.hypot(J.x - FORJA.x, J.z - FORJA.z) < FORJA.radio) visitarForja(false);
    // La Gran Sordina despierta (§4.7): tarjeta del Acto III.
    const j = combate.jefe;
    if (j && !C.venci && !hecho('acto3') && j.estado !== 'dormida' && j.estado !== 'rota' && j.estado !== 'fin') { marcar('acto3'); acto3(); }
  }
  // El mapa abierto pone `modo.pausa` y entonces no se nos llama: se mira aparte, sin tocar nada por cuadro.
  setInterval(() => {
    const p = !!modo.pausa;
    if (p !== enPausa) { enPausa = p; raiz.classList.toggle('pausa', p); }
  }, 250);

  // ---------------------------------------------------------------- pruebas desde la consola
  function probar(nombre) {
    switch (nombre) {
      case 'prologo': return iniciarPrologo(true);
      case 'tarjetas': return tarjeta(T.F1, '', 4).then(() => tarjeta(T.F2, '', 4)).then(() => tarjeta(T.F3, '', 4));
      case 'actos': return tarjeta(T.ACTO1).then(() => tarjeta(T.ACTO2)).then(() => acto3());
      case 'final': return final();
      case 'subtitulos':
        return Promise.all([decir('narrador', T.N1), decir('karonte', 'Deja las piedras como están.'), decir('narrador', 'Aquí nada suena. Todavía.'),
          decir('karonte', 'Si despiertas al valle, despiertas lo que callé.')]);
      case 'cuerda': primeraCuerda(true); return Promise.resolve();
      case 'forja': visitarForja(true); return Promise.resolve();
      default: console.warn('historia.probar: nombre desconocido. Usa uno de: ' + NOMBRES_PRUEBA.join(', ')); return Promise.resolve();
    }
  }
  function estado() {
    const o = objetivo();
    return { hechos: [...hechos], objetivo: o ? o.texto : null, enCine: enCine(), cola: cola.length + (sub ? 1 : 0),
      subtitulo: sub ? sub.texto : null, tarjeta: tar ? tar.ti : null, tarjetas: tarCola.length + (tar ? 1 : 0), cierre: !!(cierre && cierre.el.classList.contains('abre')),
      fijo: !!fijo, auto, prologo: !!pro };
  }
  const enCine = () => !!(pro || tar || tarCola.length || (cierre && cierre.el.classList.contains('abre')));

  recalcular();
  return {
    avanzar,
    datos: () => ({ historia: { ...guardado, hechos: [...hechos] } }),
    objetivo, ponerObjetivo,
    decir, callar, tarjeta,
    hecho, marcar,
    final,
    get enCine() { return enCine(); },
    probar, estado,
  };
}
