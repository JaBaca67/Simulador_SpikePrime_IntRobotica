(function (root) {
  'use strict';

  const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
  const PYODIDE_INDEX = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

  // Real Python AST validator strictly following Challenge #4 rules (no exec/eval)
  const PYTHON_AST_VALIDATOR_CODE = `
import ast
import json

DIRECCIONES_VALIDAS = ("norte", "sur", "este", "oeste")
FUNCIONES_PERMITIDAS = ("mover", "recoger", "entregar")

def validar_codigo_oficial(codigo: str) -> str:
    if not isinstance(codigo, str) or not codigo.strip():
        return json.dumps({
            "ok": False,
            "errorType": "validacion",
            "line": 1,
            "reason": "El editor está vacío. Escribe al menos una instrucción del robot."
        })

    try:
        tree = ast.parse(codigo)
    except SyntaxError as exc:
        return json.dumps({
            "ok": False,
            "errorType": "validacion",
            "line": exc.lineno or 1,
            "reason": f"Error de sintaxis Python: {exc.msg}."
        })

    if not tree.body:
        return json.dumps({
            "ok": False,
            "errorType": "validacion",
            "line": 1,
            "reason": "No se encontraron instrucciones ejecutables."
        })

    acciones = []
    for stmt in tree.body:
        linea = getattr(stmt, "lineno", 1)
        if not isinstance(stmt, ast.Expr):
            return json.dumps({
                "ok": False,
                "errorType": "validacion",
                "line": linea,
                "reason": "En Modo Rúbrica Oficial solo se permiten llamadas directas (sin asignaciones, bucles ni condicionales)."
            })

        call = stmt.value
        if not isinstance(call, ast.Call):
            return json.dumps({
                "ok": False,
                "errorType": "validacion",
                "line": linea,
                "reason": "Cada línea debe ser una llamada directa a mover, recoger o entregar."
            })

        if not isinstance(call.func, ast.Name):
            return json.dumps({
                "ok": False,
                "errorType": "validacion",
                "line": linea,
                "reason": "Solo se permiten llamadas directas por nombre (sin métodos ni expresiones)."
            })

        nombre = call.func.id
        if nombre not in FUNCIONES_PERMITIDAS:
            return json.dumps({
                "ok": False,
                "errorType": "validacion",
                "line": linea,
                "reason": f"Instrucción desconocida: {nombre}()."
            })

        if call.keywords:
            return json.dumps({
                "ok": False,
                "errorType": "validacion",
                "line": linea,
                "reason": f"{nombre}() no admite argumentos con nombre."
            })

        if nombre == "mover":
            if len(call.args) != 1:
                return json.dumps({
                    "ok": False,
                    "errorType": "validacion",
                    "line": linea,
                    "reason": "mover() exige exactamente 1 argumento de texto literal."
                })
            arg = call.args[0]
            if not (isinstance(arg, ast.Constant) and isinstance(arg.value, str)):
                return json.dumps({
                    "ok": False,
                    "errorType": "validacion",
                    "line": linea,
                    "reason": "El argumento de mover() debe ser una cadena literal (por ejemplo mover(\\"este\\"))."
                })
            if arg.value not in DIRECCIONES_VALIDAS:
                return json.dumps({
                    "ok": False,
                    "errorType": "validacion",
                    "line": linea,
                    "reason": f"Dirección inválida '{arg.value}'. Usa norte, sur, este u oeste."
                })
            acciones.append({"line": linea, "fn": "mover", "arg": arg.value})
        else:
            if len(call.args) != 0:
                return json.dumps({
                    "ok": False,
                    "errorType": "validacion",
                    "line": linea,
                    "reason": f"{nombre}() no recibe argumentos."
                })
            acciones.append({"line": linea, "fn": nombre, "arg": None})

    return json.dumps({"ok": True, "actions": acciones})
`;

  // Real Python 3 runtime with genuine importable `spike_orbital` module (Rover, Garra, Sensores + Challenge #4 functions)
  const PYTHON_LAB_RUNNER_CODE = `
import io
import sys
import types
import json
import traceback
import contextlib
import inspect

MAX_LAB_STEPS = 250
DIRECCIONES = {
    "norte": (-1, 0),
    "sur": (1, 0),
    "oeste": (0, -1),
    "este": (0, 1),
}
ORDEN_RUMBO = ("norte", "este", "sur", "oeste")

class _LabStopSignal(Exception):
    pass

def ejecutar_codigo_laboratorio(codigo: str, scenario_json: str) -> str:
    scenario = json.loads(scenario_json)
    rows = scenario["rows"]
    cols = scenario["cols"]
    obstacles = {(o[0], o[1]) for o in scenario["obstacles"]}
    module_pos = tuple(scenario["modulePos"])
    delivery_pos = tuple(scenario["deliveryPos"])

    state = {
        "row": scenario["start"][0],
        "col": scenario["start"][1],
        "heading": "este",
        "energy": scenario["energy"],
        "maxEnergy": scenario["energy"],
        "moduleState": "disponible",
        "clawState": "abierta",
        "missionStatus": "en_curso",
        "errorDetail": None,
        "errorLine": None,
        "visited": [[scenario["start"][0], scenario["start"][1]]],
        "log": [],
    }
    steps = []

    def _caller_line():
        frame = inspect.currentframe()
        try:
            f = frame.f_back
            while f is not None:
                if f.f_code.co_filename == "<laboratorio>":
                    return f.f_lineno
                f = f.f_back
        finally:
            del frame
        return 1

    def _check_step_limit(linea):
        if len(steps) >= MAX_LAB_STEPS:
            state["missionStatus"] = "error"
            state["errorDetail"] = f"Límite de seguridad alcanzado ({MAX_LAB_STEPS} acciones). Posible bucle infinito."
            state["errorLine"] = linea
            raise _LabStopSignal()

    def _push_step(linea, cmd, fn, arg, ok, reason, from_pos, collision=None):
        rec = {
            "line": linea,
            "command": cmd,
            "fn": fn,
            "arg": arg,
            "headingAfter": state["heading"],
            "ok": ok,
            "reason": reason,
            "fromPos": from_pos,
            "toPos": [state["row"], state["col"]],
            "energyAfter": state["energy"],
            "moduleAfter": state["moduleState"],
            "clawAfter": state["clawState"],
            "collision": collision,
        }
        steps.append(rec)
        state["log"].append(rec)

    def _mover_impl(direccion, linea, cmd_label=None):
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        label = cmd_label or f'mover("{direccion}")'

        if not isinstance(direccion, str) or direccion not in DIRECCIONES:
            reason = f"Dirección inválida '{direccion}'. Usa norte, sur, este u oeste."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, label, "mover", str(direccion), False, reason, from_pos)
            raise _LabStopSignal()

        dr, dc = DIRECCIONES[direccion]
        if state["energy"] <= 0:
            reason = f"Falta de energía en ({state['row']}, {state['col']}). Energía disponible: 0."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, label, "mover", direccion, False, reason, from_pos,
                       {"type": "energy", "targetRow": state["row"] + dr, "targetCol": state["col"] + dc})
            raise _LabStopSignal()

        nr, nc = state["row"] + dr, state["col"] + dc
        state["heading"] = direccion

        if not (1 <= nr <= rows and 1 <= nc <= cols):
            reason = f"Salida del mapa hacia ({nr}, {nc}). El robot permanece en ({state['row']}, {state['col']})."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, label, "mover", direccion, False, reason, from_pos,
                       {"type": "wall", "targetRow": nr, "targetCol": nc})
            raise _LabStopSignal()

        if (nr, nc) in obstacles:
            reason = f"Hay un obstáculo en ({nr}, {nc}). El robot permanece en ({state['row']}, {state['col']})."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, label, "mover", direccion, False, reason, from_pos,
                       {"type": "obstacle", "targetRow": nr, "targetCol": nc})
            raise _LabStopSignal()

        state["row"] = nr
        state["col"] = nc
        state["energy"] -= 1
        state["visited"].append([nr, nc])
        _push_step(linea, label, "mover", direccion, True,
                   f"Avanza a ({nr}, {nc}). Energía restante: {state['energy']}.", from_pos)

    def _girar_impl(sentido, linea):
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        idx = ORDEN_RUMBO.index(state["heading"])
        if sentido == "derecha":
            state["heading"] = ORDEN_RUMBO[(idx + 1) % 4]
        else:
            state["heading"] = ORDEN_RUMBO[(idx + 3) % 4]
        _push_step(linea, f'girar_{sentido}()', "girar", sentido, True,
                   f"Gira a la {sentido}. Rumbo actual: {state['heading']} (0 energía).", from_pos)

    def mover(direccion):
        _mover_impl(direccion, _caller_line())

    def avanzar(pasos=1):
        linea = _caller_line()
        if not isinstance(pasos, int) or pasos < 0:
            raise ValueError("avanzar(pasos) requiere un entero >= 0")
        for _ in range(pasos):
            _mover_impl(state["heading"], linea, f'avanzar() [{state["heading"]}]')

    def girar_derecha():
        _girar_impl("derecha", _caller_line())

    def girar_izquierda():
        _girar_impl("izquierda", _caller_line())

    def recoger():
        linea = _caller_line()
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        if (state["row"], state["col"]) != module_pos:
            reason = f"No hay módulo en ({state['row']}, {state['col']}). Debe estar en {module_pos}."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "recoger()", "recoger", None, False, reason, from_pos)
            raise _LabStopSignal()

        if state["moduleState"] != "disponible":
            reason = f"El módulo ya está {state['moduleState']}."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "recoger()", "recoger", None, False, reason, from_pos)
            raise _LabStopSignal()

        state["moduleState"] = "a bordo"
        state["clawState"] = "sujetando"
        _push_step(linea, "recoger()", "recoger", None, True,
                   f"Garra sujeta el módulo en ({state['row']}, {state['col']}). Estado: a bordo.", from_pos)

    def entregar():
        linea = _caller_line()
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        if state["moduleState"] != "a bordo":
            reason = f"El robot está en ({state['row']}, {state['col']}) sin el módulo a bordo."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "entregar()", "entregar", None, False, reason, from_pos)
            raise _LabStopSignal()

        if (state["row"], state["col"]) != delivery_pos:
            reason = f"No está en la zona de entrega {delivery_pos}. Posición actual: ({state['row']}, {state['col']})."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "entregar()", "entregar", None, False, reason, from_pos)
            raise _LabStopSignal()

        state["moduleState"] = "entregado"
        state["clawState"] = "abierta"
        state["missionStatus"] = "completada"
        _push_step(linea, "entregar()", "entregar", None, True,
                   f"Módulo entregado en ({state['row']}, {state['col']}). Misión finalizada.", from_pos)
        raise _LabStopSignal()

    def abrir_garra():
        linea = _caller_line()
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        if state["moduleState"] == "a bordo":
            reason = "No puedes abrir la garra fuera de la zona de entrega mientras sujetas el módulo."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "abrir_garra()", "abrir_garra", None, False, reason, from_pos)
            raise _LabStopSignal()
        state["clawState"] = "abierta"
        _push_step(linea, "abrir_garra()", "abrir_garra", None, True,
                   "Pinzas de la garra abiertas (0 energía).", from_pos)

    def cerrar_garra():
        linea = _caller_line()
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        if state["moduleState"] != "a bordo":
            state["clawState"] = "cerrada"
        _push_step(linea, "cerrar_garra()", "cerrar_garra", None, True,
                   "Pinzas de la garra cerradas (0 energía).", from_pos)

    def posicion():
        return (state["row"], state["col"])

    def energia():
        return state["energy"]

    def estado_modulo():
        return state["moduleState"]

    def estado_garra():
        return state["clawState"]

    def hay_obstaculo(direccion=None):
        d = direccion or state["heading"]
        if d not in DIRECCIONES:
            return True
        dr, dc = DIRECCIONES[d]
        nr, nc = state["row"] + dr, state["col"] + dc
        if not (1 <= nr <= rows and 1 <= nc <= cols):
            return True
        return (nr, nc) in obstacles

    def distancia(direccion=None):
        d = direccion or state["heading"]
        if d not in DIRECCIONES:
            return 0
        dr, dc = DIRECCIONES[d]
        dist = 0
        nr, nc = state["row"] + dr, state["col"] + dc
        while 1 <= nr <= rows and 1 <= nc <= cols and (nr, nc) not in obstacles:
            dist += 1
            nr += dr
            nc += dc
        return dist

    def mapa():
        grid = []
        for r in range(1, rows + 1):
            row_cells = []
            for c in range(1, cols + 1):
                if (r, c) in obstacles:
                    row_cells.append("X")
                elif (r, c) == module_pos and state["moduleState"] == "disponible":
                    row_cells.append("M")
                elif (r, c) == delivery_pos:
                    row_cells.append("E")
                elif (r, c) == (state["row"], state["col"]):
                    row_cells.append("R")
                else:
                    row_cells.append(".")
            grid.append(row_cells)
        return grid

    class Garra:
        def abrir(self):
            abrir_garra()
        def cerrar(self):
            cerrar_garra()
        def recoger(self):
            recoger()
        def entregar(self):
            entregar()
        def estado(self):
            return estado_garra()

    class Sensores:
        def posicion(self):
            return posicion()
        def rumbo(self):
            return state["heading"]
        def energia(self):
            return energia()
        def modulo(self):
            return estado_modulo()
        def posicion_modulo(self):
            return module_pos
        def posicion_entrega(self):
            return delivery_pos
        def hay_obstaculo(self, direccion=None):
            return hay_obstaculo(direccion)
        def distancia(self, direccion=None):
            return distancia(direccion)
        def mapa(self):
            return mapa()

    class Rover:
        def __init__(self):
            self.garra = Garra()
            self.sensores = Sensores()
        def mover(self, direccion):
            mover(direccion)
        def avanzar(self, pasos=1):
            avanzar(pasos)
        def girar_derecha(self):
            girar_derecha()
        def girar_izquierda(self):
            girar_izquierda()
        def recoger(self):
            recoger()
        def entregar(self):
            entregar()

    # Register genuine Python module "spike_orbital" in sys.modules
    mod = types.ModuleType("spike_orbital")
    mod.Rover = Rover
    mod.Garra = Garra
    mod.Sensores = Sensores
    mod.mover = mover
    mod.avanzar = avanzar
    mod.girar_derecha = girar_derecha
    mod.girar_izquierda = girar_izquierda
    mod.recoger = recoger
    mod.entregar = entregar
    mod.abrir_garra = abrir_garra
    mod.cerrar_garra = cerrar_garra
    mod.posicion = posicion
    mod.energia = energia
    mod.estado_modulo = estado_modulo
    mod.estado_garra = estado_garra
    mod.hay_obstaculo = hay_obstaculo
    mod.distancia = distancia
    mod.mapa = mapa
    sys.modules["spike_orbital"] = mod

    env = {
        "__name__": "__main__",
        "__builtins__": __builtins__,
        "Rover": Rover,
        "Garra": Garra,
        "Sensores": Sensores,
        "mover": mover,
        "avanzar": avanzar,
        "girar_derecha": girar_derecha,
        "girar_izquierda": girar_izquierda,
        "recoger": recoger,
        "entregar": entregar,
        "abrir_garra": abrir_garra,
        "cerrar_garra": cerrar_garra,
        "posicion": posicion,
        "energia": energia,
        "estado_modulo": estado_modulo,
        "estado_garra": estado_garra,
        "hay_obstaculo": hay_obstaculo,
        "distancia": distancia,
        "mapa": mapa,
    }

    stdout_buf = io.StringIO()
    try:
        compiled = compile(codigo, "<laboratorio>", "exec")
        with contextlib.redirect_stdout(stdout_buf):
            exec(compiled, env, env)
    except _LabStopSignal:
        pass
    except SyntaxError as exc:
        return json.dumps({
            "ok": False,
            "errorType": "validacion",
            "line": exc.lineno or 1,
            "reason": f"Error de sintaxis Python: {exc.msg}.",
            "stdout": stdout_buf.getvalue(),
        })
    except Exception as exc:
        tb = traceback.extract_tb(exc.__traceback__)
        user_frames = [f for f in tb if f.filename == "<laboratorio>"]
        err_line = user_frames[-1].lineno if user_frames else 1
        state["missionStatus"] = "error"
        state["errorDetail"] = f"{type(exc).__name__}: {exc}"
        state["errorLine"] = err_line
        return json.dumps({
            "ok": True,
            "steps": steps,
            "finalState": state,
            "stdout": stdout_buf.getvalue(),
        })

    return json.dumps({
        "ok": True,
        "steps": steps,
        "finalState": state,
        "stdout": stdout_buf.getvalue(),
    })
`;

  function validateOfficialFallbackJS(code) {
    if (typeof code !== 'string' || !code.trim()) {
      return {
        ok: false,
        errorType: 'validacion',
        line: 1,
        reason: 'El editor está vacío. Escribe al menos una instrucción del robot.'
      };
    }

    const lines = code.split(/\r?\n/);
    const actions = [];
    const allowedDirs = new Set(['norte', 'sur', 'este', 'oeste']);

    for (let i = 0; i < lines.length; i += 1) {
      const lineNum = i + 1;
      const raw = lines[i];
      const stripped = raw.replace(/#.*$/, '').trim();
      if (!stripped) continue;

      if (/^(for|while|if|elif|else|def|class|import|from|return|try|except|with)\b/.test(stripped) || /=/.test(stripped)) {
        return {
          ok: false,
          errorType: 'validacion',
          line: lineNum,
          reason: 'En Modo Rúbrica Oficial solo se permiten llamadas directas (sin asignaciones, bucles ni condicionales).'
        };
      }

      const callMatch = stripped.match(/^([A-Za-z_]\w*)\s*\((.*)\)\s*$/);
      if (!callMatch) {
        return {
          ok: false,
          errorType: 'validacion',
          line: lineNum,
          reason: 'Error de sintaxis o expresión no permitida. Usa mover("dir"), recoger() o entregar().'
        };
      }

      const fn = callMatch[1];
      const argsStr = callMatch[2].trim();

      if (fn !== 'mover' && fn !== 'recoger' && fn !== 'entregar') {
        return {
          ok: false,
          errorType: 'validacion',
          line: lineNum,
          reason: `Instrucción desconocida: ${fn}().`
        };
      }

      if (/\w+\s*=/.test(argsStr)) {
        return {
          ok: false,
          errorType: 'validacion',
          line: lineNum,
          reason: `${fn}() no admite argumentos con nombre.`
        };
      }

      if (fn === 'mover') {
        const strMatch = argsStr.match(/^(["'])(.*)\1$/);
        if (!strMatch) {
          return {
            ok: false,
            errorType: 'validacion',
            line: lineNum,
            reason: 'mover() exige exactamente 1 argumento de texto literal (por ejemplo mover("este")).'
          };
        }
        const dir = strMatch[2];
        if (!allowedDirs.has(dir)) {
          return {
            ok: false,
            errorType: 'validacion',
            line: lineNum,
            reason: `Dirección inválida '${dir}'. Usa norte, sur, este u oeste.`
          };
        }
        actions.push({ line: lineNum, fn: 'mover', arg: dir });
      } else {
        if (argsStr !== '') {
          return {
            ok: false,
            errorType: 'validacion',
            line: lineNum,
            reason: `${fn}() no recibe argumentos.`
          };
        }
        actions.push({ line: lineNum, fn, arg: null });
      }
    }

    if (actions.length === 0) {
      return {
        ok: false,
        errorType: 'validacion',
        line: 1,
        reason: 'No se encontraron instrucciones ejecutables.'
      };
    }

    return { ok: true, actions };
  }

  class PythonEngine {
    constructor() {
      this.pyodide = null;
      this.status = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback'
      this.listeners = new Set();
      this.initPromise = null;
    }

    onStatusChange(cb) {
      this.listeners.add(cb);
      cb(this.status);
      return () => this.listeners.delete(cb);
    }

    _setStatus(status) {
      this.status = status;
      this.listeners.forEach((cb) => cb(status));
    }

    _loadScript(src) {
      return new Promise((resolve, reject) => {
        if (typeof root.loadPyodide === 'function') {
          resolve();
          return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('No se pudo descargar Pyodide CDN'));
        document.head.appendChild(script);
      });
    }

    async init() {
      if (this.pyodide) return 'ready';
      if (this.initPromise) return this.initPromise;

      this._setStatus('loading');
      this.initPromise = (async () => {
        try {
          await this._loadScript(PYODIDE_CDN);
          const py = await root.loadPyodide({ indexURL: PYODIDE_INDEX });
          await py.runPythonAsync(PYTHON_AST_VALIDATOR_CODE);
          await py.runPythonAsync(PYTHON_LAB_RUNNER_CODE);
          this.pyodide = py;
          this._setStatus('ready');
          return 'ready';
        } catch (err) {
          console.warn('Pyodide no disponible, activando respaldo AST local:', err);
          this._setStatus('fallback');
          return 'fallback';
        }
      })();

      return this.initPromise;
    }

    async validateOfficial(code) {
      if (this.status === 'idle' || this.status === 'loading') {
        await this.init();
      }
      if (this.pyodide) {
        this.pyodide.globals.set('_user_code_input', code);
        const rawJson = await this.pyodide.runPythonAsync('validar_codigo_oficial(_user_code_input)');
        return JSON.parse(rawJson);
      }
      return validateOfficialFallbackJS(code);
    }

    async runLab(code, scenario) {
      if (this.status === 'idle' || this.status === 'loading') {
        await this.init();
      }
      if (!this.pyodide) {
        return {
          ok: false,
          errorType: 'validacion',
          line: 1,
          reason: 'Python 3 nativo requiere conexión a internet para cargar Pyodide. Usa el Modo Rúbrica Oficial o verifica tu conexión.'
        };
      }
      this.pyodide.globals.set('_lab_code_input', code);
      this.pyodide.globals.set('_lab_scenario_input', JSON.stringify(scenario));
      const rawJson = await this.pyodide.runPythonAsync('ejecutar_codigo_laboratorio(_lab_code_input, _lab_scenario_input)');
      return JSON.parse(rawJson);
    }
  }

  const api = {
    PYTHON_AST_VALIDATOR_CODE,
    PYTHON_LAB_RUNNER_CODE,
    validateOfficialFallbackJS,
    PythonEngine
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SimApp = root.SimApp || {};
    root.SimApp.PythonEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
