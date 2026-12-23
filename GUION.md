# Guion de Valle de Ámbar

Este documento manda sobre la historia del juego: qué pasó en el valle, qué pasa en la partida, dónde ocurre
cada cosa y qué dice cada quien. También fija cómo se reparte el código que la cuenta (sección 8).

## 1. De qué trata

> No hay nada mejor que aprender juntos, pues el silencio se convierte en realidad,
> y entender la realidad restaura el bienestar.

Esas tres frases son del autor y cierran el juego tal cual. Todo lo demás existe para llegar a ellas.

**Lo que pasó antes.** El valle cantaba con Clave, un arpa de siete cuerdas. La tocaban dos aprendices: quien
hoy la lleva y Karonte. Aprendían juntos. Un día Karonte quiso sonar solo y más fuerte, y su nota se torció.
Ninguno de los dos dijo nada. Ese silencio entre ambos se volvió piedra: así nacieron las Sordinas, que
apagan la música. El arpa se cerró sobre sí misma, por eso parece una hoja, y sus siete cuerdas se escondieron
en siete piedras. La más vieja de las Sordinas, la Gran Sordina, es lo que nunca se dijeron.

Karonte cree que el silencio protege al valle. Con su música torcida forja golems para que nadie lo despierte.

**Lo que pasa en la partida.** Quien lleva a Clave despierta, devuelve las siete cuerdas, rompe a la Gran
Sordina y entonces Karonte se lo lleva al vacío entre las estrellas, donde nada suena. Allí pelean. Cuando las
hojas chocan, suenan; con el arpa completa, el Acorde final no rompe a Karonte: rompe la sombra que lo cubría y
le devuelve su nota. Vuelven juntos al valle.

**Tono.** Aventura luminosa para niños. Nadie muere: Sordinas y golems se rompen en luz y notas. Karonte no es
malvado; está equivocado y dolido. Nada de miedo ni de tristeza larga.

## 2. Quiénes

| Quién | Cómo es | Cómo habla |
|---|---|---|
| Quien lleva a Clave | El personaje del jugador. No tiene nombre: el narrador le dice «tú». | No habla. Canta y toca. |
| Clave | Espada que fue arpa. No corta: hace sonar lo que toca. | — |
| Karonte | El otro aprendiz. Pelo plateado, dos hojas violetas, un aura oscura que es su nota torcida. | Poco, en frases cortas. Nunca amenaza con hacer daño: pide silencio. |
| Sordinas | Piedras con núcleo de ámbar: menuda, común, honda, coloso. | — |
| La Gran Sordina | La más vieja. Espera en el Mirador. | — |
| Golems musicales | Eco, bombo y volador: piedra de laca negra con un pentagrama de luz. Los forja Karonte. | — |
| Galaxias | Discos en espiral del vacío. Un tajo a tiempo las parte. | — |
| Narrador | Voz serena, en segunda persona. Solo texto en pantalla. | Frases de una línea. |

## 3. El mapa

El mundo mide 1024 m de lado; las coordenadas `x, z` van de −512 a 512. **El norte es `+x` y el este es `+z`**
(el sol se pone al oeste, `−z`, sobre el lago). En un mapa con el norte arriba, la pantalla usa
`derecha = z` y `arriba = x`. El rumbo del personaje `J.rumbo` apunta a `(sin, cos)` en `(x, z)`.

| Lugar | x, z | Qué hay | Papel en la historia |
|---|---|---|---|
| Claro del Despertar | 0, 58 | Punto de partida | Prólogo |
| Piedra del Origen | 7, 30 | Primera piedra, a la vista | Primera cuerda |
| El Mirador | 150, 110 | Loma alta con un corro de siete piedras | Gran Sordina y final |
| El Arco | −172, −34 | Dos pilares y un dintel | Cuerda |
| El Vado | de −28, −112 a −62, −262 | Banco de arena con el agua a la pantorrilla | Camino a la Isla |
| La Isla | −70, −292 | Isla del lago | Cuerda |
| La Arboleda | 38, 258 | El bosque más denso | Cuerda |
| La Cumbre | −300, 210 | La loma más alta, tres menhires | Cuerda, con un coloso |
| La Orilla | 314, −108 | Loma baja junto al lago | Cuerda, con un coloso |
| La Forja | 242, 320 | Paso entre dos lomas, marcado por dos menhires | Donde Karonte afinaba. Aparece en el mapa tras el primer encuentro. |
| Lago del Poniente | z < −150, aprox. | Agua honda | — |

