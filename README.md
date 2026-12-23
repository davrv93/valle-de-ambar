# Valle de Ámbar

Juego 3D de espada y arpa que corre en el navegador, hecho con [three.js](https://threejs.org) y un personaje generado con IA. Sin instalación ni compilación: HTML y JavaScript.

**Jugar:** https://jmd-learn.online/heroe-3d/

![Pelea contra las Sordinas](capturas/pelea.jpg)

Clave fue un arpa antes de ser espada. Las Sordinas, seres de piedra que apagan la música, le quitaron sus siete cuerdas y las encerraron en siete piedras del valle. Rompe a las que las guardan, recupera las cuerdas y enfrenta a la Gran Sordina en el Mirador.

| Golpe en el aire | Acorde final |
|---|---|
| ![Golpe en el aire](capturas/golpe-aereo.jpg) | ![El héroe canta en la cinemática](capturas/acorde-final.jpg) |

## La laguna

Además del valle hay un segundo lugar: una laguna de colores con villanos hechos de música (Corcheas, Metrónomos y Constelaciones), peces y agua honda para nadar. Se entra agregando `?mundo=laguna` a la dirección, por ejemplo http://localhost:8000/?mundo=laguna. Su avance se guarda aparte.

![La laguna y los villanos de música](capturas/laguna.jpg)

## Correrlo en tu computadora

Funciona en Windows, Mac y Linux. Hace falta un servidor web local, porque el navegador no carga módulos abriendo el archivo con doble clic. Con Python instalado:

```bash
git clone https://github.com/davrv93/valle-de-ambar.git
cd valle-de-ambar
python3 -m http.server 8000     # en Windows: py -m http.server 8000
```

Luego abre http://localhost:8000 en el navegador.

## Controles

| Acción | Teclado y ratón | Control de consola |
|---|---|---|
| Moverse | `W A S D` | palanca izquierda |
| Cámara | ratón (`Esc` suelta el cursor) | palanca derecha |
| Espada | clic o `J` | X |
| Arpa: ata con cuerdas de luz | clic derecho o `E` | Y |
| Acorde final, con la resonancia llena | `R` | LB |
| Esquivar | `Q` | B |
| Saltar | `Espacio` | A |
| Correr | `Mayús` | RB |
| Fijar un enemigo | `T` o clic de rueda | presionar palanca derecha |
| Comer una baya | `F` | cruceta arriba |

En el aire, tres golpes seguidos hacen tajo, giro y picado. En pantallas táctiles aparecen botones para cada acción, menos para fijar enemigos.

## Cómo está hecho

| Archivo | Qué hace |
|---|---|
| `index.html` | portada, barras de vida y resonancia, botones táctiles |
| `mundo.js` | escena, pasto, lago, personaje, movimiento, cámara, posproceso y niveles de calidad |
| `terreno.js` | forma del valle, senderos, lugares y choques |
| `combate.js` | espada, arpa, enemigos, objetos y cinemáticas |
| `fisica.js` | choques con [Rapier](https://rapier.rs): el héroe no atraviesa a las Sordinas y, al romperse, sus piedras caen, ruedan y se apilan |
| `musicos.js` | villanos de música de la laguna: Corcheas, Metrónomos y Constelaciones |
| `peces.js` | cardúmenes de peces de colores |
| `gestos.js` | cambios de expresión de la cara, graduales |
| `dqs.js` | hombros y codos que no se aplastan al girar (skinning de cuaternión dual) |
| `mandos.js` | teclado, ratón, pantalla táctil y control de consola |
| `sonido.js` | música, voz y efectos, creados en el navegador sin archivos de audio |
| `cine.html`, `escena.js` | escena de cine con el mismo personaje |
| `datos/` | mallas y texturas |
| `karonte.js`, `galaxias.js` | Karonte, el rival de las dos espadas, y las galaxias que atacan en el vacío. Todavía no entran en la partida: son piezas para armar tus propias escenas desde la consola del navegador (`__valle.cargarKaronte()`, `__valle.galaxias`) |
| `mechones.js`, `brazos.js` | experimentos: pelo con física (`?mechones=1`) y brazos articulados (`?brazos=1`) |

Para empezar a cambiar cosas, mira el inicio de `combate.js`: `TIPOS` define vida, daño y velocidad de cada enemigo; `GRUPOS` y `SUELTOS`, cuántos hay y dónde; `GOLPES`, los movimientos de la espada.

Al cargar, el juego mide el equipo y elige entre cuatro niveles de calidad. Para forzar uno, agrega a la dirección `?calidad=alta`, `media`, `baja` o `minima`. El avance se guarda en el navegador.

## Licencia

[MIT](LICENSE): puedes usar, modificar y publicar este juego, también con fines comerciales, si conservas el aviso de licencia. Lo de terceros mantiene la suya, indicada en los créditos.

## Créditos

- Motor: three.js r169, licencia MIT (`vendor/LICENSE-three.txt`).
- Física: Rapier, licencia Apache-2.0 (`vendor/rapier/LICENSE`).
- Héroe: imágenes con FLUX.2 klein 4B y mallas con TRELLIS.2.
- Karonte: imágenes con FLUX.2 klein 4B y mallas con TripoSR.
- Cielo, suelos, rocas, arbustos y árboles: [Poly Haven](https://polyhaven.com), CC0.

Hecho en [JMD Learning](https://jmd-learn.online).
