import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { SCENARIOS, OFFICIAL_CASES, LAB_EXAMPLES } = require('../js/scenarios.js');
const Core = require('../js/simulator-core.js');
const PyEngine = require('../js/python-engine.js');

function runPythonValidator(code) {
  const script = `${PyEngine.PYTHON_AST_VALIDATOR_CODE}\nimport sys\nprint(validar_codigo_oficial(sys.stdin.read()))`;
  const stdout = execFileSync('python', ['-c', script], {
    input: code,
    encoding: 'utf8'
  });
  return JSON.parse(stdout.trim());
}

function runPythonLab(code, scenario) {
  const script = `${PyEngine.PYTHON_LAB_RUNNER_CODE}\nprint(ejecutar_codigo_laboratorio(${JSON.stringify(code)}, ${JSON.stringify(JSON.stringify(scenario))}))`;
  const stdout = execFileSync('python', ['-'], {
    input: script,
    encoding: 'utf8'
  });
  return JSON.parse(stdout.trim());
}

function runOfficialEndToEnd(code, scenario = SCENARIOS.oficial) {
  const val = runPythonValidator(code);
  if (!val.ok) {
    return { phase: 'validacion', validation: val, state: Core.createInitialState(scenario) };
  }
  const res = Core.runValidatedActions(scenario, val.actions);
  return { phase: 'ejecucion', validation: val, ...res };
}

console.log('=== Verificando los 6 casos oficiales + caso adicional con Python ast.parse real ===');

// Caso 1: Entrega exitosa
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'exito');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'ejecucion');
  assert.equal(out.summaryTitle, 'Misión completada');
  assert.equal(out.finalState.row, 3);
  assert.equal(out.finalState.col, 4);
  assert.equal(out.finalState.energy, 3);
  assert.equal(out.finalState.moduleState, 'entregado');
  console.log('PASS Caso 1: Entrega exitosa -> (3,4), energía 3, entregado');
}

// Caso 2: Choque con obstáculo
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'obstaculo');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'ejecucion');
  assert.equal(out.summaryTitle, 'Misión detenida por error');
  assert.equal(out.errorLine, 4);
  assert.equal(out.finalState.row, 1);
  assert.equal(out.finalState.col, 3);
  assert.equal(out.finalState.energy, 6);
  assert.equal(out.finalState.moduleState, 'a bordo');
  assert.match(out.summaryDetail, /obstáculo en \(2, 3\)/i);
  console.log('PASS Caso 2: Choque con obstáculo -> línea 4, (1,3), energía 6, a bordo');
}

// Caso 3: Salida del mapa
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'limite');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'ejecucion');
  assert.equal(out.summaryTitle, 'Misión detenida por error');
  assert.equal(out.errorLine, 1);
  assert.equal(out.finalState.row, 1);
  assert.equal(out.finalState.col, 1);
  assert.equal(out.finalState.energy, 8);
  assert.equal(out.finalState.moduleState, 'disponible');
  assert.match(out.summaryDetail, /Salida del mapa/i);
  console.log('PASS Caso 3: Salida del mapa -> línea 1, (1,1), energía 8, disponible');
}

// Caso 4: Entrega sin carga
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'carga');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'ejecucion');
  assert.equal(out.summaryTitle, 'Misión detenida por error');
  assert.equal(out.errorLine, 6);
  assert.equal(out.finalState.row, 3);
  assert.equal(out.finalState.col, 4);
  assert.equal(out.finalState.energy, 3);
  assert.equal(out.finalState.moduleState, 'disponible');
  console.log('PASS Caso 4: Entrega sin carga -> línea 6, (3,4), energía 3, disponible');
}

// Caso 5: Energía agotada
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'energia');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'ejecucion');
  assert.equal(out.summaryTitle, 'Misión detenida por error');
  assert.equal(out.errorLine, 9);
  assert.equal(out.finalState.row, 1);
  assert.equal(out.finalState.col, 1);
  assert.equal(out.finalState.energy, 0);
  assert.equal(out.finalState.moduleState, 'disponible');
  assert.match(out.summaryDetail, /Falta de energía/i);
  console.log('PASS Caso 5: Energía agotada -> línea 9, (1,1), energía 0, disponible');
}