Las piedras se pueden recuperar en cualquier orden. Orden sugerido por dificultad: Origen, Mirador, Arco,
Arboleda, Isla, Cumbre, Orilla. En `?mundo=laguna` cambian los nombres y posiciones de tres piedras: el mapa
debe leerlas siempre de `ctx.hitos`, nunca de esta tabla.

## 4. Actos y disparadores

`n` es el número de cuerdas recuperadas (`ctx.halladas.size`). «Hecho» es una bandera guardada con
`historia.marcar(nombre)`; todo lo que tiene bandera ocurre una sola vez por partida.

### Acto I · Una nota sostuvo al mundo

1. **Prólogo** (bandera `prologo`). Al entrar con una partida nueva. Dura unos 9 s y se salta con cualquier
   tecla, clic o toque pasado el primer segundo. Quien lleva a Clave está de pie con los ojos cerrados
   (`combate.C.gestoFacial = 'sereno'`), cámara cerca de la cara que se abre hacia el valle. Textos P1–P3.
   Mientras dura: `modo.sinMandos`, `modo.intocable` y `modo.sinEmboscadas`. Al terminar, tarjeta de acto
   «Acto I · Una nota sostuvo al mundo» y objetivo O1.
2. **Primera cuerda.** Al recuperar la primera piedra: narrador N1, objetivo O2 y aviso del mapa (A1).

### Acto II · El valle respira

3. **Las cuerdas.** Objetivo O2 con la cuenta al día. El marcador apunta a la piedra sin recuperar más
   cercana.
4. **La forja** (bandera `forja`, cuando `n ≥ 3`). Lo lleva `rival.js`. Seis segundos después de recuperar la
   tercera cuerda, si no hay cinemática ni caída: Karonte aparece a unos 9 m por delante, dice K1 y K2,
   levanta los brazos y forja cinco golems (`karonte.forjar`), y se va en un destello. Narrador N2. Después,
   tarjeta «Acto II · El valle respira», La Forja queda marcada en el mapa y el objetivo vuelve a O2.
5. **La Forja como lugar** (bandera `forja-visitada`). Lo lleva `historia.js`. Al llegar a menos de 9 m de
   `242, 320` con la bandera `forja` puesta: narrador N3, dos bayas y diez de ámbar
   (`combate.C.bayas += 2; combate.C.ambar += 10`).
6. **La caída** (bandera `caida`, cuando `n ≥ 5`). Lo lleva `rival.js`. Seis segundos después de la quinta
   cuerda: Karonte aparece detrás, dice K3 y persigue durante 28 s (`karonte.perseguir(true)`). El valle se
   rompe alrededor: `fisica.derrumbe` cada 1,2 s por delante de la carrera, `fisica.grieta` cada 4 s. Objetivo
   O3 con cuenta atrás. Al terminar el tiempo, Karonte se detiene, narrador N4 y N5, y se va. Si quien lleva a
   Clave cae durante la persecución, termina igual y no se repite. Sin física cargada (`ctx.fisica` nulo) solo
   persigue.
7. **Siete cuerdas.** El juego ya llama a la Gran Sordina al Mirador. Objetivo O4. Tarjeta «Acto III · Que
   responda el cielo» cuando la Gran Sordina despierta.

### Acto III · Que responda el cielo

8. **El clímax** (bandera `climax` al terminar). Lo lleva `rival.js`; el detalle está en la sección 6.
   Empieza con el evento `jefe-vencido`. Si la partida se recarga con la Gran Sordina vencida y sin la bandera,
   objetivo O5 y el clímax empieza al acercarse a menos de 12 m de la Piedra del Mirador.
9. **Epílogo.** De vuelta en el Mirador: la canción del valle (`combate.iniciarCine('cancion')`), las tres
   tarjetas F1–F3 y la pantalla de cierre (`historia.final()`), con dos botones: «Seguir explorando» y «Ir a la
   Laguna de Colores» (`?mundo=laguna`).
