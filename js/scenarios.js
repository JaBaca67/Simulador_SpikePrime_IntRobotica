(function (root) {
  'use strict';

  const SCENARIOS = {
    oficial: {
      id: 'oficial',
      name: 'Challenge #4 · Estación Orbital (Oficial 5×5)',
      shortName: 'Oficial 5×5',
      description: 'Mapa oficial de la rúbrica: inicio (1,1), módulo en (1,3), entrega en (3,4) y 8 de energía.',
      rows: 5,
      cols: 5,
      start: [1, 1],
      energy: 8,
      modulePos: [1, 3],
      deliveryPos: [3, 4],
      obstacles: [
        [2, 3],
        [4, 2]
      ],
      locked: true
    },
    escombros: {
      id: 'escombros',
      name: 'Corredor de Escombros (6×6)',
      shortName: 'Escombros 6×6',
      description: 'Sector con asteroides y mamparos densos. Ideal para sensores LiDAR y evasión autónoma.',
      rows: 6,
      cols: 6,
      start: [1, 1],
      energy: 18,
      modulePos: [2, 5],
      deliveryPos: [6, 6],
      obstacles: [
        [1, 3],
        [2, 3],
        [3, 2],
        [3, 5],
        [4, 4],
        [5, 2],
        [5, 5]
      ],
      locked: false
    },
    modular: {
      id: 'modular',
      name: 'Estación Modular (7×7)',
      shortName: 'Modular 7×7',
      description: 'Plataforma extendida de 7×7 para navegación orientada a objetos y algoritmos de ruta en Python.',
      rows: 7,
      cols: 7,
      start: [1, 1],
      energy: 18,
      modulePos: [5, 2],
      deliveryPos: [2, 6],
      obstacles: [
        [1, 4],
        [2, 2],
        [2, 4],
        [3, 4],
        [4, 2],
        [4, 5],
        [5, 4],
        [6, 3]
      ],
      locked: false
    },
    personalizado: {
      id: 'personalizado',
      name: 'Personalizado (Editable 5×5)',
      shortName: 'Personalizado 5×5',
      description: 'Tablero editable: haz clic en las celdas para colocar obstáculos o mover inicio, módulo y entrega.',
      rows: 5,
      cols: 5,
      start: [1, 1],
      energy: 10,
      modulePos: [1, 3],
      deliveryPos: [3, 4],
      obstacles: [
        [2, 3],
        [4, 2]
      ],
      locked: false,
      customizable: true
    }
  };

  const OFFICIAL_CASES = [
    {
      id: 'exito',
      label: '1. Entrega exitosa',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: [
        'mover("este")',
        'mover("este")',
        'recoger()',
        'mover("este")',
        'mover("sur")',
        'mover("sur")',
        'entregar()'
      ].join('\n'),
      expected: 'Misión completada en (3, 4), con 3 unidades de energía y el módulo entregado.'
    },
    {
      id: 'obstaculo',
      label: '2. Choque con obstáculo',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: [
        'mover("este")',
        'mover("este")',
        'recoger()',
        'mover("sur")'
      ].join('\n'),
      expected: 'Misión detenida en la línea 4. Hay un obstáculo en (2, 3). El robot permanece en (1, 3) con 6 unidades de energía y el módulo a bordo.'
    },
    {
      id: 'limite',
      label: '3. Salida del mapa',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: 'mover("norte")',
      expected: 'Misión detenida en la línea 1 por salida del mapa. El robot permanece en (1, 1) con 8 unidades de energía y el módulo sigue disponible.'
    },
    {
      id: 'carga',
      label: '4. Entrega sin carga',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: [
        'mover("este")',
        'mover("este")',
        'mover("este")',
        'mover("sur")',
        'mover("sur")',
        'entregar()'
      ].join('\n'),
      expected: 'Misión detenida en la línea 6. El robot está en (3, 4), con 3 unidades de energía y sin el módulo a bordo.'
    },
    {
      id: 'energia',
      label: '5. Energía agotada',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: [
        'mover("este")',
        'mover("oeste")',
        'mover("este")',
        'mover("oeste")',
        'mover("este")',
        'mover("oeste")',
        'mover("este")',
        'mover("oeste")',
        'mover("este")'
      ].join('\n'),
      expected: 'Misión detenida en la línea 9 por falta de energía. El robot permanece en (1, 1), con 0 unidades de energía y el módulo disponible.'
    },
    {
      id: 'codigo',
      label: '6. Instrucción desconocida',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: [
        'mover("este")',
        'volar()'
      ].join('\n'),
      expected: 'Código rechazado en la línea 2 por una instrucción desconocida. No se ejecuta ninguna acción. El robot conserva el estado inicial.'
    },
    {
      id: 'incompleta',
      label: '7. Misión incompleta (adicional)',
      mode: 'oficial',
      scenarioId: 'oficial',
      code: 'mover("este")',
      expected: 'Misión incompleta en (1, 2), con 7 unidades de energía y el módulo disponible.'
    }
  ];

  const LAB_EXAMPLES = [
    {
      id: 'lab_basica',
      label: 'Python 0. Plantilla básica (Inicio libre)',
      mode: 'laboratorio',
      scenarioId: 'oficial',
      expectedStatus: 'incompleta',
      code: [
        '# Modo Libre · Python 3 Real (Plantilla básica)',
        'from spike_orbital import Rover',
        '',
        'rover = Rover()',
        'print("Inicio:", rover.sensores.posicion(), "| Energía:", rover.sensores.energia())',
        '',
        '# Escribe aquí tu código (o inserta ayudas arriba):',
        'rover.avanzar(1)'
      ].join('\n'),
      expected: 'Plantilla básica para empezar a programar libremente en Python 3.'
    },
    {
      id: 'lab_oop',
      label: 'Python 1. Rover orientado a objetos (Oficial 5×5)',
      mode: 'laboratorio',
      scenarioId: 'oficial',
      code: [
        'from spike_orbital import Rover',
        '',
        'rover = Rover()',
        'print("Inicio:", rover.sensores.posicion(), "| Energía:", rover.sensores.energia())',
        '',
        '# Avanzar hacia el módulo usando orientación y garra',
        'rover.garra.abrir()',
        'rover.avanzar(2)',
        'rover.garra.recoger()',
        '',
        'print("Módulo:", rover.sensores.modulo(), "| Distancia al frente:", rover.sensores.distancia())',
        '',
        '# Navegar hacia la zona de ensamblaje (3, 4)',
        'rover.avanzar(1)',
        'rover.girar_derecha()',
        'rover.avanzar(2)',
        '',
        'print("Llegando a entrega:", rover.sensores.posicion(), "Energía:", rover.sensores.energia())',
        'rover.garra.entregar()'
      ].join('\n'),
      expected: 'Usa la API orientada a objetos Rover/Garra/Sensores en Python 3 real.'
    },
    {
      id: 'lab_bfs',
      label: 'Python 2. Piloto autónomo BFS (Cualquier mapa)',
      mode: 'laboratorio',
      scenarioId: 'escombros',
      code: [
        'from collections import deque',
        'from spike_orbital import Rover',
        '',
        'rover = Rover()',
        'grid = rover.sensores.mapa()',
        'filas, cols = len(grid), len(grid[0])',
        'MOVS = [("norte", -1, 0), ("sur", 1, 0), ("oeste", 0, -1), ("este", 0, 1)]',
        '',
        'def buscar_ruta(origen, destino):',
        '    cola = deque([(origen, [])])',
        '    visitados = {origen}',
        '    while cola:',
        '        (f, c), ruta = cola.popleft()',
        '        if (f, c) == destino:',
        '            return ruta',
        '        for nombre, df, dc in MOVS:',
        '            nf, nc = f + df, c + dc',
        '            if 1 <= nf <= filas and 1 <= nc <= cols:',
        '                if grid[nf - 1][nc - 1] != "X" and (nf, nc) not in visitados:',
        '                    visitados.add((nf, nc))',
        '                    cola.append(((nf, nc), ruta + [nombre]))',
        '    raise RuntimeError("No existe ruta libre")',
        '',
        'obj_mod = rover.sensores.posicion_modulo()',
        'obj_ent = rover.sensores.posicion_entrega()',
        '',
        'ruta_ida = buscar_ruta(rover.sensores.posicion(), obj_mod)',
        'print("Ruta al módulo:", ruta_ida)',
        'for paso in ruta_ida:',
        '    rover.mover(paso)',
        'rover.garra.recoger()',
        '',
        'ruta_entrega = buscar_ruta(rover.sensores.posicion(), obj_ent)',
        'print("Ruta a entrega:", ruta_entrega)',
        'for paso in ruta_entrega:',
        '    rover.mover(paso)',
        'rover.garra.entregar()'
      ].join('\n'),
      expected: 'Calcula automáticamente la ruta óptima con BFS (deque) esquivando obstáculos.'
    },
    {
      id: 'lab_bucle',
      label: 'Python 3. Funciones y bucles (Oficial 5×5)',
      mode: 'laboratorio',
      scenarioId: 'oficial',
      code: [
        '# Funciones y bucles reales de Python 3',
        'abrir_garra()',
        'for _ in range(2):',
        '    mover("este")',
        '',
        'recoger()',
        'mover("este")',
        '',
        'for _ in range(2):',
        '    mover("sur")',
        '',
        'print("Llegando a entrega:", posicion(), "Energía:", energia())',
        'entregar()'
      ].join('\n'),
      expected: 'Usa bucles for de Python 3 y muestra telemetría en consola.'
    },
    {
      id: 'lab_sensor',
      label: 'Python 4. Evasión con sensores (Escombros 6×6)',
      mode: 'laboratorio',
      scenarioId: 'escombros',
      code: [
        '# Navega usando hay_obstaculo() en Corredor de Escombros 6x6',
        'def avanzar_seguro(dir_paso, veces=1):',
        '    for _ in range(veces):',
        '        if hay_obstaculo(dir_paso):',
        '            print("Obstáculo detectado al", dir_paso, "en", posicion())',
        '            return False',
        '        mover(dir_paso)',
        '    return True',
        '',
        'if not avanzar_seguro("este", 2):',
        '    mover("oeste")',
        '    avanzar_seguro("sur", 3)',
        '    avanzar_seguro("este", 2)',
        '    avanzar_seguro("norte", 1)',
        '    avanzar_seguro("este", 1)',
        '    avanzar_seguro("norte", 1)',
        '    avanzar_seguro("este", 1)',
        '',
        'recoger()',
        'avanzar_seguro("este", 1)',
        'avanzar_seguro("sur", 4)',
        'print("Listo para entregar en:", posicion(), "Energía restante:", energia())',
        'entregar()'
      ].join('\n'),
      expected: 'Recoge el módulo en (2, 5) y lo entrega en (6, 6) rodeando los obstáculos.'
    },
    {
      id: 'lab_garra',
      label: 'Python 5. Prueba de garra y modular (7×7)',
      mode: 'laboratorio',
      scenarioId: 'modular',
      code: [
        '# Rutina en Estación Modular 7x7 con verificación de estado',
        'cerrar_garra()',
        'abrir_garra()',
        'for _ in range(4):',
        '    mover("sur")',
        'mover("este")',
        'recoger()',
        'print("Módulo:", estado_modulo(), "| Garra:", estado_garra())',
        'for _ in range(2):',
        '    mover("sur")',
        'for _ in range(4):',
        '    mover("este")',
        'for _ in range(5):',
        '    mover("norte")',
        'entregar()'
      ].join('\n'),
      expected: 'Recoge el módulo en (5, 2) y completa la entrega en (2, 6).'
    }
  ];

  const api = {
    SCENARIOS,
    OFFICIAL_CASES,
    LAB_EXAMPLES
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SimApp = root.SimApp || {};
    root.SimApp.Scenarios = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
