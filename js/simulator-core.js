(function (root) {
  'use strict';

  const DIRECTION_DELTAS = {
    norte: [-1, 0],
    sur: [1, 0],
    oeste: [0, -1],
    este: [0, 1]
  };

  const HEADING_ORDER = ['norte', 'este', 'sur', 'oeste'];

  function cloneScenario(scenario) {
    return {
      ...scenario,
      start: [...scenario.start],
      modulePos: [...scenario.modulePos],
      deliveryPos: [...scenario.deliveryPos],
      obstacles: scenario.obstacles.map((obs) => [obs[0], obs[1]])
    };
  }

  function createInitialState(scenario) {
    const startRow = scenario.start[0];
    const startCol = scenario.start[1];
    return {
      row: startRow,
      col: startCol,
      heading: 'este',
      energy: scenario.energy,
      maxEnergy: scenario.energy,
      moduleState: 'disponible', // 'disponible' | 'a bordo' | 'entregado'
      clawState: 'abierta',      // 'abierta' | 'cerrada' | 'sujetando'
      missionStatus: 'en_curso', // 'en_curso' | 'completada' | 'incompleta' | 'error'
      errorDetail: null,
      errorLine: null,
      visited: [[startRow, startCol]],
      log: []
    };
  }

  function cloneState(state) {
    return {
      ...state,
      visited: state.visited.map((p) => [p[0], p[1]]),
      log: state.log.map((entry) => ({ ...entry }))
    };
  }

  function hasObstacleAt(scenario, row, col) {
    return scenario.obstacles.some((obs) => obs[0] === row && obs[1] === col);
  }

  function isInsideMap(scenario, row, col) {
    return row >= 1 && row <= scenario.rows && col >= 1 && col <= scenario.cols;
  }

  function formatActionLabel(action) {
    if (action.fn === 'mover') {
      return `mover("${action.arg}")`;
    }
    if (action.fn === 'girar') {
      return `girar("${action.arg}")`;
    }
    return `${action.fn}()`;
  }

  function rotateHeading(current, turn) {
    const idx = HEADING_ORDER.indexOf(current);
    const base = idx >= 0 ? idx : 1;
    if (turn === 'derecha') return HEADING_ORDER[(base + 1) % 4];
    if (turn === 'izquierda') return HEADING_ORDER[(base + 3) % 4];
    return current;
  }

  /**
   * Executes a single validated action without mutating the input state.
   * On error, returns the previous position, energy, and module state untouched.
   */
  function executeAction(prevState, scenario, action) {
    const state = cloneState(prevState);
    const label = formatActionLabel(action);

    if (state.missionStatus === 'completada' || state.missionStatus === 'error') {
      return {
        state,
        ok: false,
        stopped: true,
        stepRecord: null
      };
    }

    const fromPos = [state.row, state.col];

    if (action.fn === 'girar') {
      state.heading = rotateHeading(state.heading, action.arg);
      const record = {
        line: action.line,
        command: label,
        fn: 'girar',
        arg: action.arg,
        headingAfter: state.heading,
        ok: true,
        reason: `Gira a la ${action.arg}. Orientación actual: ${state.heading} (0 energía).`,
        fromPos,
        toPos: fromPos,
        energyAfter: state.energy,
        moduleAfter: state.moduleState,
        clawAfter: state.clawState,
        collision: null
      };
      state.log.push(record);
      return { state, ok: true, stopped: false, stepRecord: record };
    }

    if (action.fn === 'mover') {
      const dir = action.arg === 'frente' ? state.heading : action.arg;
      const delta = DIRECTION_DELTAS[dir];
      if (!delta) {
        const reason = `Dirección desconocida: "${action.arg}". Usa norte, sur, este u oeste.`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          arg: dir,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: null
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      if (state.energy <= 0) {
        const reason = `Falta de energía en (${state.row}, ${state.col}). Energía disponible: 0.`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          arg: dir,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: { type: 'energy', targetRow: state.row + delta[0], targetCol: state.col + delta[1] }
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      const nextRow = state.row + delta[0];
      const nextCol = state.col + delta[1];
      state.heading = dir;

      if (!isInsideMap(scenario, nextRow, nextCol)) {
        const reason = `Salida del mapa hacia (${nextRow}, ${nextCol}). El robot permanece en (${state.row}, ${state.col}).`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          arg: dir,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: { type: 'wall', targetRow: nextRow, targetCol: nextCol }
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      if (hasObstacleAt(scenario, nextRow, nextCol)) {
        const reason = `Hay un obstáculo en (${nextRow}, ${nextCol}). El robot permanece en (${state.row}, ${state.col}).`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          arg: dir,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: { type: 'obstacle', targetRow: nextRow, targetCol: nextCol }
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      state.row = nextRow;
      state.col = nextCol;
      state.energy -= 1;
      state.visited.push([nextRow, nextCol]);

      const record = {
        line: action.line,
        command: label,
        fn: action.fn,
        arg: dir,
        headingAfter: state.heading,
        ok: true,
        reason: `Avanza a (${nextRow}, ${nextCol}). Energía restante: ${state.energy}.`,
        fromPos,
        toPos: [nextRow, nextCol],
        energyAfter: state.energy,
        moduleAfter: state.moduleState,
        clawAfter: state.clawState,
        collision: null
      };
      state.log.push(record);
      return { state, ok: true, stopped: false, stepRecord: record };
    }

    if (action.fn === 'recoger') {
      const atModule = state.row === scenario.modulePos[0] && state.col === scenario.modulePos[1];
      if (!atModule) {
        const reason = `No hay módulo en (${state.row}, ${state.col}). Debe estar en (${scenario.modulePos[0]}, ${scenario.modulePos[1]}).`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: null
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      if (state.moduleState !== 'disponible') {
        const reason = `El módulo ya está ${state.moduleState} y no puede recogerse de nuevo.`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: null
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      state.moduleState = 'a bordo';
      state.clawState = 'sujetando';
      const record = {
        line: action.line,
        command: label,
        fn: action.fn,
        headingAfter: state.heading,
        ok: true,
        reason: `Garra sujeta el módulo en (${state.row}, ${state.col}). Estado: a bordo (0 energía).`,
        fromPos,
        toPos: fromPos,
        energyAfter: state.energy,
        moduleAfter: state.moduleState,
        clawAfter: state.clawState,
        collision: null
      };
      state.log.push(record);
      return { state, ok: true, stopped: false, stepRecord: record };
    }

    if (action.fn === 'entregar') {
      const atDelivery = state.row === scenario.deliveryPos[0] && state.col === scenario.deliveryPos[1];
      if (state.moduleState !== 'a bordo') {
        const reason = `El robot está en (${state.row}, ${state.col}) sin el módulo a bordo (estado actual: ${state.moduleState}).`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: null
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      if (!atDelivery) {
        const reason = `No está en la zona de entrega (${scenario.deliveryPos[0]}, ${scenario.deliveryPos[1]}). Posición actual: (${state.row}, ${state.col}).`;
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: null
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }

      state.moduleState = 'entregado';
      state.clawState = 'abierta';
      state.missionStatus = 'completada';
      const record = {
        line: action.line,
        command: label,
        fn: action.fn,
        headingAfter: state.heading,
        ok: true,
        reason: `Módulo entregado en (${state.row}, ${state.col}). Misión finalizada (0 energía).`,
        fromPos,
        toPos: fromPos,
        energyAfter: state.energy,
        moduleAfter: state.moduleState,
        clawAfter: state.clawState,
        collision: null
      };
      state.log.push(record);
      return { state, ok: true, stopped: true, stepRecord: record };
    }

    if (action.fn === 'abrir_garra') {
      if (state.moduleState === 'a bordo') {
        const reason = 'No puedes abrir la garra fuera de la zona de entrega mientras sujetas el módulo.';
        state.missionStatus = 'error';
        state.errorDetail = reason;
        state.errorLine = action.line;
        const record = {
          line: action.line,
          command: label,
          fn: action.fn,
          headingAfter: state.heading,
          ok: false,
          reason,
          fromPos,
          toPos: fromPos,
          energyAfter: state.energy,
          moduleAfter: state.moduleState,
          clawAfter: state.clawState,
          collision: null
        };
        state.log.push(record);
        return { state, ok: false, stopped: true, stepRecord: record };
      }
      state.clawState = 'abierta';
      const record = {
        line: action.line,
        command: label,
        fn: action.fn,
        headingAfter: state.heading,
        ok: true,
        reason: 'Pinzas de la garra abiertas (0 energía).',
        fromPos,
        toPos: fromPos,
        energyAfter: state.energy,
        moduleAfter: state.moduleState,
        clawAfter: state.clawState,
        collision: null
      };
      state.log.push(record);
      return { state, ok: true, stopped: false, stepRecord: record };
    }

    if (action.fn === 'cerrar_garra') {
      if (state.moduleState !== 'a bordo') {
        state.clawState = 'cerrada';
      }
      const record = {
        line: action.line,
        command: label,
        fn: action.fn,
        headingAfter: state.heading,
        ok: true,
        reason: state.moduleState === 'a bordo'
          ? 'La garra ya mantiene sujeto el módulo.'
          : 'Pinzas de la garra cerradas (0 energía).',
        fromPos,
        toPos: fromPos,
        energyAfter: state.energy,
        moduleAfter: state.moduleState,
        clawAfter: state.clawState,
        collision: null
      };
      state.log.push(record);
      return { state, ok: true, stopped: false, stepRecord: record };
    }

    const reason = `Instrucción no soportada: ${action.fn}`;
    state.missionStatus = 'error';
    state.errorDetail = reason;
    state.errorLine = action.line;
    const record = {
      line: action.line,
      command: label,
      fn: action.fn,
      headingAfter: state.heading,
      ok: false,
      reason,
      fromPos,
      toPos: fromPos,
      energyAfter: state.energy,
      moduleAfter: state.moduleState,
      clawAfter: state.clawState,
      collision: null
    };
    state.log.push(record);
    return { state, ok: false, stopped: true, stepRecord: record };
  }

  function buildOutcomeSummary(finalState) {
    const posStr = `(${finalState.row}, ${finalState.col})`;
    const energyStr = `${finalState.energy} ${finalState.energy === 1 ? 'unidad' : 'unidades'} de energía`;

    if (finalState.missionStatus === 'completada') {
      return {
        summaryTitle: 'Misión completada',
        summaryDetail: `Misión completada en ${posStr}, con ${energyStr} y el módulo ${finalState.moduleState}.`
      };
    }

    if (finalState.missionStatus === 'error') {
      return {
        summaryTitle: 'Misión detenida por error',
        summaryDetail: `Misión detenida en la línea ${finalState.errorLine}. ${finalState.errorDetail} Estado final: ${posStr}, ${energyStr} y módulo ${finalState.moduleState}.`
      };
    }

    finalState.missionStatus = 'incompleta';
    return {
      summaryTitle: 'Misión incompleta',
      summaryDetail: `Misión incompleta: el programa terminó sin entregar el módulo. El robot quedó en ${posStr}, con ${energyStr} y el módulo ${finalState.moduleState}.`
    };
  }

  function runValidatedActions(scenario, actions) {
    let state = createInitialState(scenario);
    const steps = [];

    for (const action of actions) {
      const res = executeAction(state, scenario, action);
      state = res.state;
      if (res.stepRecord) {
        steps.push(res.stepRecord);
      }
      if (res.stopped) {
        break;
      }
    }

    const summary = buildOutcomeSummary(state);
    return {
      finalState: state,
      steps,
      summaryTitle: summary.summaryTitle,
      summaryDetail: summary.summaryDetail,
      errorLine: state.errorLine
    };
  }

  const api = {
    DIRECTION_DELTAS,
    HEADING_ORDER,
    cloneScenario,
    createInitialState,
    cloneState,
    hasObstacleAt,
    isInsideMap,
    executeAction,
    buildOutcomeSummary,
    runValidatedActions
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SimApp = root.SimApp || {};
    root.SimApp.Core = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