10. **Después.** Juego libre, objetivo O6. En la laguna la historia no corre: solo mapa y objetivo L1.

## 5. Textos

Se muestran tal cual, con estas mayúsculas y esta puntuación. Narrador y Karonte salen como subtítulos
(`historia.decir`); las tarjetas, con `historia.tarjeta`.

| Clave | Quién | Texto |
|---|---|---|
| P1 | Narrador | Una nota sostuvo al mundo. |
| P2 | Narrador | Después, el valle calló. |
| P3 | Narrador | Hoy abres los ojos. Clave pesa en tu mano. |
| N1 | Narrador | El valle respira. |
| K1 | Karonte | Deja las piedras como están. |
| K2 | Karonte | El silencio no duele. |
| N2 | Narrador | Lleva dos hojas. Antes llevaba una canción. |
| N3 | Narrador | Aquí afinaba su nota. Aquí se torció. |
| K3 | Karonte | Si despiertas al valle, despiertas lo que callé. |
| N4 | Narrador | El valle cae. Su voz permanece. |
| N5 | Narrador | Lo que cae también puede levantarse. |
| K4 | Karonte | Rompiste el silencio. Ahora escúchalo entero. |
| N6 | Narrador | Aquí nada suena. Todavía. |
| N7 | Narrador | Todavía hay luz. |
| N8 | Narrador | Que responda el cielo. |
| K5 | Karonte | Aquí no hay nadie que escuche. |
| N9 | Narrador | No estás solo. |
| N10 | Narrador | Cuando las hojas chocan, suenan. |
| K6 | Karonte | Esa nota… era la mía. |
| N11 | Narrador | Hazlo sonar. |
| N12 | Narrador | Karonte baja las hojas. Recuerda la nota. |
| F1 | Tarjeta | No hay nada mejor que aprender juntos, |
| F2 | Tarjeta | pues el silencio se convierte en realidad, |
| F3 | Tarjeta | y entender la realidad restaura el bienestar. |

Objetivos (una línea fija en pantalla, bajo la cuenta de cuerdas):

| Clave | Texto | Apunta a |
|---|---|---|
| O1 | Rompe a las Sordinas que guardan la Piedra del Origen y tócala | Piedra del Origen |
| O2 | Recupera las cuerdas de Clave: faltan {k} | la piedra sin recuperar más cercana |
| O3 | Corre: el valle se rompe ({s} s) | — |
| O4 | Sube al Mirador: la Gran Sordina espera | Piedra del Mirador |
| O5 | Vuelve al Mirador | Piedra del Mirador |
| O6 | El valle canta. Explora a tu aire | — |
| O7 | Parte las galaxias con Clave | — |
| O8 | Choca tu hoja con las de Karonte: cada choque es una nota ({k} de 7) | — |
| O9 | Resonancia completa: toca el Acorde final (R) · en táctil: «…toca el botón Acorde» | — |
| L1 | Afina la laguna: recupera las cuerdas ({k} de 7) | la piedra sin recuperar más cercana |

Avisos breves (`ctx.avisar('', texto, segundos)`): A1 «Mapa: tecla M» (en táctil, «Mapa: botón Mapa»).

Los siete versos de las piedras están en `VERSOS`, en `combate.js`, y ya cuentan esta historia.

Pantalla de cierre: título «El valle vuelve a cantar», las tres frases F1–F3 juntas, y debajo «Cuerdas 7 de 7 ·
Ámbar {a}». Botones «Seguir explorando» e «Ir a la Laguna de Colores».

## 6. El clímax

Ocurre en el Mirador y en el vacío. Mientras dura: `modo.sinEmboscadas = true` y `modo.reaparecer` devuelve
`{ x, z, conservar: true }` en el mismo lugar, para que una caída repita la fase en curso con la vida completa
en vez de sacar al jugador del vacío. Las fases, en orden (`rival.fase`):

1. **`llegada`.** Dos segundos después de `jefe-vencido`. Las Sordinas que queden despiertas a menos de 60 m
   se retiran. Karonte aparece a 8 m, de frente. K4. Destello, `ctx.vacio(true)`. Narrador N6.
