// Sonido del valle, hecho en el navegador: viento, pasos sobre pasto, tierra y agua, la nota de cada
// piedra descubierta, el arpa, los golpes de Clave, la voz del héroe y unas notas sueltas de fondo. No se descarga ningún archivo de audio.
//
// El navegador solo deja sonar después de un gesto del usuario: iniciar() se llama desde el botón de entrada.

export function crearSonido() {
  let ctx = null, salida = null, ruido = null, vientoGan = null, vientoFiltro = null, eco = null, activo = true, proximaNota = 0;
  const ESCALA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 880.0];     // re mayor pentatónica

  function iniciar() {
    if (ctx) { ctx.resume(); return; }
    const Clase = window.AudioContext || window.webkitAudioContext;
    if (!Clase) return;
    ctx = new Clase();
    salida = ctx.createGain(); salida.gain.value = activo ? 0.9 : 0;
    const tope = ctx.createDynamicsCompressor();
    salida.connect(tope); tope.connect(ctx.destination);
    // Dos segundos de ruido blanco sirven para todo: viento, pasos y salpicaduras.
    ruido = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const datos = ruido.getChannelData(0);
    for (let i = 0; i < datos.length; i++) datos[i] = Math.random() * 2 - 1;
    // Eco suave para las notas.
    eco = ctx.createDelay(1); eco.delayTime.value = 0.34;
    const vuelta = ctx.createGain(); vuelta.gain.value = 0.36;
    const ecoFiltro = ctx.createBiquadFilter(); ecoFiltro.type = 'lowpass'; ecoFiltro.frequency.value = 2200;
    eco.connect(ecoFiltro); ecoFiltro.connect(vuelta); vuelta.connect(eco); ecoFiltro.connect(salida);
    // Viento: ruido filtrado, siempre sonando; el juego le sube y baja el nivel.
    const fuente = ctx.createBufferSource(); fuente.buffer = ruido; fuente.loop = true;
    vientoFiltro = ctx.createBiquadFilter(); vientoFiltro.type = 'bandpass'; vientoFiltro.frequency.value = 420; vientoFiltro.Q.value = 0.5;
    vientoGan = ctx.createGain(); vientoGan.gain.value = 0;
    fuente.connect(vientoFiltro); vientoFiltro.connect(vientoGan); vientoGan.connect(salida);
    fuente.start();
    proximaNota = ctx.currentTime + 5;
    // Cuerda pulsada de arpa (Karplus-Strong): un soplo de ruido que da vueltas en un lazo y se va apagando.
    const paso = Math.round(ctx.sampleRate / RE3), n = Math.round(ctx.sampleRate * 2.6);
    cuerda = ctx.createBuffer(1, n, ctx.sampleRate);
    const c = cuerda.getChannelData(0);
    let suave = 0;
    for (let i = 0; i < paso; i++) { suave += ((Math.random() * 2 - 1) - suave) * 0.55; c[i] = suave; }
    for (let i = paso; i < n; i++) c[i] = 0.4985 * (c[i - paso] + c[i - paso + 1 < i ? i - paso + 1 : i - 1]);
    let tope2 = 0; for (let i = 0; i < n; i++) tope2 = Math.max(tope2, Math.abs(c[i]));
    for (let i = 0; i < n; i++) c[i] /= tope2;
  }
  const RE3 = 146.83;
  let cuerda = null, proximoPulso = 0, pulso = 0, enPelea = 0;

  function pulsar(frec, cuando = 0, nivel = 0.2, conEco = true) {
    const t = ctx.currentTime + cuando, f = ctx.createBufferSource(), g = ctx.createGain();
    f.buffer = cuerda; f.playbackRate.value = frec / RE3;
    g.gain.value = nivel; f.connect(g); g.connect(salida); if (conEco) g.connect(eco);
    f.start(t);
  }
  // Voz cantada con una «a» abierta: una onda rica en armónicos que pasa por las resonancias de la garganta.
  function voz(frec, cuando, dura, nivel, { sube = 1, ataque = 0.07, vibra = 5.4 } = {}) {
    const t = ctx.currentTime + cuando, o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), hondo = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(frec * 0.94, t); o.frequency.exponentialRampToValueAtTime(frec, t + ataque * 1.4);
    if (sube !== 1) o.frequency.exponentialRampToValueAtTime(frec * sube, t + dura);
    lfo.frequency.value = vibra; hondo.gain.setValueAtTime(0, t); hondo.gain.linearRampToValueAtTime(dura > 0.6 ? frec * 0.012 : 0, t + 0.5);
    lfo.connect(hondo); hondo.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(nivel, t + ataque);
    g.gain.setValueAtTime(nivel, t + Math.max(ataque, dura * 0.7)); g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
    for (const [fr, q, n] of [[700, 7, 1], [1130, 9, 0.62], [2650, 11, 0.30], [3300, 12, 0.16]]) {
      const b = ctx.createBiquadFilter(), w = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = fr; b.Q.value = q; w.gain.value = n * 2.6;
      o.connect(b); b.connect(w); w.connect(g);
    }
    g.connect(salida); g.connect(eco);
    o.start(t); lfo.start(t); o.stop(t + dura + 0.1); lfo.stop(t + dura + 0.1);
  }
  const LISTO = () => ctx && activo;
  const combate = {
    tajo(paso) { if (LISTO()) { golpe({ frec: 700 + 160 * paso, q: 1.1, dura: 0.19, nivel: 0.16, barrido: 3.2 }); golpe({ frec: 4200, q: 2.5, dura: 0.12, nivel: 0.03, barrido: 1.5, desde: 0.05 }); } },
    impacto(paso, cuerdas) {
      if (!LISTO()) return;
      golpe({ tipo: 'lowpass', frec: 190, dura: 0.16, nivel: 0.42 }); golpe({ frec: 2100, q: 0.8, dura: 0.07, nivel: 0.16 });
      pulsar(ESCALA[[0, 2, 4][paso] % 8], 0, 0.26); if (paso === 2) { pulsar(ESCALA[5], 0.02, 0.24); pulsar(ESCALA[0] / 2, 0, 0.3); }
      if (cuerdas > 3) pulsar(ESCALA[[2, 4, 6][paso]] * 2, 0.05, 0.08);
    },
    romper(tam) {
      if (!LISTO()) return;
      golpe({ tipo: 'lowpass', frec: 320 / tam, dura: 0.4, nivel: 0.42 });
      for (let i = 0; i < 5; i++) golpe({ frec: 900 + Math.random() * 1500, q: 1.6, dura: 0.06 + Math.random() * 0.07, nivel: 0.10, desde: 0.05 + Math.random() * 0.4 });
      [4, 5, 6, 7].forEach((n, i) => pulsar(ESCALA[n], 0.06 + i * 0.055, 0.13));
    },
    despertar(tam) { if (LISTO()) for (let i = 0; i < 6; i++) golpe({ tipo: 'lowpass', frec: (260 + Math.random() * 300) / tam, dura: 0.14, nivel: 0.2, desde: i * 0.12 + Math.random() * 0.05 }); },
    avisa(tam) { if (LISTO()) golpe({ frec: 260 / tam, q: 3, dura: 0.45, nivel: 0.16, barrido: 2.6 }); },
    pisoton(tam) { if (LISTO()) { golpe({ tipo: 'lowpass', frec: 170 / Math.sqrt(tam), dura: 0.22 * tam, nivel: Math.min(0.6, 0.32 * tam) }); golpe({ frec: 1300, q: 0.6, dura: 0.1, nivel: 0.07 }); } },
    honda() { if (LISTO()) golpe({ frec: 500, q: 2, dura: 0.3, nivel: 0.14, barrido: 2.4 }); },
    tic(alto) { if (LISTO()) golpe({ frec: alto ? 2600 : 2100, q: 6, dura: 0.05, nivel: 0.05 }); },
    brinco(tam) { if (LISTO()) { golpe({ frec: 900 / tam, q: 4, dura: 0.12, nivel: 0.09, barrido: 1.8 }); } },
    estrella() { if (LISTO()) [7, 5, 7].forEach((n, i) => pulsar(ESCALA[n] * 2, i * 0.05, 0.07)); },
    rugir() { if (LISTO()) { voz(55, 0, 1.8, 0.35, { sube: 0.8, ataque: 0.3, vibra: 9 }); voz(82, 0.05, 1.7, 0.22, { sube: 0.8, ataque: 0.3, vibra: 11 }); golpe({ tipo: 'lowpass', frec: 120, dura: 1.6, nivel: 0.5 }); } },
    herido() { if (LISTO()) { golpe({ tipo: 'lowpass', frec: 260, dura: 0.2, nivel: 0.4 }); voz(196, 0, 0.2, 0.12, { sube: 0.8, ataque: 0.02 }); } },
    caer() { if (LISTO()) [5, 4, 2, 0].forEach((n, i) => pulsar(ESCALA[n] / 2, i * 0.28, 0.25)); },
    recoger(tipo) { if (LISTO()) (tipo === 0 ? [4, 7] : tipo === 1 ? [2, 4] : [0, 2, 4, 5]).forEach((n, i) => pulsar(ESCALA[n] * (tipo === 0 ? 2 : 1), i * 0.07, 0.15)); },
    nota(i) { if (LISTO()) pulsar(ESCALA[2 + i % 6] * 2, 0, 0.07); },
    arpegio(cuerdas, agudo = 1) { if (LISTO()) { const n = 4 + Math.round(cuerdas / 2); for (let i = 0; i < n; i++) pulsar(ESCALA[i % 8] * (i > 7 ? 2 : 1) * agudo, i * 0.045, 0.22); } },
    lazo() { if (LISTO()) { golpe({ frec: 1200, q: 1.4, dura: 0.55, nivel: 0.14, barrido: 3.5 }); [7, 6, 7, 5].forEach((n, i) => pulsar(ESCALA[n] * 2, i * 0.06, 0.12)); } },
    grito(fuerza = 1) { if (LISTO()) voz(247, 0, 0.34 * fuerza, 0.17, { sube: 1.18, ataque: 0.03 }); },
    cantar(dura) {
      if (!LISTO()) return;
      if (dura > 3) [[293.66, 0, 1.5], [440, 1.4, 1.3], [369.99, 2.6, 1.2], [587.33 / 1, 3.7, dura - 3.6]].forEach(([f, c, d]) => voz(f, c, d, 0.15));
      else { voz(293.66, 0, dura, 0.17); voz(440, 0.03, dura, 0.10); voz(587.33, 0.06, dura, 0.09); }
      voz(146.83, 0, dura, 0.10);
    },
    final() {
      if (!LISTO()) return;
      golpe({ tipo: 'lowpass', frec: 110, dura: 1.5, nivel: 0.75 }); golpe({ frec: 900, q: 0.4, dura: 0.9, nivel: 0.2, barrido: 0.3 });
      [73.42, 146.83, 220, 293.66, 369.99, 440, 587.33, 880].forEach((f, i) => pulsar(f, i * 0.012, 0.24));
    },
    // Música de pelea: un bajo de arpa y un tambor sordo que entran y salen con las Sordinas despiertas.
    pelea(hay, jefe) {
      if (!ctx) return;
      const t = ctx.currentTime; enPelea += ((hay ? 1 : 0) - enPelea) * 0.03;
      if (enPelea < 0.05) { proximoPulso = t + 0.1; pulso = 0; return; }
      const paso = jefe ? 0.21 : 0.24;
      while (proximoPulso < t + 0.12) {
        const d = Math.max(0, proximoPulso - t), c = Math.floor(pulso / 16) % 4, base = [146.83, 123.47, 98, 110][c], k = pulso % 16;
        if (activo) {
          if (k % 4 === 0 || k === 14) golpe({ tipo: 'lowpass', frec: 130, dura: 0.16, nivel: 0.34 * enPelea, desde: d });
          if (k % 8 === 4) golpe({ frec: 1500, q: 0.7, dura: 0.06, nivel: 0.05 * enPelea, desde: d });
          const m = [0, 7, 12, 7, 15, 12, 7, 12, 0, 7, 12, 14, 15, 14, 12, 7][k], tercera = c === 0 ? 0 : (m === 15 ? 1 : 0);
          if (jefe || k % 2 === 0 || k > 10) pulsar(base * 2 ** ((m + tercera) / 12), d, 0.085 * enPelea, false);
          if (k === 0) pulsar(base / 2, d, 0.2 * enPelea, false);
        }
        pulso++; proximoPulso += paso;
      }
    },
  };

  function golpe({ tipo = 'bandpass', frec, q = 0.8, dura, nivel, barrido = 0, desde = 0 }) {
    const t = ctx.currentTime + desde, f = ctx.createBufferSource(), filtro = ctx.createBiquadFilter(), g = ctx.createGain();
    f.buffer = ruido; f.loop = true;
    filtro.type = tipo; filtro.Q.value = q;
    filtro.frequency.setValueAtTime(frec, t);
    if (barrido) filtro.frequency.exponentialRampToValueAtTime(frec * barrido, t + dura);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(nivel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
    f.connect(filtro); filtro.connect(g); g.connect(salida);
    f.start(t, Math.random() * 1.5); f.stop(t + dura + 0.05);
  }

  function nota(frec, cuando, nivel, dura, conEco = true) {
    const t = ctx.currentTime + cuando, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = frec;
    o2.type = 'triangle'; o2.frequency.value = frec * 2.001;
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(nivel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(salida);
    if (conEco) g.connect(eco);
    o.start(t); o2.start(t); o.stop(t + dura + 0.1); o2.stop(t + dura + 0.1);
  }

  return {
    ...combate, iniciar,
    get activo() { return activo; },
    alternar() {
      activo = !activo;
      if (ctx) salida.gain.setTargetAtTime(activo ? 0.9 : 0, ctx.currentTime, 0.08);
      return activo;
    },
    // suelo: 'pasto', 'tierra' o 'agua'; fuerza de 0 a 1 (caminar suena menos que correr)
    paso(suelo, fuerza) {
      if (!ctx || !activo) return;
      const v = 0.5 + 0.5 * fuerza, vario = 0.85 + Math.random() * 0.3;
      if (suelo === 'agua') {
        golpe({ frec: 900 * vario, q: 0.6, dura: 0.22, nivel: 0.16 * v, barrido: 2.4 });
        golpe({ tipo: 'lowpass', frec: 380, dura: 0.12, nivel: 0.12 * v });
      } else if (suelo === 'tierra') {
        golpe({ tipo: 'lowpass', frec: 520 * vario, dura: 0.07, nivel: 0.20 * v });
        golpe({ frec: 3200 * vario, q: 0.9, dura: 0.05, nivel: 0.035 * v, desde: 0.012 });
      } else {
        golpe({ frec: 2600 * vario, q: 0.7, dura: 0.11, nivel: 0.075 * v, barrido: 0.6 });
        golpe({ tipo: 'lowpass', frec: 300, dura: 0.06, nivel: 0.09 * v });
      }
    },
    aterrizar(fuerza) {
      if (!ctx || !activo) return;
      golpe({ tipo: 'lowpass', frec: 240, dura: 0.16, nivel: 0.30 * fuerza });
      golpe({ frec: 1800, q: 0.6, dura: 0.14, nivel: 0.06 * fuerza, barrido: 0.5 });
    },
    saltar() {
      if (!ctx || !activo) return;
      golpe({ frec: 1500, q: 0.5, dura: 0.12, nivel: 0.05, barrido: 1.8 });
    },
    descubrir(indice, todas) {
      if (!ctx || !activo) return;
      const base = [0, 2, 3, 5];
      base.forEach((n, i) => nota(ESCALA[n] * (todas ? 2 : 1), i * 0.13, 0.16, 2.4));
      nota(ESCALA[(indice % 3) + 5], 0.62, 0.14, 3.2);
      if (todas) [3, 5, 6, 7].forEach((n, i) => nota(ESCALA[n] * 2, 1.2 + i * 0.16, 0.12, 3.4));
    },
    // Se llama en cada cuadro: mueve el viento con la velocidad y, de vez en cuando, suelta unas notas.
    ambiente(velocidad, altura) {
      if (!ctx) return;
      const t = ctx.currentTime, racha = 0.5 + 0.5 * Math.sin(t * 0.23) * Math.sin(t * 0.071 + 1.3);
      vientoGan.gain.setTargetAtTime(0.035 + 0.05 * racha + 0.012 * velocidad + 0.0012 * Math.max(0, altura), t, 0.4);
      vientoFiltro.frequency.setTargetAtTime(330 + 260 * racha + 45 * velocidad, t, 0.5);
      if (activo && t > proximaNota) {
        const cuantas = 1 + Math.floor(Math.random() * 3), desde = Math.floor(Math.random() * 5);
        for (let i = 0; i < cuantas; i++) nota(ESCALA[(desde + i * (Math.random() < 0.5 ? 1 : 2)) % ESCALA.length] * 0.5, i * (0.5 + Math.random() * 0.5), 0.045, 4.5);
        proximaNota = t + 7 + Math.random() * 9;
      }
    },
  };
}
