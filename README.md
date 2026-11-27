# Challenge #4 · Simulador Orbital de Transporte de Componentes Espaciales

Simulador web interactivo en **HTML, CSS y JavaScript** con ejecución real de **Python 3 en el navegador (Pyodide)**, motor de **físicas 2D**, **garra mecánica articulada**, múltiples **escenarios con obstáculos** y soporte para los dos modos de trabajo:

1. **Python 3 Real (`spike_orbital`)**: Modo principal por defecto que ejecuta Python 3 nativo en el navegador mediante **Pyodide**, con un módulo importable real (`from spike_orbital import Rover, Garra, Sensores`), programación orientada a objetos (`rover.avanzar()`, `rover.girar_derecha()`, `rover.garra.recoger()`, `rover.sensores.mapa()`), algoritmos como búsqueda BFS, control manual con físicas 2D (`WASD` + `Espacio`) y funciones directas compatibles.
2. **Rúbrica Challenge #4 (`ast.parse`)**: Valida el programa completo mediante `ast.parse(codigo)` en Python antes de mover el robot. Acepta únicamente llamadas directas a `mover("norte"|"sur"|"este"|"oeste")`, `recoger()` y `entregar()`. Si existe un error sintáctico o semántico en la fase de validación, informa la línea exacta y conserva el estado inicial intacto (sin usar `exec` ni `eval`). Incluye una pestaña de **Pruebas Challenge #4** para ejecutar automáticamente los 7 casos de la rúbrica.

---

## Estructura del proyecto

- [`index.html`](index.html): Punto de entrada principal de la aplicación web.
- [`styles.css`](styles.css): Tema **Consola orbital oscura**, responsivo y accesible.
- [`js/scenarios.js`](js/scenarios.js): Escenarios (Oficial 5×5, Corredor de Escombros 6×6, Estación Modular 7×7, Personalizado editable) y los casos oficiales de prueba.
- [`js/simulator-core.js`](js/simulator-core.js): Máquina de estados determinista del robot, energía, colisiones, recogida y entrega.
- [`js/python-engine.js`](js/python-engine.js): Integración con **Pyodide (Python 3)** para `ast.parse()` en Modo Oficial y ejecución nativa en Modo Laboratorio, más respaldo AST offline en JavaScript.
- [`js/physics.js`](js/physics.js): Simulación de físicas 2D (velocidad, aceleración, masa variable al transportar el módulo, rebote elástico al colisionar y resorte-amortiguador para las pinzas de la garra).
- [`js/renderer.js`](js/renderer.js): Renderizado en Canvas 2D con coordenadas `(fila, columna)`, estela recorrida, mamparos de obstáculos, plataforma de ensamblaje, módulo y garra articulada.
- [`js/app.js`](js/app.js): Controlador de interfaz, editor sincronizado con resaltado de línea activa/error y registro de acciones.
- [`tests/verify_simulator.mjs`](tests/verify_simulator.mjs): Suite automatizada que verifica los 6 casos oficiales, reglas AST y ejemplos de laboratorio contra Python 3.

---

## Instrucciones de uso

1. **Abrir el simulador**:
   - **Opción recomendada (servidor local)**: en la carpeta del proyecto ejecuta:
     ```bash
     python -m http.server 8080
     ```
     y abre `http://localhost:8080` en el navegador (con internet para descargar Pyodide).
   - **Opción directa**: también puedes abrir `index.html` directamente con doble clic en el navegador; todos los scripts locales se cargan sin módulos ES ni `fetch` locales.
2. **Ingresar y ejecutar código**:
   - Escribe instrucciones Python en el editor derecho o selecciona uno de los casos en el menú desplegable y presiona **Cargar**.
   - Presiona **▶ Ejecutar misión** (o `Ctrl + Enter`), o usa **⏭ Paso a paso** para avanzar instrucción por instrucción.
3. **Repetir o cambiar escenario**:
   - Presiona **↺ Reiniciar** para volver al estado inicial, o cambia de escenario en la barra superior. En **Personalizado 5×5**, haz clic en las celdas para editar obstáculos, inicio, módulo y entrega.

---

## Evidencia de los seis casos oficiales (+ comprobación adicional)

| Caso | Código ingresado | Resultado esperado | Resultado observado |
|---|---|---|---|
| **1. Entrega exitosa** | `mover("este")` ×2, `recoger()`, `mover("este")`, `mover("sur")` ×2, `entregar()` | Misión completada en (3, 4), energía 3, módulo entregado | **Misión completada** en `(3, 4)`, `3` unidades de energía, módulo `entregado` |
| **2. Choque con obstáculo** | `mover("este")` ×2, `recoger()`, `mover("sur")` | Detenida en línea 4 por obstáculo en (2, 3). Robot en (1, 3), energía 6, a bordo | **Misión detenida por error** en línea `4` (`Hay un obstáculo en (2, 3)`), robot en `(1, 3)`, energía `6`, módulo `a bordo` |
| **3. Salida del mapa** | `mover("norte")` | Detenida en línea 1 por salida del mapa. Robot en (1, 1), energía 8, disponible | **Misión detenida por error** en línea `1` (`Salida del mapa hacia (0, 1)`), robot en `(1, 1)`, energía `8`, módulo `disponible` |
| **4. Entrega sin carga** | `mover("este")` ×3, `mover("sur")` ×2, `entregar()` | Detenida en línea 6. Robot en (3, 4), energía 3, sin módulo a bordo | **Misión detenida por error** en línea `6` (sin módulo a bordo), robot en `(3, 4)`, energía `3`, módulo `disponible` |
| **5. Energía agotada** | `mover("este")` / `mover("oeste")` alternados (9 líneas) | Detenida en línea 9 por falta de energía. Robot en (1, 1), energía 0, disponible | **Misión detenida por error** en línea `9` (`Falta de energía`), robot en `(1, 1)`, energía `0`, módulo `disponible` |
| **6. Instrucción desconocida** | `mover("este")`, `volar()` | Código rechazado en línea 2. No ejecuta acciones; estado inicial intacto | **Misión detenida por error** (validación `ast.parse` en línea `2`: `Instrucción desconocida: volar()`), robot en `(1, 1)`, energía `8`, módulo `disponible` |
| **7. Misión incompleta** | `mover("este")` | Misión incompleta en (1, 2), energía 7, módulo disponible | **Misión incompleta** en `(1, 2)`, `7` unidades de energía, módulo `disponible` |