2. **`galaxias`.** Tres oleadas de 4, 5 y 6 (`galaxias.lanzar(n)`); la siguiente sale cuando no queda
   ninguna. Entre oleadas se recuperan 20 de vida. Objetivo O7. Narrador N7 tras la primera y N8 tras la
   última.
3. **`duelo`.** Karonte aparece y entra en duelo (`karonte.duelo(true)`). K5, y poco después N9 y N10. Barra
   «Karonte» abajo, como la de la Gran Sordina, y siete marcas del «acorde a dos voces». Objetivo O8.
   - Cada choque de hojas (el tajo de Clave coincide con el de Karonte) suma una nota y 15 de resonancia.
   - Dos maneras de ganar el duelo: **siete notas**, o **dejar sin vida a Karonte dos veces**. La primera vez
     que se queda sin vida se repliega, forja cuatro golems y vuelve con la vida completa y más rápido.
   - Karonte nunca se rompe ni desaparece vencido: al perder el duelo clava una rodilla (o baja la guardia),
     deja de atacar y no recibe más golpes. K6.
4. **`acorde`.** Resonancia a 100. Objetivo O9 y narrador N11. `modo.acorde` devuelve `true` y lanza la
   secuencia final cuando el jugador pulsa el Acorde: cuerdas de luz ámbar de Clave a Karonte, el aura oscura
   se deshace hacia arriba, sus hojas pasan de violeta a ámbar, quien lleva a Clave canta
   (`combate.C.gestoFacial = 'canto'`, `sonido.cantar`, `sonido.final`). Unos 7 s, con cámara propia
   (`ctx.dirigir`). Narrador N12. Si pasan 20 s sin que el jugador lo pulse, se recuerda O9; nunca se lanza
   solo.
5. **`epilogo`.** Fundido a blanco, `ctx.vacio(false)`, los dos junto a la Piedra del Mirador, Karonte sin
   aura y con las hojas bajas. `combate.iniciarCine('cancion')`. Al terminar: F1, F2 y F3, bandera `climax`,
   `historia.final()`. En el juego libre Karonte se queda en el Mirador, quieto y sin atacar.

Números de partida; se pueden afinar probando: vida de Karonte 60 por ronda; un tajo quita 6 y el tercero
12; en la segunda ronda sus esperas se acortan un 30 %.

## 7. Lo que se ve

- **Subtítulos.** Abajo, centrados, sobre una banda oscura translúcida. El narrador en cursiva con serifa;
  Karonte con su nombre delante en violeta claro (`#c9a8ff`). Un texto a la vez; los demás esperan en cola.
  Duración por defecto: 1,6 s más 0,055 s por carácter.
- **Tarjetas de acto.** Centradas, serifa grande, con una línea fina debajo; entran y salen con fundido. Las
  tres tarjetas finales van solas en pantalla, una tras otra, sobre el juego oscurecido.
- **Objetivo.** Una línea pequeña bajo «Cuerdas N de 7», arriba a la izquierda. La brújula ya dibuja un punto
  ámbar hacia donde apunte `historia.objetivo()`.
- **Mapa.** Pantalla completa, norte arriba, con relieve, lago, senderos, las siete piedras con su nombre y su
  estado (guardada, libre, recuperada), el jugador con su rumbo, el objetivo y los lugares marcados. Tecla `M`;
  en táctil, un botón «Mapa». Abierto, el juego queda en pausa (`modo.pausa`).
- Misma familia visual que el resto: fondo `rgba(20,14,10,.6)`, texto `#f1ece4`, ámbar `#ffb54d`, serifa para
  lo narrado. Sin diálogos del navegador (`alert`, `confirm`, `prompt`). Todo debe leerse en un celular de
  390 px de ancho y respetar `prefers-reduced-motion`.

## 8. Contrato técnico

Tres módulos nuevos. Cada uno crea su propio HTML y su propio `<style>` desde JavaScript y **solo toca sus
archivos**:

| Módulo | Archivos propios | Qué hace |
|---|---|---|
| `historia.js` | `historia.js` | Estado de la historia, prólogo, objetivos, subtítulos, tarjetas, La Forja como lugar, pantalla de cierre |
| `mapa.js` | `mapa.js` | El mapa y sus marcas |
| `rival.js` | `rival.js`, `karonte.js`, `galaxias.js` | La forja, la caída y el clímax |

