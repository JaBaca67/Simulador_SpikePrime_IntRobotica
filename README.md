# ORBITAL STUDIO · Simulador SPIKE Prime & Challenge #4

Simulador web interactivo de robótica móvil en **HTML, CSS y JavaScript** con ejecución real de **Python 3 en el navegador (Pyodide)**, **físicas 2D**, **garra mecánica articulada** y soporte completo para las APIs de **LEGO Education SPIKE Prime** y la evaluación del **Challenge #4**.

---

## 1. Requisitos previos

Para ejecutar el simulador de forma autónoma en tu computadora solo necesitas:

- Un navegador web moderno (Chrome, Edge, Firefox o Safari).
- **Conexión a internet** (necesaria para que el navegador cargue **Pyodide / Python 3** al abrir la página).
- **Python 3** instalado (opcional, para iniciar un servidor web local en 1 comando).
- **Node.js** (opcional, únicamente si deseas correr las pruebas automáticas desde la terminal).

---

## 2. Cómo ejecutarlo paso a paso (muy sencillo)

### Opción A · Con servidor local (Recomendado)

1. **Descarga o clona el repositorio:**
   ```bash
   git clone https://github.com/JaBaca67/Simulador_SpikePrime_IntRobotica.git
   cd Simulador_SpikePrime_IntRobotica
   ```
2. **Abre una terminal en la carpeta del proyecto e inicia el servidor web:**
   ```bash
   python -m http.server 8080
   ```
   > Si en Windows el comando `python` no funciona, prueba con `py -m http.server 8080`.
3. **Abre tu navegador** y entra a esta dirección:
   ```text
   http://localhost:8080
   ```
4. **Espera 2 a 4 segundos** la primera vez para que se descargue Python 3 en el navegador y presiona **Ejecutar**.

### Opción B · Abriendo el archivo directamente (Sin terminal)

1. Abre la carpeta del proyecto en tu explorador de archivos.
2. Haz doble clic en el archivo **`index.html`**.
3. Se abrirá automáticamente en tu navegador predeterminado y podrás empezar a usarlo al instante.

> **Nota sin internet:** Si abres el simulador sin conexión a internet, el modo **Rúbrica AST** sigue funcionando mediante el respaldo local en JavaScript, aunque el modo **Python 3 Real** requiere red para cargar Pyodide.

---

## 3. Cómo usar el simulador

### Paso 1 · Elige un escenario (barra superior)
- **Oficial 5×5:** Escenario de la rúbrica oficial (inicio en `(1, 1)`, módulo en `(1, 3)`, obstáculos en `(2, 3)` y `(4, 2)`, entrega en `(3, 4)` y `8` unidades de energía).
- **Escombros 6×6:** Pista con más obstáculos para probar el sensor ultrasónico (`DistanceSensor`).
- **Modular 7×7:** Escenario amplio para rutinas con giroscopio y sensor de color.
- **Personalizado:** Haz clic en las celdas del tablero para agregar o quitar obstáculos, cambiar inicio, módulo, entrega, energía o generar un mapa **Aleatorio**.

### Paso 2 · Elige el modo de Python (arriba a la derecha)
- **Python 3 Real (por defecto):** Entorno libre con código Python real de un Hub **SPIKE Prime**:
  - **API Clásica:** `from spike import PrimeHub, MotorPair, Motor, DistanceSensor, ColorSensor`
  - **API SPIKE App 3 (`async`):** `from hub import port, light_matrix, motion_sensor` + `import motor, motor_pair, distance_sensor, runloop`
  - Puedes usar variables, `for`, `while`, `if`, `def`, `print()` y botones de **Ayudas SPIKE** (`Plantilla básica`, `+ motores.move()`, `+ girar 90°`, `+ garra (Motor C)`, `+ while sonar`).
- **Rúbrica AST:** Validador estricto con `ast.parse()` de Python antes de mover el robot. Acepta únicamente `mover("norte"|"sur"|"este"|"oeste")`, `recoger()` y `entregar()`.

### Paso 3 · Escribe o carga un programa y ejecútalo
1. Al abrir el simulador aparece **`SPIKE 0. Plantilla básica (Hub real)`**, lista para escribir tu código o probar tu primer movimiento.
2. También puedes elegir cualquiera de los ejemplos (`SPIKE 1` a `SPIKE 4`) o los casos oficiales en el menú desplegable de la derecha y pulsar **Cargar**.
3. Presiona **Ejecutar** (o `Ctrl + Enter`) para ver la simulación física completa, o **Paso** para avanzar instrucción por instrucción.
4. Usa **Reiniciar** para volver al estado inicial antes de otra prueba.

### Paso 4 · Modo Pantalla Completa (Videojuego) y Control Manual
- **Pantalla Completa:** Pulsa **Pantalla Completa** (arriba a la derecha) para ampliar el tablero al máximo. Desde la barra flotante superior puedes cambiar de mapa, cambiar de modo, ejecutar/pausar, activar **WASD** o abrir el editor flotante con **Código** (`Esc` o **Salir** para volver).
- **Control Manual (WASD):** Pulsa **Control Manual (WASD)** debajo del tablero para conducir el rover manualmente con físicas 2D usando `W` / `A` / `S` / `D` (o flechas) y presiona **`Espacio`** para abrir/cerrar la garra, recoger el módulo y entregarlo en la zona de ensamblaje.

