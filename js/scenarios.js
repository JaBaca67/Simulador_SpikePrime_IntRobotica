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
      description: 'Sector con asteroides y mamparos densos. Ideal para sensores ultrasónicos y evasión autónoma.',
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
      description: 'Plataforma extendida de 7×7 para navegación con giroscopio y motores SPIKE Prime.',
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
      label: 'SPIKE 0. Plantilla básica (Hub real)',
      mode: 'laboratorio',
      scenarioId: 'oficial',
      expectedStatus: 'incompleta',
      code: [
        '# Hub SPIKE Prime Real · Plantilla básica',
        'from spike import PrimeHub, MotorPair, Motor, DistanceSensor',
        '',
        'hub = PrimeHub()',
        'motores = MotorPair("A", "B")',
        'garra = Motor("C")',
        'sonar = DistanceSensor("D")',
        '',
        'print("Sonar frontal:", sonar.get_distance_cm(), "cm")',
        '',
        '# Avanza 20 cm (1 celda) usando los motores A y B:',
        'motores.move(20, "cm", speed=50)'
      ].join('\n'),
      expected: 'Plantilla inicial SPIKE Prime con PrimeHub, MotorPair, Motor y DistanceSensor.'
    },
    {
      id: 'spike_mision',
      label: 'SPIKE 1. Misión completa con Motores y Garra (5×5)',
      mode: 'laboratorio',
      scenarioId: 'oficial',
      code: [
        'from spike import PrimeHub, MotorPair, Motor, DistanceSensor',
        '',
        'hub = PrimeHub()',
        'motores = MotorPair("A", "B")',
        'garra = Motor("C")',
        'sonar = DistanceSensor("D")',
        '',
        'hub.motion_sensor.reset_yaw_angle()',
        'hub.light_matrix.write("GO")',
        '',
        '# Avanzar 40 cm (2 celdas) hasta el módulo en (1, 3)',
        'motores.move(40, "cm", speed=50)',
        'garra.run_for_degrees(90, speed=40)  # Cierra motor C y atrapa el módulo',
        '',
        '# Avanzar 20 cm, girar 90 grados a la derecha con move_tank y bajar 40 cm',
        'motores.move(20, "cm", speed=50)',
        'motores.move_tank(180, "degrees", left_speed=40, right_speed=-40)',
        'print("Rumbo giroscopio:", hub.motion_sensor.get_yaw_angle(), "deg")',
        '',
        'motores.move(40, "cm", speed=50)',
        'garra.run_for_degrees(-90, speed=40) # Abre garra sobre zona de ensamblaje'
      ].join('\n'),
      expected: 'Completa la misión usando física diferencial real (cm, grados de rueda y motor C).'
    },
    {
      id: 'spike_sonar',
      label: 'SPIKE 2. Navegación reactiva con Sonar (Escombros 6×6)',
      mode: 'laboratorio',
      scenarioId: 'escombros',
      code: [
        'from spike import PrimeHub, MotorPair, Motor, DistanceSensor',
        '',
        'hub = PrimeHub()',
        'motores = MotorPair("A", "B")',
        'garra = Motor("C")',
        'sonar = DistanceSensor("D")',
        '',
        'def girar_90(sentido="derecha"):',
        '    if sentido == "derecha":',
        '        motores.move_tank(180, "degrees", left_speed=40, right_speed=-40)',
        '    else:',
        '        motores.move_tank(180, "degrees", left_speed=-40, right_speed=40)',
        '',
        '# Avanzar hasta detectar el muro/obstáculo de frente (< 22 cm)',
        'while sonar.get_distance_cm() > 22:',
        '    motores.move(20, "cm", speed=50)',
        'print("Obstáculo detectado a", sonar.get_distance_cm(), "cm")',
        '',
        '# Retroceder, bajar por corredor sur y rodear hacia (2, 5)',
        'motores.move(-20, "cm", speed=50)',
        'girar_90("derecha")',
        'motores.move(60, "cm", speed=50)',
        'girar_90("izquierda")',
        'motores.move(40, "cm", speed=50)',
        'girar_90("izquierda")',
        'motores.move(20, "cm", speed=50)',
        'girar_90("derecha")',
        'motores.move(20, "cm", speed=50)',
        'girar_90("izquierda")',
        'motores.move(20, "cm", speed=50)',
        'girar_90("derecha")',
        'motores.move(20, "cm", speed=50)',
        '',
        'garra.run_for_degrees(90, speed=40)',
        'motores.move(20, "cm", speed=50)',
        'girar_90("derecha")',
        'motores.move(80, "cm", speed=50)',
        'garra.run_for_degrees(-90, speed=40)'
      ].join('\n'),
      expected: 'Usa DistanceSensor en tiempo real con un bucle while para detectar el obstáculo.'
    },
    {
      id: 'spike_app3',
      label: 'SPIKE 3. API Oficial SPIKE App 3 async (5×5)',
      mode: 'laboratorio',
      scenarioId: 'oficial',
      code: [
        'from hub import port, light_matrix, motion_sensor',
        'import motor, motor_pair, distance_sensor, runloop',
        '',
        'async def main():',
        '    motor_pair.pair(motor_pair.PAIR_1, port.A, port.B)',
        '    light_matrix.write("C4")',
        '    print("Sonar inicial (mm):", distance_sensor.distance(port.D))',
        '',
        '    # 40 cm = 818 grados de rueda (circunferencia 17.6 cm)',
        '    await motor_pair.move_for_degrees(motor_pair.PAIR_1, 818, 0, velocity=360)',
        '    await motor.run_for_degrees(port.C, 90, 300)',
        '',
        '    await motor_pair.move_for_degrees(motor_pair.PAIR_1, 409, 0, velocity=360)',
        '    await motor_pair.move_tank_for_degrees(motor_pair.PAIR_1, 180, 300, -300)',
        '    await motor_pair.move_for_degrees(motor_pair.PAIR_1, 818, 0, velocity=360)',
        '    await motor.run_for_degrees(port.C, -90, 300)',
        '',
        'runloop.run(main())'
      ].join('\n'),
      expected: 'Ejecuta código asíncrono oficial de LEGO SPIKE App 3 (runloop + hub.port).'
    },
    {
      id: 'spike_gyro',
      label: 'SPIKE 4. Giroscopio y color en Modular (7×7)',
      mode: 'laboratorio',
      scenarioId: 'modular',
      code: [
        'from spike import PrimeHub, MotorPair, Motor, ColorSensor',
        '',
        'hub = PrimeHub()',
        'motores = MotorPair("A", "B")',
        'garra = Motor("C")',
        'color = ColorSensor("E")',
        '',
        'hub.motion_sensor.reset_yaw_angle()',
        'motores.move_tank(180, "degrees", left_speed=40, right_speed=-40)',
        'motores.move(80, "cm", speed=60)',
        'motores.move_tank(180, "degrees", left_speed=-40, right_speed=40)',
        'motores.move(20, "cm", speed=60)',
        '',
        'print("Color bajo rover:", color.get_color())',
        'garra.run_for_degrees(90, speed=45)',
        '',
        'motores.move_tank(180, "degrees", left_speed=40, right_speed=-40)',
        'motores.move(40, "cm", speed=60)',
        'motores.move_tank(180, "degrees", left_speed=-40, right_speed=40)',
        'motores.move(80, "cm", speed=60)',
        'motores.move_tank(180, "degrees", left_speed=-40, right_speed=40)',
        'motores.move(100, "cm", speed=60)',
        'print("Color zona final:", color.get_color(), "| Yaw:", hub.motion_sensor.get_yaw_angle())',
        'garra.run_for_degrees(-90, speed=45)'
      ].join('\n'),
      expected: 'Usa ColorSensor + Giroscopio real en el escenario Modular 7×7.'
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
