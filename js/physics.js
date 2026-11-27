(function (root) {
  'use strict';

  const DIR_ANGLES = {
    este: 0,
    sur: Math.PI / 2,
    oeste: Math.PI,
    norte: -Math.PI / 2
  };

  function normalizeAngleDiff(target, current) {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  class PhysicsWorld {
    constructor(scenario, initialState) {
      this.scenario = scenario;
      this.particles = [];
      this.shockwaves = [];
      this.impactCell = null;
      this.impactAlpha = 0;
      this.modulePosVisual = { x: scenario.modulePos[1], y: scenario.modulePos[0] };
      this.moduleState = initialState.moduleState;
      this.visited = [[initialState.row, initialState.col]];
      this.sonarCm = 0;
      this.gyroDeg = 0;
      this.rover = {
        x: initialState.col,
        y: initialState.row,
        vx: 0,
        vy: 0,
        angle: DIR_ANGLES[initialState.heading] ?? 0,
        targetAngle: DIR_ANGLES[initialState.heading] ?? 0,
        angularVel: 0,
        wheelPhase: 0,
        mass: 1.8,
        speed: 0,
        acceleration: 0,
        radius: 0.34
      };
      this.claw = {
        extension: 0.08,
        targetExtension: 0.08,
        jawOpen: 0.9,
        targetJawOpen: 0.9,
        extVel: 0,
        jawVel: 0
      };
      this.activeAnim = null;
      this.manualCollisionCooldown = 0;
      this.sonarCm = this.computeSonarCm();
    }

    computeSonarCm() {
      const sc = this.scenario;
      const dx = Math.cos(this.rover.angle);
      const dy = Math.sin(this.rover.angle);
      const stepCells = 0.04;
      const maxCells = Math.max(sc.rows, sc.cols) * 1.5;

      for (let t = 0.25; t <= maxCells; t += stepCells) {
        const px = this.rover.x + dx * t;
        const py = this.rover.y + dy * t;
        if (px < 0.5 || px > sc.cols + 0.5 || py < 0.5 || py > sc.rows + 0.5) {
          return Math.max(0, Math.round((t - 0.25) * 20));
        }
        const cr = Math.round(py);
        const cc = Math.round(px);
        const hitObs = sc.obstacles.some(([or, oc]) => or === cr && oc === cc && Math.abs(px - cc) <= 0.46 && Math.abs(py - cr) <= 0.46);
        if (hitObs) {
          return Math.max(0, Math.round((t - 0.25) * 20));
        }
      }
      return Math.round(maxCells * 20);
    }

    reset(scenario, state) {
      this.scenario = scenario;
      this.particles = [];
      this.shockwaves = [];
      this.impactCell = null;
      this.impactAlpha = 0;
      this.activeAnim = null;
      this.manualCollisionCooldown = 0;
      this.snapToState(state, scenario);
    }

    snapToState(state, scenario) {
      this.scenario = scenario || this.scenario;
      this.rover.x = state.col;
      this.rover.y = state.row;
      this.rover.vx = 0;
      this.rover.vy = 0;
      this.rover.angularVel = 0;
      this.rover.speed = 0;
      this.rover.acceleration = 0;
      const headingAngle = DIR_ANGLES[state.heading || 'este'] ?? 0;
      this.rover.angle = headingAngle;
      this.rover.targetAngle = headingAngle;
      this.rover.mass = state.moduleState === 'a bordo' ? 2.9 : 1.8;
      this.moduleState = state.moduleState;
      this.visited = state.visited.map((p) => [p[0], p[1]]);
      this.gyroDeg = Math.round((this.rover.angle * 180) / Math.PI);
      this.sonarCm = this.computeSonarCm();

      if (state.moduleState === 'disponible') {
        this.modulePosVisual = { x: this.scenario.modulePos[1], y: this.scenario.modulePos[0] };
      } else if (state.moduleState === 'entregado') {
        this.modulePosVisual = { x: this.scenario.deliveryPos[1], y: this.scenario.deliveryPos[0] };
      } else {
        this.modulePosVisual = { x: this.rover.x, y: this.rover.y };
      }

      if (state.clawState === 'sujetando') {
        this.claw.extension = 0.38;
        this.claw.targetExtension = 0.38;
        this.claw.jawOpen = 0.28;
        this.claw.targetJawOpen = 0.28;
      } else if (state.clawState === 'cerrada') {
        this.claw.extension = 0.08;
        this.claw.targetExtension = 0.08;
        this.claw.jawOpen = 0.05;
        this.claw.targetJawOpen = 0.05;
      } else {
        this.claw.extension = 0.08;
        this.claw.targetExtension = 0.08;
        this.claw.jawOpen = 0.9;
        this.claw.targetJawOpen = 0.9;
      }
    }

    spawnImpact(x, y, color) {
      this.shockwaves.push({ x, y, radius: 0.1, maxRadius: 0.95, alpha: 1, color });
      for (let i = 0; i < 16; i += 1) {
        const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.3;
        const spd = 1.4 + Math.random() * 2.4;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          size: 2 + Math.random() * 2.5,
          color
        });
      }
    }

    stepPhysics(dt) {
      const clampedDt = Math.min(dt, 0.05);

      if (!this.activeAnim || (!this.activeAnim.isManual && !this.activeAnim.hasDirectAngle)) {
        const angleDiff = normalizeAngleDiff(this.rover.targetAngle, this.rover.angle);
        this.rover.angle += angleDiff * Math.min(1, clampedDt * 14);
      }

      if (!this.activeAnim || !this.activeAnim.hasDirectClaw) {
        const k = 95;
        const c = 15;
        const extAcc = (this.claw.targetExtension - this.claw.extension) * k - this.claw.extVel * c;
        this.claw.extVel += extAcc * clampedDt;
        this.claw.extension = Math.max(0, Math.min(1.15, this.claw.extension + this.claw.extVel * clampedDt));

        const jawAcc = (this.claw.targetJawOpen - this.claw.jawOpen) * k - this.claw.jawVel * c;
        this.claw.jawVel += jawAcc * clampedDt;
        this.claw.jawOpen = Math.max(0, Math.min(1.1, this.claw.jawOpen + this.claw.jawVel * clampedDt));
      }

      if (this.activeAnim && this.activeAnim.update) {
        this.activeAnim.update(clampedDt);
      }

      const instSpeed = Math.hypot(this.rover.vx, this.rover.vy);
      this.rover.speed = instSpeed;
      if (!this.activeAnim || !this.activeAnim.hasDirectWheel) {
        this.rover.wheelPhase += instSpeed * clampedDt * 10;
      }

      if (this.moduleState === 'a bordo') {
        const offset = 0.28 + this.claw.extension * 0.24;
        this.modulePosVisual.x = this.rover.x + Math.cos(this.rover.angle) * offset;
        this.modulePosVisual.y = this.rover.y + Math.sin(this.rover.angle) * offset;
      }

      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const p = this.particles[i];
        p.x += p.vx * clampedDt;
        p.y += p.vy * clampedDt;
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.life -= clampedDt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = this.shockwaves[i];
        sw.radius += clampedDt * 2.2;
        sw.alpha -= clampedDt * 1.9;
        if (sw.alpha <= 0) this.shockwaves.splice(i, 1);
      }

      if (this.impactAlpha > 0) {
        this.impactAlpha = Math.max(0.25, this.impactAlpha - clampedDt * 0.55);
      }
    }

    stepManualDrive(dt, controls, simState, onCellChange, onCollision) {
      const clampedDt = Math.min(dt, 0.05);
      const sc = this.scenario;

      const forwardInput = (controls.up ? 1 : 0) - (controls.down ? 1 : 0);
      const turnInput = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);

      const turnTorque = turnInput * 10.5;
      this.rover.angularVel += turnTorque * clampedDt;
      this.rover.angularVel *= Math.pow(0.015, clampedDt);
      this.rover.angle += this.rover.angularVel * clampedDt;
      this.rover.targetAngle = this.rover.angle;

      const thrustMag = simState.energy > 0 ? (forwardInput * 11.5) / this.rover.mass : 0;
      const fx = Math.cos(this.rover.angle) * thrustMag;
      const fy = Math.sin(this.rover.angle) * thrustMag;

      this.rover.vx += fx * clampedDt;
      this.rover.vy += fy * clampedDt;
      this.rover.acceleration = Math.abs(thrustMag);

      const cosA = Math.cos(this.rover.angle);
      const sinA = Math.sin(this.rover.angle);
      const fwdVel = this.rover.vx * cosA + this.rover.vy * sinA;
      const latVel = -this.rover.vx * sinA + this.rover.vy * cosA;
      const dampedFwd = fwdVel * Math.pow(0.06, clampedDt);
      const dampedLat = latVel * Math.pow(0.0008, clampedDt);
      this.rover.vx = dampedFwd * cosA - dampedLat * sinA;
      this.rover.vy = dampedFwd * sinA + dampedLat * cosA;

      this.rover.x += this.rover.vx * clampedDt;
      this.rover.y += this.rover.vy * clampedDt;

      const r = this.rover.radius;
      const minX = 0.5 + r;
      const maxX = sc.cols + 0.5 - r;
      const minY = 0.5 + r;
      const maxY = sc.rows + 0.5 - r;
      let hitSomething = null;

      if (this.rover.x < minX) {
        this.rover.x = minX;
        this.rover.vx = Math.abs(this.rover.vx) * 0.45;
        hitSomething = { type: 'wall', targetRow: Math.round(this.rover.y), targetCol: 0 };
      } else if (this.rover.x > maxX) {
        this.rover.x = maxX;
        this.rover.vx = -Math.abs(this.rover.vx) * 0.45;
        hitSomething = { type: 'wall', targetRow: Math.round(this.rover.y), targetCol: sc.cols + 1 };
      }
      if (this.rover.y < minY) {
        this.rover.y = minY;
        this.rover.vy = Math.abs(this.rover.vy) * 0.45;
        hitSomething = { type: 'wall', targetRow: 0, targetCol: Math.round(this.rover.x) };
      } else if (this.rover.y > maxY) {
        this.rover.y = maxY;
        this.rover.vy = -Math.abs(this.rover.vy) * 0.45;
        hitSomething = { type: 'wall', targetRow: sc.rows + 1, targetCol: Math.round(this.rover.x) };
      }

      for (const [obsR, obsC] of sc.obstacles) {
        const boxMinX = obsC - 0.46;
        const boxMaxX = obsC + 0.46;
        const boxMinY = obsR - 0.46;
        const boxMaxY = obsR + 0.46;

        const closestX = Math.max(boxMinX, Math.min(this.rover.x, boxMaxX));
        const closestY = Math.max(boxMinY, Math.min(this.rover.y, boxMaxY));
        const dx = this.rover.x - closestX;
        const dy = this.rover.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < r * r) {
          const dist = Math.sqrt(distSq) || 0.0001;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = r - dist;
          this.rover.x += nx * overlap;
          this.rover.y += ny * overlap;

          const vn = this.rover.vx * nx + this.rover.vy * ny;
          if (vn < 0) {
            const restitution = 0.48;
            this.rover.vx -= (1 + restitution) * vn * nx;
            this.rover.vy -= (1 + restitution) * vn * ny;
          }
          hitSomething = { type: 'obstacle', targetRow: obsR, targetCol: obsC };
        }
      }

      if (hitSomething && this.manualCollisionCooldown <= 0) {
        this.manualCollisionCooldown = 0.45;
        this.impactCell = [hitSomething.targetRow, hitSomething.targetCol];
        this.impactAlpha = 1;
        this.spawnImpact(this.rover.x, this.rover.y, '#ef4444');
        if (onCollision) onCollision(hitSomething);
      }

      this.sonarCm = this.computeSonarCm();
      this.gyroDeg = Math.round((this.rover.angle * 180) / Math.PI);

      const curRow = Math.max(1, Math.min(sc.rows, Math.round(this.rover.y)));
      const curCol = Math.max(1, Math.min(sc.cols, Math.round(this.rover.x)));
      if ((curRow !== simState.row || curCol !== simState.col) && onCellChange) {
        onCellChange(curRow, curCol);
      }
    }

    animateStep(stepRecord, speedMultiplier, reducedMotion) {
      // Continuous SPIKE Prime differential-drive trajectory frames
      if (Array.isArray(stepRecord.frames) && stepRecord.frames.length > 0) {
        if (reducedMotion || speedMultiplier >= 99) {
          const last = stepRecord.frames[stepRecord.frames.length - 1];
          this._applyFrame(last);
          if (stepRecord.collision) {
            this.impactCell = [stepRecord.collision.targetRow, stepRecord.collision.targetCol];
            this.impactAlpha = 1;
          }
          this.visited.push([stepRecord.toPos[0], stepRecord.toPos[1]]);
          this.rover.vx = 0;
          this.rover.vy = 0;
          return Promise.resolve();
        }
        return this._playTrajectoryFrames(stepRecord, speedMultiplier || 1);
      }

      if (reducedMotion || speedMultiplier >= 99) {
        if (stepRecord.collision) {
          this.impactCell = [stepRecord.collision.targetRow, stepRecord.collision.targetCol];
          this.impactAlpha = 1;
        }
        this.moduleState = stepRecord.moduleAfter;
        this.rover.x = stepRecord.toPos[1];
        this.rover.y = stepRecord.toPos[0];
        this.rover.mass = stepRecord.moduleAfter === 'a bordo' ? 2.9 : 1.8;
        const targetDir = stepRecord.headingAfter || stepRecord.arg;
        if (targetDir && DIR_ANGLES[targetDir] !== undefined) {
          this.rover.angle = DIR_ANGLES[targetDir];
          this.rover.targetAngle = DIR_ANGLES[targetDir];
        }
        this.snapToState({
          row: stepRecord.toPos[0],
          col: stepRecord.toPos[1],
          heading: targetDir || 'este',
          moduleState: stepRecord.moduleAfter,
          clawState: stepRecord.clawAfter,
          visited: this.visited.concat([stepRecord.toPos])
        });
        return Promise.resolve();
      }

      const spd = speedMultiplier || 1;
      this.rover.mass = stepRecord.moduleAfter === 'a bordo' ? 2.9 : 1.8;

      if (stepRecord.fn === 'girar') {
        const targetHeading = stepRecord.headingAfter;
        this.rover.targetAngle = DIR_ANGLES[targetHeading] ?? this.rover.angle;
        return this._waitDuration(0.28 / spd);
      }

      if (stepRecord.fn === 'mover') {
        const targetHeading = stepRecord.arg || stepRecord.headingAfter;
        this.rover.targetAngle = DIR_ANGLES[targetHeading] ?? this.rover.angle;
        if (stepRecord.ok) return this._animateMove(stepRecord, spd);
        if (stepRecord.collision) return this._animateCollision(stepRecord, spd);
        return Promise.resolve();
      }

      if (stepRecord.fn === 'recoger') return this._animatePickUp(stepRecord, spd);
      if (stepRecord.fn === 'entregar') return this._animateDeliver(stepRecord, spd);

      if (stepRecord.fn === 'abrir_garra') {
        this.claw.targetExtension = 0.45;
        this.claw.targetJawOpen = 1.0;
        return this._waitDuration(0.32 / spd, () => { this.claw.targetExtension = 0.08; });
      }

      if (stepRecord.fn === 'cerrar_garra') {
        this.claw.targetExtension = 0.32;
        this.claw.targetJawOpen = 0.05;
        return this._waitDuration(0.32 / spd, () => { this.claw.targetExtension = 0.08; });
      }

      return Promise.resolve();
    }

    _applyFrame(f) {
      this.rover.x = f.x;
      this.rover.y = f.y;
      this.rover.angle = f.angle;
      this.rover.targetAngle = f.angle;
      this.rover.vx = f.vx || 0;
      this.rover.vy = f.vy || 0;
      this.rover.wheelPhase = f.wheelPhase ?? this.rover.wheelPhase;
      this.claw.jawOpen = f.jawOpen ?? this.claw.jawOpen;
      this.claw.targetJawOpen = this.claw.jawOpen;
      this.claw.extension = f.extension ?? this.claw.extension;
      this.claw.targetExtension = this.claw.extension;
      this.moduleState = f.moduleState || this.moduleState;
      this.modulePosVisual = { x: f.moduleX, y: f.moduleY };
      this.rover.mass = this.moduleState === 'a bordo' ? 2.9 : 1.8;
      this.sonarCm = f.sonarCm ?? this.computeSonarCm();
      this.gyroDeg = f.gyroDeg ?? 0;
    }

    _playTrajectoryFrames(stepRecord, spd) {
      return new Promise((resolve) => {
        const frames = stepRecord.frames;
        const totalDuration = Math.max(0.18, (frames.length / 30.0) / spd);
        let elapsed = 0;
        let lastVisited = this.visited[this.visited.length - 1] || [stepRecord.fromPos[0], stepRecord.fromPos[1]];

        this.activeAnim = {
          hasDirectAngle: true,
          hasDirectClaw: true,
          hasDirectWheel: true,
          update: (dt) => {
            elapsed += dt;
            const progress = Math.min(1, elapsed / totalDuration);
            const exactIdx = progress * (frames.length - 1);
            const i0 = Math.floor(exactIdx);
            const i1 = Math.min(frames.length - 1, i0 + 1);
            const alpha = exactIdx - i0;
            const f0 = frames[i0];
            const f1 = frames[i1];

            const interp = {
              x: f0.x + (f1.x - f0.x) * alpha,
              y: f0.y + (f1.y - f0.y) * alpha,
              angle: f0.angle + normalizeAngleDiff(f1.angle, f0.angle) * alpha,
              vx: f0.vx + (f1.vx - f0.vx) * alpha,
              vy: f0.vy + (f1.vy - f0.vy) * alpha,
              wheelPhase: f0.wheelPhase + (f1.wheelPhase - f0.wheelPhase) * alpha,
              jawOpen: f0.jawOpen + (f1.jawOpen - f0.jawOpen) * alpha,
              extension: f0.extension + (f1.extension - f0.extension) * alpha,
              moduleState: f1.moduleState,
              moduleX: f0.moduleX + (f1.moduleX - f0.moduleX) * alpha,
              moduleY: f0.moduleY + (f1.moduleY - f0.moduleY) * alpha,
              sonarCm: Math.round(f0.sonarCm + (f1.sonarCm - f0.sonarCm) * alpha),
              gyroDeg: Math.round(f0.gyroDeg + (f1.gyroDeg - f0.gyroDeg) * alpha)
            };

            this._applyFrame(interp);
            const cr = Math.max(1, Math.min(this.scenario.rows, Math.round(interp.y)));
            const cc = Math.max(1, Math.min(this.scenario.cols, Math.round(interp.x)));
            if (cr !== lastVisited[0] || cc !== lastVisited[1]) {
              lastVisited = [cr, cc];
              this.visited.push(lastVisited);
            }

            if (progress >= 1) {
              this._applyFrame(frames[frames.length - 1]);
              this.rover.vx = 0;
              this.rover.vy = 0;
              if (stepRecord.collision) {
                this.impactCell = [stepRecord.collision.targetRow, stepRecord.collision.targetCol];
                this.impactAlpha = 1;
                this.spawnImpact(this.rover.x, this.rover.y, '#ef4444');
              } else if (stepRecord.moduleAfter === 'a bordo' && stepRecord.fn === 'spike_claw') {
                this.spawnImpact(this.rover.x, this.rover.y, '#fbbf24');
              } else if (stepRecord.moduleAfter === 'entregado') {
                this.spawnImpact(this.modulePosVisual.x, this.modulePosVisual.y, '#22c55e');
              }
              this.activeAnim = null;
              resolve();
            }
          }
        };
      });
    }

    _animateMove(stepRecord, spd) {
      return new Promise((resolve) => {
        const startX = stepRecord.fromPos[1];
        const startY = stepRecord.fromPos[0];
        const endX = stepRecord.toPos[1];
        const endY = stepRecord.toPos[0];
        const massFactor = this.rover.mass / 1.8;
        const duration = (0.36 * massFactor) / spd;
        let elapsed = 0;

        this.activeAnim = {
          update: (dt) => {
            elapsed += dt;
            const t = Math.min(1, elapsed / duration);
            const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const prevX = this.rover.x;
            const prevY = this.rover.y;
            this.rover.x = startX + (endX - startX) * eased;
            this.rover.y = startY + (endY - startY) * eased;
            this.rover.vx = (this.rover.x - prevX) / Math.max(dt, 0.001);
            this.rover.vy = (this.rover.y - prevY) / Math.max(dt, 0.001);
            this.rover.acceleration = (1 - 2 * t) * (6 / (duration * duration));

            if (t >= 1) {
              this.rover.x = endX;
              this.rover.y = endY;
              this.rover.vx = 0;
              this.rover.vy = 0;
              this.rover.acceleration = 0;
              this.sonarCm = this.computeSonarCm();
              this.visited.push([stepRecord.toPos[0], stepRecord.toPos[1]]);
              this.activeAnim = null;
              resolve();
            }
          }
        };
      });
    }

    _animateCollision(stepRecord, spd) {
      return new Promise((resolve) => {
        const originX = stepRecord.fromPos[1];
        const originY = stepRecord.fromPos[0];
        const targetX = stepRecord.collision.targetCol;
        const targetY = stepRecord.collision.targetRow;
        const dx = targetX - originX;
        const dy = targetY - originY;
        const contactDist = 0.44;
        const impactX = originX + dx * contactDist;
        const impactY = originY + dy * contactDist;
        const isEnergy = stepRecord.collision.type === 'energy';

        const duration = 0.52 / spd;
        let elapsed = 0;
        let sparked = false;

        this.activeAnim = {
          update: (dt) => {
            elapsed += dt;
            const t = Math.min(1, elapsed / duration);

            if (isEnergy) {
              const shudder = Math.sin(t * Math.PI * 4) * 0.05 * (1 - t);
              this.rover.x = originX + dx * shudder;
              this.rover.y = originY + dy * shudder;
              if (!sparked) {
                sparked = true;
                this.impactCell = [stepRecord.fromPos[0], stepRecord.fromPos[1]];
                this.impactAlpha = 1;
                this.spawnImpact(originX, originY, '#ef4444');
              }
            } else if (t < 0.42) {
              const p = t / 0.42;
              const easeIn = p * p;
              this.rover.x = originX + (impactX - originX) * easeIn;
              this.rover.y = originY + (impactY - originY) * easeIn;
              this.rover.vx = dx * 3.5;
              this.rover.vy = dy * 3.5;
            } else {
              if (!sparked) {
                sparked = true;
                this.impactCell = [targetY, targetX];
                this.impactAlpha = 1;
                this.spawnImpact(originX + dx * 0.5, originY + dy * 0.5, '#ef4444');
              }
              const p = (t - 0.42) / 0.58;
              const damp = Math.pow(1 - p, 2);
              const bounce = Math.cos(p * Math.PI * 1.5);
              this.rover.x = originX + (impactX - originX) * damp * Math.max(0, bounce);
              this.rover.y = originY + (impactY - originY) * damp * Math.max(0, bounce);
              this.rover.vx = -dx * damp * 2;
              this.rover.vy = -dy * damp * 2;
            }

            if (t >= 1) {
              this.rover.x = originX;
              this.rover.y = originY;
              this.rover.vx = 0;
              this.rover.vy = 0;
              this.rover.acceleration = 0;
              this.activeAnim = null;
              resolve();
            }
          }
        };
      });
    }

    _animatePickUp(stepRecord, spd) {
      return new Promise((resolve) => {
        const total = 0.6 / spd;
        let elapsed = 0;
        let clamped = false;

        this.claw.targetExtension = 0.92;
        this.claw.targetJawOpen = 1.0;

        this.activeAnim = {
          update: (dt) => {
            elapsed += dt;
            const t = Math.min(1, elapsed / total);
            if (t > 0.38 && !clamped) {
              clamped = true;
              if (stepRecord.ok) {
                this.claw.targetJawOpen = 0.28;
                this.moduleState = 'a bordo';
                this.rover.mass = 2.9;
                this.spawnImpact(this.rover.x, this.rover.y, '#fbbf24');
              } else {
                this.claw.targetJawOpen = 0.05;
                this.spawnImpact(this.rover.x, this.rover.y, '#ef4444');
              }
            }
            if (t > 0.68) {
              this.claw.targetExtension = stepRecord.ok ? 0.4 : 0.08;
              if (!stepRecord.ok) this.claw.targetJawOpen = 0.9;
            }
            if (t >= 1) {
              this.activeAnim = null;
              resolve();
            }
          }
        };
      });
    }

    _animateDeliver(stepRecord, spd) {
      return new Promise((resolve) => {
        const total = 0.6 / spd;
        let elapsed = 0;
        let released = false;

        if (stepRecord.ok) this.claw.targetExtension = 0.78;
        else {
          this.claw.targetExtension = 0.65;
          this.claw.targetJawOpen = 0.9;
        }

        this.activeAnim = {
          update: (dt) => {
            elapsed += dt;
            const t = Math.min(1, elapsed / total);
            if (t > 0.42 && !released) {
              released = true;
              if (stepRecord.ok) {
                this.claw.targetJawOpen = 1.0;
                this.moduleState = 'entregado';
                this.modulePosVisual = { x: this.scenario.deliveryPos[1], y: this.scenario.deliveryPos[0] };
                this.rover.mass = 1.8;
                this.spawnImpact(this.modulePosVisual.x, this.modulePosVisual.y, '#22c55e');
              } else {
                this.claw.targetJawOpen = 0.05;
                this.spawnImpact(this.rover.x, this.rover.y, '#ef4444');
              }
            }
            if (t > 0.72) {
              this.claw.targetExtension = 0.08;
              this.claw.targetJawOpen = 0.9;
            }
            if (t >= 1) {
              this.activeAnim = null;
              resolve();
            }
          }
        };
      });
    }

    _waitDuration(duration, onComplete) {
      return new Promise((resolve) => {
        let elapsed = 0;
        this.activeAnim = {
          update: (dt) => {
            elapsed += dt;
            if (elapsed >= duration) {
              if (onComplete) onComplete();
              this.activeAnim = null;
              resolve();
            }
          }
        };
      });
    }
  }

  const api = { PhysicsWorld };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SimApp = root.SimApp || {};
    root.SimApp.Physics = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