---

## 4. Cómo probar automáticamente los 7 casos oficiales + SPIKE Prime

Si quieres verificar por tu cuenta que toda la lógica matemática, física y de rúbrica funciona correctamente:

### Desde la propia interfaz web (sin consola)
1. Abre la pestaña **Pruebas Challenge #4** en la parte inferior derecha.
2. Haz clic en **Ejecutar los 7 casos**.
3. El simulador evaluará los 6 casos oficiales + el caso de misión incompleta con `ast.parse()` real y mostrará **PASS** en verde para cada uno.

### Desde la terminal (suite automatizada)
Asegúrate de tener **Python 3** y **Node.js** instalados y ejecuta en la carpeta del proyecto:

```bash
node tests/verify_simulator.mjs
```

Esta prueba verifica automáticamente:
- Los **6 casos oficiales** y el caso adicional de **Misión incompleta** con `ast.parse()` real.
- Reglas estrictas de rechazo (argumentos con nombre, dirección inválida, bucles en Modo Rúbrica, error de sintaxis).
- Los **5 programas reales de SPIKE Prime** (`SPIKE 0` a `SPIKE 4`) con `MotorPair`, `Motor('C')`, `DistanceSensor`, `ColorSensor`, `PrimeHub` y `runloop`.

---

## 5. Estructura del proyecto

- [`index.html`](index.html): Punto de entrada principal y estructura de la interfaz.
- [`styles.css`](styles.css): Estilos del tema orbital oscuro, editor de código y modo pantalla completa.
- [`js/scenarios.js`](js/scenarios.js): Mapas predefinidos, plantillas SPIKE Prime y los 7 casos de prueba oficiales.
- [`js/simulator-core.js`](js/simulator-core.js): Máquina de estados determinista, reglas de energía, colisiones y evaluación.
- [`js/python-engine.js`](js/python-engine.js): Integración con **Pyodide (Python 3)**, módulos simulados reales de SPIKE Prime (`spike`, `hub`, `motor`, `motor_pair`, `distance_sensor`, `color_sensor`, `runloop`) y validador `ast.parse()`.
- [`js/physics.js`](js/physics.js): Motor de físicas 2D, cinemática diferencial, detección de colisiones y actuador de la garra.
- [`js/renderer.js`](js/renderer.js): Renderizado en Canvas 2D del tablero, rover, obstáculos, módulo y pinzas articuladas.
- [`js/app.js`](js/app.js): Controlador de interfaz, resaltado de sintaxis Python, teleoperación WASD y pantalla completa.
- [`tests/verify_simulator.mjs`](tests/verify_simulator.mjs): Suite de verificación automatizada en Node + Python 3.

---

## 6. Evidencia de los casos oficiales (Challenge #4)

| Caso | Código ingresado | Resultado esperado | Resultado observado |
|---|---|---|---|
| **1. Entrega exitosa** | `mover("este")` ×2, `recoger()`, `mover("este")`, `mover("sur")` ×2, `entregar()` | Misión completada en (3, 4), energía 3, módulo entregado | **Misión completada** en `(3, 4)`, `3` unidades de energía, módulo `entregado` |
| **2. Choque con obstáculo** | `mover("este")` ×2, `recoger()`, `mover("sur")` | Detenida en línea 4 por obstáculo en (2, 3). Robot en (1, 3), energía 6, a bordo | **Misión detenida por error** en línea `4` (`Hay un obstáculo en (2, 3)`), robot en `(1, 3)`, energía `6`, módulo `a bordo` |
| **3. Salida del mapa** | `mover("norte")` | Detenida en línea 1 por salida del mapa. Robot en (1, 1), energía 8, disponible | **Misión detenida por error** en línea `1` (`Salida del mapa hacia (0, 1)`), robot en `(1, 1)`, energía `8`, módulo `disponible` |
| **4. Entrega sin carga** | `mover("este")` ×3, `mover("sur")` ×2, `entregar()` | Detenida en línea 6. Robot en (3, 4), energía 3, sin módulo a bordo | **Misión detenida por error** en línea `6` (sin módulo a bordo), robot en `(3, 4)`, energía `3`, módulo `disponible` |
| **5. Energía agotada** | `mover("este")` / `mover("oeste")` alternados (9 líneas) | Detenida en línea 9 por falta de energía. Robot en (1, 1), energía 0, disponible | **Misión detenida por error** en línea `9` (`Falta de energía`), robot en `(1, 1)`, energía `0`, módulo `disponible` |
| **6. Instrucción desconocida** | `mover("este")`, `volar()` | Código rechazado en línea 2. No ejecuta acciones; estado inicial intacto | **Misión detenida por error** (validación `ast.parse` en línea `2`: `Instrucción desconocida: volar()`), robot en `(1, 1)`, energía `8`, módulo `disponible` |
| **7. Misión incompleta** | `mover("este")` | Misión incompleta en (1, 2), energía 7, módulo disponible | **Misión incompleta** en `(1, 2)`, `7` unidades de energía, módulo `disponible` |
