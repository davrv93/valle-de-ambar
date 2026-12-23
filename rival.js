// Karonte en la partida: la forja, la caída del valle y el clímax en el vacío entre las estrellas (GUION.md §4 y §6).
//
// Todo va por fases (rival.fase) y cada fase es un guion con su reloj (tf, en segundos de pared) y su paso: en cada
// cuadro solo se mira si toca el siguiente paso. Así no se crean funciones ni objetos por cuadro, y una caída del
// jugador o una prueba desde la consola pueden cortar el guion en cualquier punto y dejarlo todo en orden (terminar).
//
// Lo que este módulo enciende en ctx.modo lo apaga él mismo; el resto de los modos no los toca.
// Con ?entrar=1 (sin ?historia=1) o con ?historia=0, la forja, la caída y la reanudación no se disparan solas.
// El clímax tras vencer a la Gran Sordina corre siempre. probar(nombre) funciona siempre.

// ---------------- textos (GUION.md §5, tal cual) ----------------
const K1 = 'Deja las piedras como están.', K2 = 'El silencio no duele.';
const K3 = 'Si despiertas al valle, despiertas lo que callé.';
const K4 = 'Rompiste el silencio. Ahora escúchalo entero.', K5 = 'Aquí no hay nadie que escuche.', K6 = 'Esa nota… era la mía.';
const N2 = 'Lleva dos hojas. Antes llevaba una canción.';
const N4 = 'El valle cae. Su voz permanece.', N5 = 'Lo que cae también puede levantarse.';
const N6 = 'Aquí nada suena. Todavía.', N7 = 'Todavía hay luz.', N8 = 'Que responda el cielo.';
const N9 = 'No estás solo.', N10 = 'Cuando las hojas chocan, suenan.', N11 = 'Hazlo sonar.';
const N12 = 'Karonte baja las hojas. Recuerda la nota.';
const FINALES = ['No hay nada mejor que aprender juntos,', 'pues el silencio se convierte en realidad,', 'y entender la realidad restaura el bienestar.'];
const O3 = s => `Corre: el valle se rompe (${s} s)`;
const O5 = 'Vuelve al Mirador';
const O7 = 'Parte las galaxias con Clave';
const O8 = k => `Choca tu hoja con las de Karonte: cada choque es una nota (${k} de 7)`;
const O9 = 'Resonancia completa: toca el Acorde final (R)';
const O9_TACTIL = 'Resonancia completa: toca el botón Acorde';

// ---------------- números de partida (GUION.md §6; se pueden afinar probando) ----------------
const VIDA = 60;                                   // vida de Karonte por ronda (karonte.js ya la usa)
const OLEADAS = [4, 5, 6];
const NOTAS = 7;
const RITMO_SEGUNDA = 0.7;                         // en la segunda ronda sus esperas se acortan un 30 %
const DURA_CAIDA = 28;
const TIPOS_FORJA = ['eco', 'eco', 'bombo', 'volador'];
const SIN_LISTA = [];
const AMBAR = [3.4, 1.55, 0.36];
const FORJA_LUGAR = { x: 242, z: 320, nombre: 'La Forja', tipo: 'lugar' };