`mundo.js`, `combate.js`, `terreno.js`, `index.html` y los demás **no se editan**: ya tienen los enganches. Si
falta uno, se pide; no se añade por cuenta propia.

### Lo que reciben: `ctx`

`crearHistoria(ctx)`, `crearMapa(ctx)` y `crearRival(ctx)` reciben el mismo objeto:

- Escena y personaje: `THREE`, `escena`, `camara`, `cam` (cámara del juego: `yaw`, `pitch`, `dist`, `pivote`),
  `J` (posición `x, y, z`, `rumbo`, `velocidad`, `vx`, `vz`, `enSuelo`), `H` (huesos), `heroe`.
- Mundo: `mundo` (`altura(x, z)`, `aSendero(x, z)` en metros hasta el sendero más cercano, `objetos`, `hitos`,
  `lugar`), `hitos` (cada uno `{ id, nombre, x, y, z }`), `halladas` (un `Set` de `id`), `lugar`
  (`'valle'` o `'laguna'`), `q` (los parámetros de la dirección).
- Juego: `combate` (ver abajo), `sonido`, `chispas`, `polvo`, `comun` (`comun.uTiempo.value` es el reloj del
  juego), `galaxias`, `mandos`, `tactil`, `partida` (lo guardado al cargar), y los captadores `fisica`,
  `karonte`, `jugando` y `t`.
- Funciones: `cargarKaronte()` (promesa con el Karonte de `karonte.js`), `vacio(si)`, `avisar(titulo, texto,
  segundos)`, `guardar()`, `ir(x, z, rumbo)`, `dirigir(fn)` (mientras haya `fn(camara, dt, t)`, lleva la cámara;
  `dirigir(null)` la devuelve; puede cambiar `camara.fov`, el juego lo restaura), `acotar`, `envolver`,
  `suavizar`.
- `eventos.en(nombre, fn)` y `eventos.emitir(nombre, datos)`. Los que ya salen del juego:
  `entrar { nueva }`, `piedra { hito, cuantas }`, `roto { e }`, `caida {}`, `levantarse { donde }`,
  `jefe-llamado { jefe }`, `jefe-vencido { e }`. Tras `jefe-vencido` el juego ya **no** lanza la canción: lo
  hace `rival.js` en el epílogo.
- `modo`: `sinMandos`, `intocable`, `sinEmboscadas`, `pausa` (booleanos) y `reaparecer`, `acorde`, `blanco`
  (funciones o `null`). **Quien enciende un modo lo apaga.**
  - Con `sinMandos` encendido ninguna Sordina dormida despierta: las escenas no se llenan de enemigos.
  - `blanco()` devuelve `{ x, z }` de un rival que no está entre las Sordinas (Karonte en el duelo). Al empezar
    un tajo sin blanco propio, el héroe se encara a ese punto si está a menos de 6 m.
- `ctx.historia`, `ctx.mapa` y `ctx.rival` existen después de crear los tres: se usan dentro de funciones,
  nunca durante la creación.

De `combate` sirven: `C` (estado: `vida`, `reso`, `ambar`, `bayas`, `cine`, `caido`, `venci`, `intocable`,
`sacude`, `gestoFacial` con `'sereno' | 'golpe' | 'esfuerzo' | 'grito' | 'canto' | null`), `enemigos` (cada
uno con `x, y, z, tipo, grupo, estado, vida, brota`), `quedan(idDePiedra)`, `herir(e, dano)`, `nueva(tipo, x,
z, grupo)`, `explotar(x, y, z, opciones)`, `onda(x, z, tope, v, opciones)`, `lanzarLazo`, `iniciarCine(tipo)`,
`jefe` y `venci`.

### Lo que entregan

