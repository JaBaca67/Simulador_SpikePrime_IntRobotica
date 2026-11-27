(function () {
  'use strict';

  const { SCENARIOS, OFFICIAL_CASES, LAB_EXAMPLES } = window.SimApp.Scenarios;
  const Core = window.SimApp.Core;
  const { PythonEngine } = window.SimApp.PythonEngine;
  const { PhysicsWorld } = window.SimApp.Physics;
  const { ArenaRenderer } = window.SimApp.Renderer;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const SNIPPETS = {
    move: 'motores.move(20, "cm", speed=50)\n',
    turn: 'motores.move_tank(180, "degrees", left_speed=40, right_speed=-40)\n',
    claw: 'garra.run_for_degrees(90, speed=40)   # Cerrar / recoger\n# garra.run_for_degrees(-90, speed=40) # Abrir / entregar\n',
    sonar: 'while sonar.get_distance_cm() > 22:\n    motores.move(20, "cm", speed=50)\nprint("Obstáculo a:", sonar.get_distance_cm(), "cm")\n'
  };

  const appState = {
    mode: 'laboratorio',
    scenarioId: 'oficial',
    scenario: Core.cloneScenario(SCENARIOS.oficial),
    simState: Core.createInitialState(SCENARIOS.oficial),
    isRunning: false,
    manualClawBusy: false,
    stepSession: null,
    activeLine: null,
    errorLine: null,
    editTool: 'obstacle',
    expectedText: LAB_EXAMPLES[0].expected,
    manualMode: false,
    manualKeys: { up: false, down: false, left: false, right: false },
    gameMode: false,
    drawerOpen: false
  };

  const el = {
    scenarioTabs: document.querySelectorAll('.sc-tab'),
    modeOficialBtn: document.getElementById('mode-oficial-btn'),
    modeLabBtn: document.getElementById('mode-lab-btn'),
    fullscreenBtn: document.getElementById('fullscreen-btn'),
    gameHudBar: document.getElementById('game-hud-bar'),
    gameScenarioSelect: document.getElementById('game-scenario-select'),
    gameModeBtn: document.getElementById('game-mode-btn'),
    gameRunBtn: document.getElementById('game-run-btn'),
    gameStepBtn: document.getElementById('game-step-btn'),
    gameResetBtn: document.getElementById('game-reset-btn'),
    gameManualBtn: document.getElementById('game-manual-btn'),
    gameCodeBtn: document.getElementById('game-code-btn'),
    exitFullscreenBtn: document.getElementById('exit-fullscreen-btn'),
    closeDrawerBtn: document.getElementById('close-drawer-btn'),
    gameToast: document.getElementById('game-toast'),
    gameToastTitle: document.getElementById('game-toast-title'),
    gameToastDetail: document.getElementById('game-toast-detail'),
    telePos: document.getElementById('tele-pos'),
    teleEnergyText: document.getElementById('tele-energy-text'),
    teleEnergyBar: document.getElementById('tele-energy-bar'),
    teleModule: document.getElementById('tele-module'),
    teleClaw: document.getElementById('tele-claw'),
    telePhysics: document.getElementById('tele-physics'),
    canvas: document.getElementById('arena-canvas'),
    speedSelect: document.getElementById('speed-select'),
    manualToggleBtn: document.getElementById('manual-toggle-btn'),
    manualBar: document.getElementById('manual-bar'),
    manualGrabBtn: document.getElementById('manual-grab-btn'),
    manualClawToggle: document.getElementById('manual-claw-toggle'),
    mapEditorBar: document.getElementById('map-editor-bar'),
    randomMapBtn: document.getElementById('random-map-btn'),
    customEnergyInput: document.getElementById('custom-energy-input'),
    presetSelect: document.getElementById('preset-select'),
    loadPresetBtn: document.getElementById('load-preset-btn'),
    snippetBar: document.getElementById('snippet-bar'),
    loadBasicBtn: document.getElementById('load-basic-btn'),
    clearCodeBtn: document.getElementById('clear-code-btn'),
    editorGutter: document.getElementById('editor-gutter'),
    editorHighlights: document.getElementById('editor-highlights'),
    codeEditor: document.getElementById('code-editor'),
    runBtn: document.getElementById('run-btn'),
    stepBtn: document.getElementById('step-btn'),
    resetBtn: document.getElementById('reset-btn'),
    apiToggleBtn: document.getElementById('api-toggle-btn'),
    apiQuick: document.getElementById('api-quick'),
    apiReference: document.getElementById('api-reference'),
    outcomeBanner: document.getElementById('outcome-banner'),
    outcomeTitle: document.getElementById('outcome-title'),
    outcomeDetail: document.getElementById('outcome-detail'),
    expectedBox: document.getElementById('expected-box'),
    expectedText: document.getElementById('expected-text'),
    labStdoutBox: document.getElementById('lab-stdout-box'),
    labStdoutPre: document.getElementById('lab-stdout-pre'),
    logCount: document.getElementById('log-count'),
    logTbody: document.getElementById('log-tbody'),
    textMapPre: document.getElementById('text-map-pre'),
    dockTabs: document.querySelectorAll('.dock-tab'),
    dockPanels: document.querySelectorAll('.dock-panel'),
    runSuiteBtn: document.getElementById('run-suite-btn'),
    suiteList: document.getElementById('suite-list')
  };

  const pythonEngine = new PythonEngine();
  const physics = new PhysicsWorld(appState.scenario, appState.simState);
  const renderer = new ArenaRenderer(el.canvas);

  el.codeEditor.value = LAB_EXAMPLES[0].code;

  function blurActiveButton() {
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
      document.activeElement.blur();
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  const PY_KEYWORDS = new Set([
    'from', 'import', 'def', 'class', 'async', 'await', 'for', 'while', 'if', 'elif', 'else',
    'return', 'in', 'not', 'and', 'or', 'True', 'False', 'None', 'raise', 'try', 'except'
  ]);
  const ROBOT_API = new Set([
    'spike', 'PrimeHub', 'MotorPair', 'Motor', 'DistanceSensor', 'ColorSensor',
    'hub', 'port', 'light_matrix', 'motion_sensor', 'motor', 'motor_pair', 'distance_sensor', 'color_sensor', 'runloop',
    'move', 'move_tank', 'move_for_degrees', 'move_tank_for_degrees', 'run_for_degrees', 'run_to_position',
    'get_distance_cm', 'get_yaw_angle', 'reset_yaw_angle', 'get_color',
    'Rover', 'Garra', 'Sensores', 'spike_orbital', 'mover', 'avanzar', 'girar_derecha',
    'girar_izquierda', 'recoger', 'entregar', 'abrir_garra', 'cerrar_garra'
  ]);
  const PY_BUILTINS = new Set(['print', 'range', 'len', 'int', 'str', 'list', 'dict', 'set', 'deque']);

  function highlightPythonLine(line) {
    if (!line) return '&nbsp;';
    const tokens = [];
    const regex = /(#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/gm;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(escapeHtml(line.slice(lastIndex, match.index)));
      }
      if (match[1]) {
        tokens.push(`<span class="tok-com">${escapeHtml(match[1])}</span>`);
      } else if (match[2]) {
        tokens.push(`<span class="tok-str">${escapeHtml(match[2])}</span>`);
      } else if (match[3]) {
        tokens.push(`<span class="tok-num">${escapeHtml(match[3])}</span>`);
      } else if (match[4]) {
        const word = match[4];
        if (PY_KEYWORDS.has(word)) {
          tokens.push(`<span class="tok-kw">${escapeHtml(word)}</span>`);
        } else if (ROBOT_API.has(word)) {
          tokens.push(`<span class="tok-api">${escapeHtml(word)}</span>`);
        } else if (PY_BUILTINS.has(word)) {
          tokens.push(`<span class="tok-fn">${escapeHtml(word)}</span>`);
        } else {
          tokens.push(escapeHtml(word));
        }
      }
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < line.length) {
      tokens.push(escapeHtml(line.slice(lastIndex)));
    }
    return tokens.join('');
  }

  function renderEditorOverlay() {
    const lines = el.codeEditor.value.split('\n');
    const count = Math.max(lines.length, 1);
    let gutterHtml = '';
    let hlHtml = '';

    for (let i = 0; i < count; i += 1) {
      const lineNum = i + 1;
      const isErr = appState.errorLine === lineNum;
      const isAct = !isErr && appState.activeLine === lineNum;
      const cls = isErr ? ' is-error' : isAct ? ' is-active' : '';
      gutterHtml += `<div class="gutter-line${cls}">${lineNum}</div>`;
      hlHtml += `<div class="hl-line${cls}">${highlightPythonLine(lines[i] || '')}</div>`;
    }

    el.editorGutter.innerHTML = gutterHtml;
    el.editorHighlights.innerHTML = hlHtml;
    syncEditorScroll();
  }

  function syncEditorScroll() {
    el.editorGutter.scrollTop = el.codeEditor.scrollTop;
    el.editorHighlights.scrollTop = el.codeEditor.scrollTop;
    el.editorHighlights.scrollLeft = el.codeEditor.scrollLeft;
  }

  function updateApiReference() {
    if (appState.mode === 'oficial') {
      el.snippetBar.hidden = true;
      el.gameModeBtn.textContent = 'Rúbrica AST';
      el.apiReference.innerHTML =
        '<strong>Modo Rúbrica AST:</strong> Solo llamadas directas a ' +
        '<code>mover("norte"|"sur"|"este"|"oeste")</code>, <code>recoger()</code> y <code>entregar()</code>. ' +
        'Validado con <code>ast.parse()</code> antes de mover el rover.';
    } else {
      el.snippetBar.hidden = false;
      el.gameModeBtn.textContent = 'Python 3 Real';
      el.apiReference.innerHTML =
        '<strong>SPIKE Prime Clásico:</strong> <code>from spike import PrimeHub, MotorPair, Motor, DistanceSensor, ColorSensor</code> · ' +
        '<code>motores.move(20, "cm")</code>, <code>motores.move_tank(180, "degrees", left_speed=40, right_speed=-40)</code>, <code>garra.run_for_degrees(90)</code>, <code>sonar.get_distance_cm()</code>.<br>' +
        '<strong>SPIKE App 3:</strong> <code>from hub import port, light_matrix, motion_sensor</code> + <code>import motor, motor_pair, distance_sensor, runloop</code>.';
    }
  }

  function updateTelemetry() {
    const s = appState.simState;
    el.telePos.textContent = `(${s.row}, ${s.col})`;
    el.teleEnergyText.textContent = `${s.energy} / ${s.maxEnergy}`;
    el.teleModule.textContent = s.moduleState;
    el.teleModule.dataset.state = s.moduleState;
    el.teleClaw.textContent = s.clawState;

    const segCount = Math.min(s.maxEnergy, 20);
    const activeSegs = s.maxEnergy > 0 ? Math.round((s.energy / s.maxEnergy) * segCount) : 0;
    const isLow = s.energy <= 2 && s.energy > 0;
    let segHtml = '';
    for (let i = 0; i < segCount; i += 1) {
      const cls = i < activeSegs ? (isLow ? 'energy-seg is-low' : 'energy-seg is-on') : 'energy-seg';
      segHtml += `<span class="${cls}"></span>`;
    }
    el.teleEnergyBar.innerHTML = segHtml;
  }

  function renderTextMap() {
    const sc = appState.scenario;
    const st = appState.simState;
    const obsSet = new Set(sc.obstacles.map((o) => `${o[0]},${o[1]}`));
    const lines = [];

    const colHeader = ['F\\C'];
    for (let c = 1; c <= sc.cols; c += 1) colHeader.push(String(c).padStart(2, ' '));
    lines.push(colHeader.join(' '));

    for (let r = 1; r <= sc.rows; r += 1) {
      const rowCells = [String(r).padStart(2, ' ') + ' '];
      for (let c = 1; c <= sc.cols; c += 1) {
        let sym = '· ';
        if (obsSet.has(`${r},${c}`)) sym = 'X ';
        else if (r === sc.deliveryPos[0] && c === sc.deliveryPos[1]) sym = 'E ';
        if (st.moduleState === 'disponible' && r === sc.modulePos[0] && c === sc.modulePos[1]) sym = 'M ';
        if (r === st.row && c === st.col) sym = 'R ';
        rowCells.push(sym);
      }
      lines.push(rowCells.join(' '));
    }
    lines.push('');
    lines.push('R=Robot M=Módulo E=Entrega X=Obstáculo');
    el.textMapPre.textContent = lines.join('\n');
  }

  function renderLogTable() {
    const log = appState.simState.log;
    el.logCount.textContent = String(log.length);
    if (!log.length) {
      el.logTbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Sin acciones ejecutadas aún.</td></tr>';
      return;
    }

    el.logTbody.innerHTML = log
      .map((entry) => {
        const cls = entry.ok ? '' : ' class="is-error-row"';
        return `<tr${cls}>
          <td class="mono">${entry.line}</td>
          <td class="mono">${escapeHtml(entry.command)}</td>
          <td>${escapeHtml(entry.reason)}</td>
          <td class="mono">(${entry.toPos[0]}, ${entry.toPos[1]})</td>
          <td class="mono">${entry.energyAfter}</td>
        </tr>`;
      })
      .join('');
  }

  function setOutcome(typeClass, title, detail) {
    el.outcomeBanner.className = `outcome-banner ${typeClass}`;
    el.outcomeTitle.textContent = title;
    el.outcomeDetail.textContent = detail;

    if (appState.expectedText) {
      el.expectedBox.hidden = false;
      el.expectedText.textContent = appState.expectedText;
    } else {
      el.expectedBox.hidden = true;
    }

    if (appState.gameMode && !appState.drawerOpen) {
      el.gameToast.hidden = false;
      el.gameToast.className = `game-toast ${typeClass}`;
      el.gameToastTitle.textContent = title;
      el.gameToastDetail.textContent = detail;
    } else {
      el.gameToast.hidden = true;
    }
  }

  function resetSimulation(clearOutcomeBanner = true) {
    appState.isRunning = false;
    appState.manualClawBusy = false;
    appState.stepSession = null;
    appState.activeLine = null;
    appState.errorLine = null;
    appState.simState = Core.createInitialState(appState.scenario);
    physics.reset(appState.scenario, appState.simState);
    updateTelemetry();
    renderLogTable();
    renderTextMap();
    renderEditorOverlay();
    el.labStdoutBox.hidden = true;
    el.labStdoutPre.textContent = '';

    if (clearOutcomeBanner) {
      setOutcome(
        'is-idle',
        'Sistema listo',
        `Escenario "${appState.scenario.shortName}" · Inicio (${appState.scenario.start[0]}, ${appState.scenario.start[1]}) · Energía ${appState.scenario.energy}.`
      );
    }
    setControlsDisabled(false);
    blurActiveButton();
  }

  function setControlsDisabled(running) {
    el.runBtn.disabled = running;
    el.stepBtn.disabled = running;
    el.gameRunBtn.disabled = running;
    el.gameStepBtn.disabled = running;
    el.scenarioTabs.forEach((b) => { b.disabled = running; });
    el.gameScenarioSelect.disabled = running;
    el.modeOficialBtn.disabled = running;
    el.modeLabBtn.disabled = running;
    el.gameModeBtn.disabled = running;
    el.loadPresetBtn.disabled = running;
  }

  function setMode(mode) {
    if (appState.isRunning) return;
    appState.mode = mode;
    el.modeOficialBtn.classList.toggle('is-active', mode === 'oficial');
    el.modeLabBtn.classList.toggle('is-active', mode === 'laboratorio');
    updateApiReference();
    resetSimulation(true);
  }

  function selectScenario(scenarioId) {
    if (appState.isRunning) return;
    appState.scenarioId = scenarioId;
    appState.scenario = Core.cloneScenario(SCENARIOS[scenarioId]);
    el.scenarioTabs.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.scenario === scenarioId);
    });
    el.gameScenarioSelect.value = scenarioId;

    const isCustom = Boolean(appState.scenario.customizable);
    el.mapEditorBar.hidden = !isCustom;
    if (isCustom) {
      el.customEnergyInput.value = appState.scenario.energy;
    }
    resetSimulation(true);
  }

  function switchDockTab(tabName) {
    el.dockTabs.forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    el.dockPanels.forEach((panel) => {
      const active = panel.id === `tab-${tabName}`;
      panel.classList.toggle('is-active', active);
      panel.hidden = !active;
    });
  }

  function setCodeDrawerOpen(open) {
    appState.drawerOpen = open;
    document.body.classList.toggle('is-drawer-open', open);
    el.gameCodeBtn.setAttribute('aria-pressed', String(open));
    el.closeDrawerBtn.hidden = !(appState.gameMode && open);
    if (open) {
      el.gameToast.hidden = true;
      renderEditorOverlay();
    }
  }

  function enterGameMode() {
    appState.gameMode = true;
    document.body.classList.add('is-game-mode');
    el.gameHudBar.hidden = false;
    setCodeDrawerOpen(false);
    blurActiveButton();
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    requestAnimationFrame(() => renderer.resize());
  }

  function exitGameMode() {
    appState.gameMode = false;
    document.body.classList.remove('is-game-mode');
    setCodeDrawerOpen(false);
    el.gameHudBar.hidden = true;
    el.gameToast.hidden = true;
    blurActiveButton();
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    requestAnimationFrame(() => renderer.resize());
  }

  async function runMission(stepByStep = false) {
    if (appState.isRunning) return;
    if (appState.manualMode) toggleManualMode(false);
    switchDockTab('consola');

    if (stepByStep && appState.stepSession) {
      await advanceSingleStep();
      return;
    }

    resetSimulation(false);
    const code = el.codeEditor.value;

    if (appState.mode === 'oficial') {
      setControlsDisabled(true);
      const validation = await pythonEngine.validateOfficial(code);
      if (!validation.ok) {
        appState.errorLine = validation.line;
        renderEditorOverlay();
        setOutcome(
          'is-error',
          'Misión detenida por error',
          `Código rechazado en la línea ${validation.line}: ${validation.reason} No se ejecuta ninguna acción; el robot conserva el estado inicial.`
        );
        setControlsDisabled(false);
        return;
      }

      const plan = Core.runValidatedActions(appState.scenario, validation.actions);
      if (stepByStep) {
        appState.stepSession = {
          steps: plan.steps,
          index: 0,
          summaryTitle: plan.summaryTitle,
          summaryDetail: plan.summaryDetail,
          finalMissionStatus: plan.finalState.missionStatus
        };
        setControlsDisabled(false);
        await advanceSingleStep();
        return;
      }

      await playStepsSequence(plan.steps, plan.summaryTitle, plan.summaryDetail, plan.finalState.missionStatus);
      return;
    }

    setControlsDisabled(true);
    const labResult = await pythonEngine.runLab(code, appState.scenario);

    if (labResult.stdout && labResult.stdout.trim()) {
      el.labStdoutBox.hidden = false;
      el.labStdoutPre.textContent = labResult.stdout.trimEnd();
    }

    if (!labResult.ok) {
      appState.errorLine = labResult.line;
      renderEditorOverlay();
      setOutcome(
        'is-error',
        'Misión detenida por error',
        `Error en la línea ${labResult.line}: ${labResult.reason}`
      );
      setControlsDisabled(false);
      return;
    }

    const finalSummary = Core.buildOutcomeSummary(labResult.finalState);
    if (stepByStep) {
      appState.stepSession = {
        steps: labResult.steps,
        index: 0,
        summaryTitle: finalSummary.summaryTitle,
        summaryDetail: finalSummary.summaryDetail,
        finalMissionStatus: labResult.finalState.missionStatus
      };
      setControlsDisabled(false);
      await advanceSingleStep();
      return;
    }

    await playStepsSequence(
      labResult.steps,
      finalSummary.summaryTitle,
      finalSummary.summaryDetail,
      labResult.finalState.missionStatus
    );
  }

  async function applyStepVisual(step) {
    if (!step) return;
    appState.activeLine = step.ok ? step.line : null;
    appState.errorLine = step.ok ? null : step.line;
    renderEditorOverlay();

    const speedVal = Number(el.speedSelect.value) || 1;
    await physics.animateStep(step, speedVal, reducedMotionQuery.matches);

    appState.simState.row = step.toPos[0];
    appState.simState.col = step.toPos[1];
    appState.simState.heading = step.headingAfter || appState.simState.heading;
    appState.simState.energy = step.energyAfter;
    appState.simState.moduleState = step.moduleAfter;
    appState.simState.clawState = step.clawAfter;
    if (step.ok && (step.fn === 'mover' || step.fn === 'spike_drive')) {
      appState.simState.visited.push([step.toPos[0], step.toPos[1]]);
    }
    if (!step.ok) {
      appState.simState.missionStatus = 'error';
      appState.simState.errorLine = step.line;
      appState.simState.errorDetail = step.reason;
    } else if (step.fn === 'entregar' || step.moduleAfter === 'entregado') {
      appState.simState.missionStatus = 'completada';
    }
    appState.simState.log.push(step);

    updateTelemetry();
    renderLogTable();
    renderTextMap();
  }

  function finishOutcomeBanner(summaryTitle, summaryDetail, finalMissionStatus) {
    const cls =
      finalMissionStatus === 'completada'
        ? 'is-success'
        : finalMissionStatus === 'error'
          ? 'is-error'
          : 'is-incomplete';
    setOutcome(cls, summaryTitle, summaryDetail);
  }

  async function playStepsSequence(steps, summaryTitle, summaryDetail, finalMissionStatus) {
    appState.isRunning = true;
    setControlsDisabled(true);

    for (const step of steps) {
      await applyStepVisual(step);
    }

    finishOutcomeBanner(summaryTitle, summaryDetail, finalMissionStatus);
    appState.isRunning = false;
    setControlsDisabled(false);
  }

  async function advanceSingleStep() {
    const sess = appState.stepSession;
    if (!sess) return;
    if (sess.index >= sess.steps.length) {
      finishOutcomeBanner(sess.summaryTitle, sess.summaryDetail, sess.finalMissionStatus);
      appState.stepSession = null;
      return;
    }

    appState.isRunning = true;
    setControlsDisabled(true);
    const step = sess.steps[sess.index];
    sess.index += 1;
    await applyStepVisual(step);
    appState.isRunning = false;
    setControlsDisabled(false);

    if (sess.index >= sess.steps.length) {
      finishOutcomeBanner(sess.summaryTitle, sess.summaryDetail, sess.finalMissionStatus);
      appState.stepSession = null;
    } else {
      setOutcome('is-idle', `Paso ${sess.index} de ${sess.steps.length}`, step.reason);
    }
  }

  function loadPresetById(val) {
    const all = [...LAB_EXAMPLES, ...OFFICIAL_CASES];
    const found = all.find((item) => item.id === val);
    if (!found) return;

    el.presetSelect.value = val;
    selectScenario(found.scenarioId);
    setMode(found.mode);
    el.codeEditor.value = found.code;
    appState.expectedText = found.expected || null;
    renderEditorOverlay();
    resetSimulation(true);
    switchDockTab('consola');
  }

  function renderSuiteList(resultsMap = {}) {
    el.suiteList.innerHTML = OFFICIAL_CASES.map((c) => {
      const res = resultsMap[c.id];
      const badgeCls = res ? (res.pass ? 'suite-badge is-pass' : 'suite-badge is-fail') : 'suite-badge';
      const badgeTxt = res ? (res.pass ? 'PASS' : 'FAIL') : 'PENDIENTE';
      return `<div class="suite-item">
        <div>
          <strong>${escapeHtml(c.label)}</strong>
          <div style="color:var(--text-3);font-size:0.72rem">${escapeHtml(res ? res.observed : c.expected)}</div>
        </div>
        <div class="suite-actions">
          <span class="${badgeCls}">${badgeTxt}</span>
          <button type="button" class="btn-chip suite-load-btn" data-case="${c.id}">Cargar</button>
        </div>
      </div>`;
    }).join('');

    el.suiteList.querySelectorAll('.suite-load-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadPresetById(btn.dataset.case));
    });
  }

  async function runOfficialSuite() {
    el.runSuiteBtn.disabled = true;
    const results = {};
    const officialScenario = SCENARIOS.oficial;

    for (const c of OFFICIAL_CASES) {
      const val = await pythonEngine.validateOfficial(c.code);
      let pass = false;
      let observed = '';

      if (!val.ok) {
        observed = `Rechazado línea ${val.line}: ${val.reason}`;
        pass = c.id === 'codigo' && val.line === 2;
      } else {
        const out = Core.runValidatedActions(officialScenario, val.actions);
        observed = out.summaryDetail;
        if (c.id === 'exito') pass = out.summaryTitle === 'Misión completada' && out.finalState.row === 3 && out.finalState.col === 4 && out.finalState.energy === 3;
        if (c.id === 'obstaculo') pass = out.errorLine === 4 && out.finalState.row === 1 && out.finalState.col === 3 && out.finalState.energy === 6 && out.finalState.moduleState === 'a bordo';
        if (c.id === 'limite') pass = out.errorLine === 1 && out.finalState.row === 1 && out.finalState.col === 1 && out.finalState.energy === 8;
        if (c.id === 'carga') pass = out.errorLine === 6 && out.finalState.row === 3 && out.finalState.col === 4 && out.finalState.energy === 3 && out.finalState.moduleState === 'disponible';
        if (c.id === 'energia') pass = out.errorLine === 9 && out.finalState.row === 1 && out.finalState.col === 1 && out.finalState.energy === 0;
        if (c.id === 'incompleta') pass = out.summaryTitle === 'Misión incompleta' && out.finalState.row === 1 && out.finalState.col === 2 && out.finalState.energy === 7;
      }

      results[c.id] = { pass, observed };
    }

    renderSuiteList(results);
    el.runSuiteBtn.disabled = false;
  }

  function toggleManualMode(forceState) {
    if (appState.isRunning) return;
    const next = typeof forceState === 'boolean' ? forceState : !appState.manualMode;
    appState.manualMode = next;
    el.manualToggleBtn.setAttribute('aria-pressed', String(next));
    el.gameManualBtn.setAttribute('aria-pressed', String(next));
    el.manualBar.hidden = !next;
    appState.manualKeys = { up: false, down: false, left: false, right: false };
    blurActiveButton();
    if (next) {
      setOutcome('is-idle', 'Teleoperación física activa', 'Conduce con W/A/S/D o flechas. Usa Espacio para accionar la garra.');
    }
  }

  async function runManualClawStep(fn, titleOverride, bannerType) {
    if (appState.manualClawBusy || appState.isRunning) return;
    appState.manualClawBusy = true;

    const st = appState.simState;
    const sc = appState.scenario;
    const speedVal = Number(el.speedSelect.value) || 1;
    let nextModule = st.moduleState;
    let nextClaw = st.clawState;
    let ok = true;
    let reason = '';

    if (fn === 'recoger') {
      nextModule = 'a bordo';
      nextClaw = 'sujetando';
      reason = `Garra sujeta el módulo en (${st.row}, ${st.col}). Estado: a bordo.`;
    } else if (fn === 'entregar') {
      nextModule = 'entregado';
      nextClaw = 'abierta';
      st.missionStatus = 'completada';
      reason = `Módulo entregado en (${st.row}, ${st.col}). Misión completada.`;
    } else if (fn === 'abrir_garra') {
      nextClaw = 'abierta';
      reason = 'Pinzas de la garra abiertas.';
    } else if (fn === 'cerrar_garra') {
      nextClaw = st.moduleState === 'a bordo' ? 'sujetando' : 'cerrada';
      reason = st.moduleState === 'a bordo' ? 'La garra ya sujeta el módulo.' : 'Pinzas de la garra cerradas.';
    }

    const step = {
      line: 0,
      command: `${fn}()`,
      fn,
      arg: null,
      headingAfter: st.heading,
      ok,
      reason,
      fromPos: [st.row, st.col],
      toPos: [st.row, st.col],
      energyAfter: st.energy,
      moduleAfter: nextModule,
      clawAfter: nextClaw,
      collision: null
    };

    try {
      await physics.animateStep(step, speedVal, reducedMotionQuery.matches);
      st.moduleState = nextModule;
      st.clawState = nextClaw;
      st.log.push(step);
      updateTelemetry();
      renderLogTable();
      renderTextMap();
      setOutcome(bannerType || 'is-idle', titleOverride || 'Garra', reason);
    } finally {
      appState.manualClawBusy = false;
    }
  }

  async function manualClawAction() {
    if (!appState.manualMode || appState.isRunning || appState.manualClawBusy) return;
    const st = appState.simState;
    const sc = appState.scenario;

    if (st.moduleState === 'disponible' && st.row === sc.modulePos[0] && st.col === sc.modulePos[1]) {
      await runManualClawStep('recoger', 'Módulo recogido', 'is-idle');
    } else if (st.moduleState === 'a bordo' && st.row === sc.deliveryPos[0] && st.col === sc.deliveryPos[1]) {
      await runManualClawStep('entregar', 'Misión completada manualmente', 'is-success');
    } else if (st.moduleState === 'a bordo') {
      setOutcome(
        'is-incomplete',
        'Módulo a bordo',
        `Lleva el módulo hasta la zona de ensamblaje (${sc.deliveryPos[0]}, ${sc.deliveryPos[1]}) para soltarlo.`
      );
    } else {
      const fn = st.clawState === 'cerrada' ? 'abrir_garra' : 'cerrar_garra';
      await runManualClawStep(fn, 'Acción de garra', 'is-idle');
    }
  }

  function randomizeCustomScenario() {
    if (!appState.scenario.customizable || appState.isRunning) return;
    const sc = appState.scenario;
    sc.obstacles = [];
    for (let r = 1; r <= sc.rows; r += 1) {
      for (let c = 1; c <= sc.cols; c += 1) {
        const reserved =
          (r === sc.start[0] && c === sc.start[1]) ||
          (r === sc.modulePos[0] && c === sc.modulePos[1]) ||
          (r === sc.deliveryPos[0] && c === sc.deliveryPos[1]);
        if (!reserved && Math.random() < 0.24) {
          sc.obstacles.push([r, c]);
        }
      }
    }
    resetSimulation(true);
  }

  function handleCanvasClick(event) {
    if (!appState.scenario.customizable || appState.isRunning) return;
    const cell = renderer.getCellFromPointer(event.clientX, event.clientY, appState.scenario);
    if (!cell) return;
    const [r, c] = cell;
    const sc = appState.scenario;

    const isStart = sc.start[0] === r && sc.start[1] === c;
    const isMod = sc.modulePos[0] === r && sc.modulePos[1] === c;
    const isDel = sc.deliveryPos[0] === r && sc.deliveryPos[1] === c;

    if (appState.editTool === 'obstacle') {
      if (isStart || isMod || isDel) return;
      const idx = sc.obstacles.findIndex((o) => o[0] === r && o[1] === c);
      if (idx >= 0) sc.obstacles.splice(idx, 1);
      else sc.obstacles.push([r, c]);
    } else if (appState.editTool === 'start') {
      sc.obstacles = sc.obstacles.filter((o) => !(o[0] === r && o[1] === c));
      sc.start = [r, c];
    } else if (appState.editTool === 'module') {
      sc.obstacles = sc.obstacles.filter((o) => !(o[0] === r && o[1] === c));
      sc.modulePos = [r, c];
    } else if (appState.editTool === 'delivery') {
      sc.obstacles = sc.obstacles.filter((o) => !(o[0] === r && o[1] === c));
      sc.deliveryPos = [r, c];
    }

    resetSimulation(true);
  }

  // Event Wiring (blur buttons after click so Spacebar never activates focused toolbar buttons)
  el.scenarioTabs.forEach((btn) => {
    btn.addEventListener('click', () => { selectScenario(btn.dataset.scenario); btn.blur(); });
  });
  el.gameScenarioSelect.addEventListener('change', (e) => { selectScenario(e.target.value); e.target.blur(); });
  el.modeOficialBtn.addEventListener('click', () => { setMode('oficial'); el.modeOficialBtn.blur(); });
  el.modeLabBtn.addEventListener('click', () => { setMode('laboratorio'); el.modeLabBtn.blur(); });
  el.gameModeBtn.addEventListener('click', () => { setMode(appState.mode === 'laboratorio' ? 'oficial' : 'laboratorio'); el.gameModeBtn.blur(); });

  el.fullscreenBtn.addEventListener('click', enterGameMode);
  el.exitFullscreenBtn.addEventListener('click', exitGameMode);
  el.gameCodeBtn.addEventListener('click', () => { setCodeDrawerOpen(!appState.drawerOpen); el.gameCodeBtn.blur(); });
  el.closeDrawerBtn.addEventListener('click', () => setCodeDrawerOpen(false));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && appState.gameMode) {
      exitGameMode();
    } else {
      renderer.resize();
    }
  });

  el.loadPresetBtn.addEventListener('click', () => { loadPresetById(el.presetSelect.value); el.loadPresetBtn.blur(); });
  el.runBtn.addEventListener('click', () => { runMission(false); el.runBtn.blur(); });
  el.stepBtn.addEventListener('click', () => { runMission(true); el.stepBtn.blur(); });
  el.resetBtn.addEventListener('click', () => resetSimulation(true));
  el.gameRunBtn.addEventListener('click', () => { runMission(false); el.gameRunBtn.blur(); });
  el.gameStepBtn.addEventListener('click', () => { runMission(true); el.gameStepBtn.blur(); });
  el.gameResetBtn.addEventListener('click', () => resetSimulation(true));

  el.apiToggleBtn.addEventListener('click', () => {
    const nextHidden = !el.apiQuick.hidden;
    el.apiQuick.hidden = nextHidden;
    el.apiToggleBtn.setAttribute('aria-expanded', String(!nextHidden));
  });

  el.dockTabs.forEach((btn) => {
    btn.addEventListener('click', () => switchDockTab(btn.dataset.tab));
  });
  el.runSuiteBtn.addEventListener('click', runOfficialSuite);

  el.snippetBar.querySelectorAll('[data-snip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const snip = SNIPPETS[btn.dataset.snip];
      if (!snip) return;
      const pos = el.codeEditor.selectionStart;
      const val = el.codeEditor.value;
      const prefix = pos > 0 && val[pos - 1] !== '\n' ? '\n' : '';
      el.codeEditor.value = val.slice(0, pos) + prefix + snip + val.slice(el.codeEditor.selectionEnd);
      el.codeEditor.focus();
      renderEditorOverlay();
    });
  });

  el.clearCodeBtn.addEventListener('click', () => {
    el.codeEditor.value = '';
    appState.expectedText = null;
    appState.activeLine = null;
    appState.errorLine = null;
    renderEditorOverlay();
    el.codeEditor.focus();
  });

  el.loadBasicBtn.addEventListener('click', () => {
    loadPresetById('lab_basica');
    el.codeEditor.focus();
  });

  el.codeEditor.addEventListener('input', () => {
    appState.activeLine = null;
    appState.errorLine = null;
    appState.stepSession = null;
    renderEditorOverlay();
  });
  el.codeEditor.addEventListener('scroll', syncEditorScroll);

  el.codeEditor.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runMission(false);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const start = el.codeEditor.selectionStart;
      const end = el.codeEditor.selectionEnd;
      el.codeEditor.value = el.codeEditor.value.slice(0, start) + '    ' + el.codeEditor.value.slice(end);
      el.codeEditor.selectionStart = el.codeEditor.selectionEnd = start + 4;
      renderEditorOverlay();
    }
  });

  el.manualToggleBtn.addEventListener('click', () => toggleManualMode());
  el.gameManualBtn.addEventListener('click', () => toggleManualMode());
  el.manualGrabBtn.addEventListener('click', () => { manualClawAction(); el.manualGrabBtn.blur(); });
  el.manualClawToggle.addEventListener('click', async () => {
    el.manualClawToggle.blur();
    if (!appState.manualMode || appState.isRunning || appState.manualClawBusy) return;
    if (appState.simState.moduleState === 'a bordo') {
      setOutcome(
        'is-incomplete',
        'Módulo a bordo',
        `Lleva el módulo hasta (${appState.scenario.deliveryPos[0]}, ${appState.scenario.deliveryPos[1]}) para soltarlo.`
      );
      return;
    }
    const fn = appState.simState.clawState === 'cerrada' ? 'abrir_garra' : 'cerrar_garra';
    await runManualClawStep(fn, 'Acción de garra', 'is-idle');
  });

  document.querySelectorAll('.pad-btn').forEach((btn) => {
    const key = btn.dataset.key;
    const down = () => { appState.manualKeys[key] = true; btn.classList.add('is-down'); };
    const up = () => { appState.manualKeys[key] = false; btn.classList.remove('is-down'); };
    btn.addEventListener('mousedown', down);
    btn.addEventListener('mouseup', () => { up(); btn.blur(); });
    btn.addEventListener('mouseleave', up);
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); down(); });
    btn.addEventListener('touchend', up);
  });

  // Capture-phase keyboard handlers so Spacebar in Manual Mode NEVER triggers focused buttons
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && appState.gameMode && document.activeElement !== el.codeEditor) {
      exitGameMode();
      return;
    }
    if (!appState.manualMode || document.activeElement === el.codeEditor) return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') { e.preventDefault(); appState.manualKeys.up = true; }
    if (k === 's' || e.key === 'ArrowDown') { e.preventDefault(); appState.manualKeys.down = true; }
    if (k === 'a' || e.key === 'ArrowLeft') { e.preventDefault(); appState.manualKeys.left = true; }
    if (k === 'd' || e.key === 'ArrowRight') { e.preventDefault(); appState.manualKeys.right = true; }
    if (e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      blurActiveButton();
      if (!e.repeat) {
        manualClawAction();
      }
    }
  }, { capture: true });

  window.addEventListener('keyup', (e) => {
    if (!appState.manualMode || document.activeElement === el.codeEditor) return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') appState.manualKeys.up = false;
    if (k === 's' || e.key === 'ArrowDown') appState.manualKeys.down = false;
    if (k === 'a' || e.key === 'ArrowLeft') appState.manualKeys.left = false;
    if (k === 'd' || e.key === 'ArrowRight') appState.manualKeys.right = false;
    if (e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { capture: true });

  el.canvas.addEventListener('click', handleCanvasClick);
  el.canvas.addEventListener('mousemove', (e) => {
    if (!appState.scenario.customizable) {
      renderer.hoverCell = null;
      return;
    }
    renderer.hoverCell = renderer.getCellFromPointer(e.clientX, e.clientY, appState.scenario);
  });
  el.canvas.addEventListener('mouseleave', () => {
    renderer.hoverCell = null;
  });

  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      appState.editTool = btn.dataset.tool;
      btn.blur();
    });
  });

  el.randomMapBtn.addEventListener('click', () => { randomizeCustomScenario(); el.randomMapBtn.blur(); });
  el.customEnergyInput.addEventListener('change', (e) => {
    const val = Math.max(1, Math.min(40, Number(e.target.value) || 10));
    e.target.value = val;
    appState.scenario.energy = val;
    resetSimulation(true);
  });

  window.addEventListener('resize', () => renderer.resize());

  pythonEngine.init();
  updateApiReference();
  renderSuiteList();
  renderEditorOverlay();
  resetSimulation(true);
  renderer.resize();

  let lastTs = performance.now();
  function frameLoop(ts) {
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;

    if (appState.manualMode && !appState.isRunning) {
      physics.stepManualDrive(
        dt,
        appState.manualKeys,
        appState.simState,
        (newR, newC) => {
          if (appState.simState.energy > 0) {
            appState.simState.energy -= 1;
          }
          appState.simState.row = newR;
          appState.simState.col = newC;
          appState.simState.visited.push([newR, newC]);
          physics.visited.push([newR, newC]);
          updateTelemetry();
          renderTextMap();
        },
        (hit) => {
          const msg = hit.type === 'wall'
            ? 'Colisión física contra el límite de la estación.'
            : `Impacto físico contra obstáculo en (${hit.targetRow}, ${hit.targetCol}).`;
          setOutcome('is-error', 'Colisión detectada', msg);
        }
      );
    }

    physics.stepPhysics(dt);
    renderer.render(
      physics,
      appState.scenario,
      appState.simState,
      ts / 1000,
      Boolean(appState.scenario.customizable)
    );
    el.telePhysics.textContent = `${Math.round(physics.sonarCm)} cm · ${physics.rover.speed.toFixed(1)} u/s`;
    requestAnimationFrame(frameLoop);
  }
  requestAnimationFrame(frameLoop);
})();