const liso = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function crearRival(ctx) {
  const { combate, galaxias, modo, J } = ctx;
  const C = combate.C;
  const q = ctx.q || new URLSearchParams(location.search);
  const auto = q.get('historia') !== '0' && (q.get('entrar') !== '1' || q.get('historia') === '1');

  // En la laguna no hay Karonte: solo lo que hacía el juego antes, la canción tras vencer a la Gran Sordina.
  if (ctx.lugar === 'laguna') {
    ctx.eventos.en('jefe-vencido', () => setTimeout(() => { try { combate.iniciarCine('cancion'); } catch (err) { console.error(err); } }, 1700));
    return { avanzar() {}, get fase() { return null; }, get activo() { return false; },
      probar() { console.info('rival: en la laguna no hay Karonte'); return Promise.resolve(false); },
      estado: () => ({ fase: null, oleada: 0, notas: 0, ronda: 0, vidaKaronte: 0, tiempo: 0 }) };
  }

  // ---------------- lo que se le pide a historia.js y mapa.js, a prueba de que no estén listos ----------------
  const hechosLocales = new Set();                 // banderas de las pruebas: no se guardan, pero evitan repetir
  const H = () => ctx.historia || null;
  const nada = () => Promise.resolve();
  function seguro(fn) { try { return fn(); } catch (err) { console.warn('rival:', err); return undefined; } }
  function promesa(p) { return p && typeof p.then === 'function' ? p.then(() => {}, err => console.warn('rival:', err)) : nada(); }
  const decir = (quien, texto, s) => promesa(seguro(() => H() && H().decir && H().decir(quien, texto, s)));
  const tarjeta = (titulo, bajada, s) => promesa(seguro(() => H() && H().tarjeta && H().tarjeta(titulo, bajada, s)));
  const objetivo = o => seguro(() => H() && H().ponerObjetivo && H().ponerObjetivo(o));
  const hecho = n => hechosLocales.has(n) || !!seguro(() => H() && H().hecho && H().hecho(n));
  function marcar(n) { hechosLocales.add(n); if (!prueba) seguro(() => H() && H().marcar && H().marcar(n)); }
  const enCineHistoria = () => !!seguro(() => H() && H().enCine);
  const marcarForja = () => seguro(() => ctx.mapa && ctx.mapa.marcar && ctx.mapa.marcar('forja', FORJA_LUGAR));
  const son = (n, a, b) => { const s = ctx.sonido; if (s && typeof s[n] === 'function') seguro(() => s[n](a, b)); };
  // Sin promesa colgada: si una tarjeta no avisa al terminar, se sigue igual pasado el tope.
  const conTope = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);

  // ---------------- Karonte: se carga con tiempo para que no haya tirón ----------------
  let k = null, cargando = null, fallo = false;
  function cargar() {
    if (k) return Promise.resolve(k);
    if (!cargando) cargando = Promise.resolve().then(() => ctx.cargarKaronte())
      .then(x => { k = x; return x; }, err => { fallo = true; console.warn('rival: Karonte no cargó; se sigue sin él', err); return null; });
    return cargando;
  }

  // ---------------- modos: quien enciende apaga ----------------
  const mios = { sinMandos: false, intocable: false, sinEmboscadas: false };
  const encender = n => { modo[n] = true; mios[n] = true; };
  const apagar = n => { if (mios[n]) { modo[n] = false; mios[n] = false; } };
  const donde = { x: 0, z: 0, conservar: true };
  const reaparecer = () => donde;                  // una caída en el clímax se levanta aquí, sin salir del vacío
  const alAcorde = () => { if (fase !== 'acorde') return false; if (!finalLanzado) lanzarFinal(); return true; };
  let vacioMio = false, galaxiasMias = false, gestoMio = false;
  function vacio(si) { if (si && !vacioMio) { seguro(() => ctx.vacio(true)); vacioMio = true; } else if (!si && vacioMio) { seguro(() => ctx.vacio(false)); vacioMio = false; } }
  function gesto(g) { C.gestoFacial = g; gestoMio = !!g; }
  // Franjas y HUD oculto durante el Acorde final. combate.iniciarCine pone y quita la misma clase por su cuenta:
  // si hay una cinemática suya en curso, la clase es de ella y no se toca.
  function cine(si) {
    if (si) { document.body.classList.add('cine'); cineMio = true; }
    else if (cineMio) { cineMio = false; if (!C.cine) document.body.classList.remove('cine'); }
  }
  function mirarKaronte() {                                          // la cámara del juego, una vez, detrás del héroe hacia él
    if (k && k.K.estado !== 'fuera') ctx.cam.yaw = Math.atan2(k.K.x - J.x, k.K.z - J.z);
  }
  function objetivoO8() { objO8.texto = O8(notas); if (k) { objO8.x = k.K.x; objO8.z = k.K.z; } objetivo(objO8); }

  // ---------------- estado de las secuencias ----------------
  let fase = null, tf = 0, paso = 0, prueba = false, serie = 0;     // serie cambia en cada terminar()
  let revisar = true, esperaForja = -1, esperaCaida = -1, reanudar = false, pazPendiente = false;
  let ultimoSeg = -1, tDerrumbe = 0, tGrieta = 0, tFinCaida = 0;
  let oleada = 0, enOleada = false, tOleada = 0, esperaLanzar = -1, esperaDuelo = -1, repetirOleada = false;
  let notas = 0, ronda = 1, gana = false, tGana = 0, tForjaKO = -1, vaciaHasta = -1, repetirRonda = false, tRepite = -1, forjaGuardada = null;
  let finalLanzado = false, tFinal = 0, pasoF = 0, tRecuerda = 0, tChispa = 0;
  const centro = { x: 0, z: 0 };
  // O8 es un solo objeto: historia.js guarda la referencia y la brújula lee x, z cada cuadro, así que basta con
  // moverle x, z a Karonte; ponerObjetivo solo se llama cuando cambia el texto.
  const objO8 = { texto: '', x: 0, z: 0 };
  const blancoK = () => (k ? k.K : null);                            // modo.blanco: el tajo encara a Karonte
  let cineMio = false, tBarrido = 0;
  const proxyK = { x: 0, y: 0, z: 0, esc: 0.85, alza: 0, estado: 'karonte' };    // a dónde van las cuerdas de luz
  const CHISPA_SUBE = { fuerza: 0.18, abre: 2.2, sube: 4.2, vida: 1.4, radio: 0.5 };

  const mirador = () => ctx.hitos.find(h => h.id === 'mirador') || null;
  const distA = (x, z) => Math.hypot(J.x - x, J.z - z);
  const listo = () => !C.cine && !(C.caido > 0) && !enCineHistoria() && !modo.pausa;

  // Un sitio seco a r metros en la dirección a (o lo más cerca posible de ella): Karonte no aparece en el lago.
  const PRUEBAS_ANG = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4, Math.PI];
  const punto = { x: 0, z: 0 };
  function sitio(a, r) {
    for (const d of PRUEBAS_ANG) {
      const x = J.x + Math.sin(a + d) * r, z = J.z + Math.cos(a + d) * r;
      if (ctx.mundo.altura(x, z) > -0.2) { punto.x = x; punto.z = z; return punto; }
    }
    punto.x = J.x + Math.sin(a) * r; punto.z = J.z + Math.cos(a) * r; return punto;
  }
  function aparecerKaronte(a, r) {
    if (!k) return false;
    const p = sitio(a, r);
    k.aparecer(p.x, p.z, Math.atan2(J.x - p.x, J.z - p.z));
    return true;
  }
  function destello(x, y, z, fuerte = 1) {
    seguro(() => {
      combate.explotar(x, y, z, { col: [3.0, 2.3, 3.4], r: 2.4 * fuerte, dura: 0.8, ecos: false });
      combate.onda(x, z, 10 * fuerte, 12, { col: [1.6, 0.6, 2.6] });
    });
    C.sacude = Math.max(C.sacude, 0.45 * fuerte);
    son('estrella');
  }
  // Las Sordinas y los golems no se rompen al retirarse: se apagan en un poco de luz y se van.
  function esfumar(e) {
    const y = e.y + (e.alza || 0) + 0.9 * (e.esc || 1);
    seguro(() => combate.explotar(e.x, y, e.z, { col: [2.4, 1.9, 3.0], r: 1.1 * (e.esc || 1), dura: 0.55, ecos: false }));
    seguro(() => ctx.chispas.soltar(e.x, y, e.z, 18, CHISPA_SUBE));
  }
  function retirar(radio, soloGolems) {
    const E = combate.enemigos;
    for (let i = E.length - 1; i >= 0; i--) {
      const e = E[i];
      if (e.estado === 'rota' || e.estado === 'fin') continue;
      // Los golems de Karonte solo se van con retirarGolems(): son parte del duelo, no Sordinas de paso.
      if (soloGolems ? e.grupo !== 'karonte' : (e.grupo === 'karonte' || e.estado === 'dormida' || Math.hypot(e.x - J.x, e.z - J.z) > radio)) continue;
      esfumar(e); E.splice(i, 1);
    }
  }
  const retirarGolems = () => retirar(0, true);

  // ---------------- cámara propia (ctx.dirigir) ----------------
  const THREE = ctx.THREE;
  const vH = new THREE.Vector3(), vK = new THREE.Vector3(), ojo = new THREE.Vector3(), mira = new THREE.Vector3(), ojoS = new THREE.Vector3(), miraS = new THREE.Vector3();
  let plano = null, planoListo = false, corte = -1, camaraMia = false;
  function filmar(nombre) { plano = nombre; planoListo = false; corte = -1; if (!camaraMia) { ctx.dirigir(director); camaraMia = true; } }
  function soltarCamara() { plano = null; if (camaraMia) { ctx.dirigir(null); camaraMia = false; } }
  function director(camara, dt) {
    ctx.H.cabeza.getWorldPosition(vH);
    if (k && k.cuerpo.visible) k.H.cabeza.getWorldPosition(vK);
    else vK.set(J.x + Math.sin(J.rumbo) * 8, vH.y, J.z + Math.cos(J.rumbo) * 8);
    let dx = vK.x - vH.x, dz = vK.z - vH.z;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;            // del héroe a Karonte; (dz, -dx) es su derecha
    let fov = 44, cual = 0;
    if (plano === 'final') {
      if (tFinal < 2.4) {                                            // tras el hombro: las cuerdas salen del arpa hacia él
        ojo.set(vH.x - dx * 2.3 + dz * 1.0, vH.y + 0.25, vH.z - dz * 2.3 - dx * 1.0); mira.lerpVectors(vH, vK, 0.7); fov = 42;
      } else if (tFinal < 4.8) {                                     // de cerca a Karonte: el aura se le va hacia arriba
        const u = liso(2.4, 4.8, tFinal); cual = 1;
        ojo.set(vK.x - dx * 1.9 + dz * 0.55, vK.y - 0.1 + 0.25 * u, vK.z - dz * 1.9 - dx * 0.55); mira.set(vK.x, vK.y + 0.05 + 1.3 * u, vK.z); fov = 38;
      } else {                                                       // los dos, de lejos, girando despacio
        const a = Math.atan2(dx, dz) + Math.PI / 2 + 0.12 * (tFinal - 4.8), mx = (vH.x + vK.x) / 2, mz = (vH.z + vK.z) / 2, my = (vH.y + vK.y) / 2; cual = 2;
        ojo.set(mx + Math.sin(a) * 6.2, my + 1.4, mz + Math.cos(a) * 6.2); mira.set(mx, my - 0.3, mz); fov = 50;
      }
    } else {                                                         // 'hombro': por encima del hombro, hacia Karonte
      ojo.set(vH.x - dx * 2.5 + dz * 0.95, vH.y + 0.35, vH.z - dz * 2.5 - dx * 0.95); mira.lerpVectors(vH, vK, 0.72);
    }
    ojo.y = Math.max(ojo.y, Math.max(ctx.mundo.altura(ojo.x, ojo.z), 0) + 0.45);
    if (!planoListo) {                                               // se parte de donde estaba la cámara del juego
      ojoS.copy(camara.position);
      const e = camara.matrixWorld.elements, l = camara.position.distanceTo(mira);
      miraS.set(camara.position.x - e[8] * l, camara.position.y - e[9] * l, camara.position.z - e[10] * l);
      planoListo = true; corte = cual;
    }
    if (plano === 'final' && cual !== corte) { ojoS.copy(ojo); miraS.copy(mira); corte = cual; }    // corte seco entre planos
    const f = 1 - Math.exp(-(dt || 0) * (plano === 'final' ? 7 : 4));
    ojoS.lerp(ojo, f); miraS.lerp(mira, f);
    camara.position.copy(ojoS); camara.lookAt(miraS);
    if (innerWidth < innerHeight * 0.9) fov = Math.min(74, fov * 1.45);                         // en vertical cabe más
    if (Math.abs(camara.fov - fov) > 0.01) { camara.fov = fov; camara.updateProjectionMatrix(); }
  }

  // ---------------- interfaz: barra «Karonte», siete marcas y fundido a blanco ----------------
  let ui = null, barraVista = false, pctVisto = -1, notasVistas = -1;
  function armarUI() {
    if (ui) return ui;
    const st = document.createElement('style');
    st.textContent = `
      #rival-duelo{position:fixed;left:50%;bottom:max(56px,calc(env(safe-area-inset-bottom) + 46px));width:min(560px,74vw);transform:translateX(-50%);
        text-align:center;font-size:17px;color:#f1ece4;text-shadow:0 1px 10px #000;opacity:0;transition:opacity .6s;pointer-events:none}
      body.jugando #rival-duelo{opacity:0}
      body.jugando #rival-duelo.visto{opacity:1}
      #rival-duelo .rv-barra{height:7px;margin-top:6px;border-radius:2px;background:rgba(0,0,0,.55);box-shadow:0 0 0 1px rgba(255,255,255,.2);overflow:hidden}
      #rival-duelo .rv-barra span{display:block;height:100%;background:linear-gradient(90deg,#8d62f0,#c9a8ff);transform-origin:left center;transition:transform .2s ease-out}
      #rival-duelo .rv-notas{display:flex;justify-content:center;align-items:center;gap:12px;margin-top:11px}
      #rival-duelo .rv-notas i{display:block;width:10px;height:10px;transform:rotate(45deg);border:1px solid rgba(255,181,77,.65);background:rgba(20,14,10,.6);transition:background .25s,box-shadow .25s}
      #rival-duelo .rv-notas i.on{background:#ffb54d;box-shadow:0 0 10px rgba(255,181,77,.9)}
      #rival-duelo small{display:block;margin-top:6px;font-size:12px;font-style:italic;letter-spacing:.04em;color:#f1ece4;opacity:.82}
      #rival-blanco{position:fixed;inset:0;background:#fff6e8;opacity:0;pointer-events:none;transition:opacity .7s ease;z-index:30}
      #rival-blanco.ve{opacity:1}
      @media (max-width:640px){
        #rival-duelo{bottom:auto;top:calc(max(16px,env(safe-area-inset-top)) + 226px);width:min(560px,84vw);font-size:15px}
        #rival-duelo .rv-notas{gap:10px}
      }
      @media (prefers-reduced-motion:reduce){#rival-duelo,#rival-duelo *{transition:none}#rival-blanco{transition-duration:.25s}}`;
    document.head.appendChild(st);
    const caja = document.createElement('div');
    caja.id = 'rival-duelo'; caja.className = 'hud serif';
    caja.innerHTML = 'Karonte<div class="rv-barra"><span></span></div><div class="rv-notas" role="img"></div><small>acorde a dos voces</small>';
    const fila = caja.querySelector('.rv-notas'), marcas = [];
    for (let i = 0; i < NOTAS; i++) { const m = document.createElement('i'); fila.appendChild(m); marcas.push(m); }
    const blanco = document.createElement('div'); blanco.id = 'rival-blanco'; blanco.setAttribute('aria-hidden', 'true');
    document.body.appendChild(caja); document.body.appendChild(blanco);
    ui = { caja, barra: caja.querySelector('.rv-barra span'), fila, marcas, blanco };
    return ui;
  }
  function barra(si) {
    if (!si && !ui) return;
    armarUI(); barraVista = si; ui.caja.classList.toggle('visto', si);
    if (si) { pctVisto = -1; notasVistas = -1; pintarBarra(); }
  }
  function pintarBarra() {
    if (!barraVista || !ui) return;
    const v = tf < vaciaHasta || !k ? 0 : Math.max(0, k.K.vida) / VIDA, pct = Math.round(v * 100);
    if (pct !== pctVisto) { pctVisto = pct; ui.barra.style.transform = 'scaleX(' + pct / 100 + ')'; }
    if (notas !== notasVistas) {
      notasVistas = notas;
      for (let i = 0; i < NOTAS; i++) ui.marcas[i].classList.toggle('on', i < notas);
      ui.fila.setAttribute('aria-label', 'Acorde a dos voces: ' + notas + ' de ' + NOTAS);
    }
  }
  function blanco(si) { if (!si && !ui) return; armarUI(); ui.blanco.classList.toggle('ve', si); }

  // ---------------- cortar todo y dejarlo en orden ----------------
  function terminar(conservarKaronte) {
    if (galaxiasMias) { seguro(() => galaxias.quitar()); galaxiasMias = false; }
    vacio(false); soltarCamara(); blanco(false); barra(false);
    apagar('sinMandos'); apagar('intocable'); apagar('sinEmboscadas');
    if (modo.reaparecer === reaparecer) modo.reaparecer = null;
    if (modo.acorde === alAcorde) modo.acorde = null;
    if (modo.blanco === blancoK) modo.blanco = null;
    if (gestoMio) gesto(null);
    cine(false);
    desarmarDuelo();
    if (!conservarKaronte && k && k.K.estado !== 'fuera') k.quitar();
    fase = null; tf = 0; paso = 0; prueba = false; revisar = true; serie++;
    enOleada = false; esperaLanzar = esperaDuelo = tForjaKO = tRepite = -1; repetirOleada = repetirRonda = false; finalLanzado = false;
  }

  // ================================================================ la forja (n ≥ 3)
  function entrarForja() {
    if (!k) { console.warn('rival: la forja necesita a Karonte'); return; }
    fase = 'forja'; tf = 0; paso = 0;
    aparecerKaronte(J.rumbo, 9);
    encender('sinMandos'); encender('intocable'); encender('sinEmboscadas');
    filmar('hombro');
  }
  function pasoForja() {
    if (paso === 0 && tf >= 0.6) { decir('karonte', K1); decir('karonte', K2); paso = 1; }
    else if (paso === 1 && tf >= 6.3) {                              // levanta los brazos: cinco golems alrededor
      k.forjar(5, TIPOS_FORJA); apagar('sinMandos'); apagar('intocable'); soltarCamara(); paso = 2;
    } else if (paso === 2 && tf >= 8.2) {                            // y se va en un destello
      destello(k.K.x, k.K.y + 1.1, k.K.z); k.quitar(); decir('narrador', N2); paso = 3;
    } else if (paso === 3 && tf >= 11.6) {
      tarjeta('Acto II', 'El valle respira', 4);
      marcar('forja'); marcarForja(); objetivo(null);
      terminar(true);
    }
  }

  // ================================================================ la caída (n ≥ 5)
  function entrarCaida() {
    if (!k) { console.warn('rival: la caída necesita a Karonte'); return; }
    fase = 'caida'; tf = 0; paso = 0; ultimoSeg = -1; tDerrumbe = 1.0; tGrieta = 2.5;
    aparecerKaronte(J.rumbo + Math.PI, 8);                           // aparece detrás
    k.perseguir(true);
    encender('sinEmboscadas');
    decir('karonte', K3);
  }
  function pasoCaida(real) {
    if (paso === 0) {
      const s = Math.max(0, Math.ceil(DURA_CAIDA - tf));
      if (s !== ultimoSeg) { ultimoSeg = s; objetivo({ texto: O3(s) }); }
      const f = ctx.fisica;
      if (f) {                                                       // sin Rapier solo persigue
        // por delante de la carrera: hacia donde corre, o hacia donde mira si está quieto
        const v = Math.hypot(J.vx, J.vz), a = v > 1 ? Math.atan2(J.vx, J.vz) : J.rumbo, fx = Math.sin(a), fz = Math.cos(a);
        tDerrumbe -= real; tGrieta -= real;
        if (tDerrumbe <= 0) {
          tDerrumbe += 1.2;
          const r = 8 + Math.random() * 4, l = (Math.random() - 0.5) * 6;
          seguro(() => f.derrumbe(J.x + fx * r + fz * l, J.z + fz * r - fx * l, { n: 5, radio: 3, alto: 9 }));
        }
        if (tGrieta <= 0) {
          tGrieta += 4;
          seguro(() => f.grieta(J.x + fx * 10, J.z + fz * 10, { largo: 8, rumbo: a + Math.PI / 2, fuerza: 1 }));
        }
      }
      if (tf >= DURA_CAIDA) acabarCaida();
    } else if (paso === 1) {
      tFinCaida += real;
      if (tFinCaida >= 4.8) {
        if (k && k.K.estado !== 'fuera') { destello(k.K.x, k.K.y + 1.1, k.K.z); k.quitar(); }
        marcar('caida'); terminar(true);
      }
    }
  }
  function acabarCaida() {                                           // por tiempo o porque cayó: termina igual
    if (fase !== 'caida' || paso !== 0) return;
    paso = 1; tFinCaida = 0;
    if (k) k.perseguir(false);
    decir('narrador', N4); decir('narrador', N5);
    objetivo(null);
  }

  // ================================================================ el clímax
  function prepararClimax() {
    centro.x = J.x; centro.z = J.z; donde.x = J.x; donde.z = J.z;
    modo.reaparecer = reaparecer;
    encender('sinEmboscadas');
    retirar(60, false);                                              // las Sordinas despiertas se retiran
  }
  function iniciarClimax(espera) {
    if (fase) terminar(false);
    reanudar = false;
    fase = 'llegada'; tf = -espera; paso = 0;
    encender('sinEmboscadas');
    cargar();
  }
  function pasoLlegada() {
    if (paso === 0) {
      if (tf < 0) return;
      if (!(listo() && (k || fallo))) { tf = 0; return; }           // tras un remate o con Karonte cargando, se espera
      prepararClimax();
      aparecerKaronte(J.rumbo, 8);                                   // a 8 m, de frente
      encender('sinMandos'); encender('intocable'); filmar('hombro');
      decir('karonte', K4);
      paso = 1; tf = 0;
    } else if (paso === 1 && tf >= 3.6) {
      if (k && k.K.estado !== 'fuera') { destello((J.x + k.K.x) / 2, J.y + 1.2, (J.z + k.K.z) / 2, 1.6); k.quitar(); }
      else destello(J.x, J.y + 1.2, J.z, 1.6);
      vacio(true);
      decir('narrador', N6);
      paso = 2;
    } else if (paso === 2 && tf >= 5.2) {
      soltarCamara(); apagar('sinMandos'); apagar('intocable');
      entrarGalaxias();
    }
  }

  // ---- galaxias: tres oleadas; la siguiente cuando no queda ninguna ----
  function entrarGalaxias() {
    fase = 'galaxias'; tf = 0; paso = 0; oleada = 0; enOleada = false; esperaDuelo = -1; repetirOleada = false;
    objetivo({ texto: O7 });
    esperaLanzar = 0.4;
  }
  function lanzarOleada() {
    seguro(() => galaxias.lanzar(OLEADAS[oleada], { radio: 16, alto: 4 }));
    galaxiasMias = true; enOleada = true; tOleada = 0;
  }
  function pasoGalaxias(real) {
    if (esperaLanzar >= 0) { esperaLanzar -= real; if (esperaLanzar < 0) { esperaLanzar = -1; lanzarOleada(); } }
    else if (enOleada) {
      tOleada += real;
      if (tOleada > 1.2 && galaxias.lista.length === 0) {           // oleada limpia
        enOleada = false;
        C.vida = Math.min(100, C.vida + 20);
        if (oleada === 0) decir('narrador', N7);
        oleada++;
        if (oleada < OLEADAS.length) esperaLanzar = 2.6;
        else { decir('narrador', N8); esperaDuelo = 3.6; }
      }
    } else if (esperaDuelo >= 0) {
      esperaDuelo -= real;
      if (esperaDuelo < 0) { esperaDuelo = -1; galaxiasMias = false; if (k) entrarDuelo(); else entrarEpilogo(); }
    }
  }

  // ---- duelo: siete choques de hojas, o dejarlo sin vida dos veces ----
  function armarDuelo() {
    if (forjaGuardada === null) forjaGuardada = k.K.forjaCada;
    k.K.forjaCada = 1e9; k.K.forjaT = 1e9;                           // aquí solo forja cuando se repliega
    k.al.choque = alChoque; k.al.sinVida = alSinVida;
    modo.blanco = blancoK;
  }
  function desarmarDuelo() {
    if (!k) return;
    if (k.al.choque === alChoque) k.al.choque = null;
    if (k.al.sinVida === alSinVida) k.al.sinVida = null;
    if (modo.blanco === blancoK) modo.blanco = null;
    if (forjaGuardada !== null) { k.K.forjaCada = forjaGuardada; k.K.forjaT = 4; forjaGuardada = null; }
    k.ritmo(1);
  }
  function entrarDuelo() {
    if (!k) { console.warn('rival: el duelo necesita a Karonte'); return; }
    fase = 'duelo'; tf = 0; paso = 0; notas = 0; ronda = 1; gana = false; tGana = 0; tForjaKO = -1; vaciaHasta = -1; repetirRonda = false; tRepite = -1;
    aparecerKaronte(J.rumbo, 8);
    armarDuelo(); k.duelo(true); k.K.espera = 2.6;                   // el primer ataque, cuando ya se puede responder
    encender('sinMandos'); encender('intocable'); filmar('hombro');
    mirarKaronte();                                                  // en el vacío no hay referencias: que se vea al soltar la cámara
  }
  function alChoque() {                                              // las hojas chocan: suena una nota
    if (fase !== 'duelo' || gana) return;
    notas = Math.min(NOTAS, notas + 1);
    C.reso = Math.min(100, C.reso + 15);
    son('nota', notas - 1);
    if (paso >= 3) objetivoO8();
    if (notas >= NOTAS) ganarDuelo();
  }
  function alSinVida() {
    if (fase !== 'duelo' || gana) return false;
    if (ronda === 1) {                                               // se repliega, forja cuatro y vuelve más rápido
      ronda = 2; k.K.invulnerable = 1.6; tForjaKO = 0.9; vaciaHasta = tf + 1.6;
      return false;                                                  // karonte.js lo repliega y le llena la vida
    }
    ganarDuelo();
    return true;
  }
  function ganarDuelo() {
    gana = true; tGana = 0; tForjaKO = -1;
    k.rendir(true); k.olvidarForja(); retirarGolems();
    C.reso = 100;
    son('arpegio', 7);
  }
  function pasoDuelo(real) {
    if (paso === 0 && tf >= 0.4) { decir('karonte', K5); paso = 1; }
    else if (paso === 1 && tf >= 1.4) { barra(true); paso = 2; }
    else if (paso === 2 && tf >= 2.4) { soltarCamara(); mirarKaronte(); apagar('sinMandos'); apagar('intocable'); objetivoO8(); paso = 3; }
    else if (paso === 3 && tf >= 4.2) { decir('narrador', N9); decir('narrador', N10); paso = 4; }
    if (tForjaKO >= 0) {
      tForjaKO -= real;
      if (tForjaKO < 0) { tForjaKO = -1; k.forjar(4, TIPOS_FORJA); k.ritmo(RITMO_SEGUNDA); }
    }
    if (tRepite >= 0) {                                              // tras una caída: la misma ronda otra vez
      tRepite -= real;
      if (tRepite < 0) { tRepite = -1; k.K.vida = VIDA; k.duelo(true); k.K.espera = 1.8; pctVisto = -1; mirarKaronte(); }
    }
    if (paso >= 3 && !gana && k) { objO8.x = k.K.x; objO8.z = k.K.z; }   // la brújula sigue a Karonte
    if (gana) {
      tGana += real;
      if (tGana >= 0.7 && tGana - real < 0.7) decir('karonte', K6);
      if (tGana >= 1.9 && tGana - real < 1.9) barra(false);
      if (tGana >= 3.4) entrarAcorde();
    }
  }

  // ---- acorde: el jugador lo toca; nunca se lanza solo ----
  function entrarAcorde() {
    fase = 'acorde'; tf = 0; paso = 0; finalLanzado = false; tRecuerda = 0;
    barra(false);
    C.reso = 100;
    objetivo({ texto: ctx.tactil ? O9_TACTIL : O9 }); decir('narrador', N11);
    modo.acorde = alAcorde;
  }
  function lanzarFinal() {
    finalLanzado = true; tFinal = 0; pasoF = 0; tChispa = 0;
    encender('sinMandos'); encender('intocable');
    seguro(() => H() && H().callar && H().callar());                // K6 y N11 ya no tienen sentido: se corta la cola
    cine(true);
    if (k && k.K.estado !== 'fuera') {
      const d = distA(k.K.x, k.K.z);
      if (d > 7 || d < 2.5) {                                        // a una distancia que se vea bien
        const a = d > 0.1 ? Math.atan2(k.K.x - J.x, k.K.z - J.z) : J.rumbo;
        k.ir(J.x + Math.sin(a) * 4.5, J.z + Math.cos(a) * 4.5, a + Math.PI);
        destello(k.K.x, k.K.y + 1, k.K.z, 0.6);
      }
      J.rumbo = Math.atan2(k.K.x - J.x, k.K.z - J.z);
    }
    C.lista = SIN_LISTA; C.lanzo = true; C.arpa = 1;                 // Clave se abre en arpa
    son('arpegio', 7, 1.5);
    filmar('final');
  }
  function pasoAcorde(real) {
    if (!finalLanzado) {
      C.reso = 100;                                                  // que el botón del Acorde siga a la vista
      tRecuerda += real;
      if (tRecuerda >= 20) {
        tRecuerda = 0;
        objetivo({ texto: ctx.tactil ? O9_TACTIL : O9 });
        seguro(() => ctx.avisar('', ctx.tactil ? O9_TACTIL : O9, 3.5));
      }
      return;
    }
    tFinal += real;
    if (tFinal < 5.2) { C.arpa = 1; C.lanzo = true; }
    const vivo = k && k.K.estado !== 'fuera';
    if (vivo) { proxyK.x = k.K.x; proxyK.y = k.K.y; proxyK.z = k.K.z; k.purificar(liso(1.3, 4.3, tFinal)); }
    if (pasoF === 0 && tFinal >= 0.35) { gesto('canto'); son('cantar', 5.6); pasoF = 1; }
    else if (pasoF === 1 && tFinal >= 0.55) {                        // cuerdas de luz ámbar, de Clave a Karonte
      if (vivo) for (let i = 0; i < 5; i++) seguro(() => combate.lanzarLazo(proxyK, 6.0, i * 0.08));
      son('lazo'); pasoF = 2;
    } else if (pasoF === 2 && tFinal >= 3.6) {                       // la sombra se rompe
      son('final'); C.reso = 0; C.sacude = Math.max(C.sacude, 0.6);
      const x = vivo ? k.K.x : J.x, z = vivo ? k.K.z : J.z, y = (vivo ? k.K.y : J.y) + 1.0;
      seguro(() => { combate.explotar(x, y, z, { col: AMBAR, r: 3.2, dura: 1.0, ecos: true }); combate.onda(x, z, 14, 12, { col: AMBAR }); });
      pasoF = 3;
    } else if (pasoF === 3 && tFinal >= 4.4) { if (vivo) { k.rendir(false); k.paz(true); } pasoF = 4; }
    else if (pasoF === 4 && tFinal >= 4.7) { decir('narrador', N12); pasoF = 5; }
    else if (pasoF === 5 && tFinal >= 6.2) { gesto(null); pasoF = 6; }
    else if (pasoF === 6 && tFinal >= 7.2) { entrarEpilogo(); return; }
    // el aura se va hacia arriba en chispas
    if (vivo && tFinal > 1.3 && tFinal < 4.6) {
      tChispa -= real;
      if (tChispa <= 0) { tChispa = 0.09; ctx.chispas.soltar(k.K.x, k.K.y + 1.2 + 1.6 * liso(1.3, 4.3, tFinal), k.K.z, 4, CHISPA_SUBE); }
    }
  }

  // ---- epílogo: de vuelta en el Mirador ----
  function entrarEpilogo() {
    fase = 'epilogo'; tf = 0; paso = 0;
    if (modo.acorde === alAcorde) modo.acorde = null;
    cine(false);
    encender('sinMandos'); encender('intocable'); encender('sinEmboscadas');
    barra(false); blanco(true);
    objetivo(null);                                                  // ya no hay nada que pedirle al jugador
  }
  function pasoEpilogo() {
    if (paso === 0 && tf >= 0.8) {                                   // bajo el blanco: se apaga el vacío y vuelven al valle
      vacio(false); seguro(() => ctx.vacio(false));
      if (galaxiasMias || galaxias.lista.length) { seguro(() => galaxias.quitar()); galaxiasMias = false; }
      soltarCamara(); desarmarDuelo(); retirarGolems();
      if (gestoMio) gesto(null);
      C.arpa = 0;
      const h = mirador(), x = h ? h.x + 0.4 : J.x, z = h ? h.z - 2.6 : J.z;
      seguro(() => ctx.ir(x, z, Math.PI));                           // mirando al oeste, al lago
      retirar(60, false);
      if (k) k.paz(true, x + 1.6, z - 0.6, Math.PI);
      paso = 1;
    } else if (paso === 1 && tf >= 1.2) { blanco(false); paso = 2; }
    else if (paso === 2 && tf >= 1.9) {
      seguro(() => combate.iniciarCine('cancion'));
      apagar('sinMandos');
      if (k) {                                                       // a su lado, mirando el mismo valle
        const r = J.rumbo, fx = Math.sin(r), fz = Math.cos(r);
        k.paz(true, J.x + fz * 1.9 - fx * 0.4, J.z - fx * 1.9 - fz * 0.4, r);
      }
      paso = 3;
    } else if (paso === 3 && tf >= 3 && !C.cine) {
      paso = 4;
      const esta = serie;                                            // si una prueba corta el epílogo, esto ya no cierra nada
      (async () => { for (const f of FINALES) await conTope(tarjeta(f, '', 3.4), 7000); })()
        .then(() => {
          if (esta !== serie) return;
          marcar('climax');
          terminar(true);                                            // Karonte se queda en el Mirador, en paz
          objetivo(null);
          seguro(() => H() && H().final && H().final());             // al final: la pantalla de cierre enciende sus propios modos
        });
    }
  }

  // ================================================================ eventos del juego
  ctx.eventos.en('entrar', () => {
    revisar = true;
    if (ctx.halladas.size >= 2) cargar();
    if (hecho('forja')) marcarForja();
    if (!auto) return;
    if (combate.venci) {
      if (!hecho('climax')) {
        const h = mirador();
        reanudar = true; cargar();
        objetivo(h ? { texto: O5, x: h.x, z: h.z } : { texto: O5 });
      } else pazPendiente = true;
    }
  });
  ctx.eventos.en('piedra', ({ cuantas } = {}) => { revisar = true; if ((cuantas ?? ctx.halladas.size) >= 2) cargar(); });
  ctx.eventos.en('jefe-llamado', () => { cargar(); });
  ctx.eventos.en('jefe-vencido', () => { iniciarClimax(2); });
  ctx.eventos.en('caida', () => {
    if (fase === 'caida') acabarCaida();
    else if (fase === 'galaxias') {                                  // la oleada en curso se repite al levantarse
      seguro(() => galaxias.quitar()); enOleada = false;
      if (esperaLanzar < 0 && esperaDuelo < 0) repetirOleada = true;
    } else if (fase === 'duelo' && !gana) {                          // la ronda en curso se repite al levantarse
      if (k) { k.duelo(false); k.olvidarForja(); if (ronda === 2) k.ritmo(RITMO_SEGUNDA); }
      retirarGolems(); tForjaKO = -1; tRepite = -1; repetirRonda = true;
    }
  });
  ctx.eventos.en('levantarse', () => {
    if (fase === 'galaxias' && repetirOleada) { repetirOleada = false; esperaLanzar = 1.4; }
    if (fase === 'duelo' && repetirRonda) { repetirRonda = false; tRepite = 1.2; }
  });

  // ================================================================ cada cuadro
  function disparadores(real) {
    if (revisar) {
      revisar = false;
      if (auto && !combate.venci) {
        const n = ctx.halladas.size;
        if (n >= 3 && !hecho('forja') && esperaForja < 0) { esperaForja = 6; cargar(); }
        else if (n >= 5 && hecho('forja') && !hecho('caida') && esperaCaida < 0) { esperaCaida = 6; cargar(); }
      }
    }
    if (!ctx.jugando) return;
    if (esperaForja >= 0) {                                          // seis segundos después, si no hay cinemática ni caída
      esperaForja = Math.max(0, esperaForja - real);
      if (fallo) esperaForja = -1;
      else if (esperaForja === 0 && k && listo()) { esperaForja = -1; entrarForja(); return; }
    }
    if (esperaCaida >= 0) {
      esperaCaida = Math.max(0, esperaCaida - real);
      if (fallo) esperaCaida = -1;
      else if (esperaCaida === 0 && k && listo()) { esperaCaida = -1; entrarCaida(); return; }
    }
    const h = (reanudar || pazPendiente) ? mirador() : null;
    if (reanudar && h && distA(h.x, h.z) < 12 && listo()) { iniciarClimax(0); return; }
    if (pazPendiente && h && distA(h.x, h.z) < 150) {                // Karonte espera en el Mirador, en paz
      pazPendiente = false;
      cargar().then(x => { if (x && !fase && x.K.estado === 'fuera') x.paz(true, h.x + 1.6, h.z - 2.2, Math.PI); });
    }
  }

  function avanzar(dt, real) {
    if (!real) return;                                               // midiendo el equipo o en pausa
    if (!k && ctx.karonte) k = ctx.karonte;
    if (fase) tf += real;
    switch (fase) {
      case 'forja': pasoForja(); break;
      case 'caida': pasoCaida(real); break;
      case 'llegada': pasoLlegada(); break;
      case 'galaxias': pasoGalaxias(real); break;
      case 'duelo': pasoDuelo(real); break;
      case 'acorde': pasoAcorde(real); break;
      case 'epilogo': pasoEpilogo(); break;
      default: disparadores(real);
    }
    // En pleno vacío no pelea nadie más: una Sordina que despierte cerca (al saltar a una fase con probar(), o una
    // dormida que el héroe roce) se retira, como en la llegada. Cada medio segundo basta.
    if (fase === 'galaxias' || fase === 'duelo' || fase === 'acorde') {
      tBarrido -= real;
      if (tBarrido <= 0) { tBarrido = 0.5; retirar(40, false); }
    }
    if (barraVista) pintarBarra();
  }

  // ================================================================ pruebas desde la consola
  const NOMBRES = ['forja', 'caida', 'climax', 'galaxias', 'duelo', 'acorde', 'epilogo'];
  async function probar(nombre) {
    if (!NOMBRES.includes(nombre)) { console.warn('rival.probar: usa uno de ' + NOMBRES.join(', ')); return false; }
    await cargar();
    terminar(false);
    seguro(() => ctx.vacio(false));
    esperaForja = esperaCaida = -1; reanudar = false;
    prueba = true;
    switch (nombre) {
      case 'forja': entrarForja(); break;
      case 'caida': entrarCaida(); break;
      case 'climax': iniciarClimax(0); break;
      case 'galaxias': prepararClimax(); vacio(true); entrarGalaxias(); break;
      case 'duelo': prepararClimax(); vacio(true); entrarDuelo(); break;
      case 'acorde':
        prepararClimax(); vacio(true);
        if (k) { aparecerKaronte(J.rumbo, 4.5); k.rendir(true); }
        entrarAcorde(); break;
      case 'epilogo':
        prepararClimax();
        if (k) { aparecerKaronte(J.rumbo, 4.5); k.paz(true); }
        entrarEpilogo(); break;
    }
    if (!fase) prueba = false;                                       // no arrancó (por ejemplo, sin Karonte)
    return !!fase;
  }

  return {
    avanzar,
    get fase() { return fase; },
    get activo() { return fase !== null; },
    probar,
    estado: () => ({
      fase,
      oleada: fase === 'galaxias' ? Math.min(OLEADAS.length, oleada + 1) : oleada,
      notas, ronda,
      vidaKaronte: k && k.K.estado !== 'fuera' ? Math.max(0, Math.round(k.K.vida)) : 0,
      tiempo: Math.round((finalLanzado ? tFinal : tf) * 100) / 100,
    }),
  };
}
