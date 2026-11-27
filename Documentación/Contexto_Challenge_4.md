# Challenge 4 · Transporte de componentes espaciales

## Encargo para la IA que continuará el proyecto

Ayudame a diseñar, construir, probar y preparar para entrega un simulador personal de robótica. El docente aclaró que **la aplicación debe estar hecha en HTML, JavaScript y CSS y debe permitir escribir código Python de varias líneas y ejecutarlo para controlar al robot**. Quiero una interfaz en español, bonita, interactiva y dinámica, con una identidad visual propia. La guía original es el archivo `Challenge #4 _ Transporte de componentes espaciales.html`. Si está disponible, leelo completo, incluidos los seis ejemplos definidos en su JavaScript.

**Trabajá siempre en consulta conmigo.** En tu primera respuesta, resumí cómo entendiste la misión y haceme dos o tres preguntas concretas antes de programar. Preguntame cómo abrirá la aplicación el docente, si habrá internet durante la presentación y qué dirección visual prefiero. En cada etapa, presentame algo que pueda evaluar: primero un boceto de la pantalla, después una misión ejecutable y finalmente los resultados de las pruebas. Esperá mi respuesta antes de cerrar decisiones de arquitectura, diseño o entrega. Agrupá las dudas relacionadas y explicame qué cambia según mi elección. Podés resolver los detalles rutinarios dentro de lo acordado.

## Qué viene de la conversación

- En el reto anterior trabajamos en Open Roberta Lab con el perfil RCJbasis. El robot recorría una pista desde B, recogía una pieza en P y la soltaba en M. Ese ejercicio explica el interés por ver la recogida y la entrega en pantalla. El Challenge 4 tiene su propio mapa, coordenadas, energía y lenguaje de instrucciones.
- El HTML del Challenge 4 es una guía interactiva. Al elegir una prueba, muestra código y un resultado esperado ya escrito. El producto que entregaremos deberá calcular el resultado de cualquier misión válida que se escriba en el editor.
- Antes del aviso del docente se consideró una aplicación de escritorio en Python con Tkinter. El aviso posterior establece la entrega web. Se evaluó usar Claude Code para trabajar en la carpeta del proyecto, ejecutar pruebas y documentar resultados. Este archivo sirve para continuar allí o en otro asistente de programación.
- Hasta este punto se analizó el encargo. El diseño, la arquitectura definitiva, la implementación y los resultados observados del Challenge 4 siguen pendientes.

## La misión

Un robot transporta un módulo de comunicaciones hasta la zona de ensamblaje de una estación espacial. Las coordenadas se leen como **(fila, columna)**, empezando en 1 desde la esquina superior izquierda.

| Fila / columna | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| 1 | Robot | · | Módulo | · | · |
| 2 | · | · | Obstáculo | · | · |
| 3 | · | · | · | Entrega | · |
| 4 | · | Obstáculo | · | · | · |
| 5 | · | · | · | · | · |

Cada ejecución empieza en (1, 1), con 8 unidades de energía y el módulo disponible en (1, 3). Hay que conservar la posición, energía, estado del módulo y registro de acciones. El módulo pasa por tres estados: disponible, a bordo y entregado.

| Llamada permitida | Efecto y condiciones |
|---|---|
| `mover("norte")` / `mover("sur")` | Resta o suma una fila. |
| `mover("oeste")` / `mover("este")` | Resta o suma una columna. |
| `recoger()` | En (1, 3), recoge el módulo disponible. Cuesta 0 de energía. |
| `entregar()` | En (3, 4), entrega el módulo que lleva a bordo. Cuesta 0 de energía y termina la misión inmediatamente. |

Cada movimiento válido cuesta 1 unidad. Antes de mover, comprobar energía, límites y obstáculos. Una acción rechazada detiene el recorrido y conserva el estado alcanzado antes de esa acción. Llegar a cero de energía impide el siguiente movimiento. Recoger y entregar mantienen su costo de cero.

## Cómo conciliar la entrega web con el código Python

La guía pide usar `ast.parse(codigo)`. Como primera propuesta técnica, evaluá **Pyodide** para usar Python en el navegador, con HTML para la estructura, CSS para la presentación y JavaScript para coordinar el editor, la simulación y las animaciones. La posibilidad de usar dependencias externas, empaquetarlas para uso sin internet o iniciar un servidor local se debe consultar conmigo. Si estas condiciones impiden usar la propuesta, explicá las alternativas y confirmemos cuál acepta el docente antes de sustituir el requisito del AST.

El comportamiento que se debe poder explicar en clase tiene dos fases:

1. **Validar el programa completo.** Analizar el texto como Python. Aceptar únicamente sentencias de expresión con una llamada directa por nombre a las tres funciones permitidas. Para mover, exigir un argumento posicional de texto literal y una dirección válida. Recoger y entregar admiten cero argumentos. Rechazar llamadas desconocidas, argumentos con nombre, expresiones anidadas y otras sentencias. Informar la línea original y el motivo. Ante un error en esta fase, se conserva el estado inicial, incluso si la primera línea era válida.
2. **Ejecutar las acciones validadas.** Despachar cada llamada a la lógica del simulador, comprobar sus condiciones en el mapa y registrar la línea, acción y resultado. Evitar ejecutar el texto del estudiante con `exec` o `eval`. Si el programa termina antes de entregar, mostrar **«Misión incompleta»**. Si entrega, mostrar **«Misión completada»**. Ante un error, mostrar **«Misión detenida por error»** con el detalle que permita distinguir código rechazado de fallo durante el recorrido.

