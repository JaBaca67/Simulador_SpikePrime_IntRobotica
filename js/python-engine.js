(function (root) {
  'use strict';

  const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
  const PYODIDE_INDEX = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

  // Real Python AST validator strictly following Challenge #4 rubric (no exec/eval)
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

  // Real LEGO SPIKE Prime Python runtime (App 3 + Legacy `spike` + `spike_orbital`) with continuous differential drive kinematics
  const PYTHON_LAB_RUNNER_CODE = `
import io
import sys
import math
import time
import types
import json
import inspect
import traceback
import contextlib

MAX_LAB_STEPS = 300
CELL_SIZE_CM = 20.0
WHEEL_CIRC_CM = 17.6
TRACK_WIDTH_CM = 17.6 / (math.pi / 2.0)  # 11.2045 cm -> 180 deg tank turn = exact 90 deg chassis turn
ROVER_RADIUS = 0.34
SUBSTEP_DT = 1.0 / 30.0

DIRECCIONES = {
    "norte": (-1, 0),
    "sur": (1, 0),
    "oeste": (0, -1),
    "este": (0, 1),
}
DIR_ANGLES = {
    "este": 0.0,
    "sur": math.pi / 2.0,
    "oeste": math.pi,
    "norte": -math.pi / 2.0,
}

class _LabStopSignal(Exception):
    pass

def ejecutar_codigo_laboratorio(codigo: str, scenario_json: str) -> str:
    scenario = json.loads(scenario_json)
    rows = scenario["rows"]
    cols = scenario["cols"]
    obstacles = {(o[0], o[1]) for o in scenario["obstacles"]}
    module_pos = [float(scenario["modulePos"][0]), float(scenario["modulePos"][1])]
    delivery_pos = [float(scenario["deliveryPos"][0]), float(scenario["deliveryPos"][1])]

    state = {
        "row": scenario["start"][0],
        "col": scenario["start"][1],
        "x": float(scenario["start"][1]),
        "y": float(scenario["start"][0]),
        "angle": 0.0,
        "heading": "este",
        "wheelPhase": 0.0,
        "clawAngle": 0.0,
        "jawOpen": 0.9,
        "extension": 0.08,
        "energy": scenario["energy"],
        "maxEnergy": scenario["energy"],
        "distAccumCells": 0.0,
        "moduleState": "disponible",
        "moduleX": float(scenario["modulePos"][1]),
        "moduleY": float(scenario["modulePos"][0]),
        "clawState": "abierta",
        "missionStatus": "en_curso",
        "errorDetail": None,
        "errorLine": None,
        "visited": [[scenario["start"][0], scenario["start"][1]]],
        "yawOffsetDeg": 0.0,
        "hubMatrixText": "",
        "log": [],
    }
    steps = []

    # Active hub port configuration (realistic SPIKE Prime ports A..F)
    ports_cfg = {
        "pair": ("A", "B"),
        "left_motor": "A",
        "right_motor": "B",
        "claw_motor": "C",
        "sonar_port": "D",
        "color_port": "E",
        "motor_vel": {"A": 360.0, "B": 360.0, "C": 300.0},
        "default_speed_pct": 50.0,
    }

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
            state["errorDetail"] = f"Límite de seguridad alcanzado ({MAX_LAB_STEPS} comandos). Posible bucle infinito."
            state["errorLine"] = linea
            raise _LabStopSignal()

    def _angle_to_heading(rad):
        deg = math.degrees(rad) % 360.0
        if deg < 45 or deg >= 315:
            return "este"
        if deg < 135:
            return "sur"
        if deg < 225:
            return "oeste"
        return "norte"

    def _gyro_deg():
        raw = math.degrees(state["angle"]) - state["yawOffsetDeg"]
        while raw > 180.0:
            raw -= 360.0
        while raw <= -180.0:
            raw += 360.0
        return round(raw, 1)

    def _raycast_cm(sensor_offset_rad=0.0):
        ang = state["angle"] + sensor_offset_rad
        dx = math.cos(ang)
        dy = math.sin(ang)
        step_cells = 0.04
        max_dist_cells = max(rows, cols) * 1.5
        t = 0.25
        while t <= max_dist_cells:
            px = state["x"] + dx * t
            py = state["y"] + dy * t
            if px < 0.5 or px > cols + 0.5 or py < 0.5 or py > rows + 0.5:
                return max(0.0, round((t - 0.25) * CELL_SIZE_CM, 1))
            cr = int(round(py))
            cc = int(round(px))
            if (cr, cc) in obstacles:
                # Precise AABB entry check
                if abs(px - cc) <= 0.46 and abs(py - cr) <= 0.46:
                    return max(0.0, round((t - 0.25) * CELL_SIZE_CM, 1))
            t += step_cells
        return round(max_dist_cells * CELL_SIZE_CM, 1)

    def _snapshot_frame(vx=0.0, vy=0.0):
        return {
            "x": round(state["x"], 4),
            "y": round(state["y"], 4),
            "angle": round(state["angle"], 4),
            "vx": round(vx, 3),
            "vy": round(vy, 3),
            "wheelPhase": round(state["wheelPhase"], 3),
            "jawOpen": round(state["jawOpen"], 3),
            "extension": round(state["extension"], 3),
            "moduleState": state["moduleState"],
            "moduleX": round(state["moduleX"], 4),
            "moduleY": round(state["moduleY"], 4),
            "energy": state["energy"],
            "sonarCm": _raycast_cm(),
            "gyroDeg": _gyro_deg(),
        }

    def _resolve_collisions():
        hit = None
        min_x, max_x = 0.5 + ROVER_RADIUS, cols + 0.5 - ROVER_RADIUS
        min_y, max_y = 0.5 + ROVER_RADIUS, rows + 0.5 - ROVER_RADIUS

        if state["x"] < min_x:
            state["x"] = min_x
            hit = {"type": "wall", "targetRow": int(round(state["y"])), "targetCol": 0}
        elif state["x"] > max_x:
            state["x"] = max_x
            hit = {"type": "wall", "targetRow": int(round(state["y"])), "targetCol": cols + 1}

        if state["y"] < min_y:
            state["y"] = min_y
            hit = {"type": "wall", "targetRow": 0, "targetCol": int(round(state["x"]))}
        elif state["y"] > max_y:
            state["y"] = max_y
            hit = {"type": "wall", "targetRow": rows + 1, "targetCol": int(round(state["x"]))}

        for (obs_r, obs_c) in obstacles:
            bmin_x, bmax_x = obs_c - 0.46, obs_c + 0.46
            bmin_y, bmax_y = obs_r - 0.46, obs_r + 0.46
            cx = max(bmin_x, min(state["x"], bmax_x))
            cy = max(bmin_y, min(state["y"], bmax_y))
            dx = state["x"] - cx
            dy = state["y"] - cy
            d2 = dx * dx + dy * dy
            if d2 < ROVER_RADIUS * ROVER_RADIUS:
                d = math.sqrt(d2) if d2 > 1e-8 else 1e-4
                nx, ny = dx / d, dy / d
                overlap = ROVER_RADIUS - d
                state["x"] += nx * overlap
                state["y"] += ny * overlap
                hit = {"type": "obstacle", "targetRow": obs_r, "targetCol": obs_c}
        return hit

    def _sync_module_attachment():
        if state["moduleState"] == "a bordo":
            off = 0.28 + state["extension"] * 0.24
            state["moduleX"] = state["x"] + math.cos(state["angle"]) * off
            state["moduleY"] = state["y"] + math.sin(state["angle"]) * off

    def _push_step(linea, cmd, fn, arg, ok, reason, from_pos, frames=None, collision=None):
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
            "sonarCm": _raycast_cm(),
            "gyroDeg": _gyro_deg(),
            "collision": collision,
            "frames": frames or [_snapshot_frame()],
        }
        steps.append(rec)
        state["log"].append({k: v for k, v in rec.items() if k != "frames"})

    def _drive_differential(linea, cmd_label, left_deg_s, right_deg_s, duration_s):
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        if duration_s <= 0:
            return

        # Convert wheel angular velocity (deg/s) -> linear wheel speed (cm/s)
        v_left_cm = (left_deg_s / 360.0) * WHEEL_CIRC_CM
        v_right_cm = (right_deg_s / 360.0) * WHEEL_CIRC_CM
        v_linear_cm = 0.5 * (v_left_cm + v_right_cm)
        omega = (v_left_cm - v_right_cm) / TRACK_WIDTH_CM  # + = clockwise/right turn in screen coords

        is_linear_drive = abs(v_linear_cm) > 0.2
        if is_linear_drive and state["energy"] <= 0:
            reason = f"Falta de energía en ({state['row']}, {state['col']}). Motores A+B sin potencia."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, cmd_label, "spike_drive", None, False, reason, from_pos,
                       [_snapshot_frame()], {"type": "energy", "targetRow": state["row"], "targetCol": state["col"]})
            raise _LabStopSignal()

        n_steps = max(2, int(math.ceil(duration_s / SUBSTEP_DT)))
        dt = duration_s / n_steps
        frames = [_snapshot_frame()]
        collision = None

        for _ in range(n_steps):
            v_cells = v_linear_cm / CELL_SIZE_CM
            vx = math.cos(state["angle"]) * v_cells
            vy = math.sin(state["angle"]) * v_cells

            prev_x, prev_y = state["x"], state["y"]
            state["angle"] += omega * dt
            state["x"] += vx * dt
            state["y"] += vy * dt
            state["wheelPhase"] += (abs(v_cells) + abs(omega) * 0.35) * dt * 10.0

            hit = _resolve_collisions()
            step_dist = math.hypot(state["x"] - prev_x, state["y"] - prev_y)
            state["distAccumCells"] += step_dist
            while state["distAccumCells"] >= 0.98 and state["energy"] > 0:
                state["distAccumCells"] -= 1.0
                state["energy"] -= 1

            cur_r = max(1, min(rows, int(round(state["y"]))))
            cur_c = max(1, min(cols, int(round(state["x"]))))
            if [cur_r, cur_c] != state["visited"][-1]:
                state["visited"].append([cur_r, cur_c])
            state["row"], state["col"] = cur_r, cur_c
            state["heading"] = _angle_to_heading(state["angle"])
            _sync_module_attachment()
            frames.append(_snapshot_frame(vx, vy))

            if hit:
                collision = hit
                break

            if is_linear_drive and state["energy"] <= 0:
                collision = {"type": "energy", "targetRow": state["row"], "targetCol": state["col"]}
                break

        if collision:
            if collision["type"] == "obstacle":
                reason = f"Colisión física con obstáculo en ({collision['targetRow']}, {collision['targetCol']})."
            elif collision["type"] == "wall":
                reason = f"Colisión física contra el límite de la estación cerca de ({state['row']}, {state['col']})."
            else:
                reason = f"Energía agotada durante el trayecto en ({state['row']}, {state['col']})."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, cmd_label, "spike_drive", None, False, reason, from_pos, frames, collision)
            raise _LabStopSignal()

        dist_cm = round(abs(v_linear_cm) * duration_s, 1)
        deg_rot = round(math.degrees(omega * duration_s), 1)
        if abs(omega) > 0.05 and abs(v_linear_cm) < 1.0:
            reason = f"Giro diferencial {deg_rot:+.0f}° (rumbo {_gyro_deg():+.0f}°). Energía: {state['energy']}."
        else:
            reason = f"Avance {dist_cm} cm hasta ({state['row']}, {state['col']}). Energía: {state['energy']}."
        _push_step(linea, cmd_label, "spike_drive", None, True, reason, from_pos, frames)

    def _run_claw_motor(linea, cmd_label, target_deg, vel_deg_s=300.0):
        _check_step_limit(linea)
        from_pos = [state["row"], state["col"]]
        vel = max(60.0, abs(float(vel_deg_s)))
        delta = target_deg - state["clawAngle"]
        duration_s = max(0.25, abs(delta) / vel)
        n_steps = max(4, int(math.ceil(duration_s / SUBSTEP_DT)))
        start_claw = state["clawAngle"]
        start_jaw = state["jawOpen"]
        start_ext = state["extension"]

        closing = target_deg > 35.0
        target_ext = 0.68 if closing else 0.72
        frames = []

        for i in range(1, n_steps + 1):
            t = i / n_steps
            state["clawAngle"] = start_claw + (target_deg - start_claw) * t
            if t < 0.45:
                p = t / 0.45
                state["extension"] = start_ext + (target_ext - start_ext) * p
            else:
                if closing:
                    state["jawOpen"] = max(0.05, start_jaw + (0.24 - start_jaw) * ((t - 0.45) / 0.55))
                else:
                    state["jawOpen"] = min(1.0, start_jaw + (0.92 - start_jaw) * ((t - 0.45) / 0.55))
                state["extension"] = target_ext + ((0.38 if closing else 0.08) - target_ext) * ((t - 0.45) / 0.55)
            _sync_module_attachment()
            frames.append(_snapshot_frame())

        # Check physical pickup or release based on real world coordinates
        dist_to_mod = math.hypot(state["x"] - module_pos[1], state["y"] - module_pos[0])
        dist_to_del = math.hypot(state["x"] - delivery_pos[1], state["y"] - delivery_pos[0])

        if closing:
            if state["moduleState"] == "disponible" and dist_to_mod <= 0.62:
                state["moduleState"] = "a bordo"
                state["clawState"] = "sujetando"
                state["jawOpen"] = 0.28
                state["extension"] = 0.38
                _sync_module_attachment()
                frames.append(_snapshot_frame())
                _push_step(linea, cmd_label, "spike_claw", None, True,
                           f"Motor C cerró garra y sujetó el módulo en ({state['row']}, {state['col']}).", from_pos, frames)
            else:
                state["clawState"] = "sujetando" if state["moduleState"] == "a bordo" else "cerrada"
                if state["moduleState"] != "a bordo":
                    state["jawOpen"] = 0.05
                    state["extension"] = 0.08
                frames.append(_snapshot_frame())
                _push_step(linea, cmd_label, "spike_claw", None, True,
                           f"Motor C giró a {round(state['clawAngle'])}° (garra {state['clawState']}).", from_pos, frames)
        else:
            if state["moduleState"] == "a bordo" and dist_to_del <= 0.62:
                state["moduleState"] = "entregado"
                state["clawState"] = "abierta"
                state["jawOpen"] = 0.9
                state["extension"] = 0.08
                state["moduleX"] = delivery_pos[1]
                state["moduleY"] = delivery_pos[0]
                state["missionStatus"] = "completada"
                frames.append(_snapshot_frame())
                _push_step(linea, cmd_label, "spike_claw", None, True,
                           f"Motor C abrió garra y entregó el módulo en ({state['row']}, {state['col']}). Misión completada.", from_pos, frames)
                raise _LabStopSignal()
            elif state["moduleState"] == "a bordo":
                # Real physics: opening claw outside delivery drops the module on current cell!
                state["moduleState"] = "disponible"
                state["clawState"] = "abierta"
                state["jawOpen"] = 0.9
                state["extension"] = 0.08
                state["moduleX"] = float(state["col"])
                state["moduleY"] = float(state["row"])
                module_pos[0] = float(state["row"])
                module_pos[1] = float(state["col"])
                frames.append(_snapshot_frame())
                _push_step(linea, cmd_label, "spike_claw", None, True,
                           f"Motor C abrió garra y soltó el módulo en ({state['row']}, {state['col']}).", from_pos, frames)
            else:
                state["clawState"] = "abierta"
                state["jawOpen"] = 0.9
                state["extension"] = 0.08
                frames.append(_snapshot_frame())
                _push_step(linea, cmd_label, "spike_claw", None, True,
                           f"Motor C abrió la garra ({round(state['clawAngle'])}°).", from_pos, frames)

    # ---- High-level compatibility + SPIKE Prime differential primitives ----
    def _rotate_to_angle(target_rad, linea, cmd_label):
        diff = (target_rad - state["angle"] + math.pi) % (2 * math.pi) - math.pi
        if abs(diff) < 0.02:
            state["angle"] = target_rad
            state["heading"] = _angle_to_heading(target_rad)
            return
        turn_wheel_deg = (abs(diff) * TRACK_WIDTH_CM / 2.0) / WHEEL_CIRC_CM * 360.0
        sign = 1.0 if diff > 0 else -1.0
        vel = 360.0
        dur = turn_wheel_deg / vel
        _drive_differential(linea, cmd_label, sign * vel, -sign * vel, dur)
        state["angle"] = target_rad
        state["heading"] = _angle_to_heading(target_rad)

    def mover(direccion):
        linea = _caller_line()
        if not isinstance(direccion, str) or direccion not in DIR_ANGLES:
            raise ValueError(f"Dirección inválida '{direccion}'. Usa norte, sur, este u oeste.")
        _rotate_to_angle(DIR_ANGLES[direccion], linea, f'mover("{direccion}") [alinear]')
        deg_one_cell = (CELL_SIZE_CM / WHEEL_CIRC_CM) * 360.0
        _drive_differential(linea, f'mover("{direccion}")', 360.0, 360.0, deg_one_cell / 360.0)

    def avanzar(pasos=1):
        linea = _caller_line()
        for _ in range(int(pasos)):
            deg_one_cell = (CELL_SIZE_CM / WHEEL_CIRC_CM) * 360.0
            _drive_differential(linea, "avanzar()", 360.0, 360.0, deg_one_cell / 360.0)

    def girar_derecha():
        linea = _caller_line()
        _drive_differential(linea, "girar_derecha()", 360.0, -360.0, 180.0 / 360.0)

    def girar_izquierda():
        linea = _caller_line()
        _drive_differential(linea, "girar_izquierda()", -360.0, 360.0, 180.0 / 360.0)

    def recoger():
        linea = _caller_line()
        if math.hypot(state["x"] - module_pos[1], state["y"] - module_pos[0]) > 0.62 or state["moduleState"] != "disponible":
            reason = f"No hay módulo disponible en ({state['row']}, {state['col']})."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "recoger()", "recoger", None, False, reason, [state["row"], state["col"]])
            raise _LabStopSignal()
        _run_claw_motor(linea, "recoger()", 90.0, 300.0)

    def entregar():
        linea = _caller_line()
        if state["moduleState"] != "a bordo" or math.hypot(state["x"] - delivery_pos[1], state["y"] - delivery_pos[0]) > 0.62:
            reason = f"No se cumplen las condiciones de entrega en ({state['row']}, {state['col']})."
            state["missionStatus"] = "error"
            state["errorDetail"] = reason
            state["errorLine"] = linea
            _push_step(linea, "entregar()", "entregar", None, False, reason, [state["row"], state["col"]])
            raise _LabStopSignal()
        _run_claw_motor(linea, "entregar()", 0.0, 300.0)

    def abrir_garra():
        _run_claw_motor(_caller_line(), "abrir_garra()", 0.0, 300.0)

    def cerrar_garra():
        _run_claw_motor(_caller_line(), "cerrar_garra()", 90.0, 300.0)

    def posicion():
        return (state["row"], state["col"])

    def energia():
        return state["energy"]

    def estado_modulo():
        return state["moduleState"]

    def estado_garra():
        return state["clawState"]

    def hay_obstaculo(direccion=None):
        if direccion is None:
            return _raycast_cm() < 16.0
        if direccion not in DIRECCIONES:
            return True
        dr, dc = DIRECCIONES[direccion]
        nr, nc = state["row"] + dr, state["col"] + dc
        return not (1 <= nr <= rows and 1 <= nc <= cols) or (nr, nc) in obstacles

    def distancia(direccion=None):
        if direccion is None:
            return int(_raycast_cm() // CELL_SIZE_CM)
        if direccion not in DIRECCIONES:
            return 0
        dr, dc = DIRECCIONES[direccion]
        d = 0
        nr, nc = state["row"] + dr, state["col"] + dc
        while 1 <= nr <= rows and 1 <= nc <= cols and (nr, nc) not in obstacles:
            d += 1
            nr += dr
            nc += dc
        return d

    def mapa():
        grid = []
        for r in range(1, rows + 1):
            row_cells = []
            for c in range(1, cols + 1):
                if (r, c) in obstacles:
                    row_cells.append("X")
                elif (r, c) == (int(round(module_pos[0])), int(round(module_pos[1]))) and state["moduleState"] == "disponible":
                    row_cells.append("M")
                elif (r, c) == (int(round(delivery_pos[0])), int(round(delivery_pos[1]))):
                    row_cells.append("E")
                elif (r, c) == (state["row"], state["col"]):
                    row_cells.append("R")
                else:
                    row_cells.append(".")
            grid.append(row_cells)
        return grid

    # =========================================================================
    # REAL SPIKE PRIME API #1: SPIKE App 3 (hub, motor, motor_pair, runloop...)
    # =========================================================================
    port_mod = types.ModuleType("hub.port")
    for pname in ("A", "B", "C", "D", "E", "F"):
        setattr(port_mod, pname, pname)

    class _LightMatrix:
        def write(self, text):
            state["hubMatrixText"] = str(text)
            print(f"[HUB LED] {text}")
        def show_image(self, img):
            state["hubMatrixText"] = str(img)
        def clear(self):
            state["hubMatrixText"] = ""

    class _MotionSensor:
        def reset_yaw(self, angle=0):
            state["yawOffsetDeg"] = math.degrees(state["angle"]) - (angle / 10.0)
        def tilt_angles(self):
            # Returns decidegrees (yaw, pitch, roll) like real SPIKE App 3 hub
            return (int(round(_gyro_deg() * 10)), 0, 0)

    class _Sound:
        def beep(self, freq=440, duration=200):
            pass

    hub_mod = types.ModuleType("hub")
    hub_mod.port = port_mod
    hub_mod.light_matrix = _LightMatrix()
    hub_mod.motion_sensor = _MotionSensor()
    hub_mod.sound = _Sound()
    sys.modules["hub"] = hub_mod
    sys.modules["hub.port"] = port_mod

    def _steering_wheels(steering, base_vel):
        s = max(-100.0, min(100.0, float(steering)))
        if s == 0:
            return base_vel, base_vel
        if s > 0:
            return base_vel, base_vel * (1.0 - s / 50.0)
        return base_vel * (1.0 + s / 50.0), base_vel

    motor_mod = types.ModuleType("motor")
    async def _m_run_for_degrees(p, degrees, velocity=360):
        linea = _caller_line()
        if str(p) == ports_cfg["claw_motor"]:
            _run_claw_motor(linea, f"motor.run_for_degrees(port.{p}, {degrees})", state["clawAngle"] + float(degrees), velocity)
        else:
            dur = abs(float(degrees)) / max(30.0, abs(float(velocity)))
            sgn = 1.0 if float(degrees) >= 0 else -1.0
            v = sgn * abs(float(velocity))
            if str(p) == ports_cfg["left_motor"]:
                _drive_differential(linea, f"motor(port.{p}, {degrees}°)", v, 0.0, dur)
            else:
                _drive_differential(linea, f"motor(port.{p}, {degrees}°)", 0.0, v, dur)

    async def _m_run_to_abs(p, pos, velocity=360):
        linea = _caller_line()
        if str(p) == ports_cfg["claw_motor"]:
            _run_claw_motor(linea, f"motor.run_to_absolute_position(port.{p}, {pos})", float(pos), velocity)

    async def _m_run_for_time(p, duration_ms, velocity=360):
        await _m_run_for_degrees(p, float(velocity) * (float(duration_ms) / 1000.0), velocity)

    def _m_rel_pos(p):
        if str(p) == ports_cfg["claw_motor"]:
            return int(round(state["clawAngle"]))
        return int(round(state["wheelPhase"] * 18.0))

    def _m_stop(p):
        pass

    motor_mod.run_for_degrees = _m_run_for_degrees
    motor_mod.run_to_absolute_position = _m_run_to_abs
    motor_mod.run_for_time = _m_run_for_time
    motor_mod.relative_position = _m_rel_pos
    motor_mod.reset_relative_position = lambda p, pos=0: None
    motor_mod.stop = _m_stop
    sys.modules["motor"] = motor_mod

    motor_pair_mod = types.ModuleType("motor_pair")
    motor_pair_mod.PAIR_1 = 0
    motor_pair_mod.PAIR_2 = 1
    motor_pair_mod.PAIR_3 = 2

    def _mp_pair(pair, left_port, right_port):
        ports_cfg["left_motor"] = str(left_port)
        ports_cfg["right_motor"] = str(right_port)
        ports_cfg["pair"] = (str(left_port), str(right_port))

    async def _mp_move_for_degrees(pair, degrees, steering, velocity=360):
        linea = _caller_line()
        deg = float(degrees)
        vel = max(30.0, abs(float(velocity))) * (1.0 if deg >= 0 else -1.0)
        vl, vr = _steering_wheels(steering, vel)
        dur = abs(deg) / max(30.0, abs(float(velocity)))
        _drive_differential(linea, f"motor_pair.move_for_degrees({degrees}°, st={steering})", vl, vr, dur)

    async def _mp_move_for_time(pair, duration_ms, steering, velocity=360):
        linea = _caller_line()
        vl, vr = _steering_wheels(steering, float(velocity))
        _drive_differential(linea, f"motor_pair.move_for_time({duration_ms}ms)", vl, vr, float(duration_ms) / 1000.0)

    async def _mp_move_tank_for_degrees(pair, degrees, left_velocity, right_velocity):
        linea = _caller_line()
        max_v = max(abs(float(left_velocity)), abs(float(right_velocity)), 30.0)
        dur = abs(float(degrees)) / max_v
        sgn = 1.0 if float(degrees) >= 0 else -1.0
        _drive_differential(linea, f"motor_pair.move_tank_for_degrees({degrees}°)", sgn * float(left_velocity), sgn * float(right_velocity), dur)

    async def _mp_move_tank_for_time(pair, left_velocity, right_velocity, duration_ms):
        linea = _caller_line()
        _drive_differential(linea, f"motor_pair.move_tank_for_time({duration_ms}ms)", float(left_velocity), float(right_velocity), float(duration_ms) / 1000.0)

    motor_pair_mod.pair = _mp_pair
    motor_pair_mod.unpair = lambda pair: None
    motor_pair_mod.move_for_degrees = _mp_move_for_degrees
    motor_pair_mod.move_for_time = _mp_move_for_time
    motor_pair_mod.move_tank_for_degrees = _mp_move_tank_for_degrees
    motor_pair_mod.move_tank_for_time = _mp_move_tank_for_time
    motor_pair_mod.stop = lambda pair: None
    sys.modules["motor_pair"] = motor_pair_mod

    dist_mod = types.ModuleType("distance_sensor")
    dist_mod.distance = lambda p: int(round(_raycast_cm() * 10.0))  # millimeters in SPIKE App 3
    sys.modules["distance_sensor"] = dist_mod

    color_mod = types.ModuleType("color_sensor")
    def _detect_color_name():
        r, c = state["row"], state["col"]
        if state["moduleState"] == "disponible" and (r, c) == (int(round(module_pos[0])), int(round(module_pos[1]))):
            return "yellow"
        if (r, c) == (int(round(delivery_pos[0])), int(round(delivery_pos[1]))):
            return "green"
        if (r, c) == tuple(scenario["start"]):
            return "blue"
        return "black"
    color_mod.color = lambda p: _detect_color_name()
    sys.modules["color_sensor"] = color_mod

    runloop_mod = types.ModuleType("runloop")
    def _rl_run(coro):
        try:
            while True:
                coro.send(None)
        except StopIteration as stop:
            return stop.value
    async def _rl_sleep_ms(ms):
        return None
    runloop_mod.run = _rl_run
    runloop_mod.sleep_ms = _rl_sleep_ms
    sys.modules["runloop"] = runloop_mod

    # =========================================================================
    # REAL SPIKE PRIME API #2: Classic spike module (PrimeHub, MotorPair...)
    # =========================================================================
    class PrimeHub:
        def __init__(self):
            self.light_matrix = _LightMatrix()
            class _LegacyMotion:
                def reset_yaw_angle(self):
                    state["yawOffsetDeg"] = math.degrees(state["angle"])
                def get_yaw_angle(self):
                    return int(round(_gyro_deg()))
            self.motion_sensor = _LegacyMotion()
            self.speaker = _Sound()

    class Motor:
        def __init__(self, port):
            self.port = str(port).upper()
            self._default_speed = 50
        def set_default_speed(self, speed):
            self._default_speed = float(speed)
        def get_position(self):
            if self.port == ports_cfg["claw_motor"]:
                return int(round(state["clawAngle"]))
            return int(round(state["wheelPhase"] * 18.0))
        def run_for_degrees(self, degrees, speed=None):
            linea = _caller_line()
            spd = self._default_speed if speed is None else float(speed)
            vel = abs(spd) * 7.2 if abs(spd) > 0 else 300.0
            if self.port == ports_cfg["claw_motor"]:
                _run_claw_motor(linea, f"Motor('{self.port}').run_for_degrees({degrees})", state["clawAngle"] + float(degrees), vel)
            else:
                dur = abs(float(degrees)) / max(30.0, vel)
                sgn = 1.0 if float(degrees) >= 0 else -1.0
                if self.port == ports_cfg["left_motor"]:
                    _drive_differential(linea, f"Motor('{self.port}').run_for_degrees({degrees})", sgn * vel, 0.0, dur)
                else:
                    _drive_differential(linea, f"Motor('{self.port}').run_for_degrees({degrees})", 0.0, sgn * vel, dur)
        def run_for_rotations(self, rotations, speed=None):
            self.run_for_degrees(float(rotations) * 360.0, speed=speed)
        def run_to_position(self, degrees, direction='shortest path', speed=None):
            linea = _caller_line()
            spd = self._default_speed if speed is None else float(speed)
            vel = abs(spd) * 7.2 if abs(spd) > 0 else 300.0
            if self.port == ports_cfg["claw_motor"]:
                _run_claw_motor(linea, f"Motor('{self.port}').run_to_position({degrees})", float(degrees), vel)

    class MotorPair:
        def __init__(self, left_port, right_port):
            self.left_port = str(left_port).upper()
            self.right_port = str(right_port).upper()
            ports_cfg["left_motor"] = self.left_port
            ports_cfg["right_motor"] = self.right_port
            self._default_speed = 50.0
            self._motor_rot_cm = WHEEL_CIRC_CM
        def set_default_speed(self, speed):
            self._default_speed = float(speed)
        def set_motor_rotation(self, amount=17.6, unit='cm'):
            if unit == 'cm':
                self._motor_rot_cm = float(amount)
        def move(self, amount, unit='cm', steering=0, speed=None):
            linea = _caller_line()
            spd = self._default_speed if speed is None else float(speed)
            vel = max(30.0, abs(spd) * 7.2) * (1.0 if float(amount) >= 0 else -1.0)
            vl, vr = _steering_wheels(steering, vel)
            amt = abs(float(amount))
            if unit == 'cm':
                deg = (amt / self._motor_rot_cm) * 360.0
                dur = deg / max(30.0, abs(vel))
            elif unit == 'rotations':
                dur = (amt * 360.0) / max(30.0, abs(vel))
            elif unit == 'degrees':
                dur = amt / max(30.0, abs(vel))
            elif unit == 'seconds':
                dur = amt
            else:
                raise ValueError(f"Unidad no soportada: {unit}")
            _drive_differential(linea, f"MotorPair.move({amount}, '{unit}', st={steering})", vl, vr, dur)

        def move_tank(self, amount, unit='cm', left_speed=None, right_speed=None):
            linea = _caller_line()
            ls = self._default_speed if left_speed is None else float(left_speed)
            rs = self._default_speed if right_speed is None else float(right_speed)
            vl = ls * 7.2
            vr = rs * 7.2
            max_v = max(abs(vl), abs(vr), 30.0)
            amt = abs(float(amount))
            sgn = 1.0 if float(amount) >= 0 else -1.0
            if unit == 'cm':
                deg = (amt / self._motor_rot_cm) * 360.0
                dur = deg / max_v
            elif unit == 'rotations':
                dur = (amt * 360.0) / max_v
            elif unit == 'degrees':
                dur = amt / max_v
            elif unit == 'seconds':
                dur = amt
            else:
                raise ValueError(f"Unidad no soportada: {unit}")
            _drive_differential(linea, f"MotorPair.move_tank({amount}, '{unit}', L={ls}, R={rs})", sgn * vl, sgn * vr, dur)

        def stop(self):
            pass

    class DistanceSensor:
        def __init__(self, port):
            self.port = str(port).upper()
        def get_distance_cm(self):
            return _raycast_cm()
        def get_distance_percentage(self):
            return min(100, int(round(_raycast_cm())))

    class ColorSensor:
        def __init__(self, port):
            self.port = str(port).upper()
        def get_color(self):
            return _detect_color_name()

    spike_mod = types.ModuleType("spike")
    spike_mod.PrimeHub = PrimeHub
    spike_mod.Motor = Motor
    spike_mod.MotorPair = MotorPair
    spike_mod.DistanceSensor = DistanceSensor
    spike_mod.ColorSensor = ColorSensor
    spike_control_mod = types.ModuleType("spike.control")
    spike_control_mod.wait_for_seconds = lambda s: None
    spike_mod.control = spike_control_mod
    sys.modules["spike"] = spike_mod
    sys.modules["spike.control"] = spike_control_mod

    # =========================================================================
    # Also keep spike_orbital wrapper for high-level convenience
    # =========================================================================
    class Garra:
        def abrir(self): abrir_garra()
        def cerrar(self): cerrar_garra()
        def recoger(self): recoger()
        def entregar(self): entregar()
        def estado(self): return estado_garra()

    class Sensores:
        def posicion(self): return posicion()
        def rumbo(self): return state["heading"]
        def energia(self): return energia()
        def modulo(self): return estado_modulo()
        def posicion_modulo(self): return (int(round(module_pos[0])), int(round(module_pos[1])))
        def posicion_entrega(self): return (int(round(delivery_pos[0])), int(round(delivery_pos[1])))
        def hay_obstaculo(self, direccion=None): return hay_obstaculo(direccion)
        def distancia(self, direccion=None): return distancia(direccion)
        def sonar_cm(self): return _raycast_cm()
        def mapa(self): return mapa()

    class Rover:
        def __init__(self):
            self.garra = Garra()
            self.sensores = Sensores()
        def mover(self, direccion): mover(direccion)
        def avanzar(self, pasos=1): avanzar(pasos)
        def girar_derecha(self): girar_derecha()
        def girar_izquierda(self): girar_izquierda()
        def recoger(self): recoger()
        def entregar(self): entregar()

    orbital_mod = types.ModuleType("spike_orbital")
    orbital_mod.Rover = Rover
    orbital_mod.Garra = Garra
    orbital_mod.Sensores = Sensores
    orbital_mod.mover = mover
    orbital_mod.avanzar = avanzar
    orbital_mod.girar_derecha = girar_derecha
    orbital_mod.girar_izquierda = girar_izquierda
    orbital_mod.recoger = recoger
    orbital_mod.entregar = entregar
    orbital_mod.abrir_garra = abrir_garra
    orbital_mod.cerrar_garra = cerrar_garra
    orbital_mod.posicion = posicion
    orbital_mod.energia = energia
    orbital_mod.estado_modulo = estado_modulo
    orbital_mod.estado_garra = estado_garra
    orbital_mod.hay_obstaculo = hay_obstaculo
    orbital_mod.distancia = distancia
    orbital_mod.mapa = mapa
    sys.modules["spike_orbital"] = orbital_mod

    env = {
        "__name__": "__main__",
        "__builtins__": __builtins__,
        "PrimeHub": PrimeHub,
        "MotorPair": MotorPair,
        "Motor": Motor,
        "DistanceSensor": DistanceSensor,
        "ColorSensor": ColorSensor,
        "Rover": Rover,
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
      this.status = 'idle';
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
