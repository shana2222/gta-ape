# Prueba APE · Diciembre (9no · Ciencias de la Computación)

Página aparte del juego (no lo modifica). Enlace para estudiantes, una vez publicado con GitHub Pages:

`https://shana2222.github.io/gta-ape/prueba-diciembre/`

## Qué evalúa: 5 ejercicios × 2 puntos = 10

Cada ejercicio tiene **4 criterios de 0,5** que se corrigen por separado (un error no tumba los demás). Hay **3 verificaciones** por ejercicio y vale la **mejor**. Probar y ejecutar no gasta verificaciones.

| # | Ejercicio (simulador) | Criterios |
|---|---|---|
| 1 | 🔌 Conectar un puesto de trabajo — proceso computacional y periféricos | USB · HDMI · Bluetooth · pin de la placa |
| 2 | 🟩 Dado con bloques de MakeCode — micro:bit | evento del botón · muestra un número · rango 1 a N · al azar |
| 3 | 🚦 Semáforo con 2 LED — corriente, LED y pines | resistencias · patas largas en P0/P1 · patas cortas en GND · funciona con energía |
| 4 | 🤖 Corregir el sesgo de una IA | pide imágenes de la clase que falta · datos balanceados · bien etiquetados · reconoce con 75 % o más |
| 5 | ♻️ **Integrador**: cinta de reciclaje inteligente (Python + IA + entrada/proceso/salida) | input e int() · umbral en el límite · cada clase a su contenedor · funciona con MAYÚSCULAS (.lower()) |

## Datos por estudiante

Los dispositivos del ejercicio 1, el botón y el rango del dado y el umbral del robot salen del **nombre y apellido**. Para ver la prueba de un estudiante, abre el enlace en una ventana privada y escribe su nombre.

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

Nota, criterios logrados por ejercicio, verificaciones (por ejemplo `2/4, 4/4`), ruta, tiempo, apoyos abiertos, explicaciones, código del integrador, cambios de ruta, salidas de la pestaña e intentos de pegar (en el editor no se puede pegar).

**Código de control:** el último dígito es 1 si en el integrador aparece una variable que solo lee un asistente de IA (hay una frase invisible en la consigna). Es un indicio para conversar, no una prueba, y no resta puntos. Ninguna página impide capturas o fotos.

## Técnica

Todo corre en el navegador y se guarda en `localStorage` (`gtaape.prueba-dic.v1`). Los simuladores son **copias** de los del juego en `js/` (con el modo de corrección por criterios); Blockly se toma de `../vendor/blockly`. Pruebas: `node --test prueba-diciembre/tests/prueba.test.js`.