El editor debe permitir escribir y modificar una misión, ejecutarla y repetir la prueba desde el estado inicial. Mostrar mapa final, posición, energía restante, estado del módulo y registro. Si se incorporan botones para cargar ejemplos, cada ejemplo debe pasar por el mismo validador y motor que el código escrito a mano.

## Dirección visual para discutir conmigo

Busco un diseño **anti AI slop**: que parezca hecho específicamente para operar este robot. Quiero reconocer en unos segundos dónde escribir, dónde está el módulo y qué ocurrió cuando le di a Ejecutar. Estas son propuestas para revisar en el boceto:

- **Una pantalla de operación.** Dar protagonismo al tablero y dejar el editor a su lado, con números de línea. Mostrar las coordenadas en los bordes del mapa y mantener visibles la energía y la carga. El registro puede ir debajo. En una pantalla estrecha, ordenar las áreas para que sigan siendo legibles.
- **Identidad espacial con una función.** Probar una estética de plano técnico de estación orbital: superficies grafito, líneas finas, números de coordenadas legibles y un color reservado al módulo. Dibujar el robot, los obstáculos y la plataforma de ensamblaje con formas distinguibles incluso sin color. Evitar el patrón de tarjetas repetidas, degradados morados, insignias decorativas y textos de relleno.
- **Una interacción memorable.** Al ejecutar una línea, resaltarla en el editor mientras el robot avanza una celda. Al recoger, hacer que el módulo pase del tablero al vehículo. Al entregar, mostrarlo encajando en la plataforma. Ante un choque, señalar la celda bloqueada y mantener al robot en la última posición válida. La animación debe representar el estado que calcula el motor. Considerar movimiento reducido y controles accesibles con teclado.
- **Una captura que explique una prueba.** En el caso del obstáculo debería poder verse a la vez la línea 4 señalada, el robot en (1, 3), el módulo a bordo y las 6 unidades restantes. Esta escena sirve para juzgar el diseño antes de invertir tiempo en efectos adicionales.

## Seis pruebas oficiales

Cada bloque se introduce en una ejecución nueva. Los resultados de esta sección son **esperados según la guía**. Para la entrega habrá que obtener y registrar el resultado observado ejecutando la aplicación final.

### 1. Entrega exitosa

```python
mover("este")
mover("este")
recoger()
mover("este")
mover("sur")
mover("sur")
entregar()
```

**Resultado esperado.** Misión completada en (3, 4), con 3 unidades de energía y el módulo entregado.

### 2. Choque con obstáculo

```python
mover("este")
mover("este")
recoger()
mover("sur")
```

**Resultado esperado.** Misión detenida en la línea 4. Hay un obstáculo en (2, 3). El robot permanece en (1, 3) con 6 unidades de energía y el módulo a bordo.

### 3. Salida del mapa

```python
mover("norte")
```

**Resultado esperado.** Misión detenida en la línea 1 por salida del mapa. El robot permanece en (1, 1) con 8 unidades de energía y el módulo sigue disponible.

### 4. Entrega sin carga

```python
mover("este")
mover("este")
mover("este")
mover("sur")
mover("sur")
entregar()
```

**Resultado esperado.** Misión detenida en la línea 6. El robot está en (3, 4), con 3 unidades de energía y sin el módulo a bordo.

### 5. Energía agotada

```python
mover("este")
mover("oeste")
mover("este")
mover("oeste")
mover("este")
mover("oeste")
mover("este")
mover("oeste")
mover("este")
```

**Resultado esperado.** Misión detenida en la línea 9 por falta de energía. El robot permanece en (1, 1), con 0 unidades de energía y el módulo disponible.

### 6. Instrucción desconocida

```python
mover("este")
volar()
```

**Resultado esperado.** Código rechazado en la línea 2 por una instrucción desconocida. No se ejecuta ninguna acción. El robot conserva el estado inicial.

Como comprobación adicional, ejecutar únicamente `mover("este")`. Debe terminar con **«Misión incompleta»**, el robot en (1, 2), 7 unidades y el módulo disponible. Esta prueba cubre el tercer resultado y complementa los seis casos evaluados.

## Qué preparar para la entrega

| Criterio de la rúbrica | Puntos | Evidencia que debe quedar |
|---|---:|---|
| Modelo del robot y del entorno | 6 | Mapa correcto, estado inicial, mapa final y registro de acciones. |
| Entrada e interpretación de Python | 6 | Entrada multilínea, despacho de las tres funciones y validación completa con número de línea. |
| Control del robot y cumplimiento de la misión | 10 | Cuatro direcciones, límites, obstáculos, energía, recogida, entrega y detención correcta. |
| Pruebas, documentación y uso de IA | 8 | Instrucciones de uso, herramienta y prompt utilizados, una decisión explicada y evidencia de los seis casos. |
| **Total** | **30** | Cada logro demostrado vale 2 puntos. |

Entregar el código fuente web e identificar el punto de entrada, por ejemplo `index.html`, junto con los archivos JS, CSS y las dependencias que efectivamente requiera. Escribir instrucciones reproducibles para abrir la aplicación, ingresar código y repetir una prueba. Para cada caso oficial guardar el código ingresado, el resultado esperado, el observado y una captura o salida de consola real. Registrar la herramienta de IA que se usó, el **prompt inicial efectivamente enviado** y una decisión o cambio que el estudiante pueda explicar con sus propias palabras.

**Primera consulta que espero de la IA:** «Antes de construirlo, ¿cómo lo abrirá tu docente y tendrá internet durante la evaluación? Para el diseño, ¿preferís una consola orbital oscura o un plano técnico claro?». Con mis respuestas, proponé el boceto y la forma de ejecutar Python para que podamos validarlos juntos.
