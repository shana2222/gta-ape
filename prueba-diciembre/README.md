# Prueba APE · Diciembre (9no · Ciencias de la Computación)

Página aparte del juego (no lo modifica). Enlace para estudiantes, una vez publicado con GitHub Pages:

`https://shana2222.github.io/gta-ape/prueba-diciembre/`

## Qué evalúa: 6 ejercicios, 10 puntos

| # | Ejercicio | Puntos | Criterios (4 por ejercicio) |
|---|---|---|---|
| 1 | 🔌 Periféricos: conectar un puesto de trabajo | 1 (0,25 c/u) | conexiones por cable (USB y HDMI) · sin cable y al pin (Bluetooth y pin) · **entrada o salida**: acierta 3 de 4 · acierta los 4 |
| 2 | 🟩 Dado con bloques de MakeCode | 1 (0,25 c/u) | evento del botón · muestra un número · rango 1 a N · al azar |
| 3 | 🚦 Semáforo con 2 LED: **circuito y programa en bloques** | 1 (0,25 c/u) | resistencias y patas cortas en GND · patas largas en sus pines, con energía · **programa**: se turnan sin parar y nunca los dos prendidos · **programa**: los tiempos pedidos, sin apagones |
| 4 | 🤖 Corregir el sesgo de una IA + **alarma en Python** | 1 (0,25 c/u) | pide fotos de la clase que falta y etiqueta bien · balanceado y reconoce con 75 % o más · **programa**: detecta de qué clase faltan fotos · **programa**: decide bien en el límite (el doble) y cuando está balanceado |
| 5 | 💰 Ahorro para el viaje (Python intermedio) | 3 (0,75 c/u) | input() e int() · muestra lo recaudado · **modifica** la variable `ahorro` y la muestra · muestra cuánto falta para la meta |
| 6 | ♻️ **Integrador**: cinta de reciclaje inteligente | 3 (0,75 c/u) | input e int() · umbral en el límite · cada clase a su contenedor · funciona con MAYÚSCULAS (.lower()) |

Los criterios se corrigen por separado: un error no tumba los demás. Hay **3 verificaciones** por ejercicio y vale la **mejor**. Probar y ejecutar no gasta verificaciones.

Detalles de corrección:

- **Ej. 1:** siempre hay 2 dispositivos de entrada y 2 de salida (la micro:bit por cable no se clasifica). Marcar todo igual da 0 en los dos criterios de clasificación.
- **Ej. 3:** el programa se corre en una placa simulada durante 14 segundos y se mira cuándo se prende cada pin. Los LED de la pantalla se prenden según el circuito **y** el programa del estudiante.
- **Ej. 4:** la alarma se prueba con muchas cantidades de fotos (por ejemplo 7 y 1, 6 y 3, 5 y 3, 4 y 4). Hay sesgo cuando una clase tiene el doble o más que la otra, la misma regla que muestra la barra de balance.
- **Ej. 5:** el programa se prueba con otras cuotas y cantidades, así que escribir los números a mano no suma. El criterio «modifica» pide actualizar la misma variable (`ahorro = ahorro + ...` o `ahorro += ...`).

## Datos por estudiante

Salen del **nombre y apellido**: los dispositivos del ejercicio 1 (cuáles son de entrada y cuáles de salida), el botón y el rango del dado, los pines y los segundos del semáforo, el ahorro y la meta del viaje, y el umbral del robot. Para ver la prueba de un estudiante, abre el enlace en una ventana privada y escribe su nombre.

## Adaptativa

- **Diagnóstico inicial** de 10 preguntas (sin nota), 2 por tema: placas y periféricos, bloques, circuitos y LED, IA y Python. **La ruta sale del diagnóstico; el estudiante no la elige.**
  - 0 a 4 aciertos → **Con guía** (pasos y ejemplo parecido de otro tema).
  - 5 a 7 → **Directo** (consigna y pista opcional).
  - 8 a 10, con al menos un acierto en cada tema → **Desafío** (caso real y pregunta extra sin nota). Si tiene 8 o más pero 0 en algún tema, va a Directo.
- Mismos ejercicios, criterios y nota en las tres rutas.
- **Ajuste automático:** si cierra 2 ejercicios seguidos con 4/4 al primer intento y sin ayudas, sube de ruta; si 2 seguidos le cuestan (2/4 o menos) o usa ayudas, pasa a una ruta con más guía. La app le avisa; no lo decide el estudiante.
- El PDF muestra el diagnóstico total y por tema, la ruta asignada y los ajustes.
- En cada ejercicio puede **explicar su solución por escrito** o marcar «lo explico oralmente». No suma ni resta.

## El PDF para CREA

Nota, criterios logrados por ejercicio, verificaciones (por ejemplo `2/4, 4/4`), ruta, tiempo, apoyos abiertos, explicaciones, código de los ejercicios de Python, cambios de ruta, salidas de la pestaña e intentos de pegar (en el editor no se puede pegar).

**Código de control:** el último dígito es 1 si en el integrador aparece una variable que solo lee un asistente de IA (hay una frase invisible en la consigna). Es un indicio para conversar, no una prueba, y no resta puntos. Ninguna página impide capturas o fotos.

## Técnica

Todo corre en el navegador y se guarda en `localStorage` (`gtaape.prueba-dic.v2`). Los simuladores son **copias** de los del juego en `js/` (con el modo de corrección por criterios); Blockly se toma de `../vendor/blockly`. Pruebas: `node --test prueba-diciembre/tests/prueba.test.js`.