// Caso 6: Instrucción desconocida (fase de validación, estado inicial intacto)
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'codigo');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'validacion');
  assert.equal(out.validation.ok, false);
  assert.equal(out.validation.line, 2);
  assert.equal(out.state.row, 1);
  assert.equal(out.state.col, 1);
  assert.equal(out.state.energy, 8);
  assert.equal(out.state.moduleState, 'disponible');
  console.log('PASS Caso 6: Instrucción desconocida -> línea 2 rechazada, estado inicial intacto');
}

// Caso 7 adicional: Misión incompleta
{
  const c = OFFICIAL_CASES.find((x) => x.id === 'incompleta');
  const out = runOfficialEndToEnd(c.code);
  assert.equal(out.phase, 'ejecucion');
  assert.equal(out.summaryTitle, 'Misión incompleta');
  assert.equal(out.finalState.row, 1);
  assert.equal(out.finalState.col, 2);
  assert.equal(out.finalState.energy, 7);
  assert.equal(out.finalState.moduleState, 'disponible');
  console.log('PASS Caso 7: Misión incompleta -> (1,2), energía 7, disponible');
}

console.log('\n=== Verificando reglas estrictas de ast.parse y casos borde ===');

// Rechazar argumentos con nombre
{
  const out = runOfficialEndToEnd('mover(direccion="este")');
  assert.equal(out.phase, 'validacion');
  assert.equal(out.validation.line, 1);
  assert.match(out.validation.reason, /argumentos con nombre/i);
}

// Rechazar dirección inválida
{
  const out = runOfficialEndToEnd('mover("este")\nmover("arriba")');
  assert.equal(out.phase, 'validacion');
  assert.equal(out.validation.line, 2);
}

// Rechazar argumentos en recoger()
{
  const out = runOfficialEndToEnd('recoger(1)');
  assert.equal(out.phase, 'validacion');
  assert.equal(out.validation.line, 1);
}

// Rechazar sentencias de control en Modo Oficial
{
  const out = runOfficialEndToEnd('mover("este")\nfor i in range(2):\n    mover("sur")');
  assert.equal(out.phase, 'validacion');
  assert.equal(out.validation.line, 2);
}

// Rechazar error de sintaxis Python
{
  const out = runOfficialEndToEnd('mover("este"\nrecoger()');
  assert.equal(out.phase, 'validacion');
  assert.equal(out.validation.ok, false);
}

// Paridad del respaldo JS offline
{
  for (const c of OFFICIAL_CASES) {
    const pyVal = runPythonValidator(c.code);
    const jsVal = PyEngine.validateOfficialFallbackJS(c.code);
    assert.equal(jsVal.ok, pyVal.ok, `Paridad ok para ${c.id}`);
    if (pyVal.ok) {
      assert.deepEqual(jsVal.actions, pyVal.actions, `Paridad actions para ${c.id}`);
    } else {
      assert.equal(jsVal.line, pyVal.line, `Paridad line para ${c.id}`);
    }
  }
}
console.log('PASS Reglas estrictas AST y paridad respaldo JS');

console.log('\n=== Verificando los programas reales de SPIKE Prime (Hub + Motores + Sensores) ===');
for (const ex of LAB_EXAMPLES) {
  const sc = SCENARIOS[ex.scenarioId];
  const res = runPythonLab(ex.code, sc);
  assert.equal(res.ok, true, `SPIKE ok para ${ex.id}`);
  if (ex.expectedStatus === 'incompleta') {
    const summary = Core.buildOutcomeSummary(res.finalState);
    assert.equal(summary.summaryTitle, 'Misión incompleta', `SPIKE incompleta para ${ex.id}`);
  } else {
    assert.equal(res.finalState.missionStatus, 'completada', `SPIKE completada para ${ex.id}: ${res.finalState.errorDetail}`);
    assert.equal(res.finalState.moduleState, 'entregado', `SPIKE entregado para ${ex.id}`);
  }
  console.log(`PASS ${ex.label} -> (${res.finalState.row},${res.finalState.col}), energía ${res.finalState.energy}`);
}

console.log('\nTodas las verificaciones pasaron correctamente.');