```js
// historia.js
crearHistoria(ctx) -> {
  avanzar(dt, real),                 // cada cuadro; dt es el tiempo del juego y real el de pared
  datos(),                           // -> { historia: { hechos: [...] , ... } }; se mezcla en la partida guardada
  objetivo(),                        // -> { texto, x?, z? } | null
  ponerObjetivo(o),                  // lo fija otro módulo; null devuelve el objetivo automático
  decir(quien, texto, segundos),     // quien: 'narrador' | 'karonte'; promesa que se cumple al terminar
  callar(),                          // corta el subtítulo y vacía la cola
  tarjeta(titulo, bajada, segundos), // tarjeta de acto; promesa
  hecho(nombre), marcar(nombre),     // banderas guardadas
  final(),                           // pantalla de cierre
  enCine,                            // captador: hay una secuencia de historia en curso
}
// mapa.js
crearMapa(ctx) -> { avanzar(real), alternar(), abrir(), cerrar(), abierto, marcar(id, { x, z, nombre, tipo }), desmarcar(id) }
// rival.js
crearRival(ctx) -> { avanzar(dt, real), fase, activo, probar(nombre), estado() }
```

Los tres traen además `probar(...)` y `estado()` para la consola (ver «Cómo probarlo»).

`rival.fase` vale `null`, `'forja'`, `'caida'`, `'llegada'`, `'galaxias'`, `'duelo'`, `'acorde'` o
`'epilogo'`. `rival.probar(nombre)` salta directo a esa secuencia para las pruebas, sin exigir banderas ni
cuerdas. `historia.js` y `mapa.js` consultan `ctx.rival.fase`; `rival.js` usa `ctx.historia.decir`, `tarjeta`,
`ponerObjetivo`, `hecho`, `marcar` y `final`, y `ctx.mapa.marcar`.

### Reglas para escribirlos

- Todo se guarda con `ctx.guardar()`; las banderas viajan en `historia.datos()`. Con `?noguardar` no se
  escribe nada: no leer ni escribir `localStorage` directamente.
- **Pruebas y grabaciones.** `?entrar=1` es el modo de pruebas y de grabación de vídeo: con él no corre nada
  automático (ni prólogo, ni la forja, ni la caída, ni la tarjeta de acto), salvo que además venga
  `?historia=1`. `?historia=0` apaga lo automático siempre. Los objetivos, el mapa, los subtítulos pedidos a
  mano y `probar()` funcionan en cualquier caso. El clímax tras vencer a la Gran Sordina corre siempre.
- Nada debe romperse si Karonte o la física todavía no cargaron, ni en `?mundo=laguna`.
- Sin dependencias nuevas ni archivos de audio o imagen. Sonido solo con `ctx.sonido`.
- El juego corre a 60 cuadros por segundo en equipos modestos: nada de crear objetos por cuadro ni de
  redibujar el mapa entero si está cerrado.
- Teclado, ratón, pantalla táctil y control de consola: lo que se pueda saltar o cerrar, que se pueda con los
  tres.
- Comentarios en español, con el estilo del resto del código: explican el porqué.

### Cómo probarlo

Con el juego abierto en `?entrar=1&noguardar=1` (nada automático, nada guardado), desde la consola:

| Expresión | Qué muestra |
|---|---|
| `__valle.historia.probar('prologo')` | El prólogo completo y la tarjeta del Acto I |
| `__valle.historia.probar('subtitulos')` | Narrador y Karonte, uno tras otro |
| `__valle.historia.probar('actos')` · `('tarjetas')` | Las tres tarjetas de acto · las tres frases finales |
| `__valle.historia.probar('final')` | La pantalla de cierre |
| `__valle.rival.probar('forja')` · `('caida')` | Las dos escenas de Karonte en el valle |
| `__valle.rival.probar('climax')` | El clímax entero desde la llegada |
| `__valle.rival.probar('galaxias')` · `('duelo')` · `('acorde')` · `('epilogo')` | Cada fase suelta |
| `__valle.rival.estado()` · `__valle.historia.estado()` | Fase, oleada, notas, ronda · banderas, objetivo, colas |
| `__valle.mapa.abrir()` · `__valle.mapa.probar()` | El mapa · piedras, marcas y posición del jugador |

Para jugar la historia de verdad sin pasar por la portada: `?entrar=1&historia=1&noguardar=1`.

## 9. Reglas de contenido

Juego para niños. Sin muerte, sangre ni miedo. Personajes con ropa completa y sin aretes. Nombres, textos y
arte propios: nada tomado de otros juegos. El texto en pantalla va en español neutro, sin jerga.
