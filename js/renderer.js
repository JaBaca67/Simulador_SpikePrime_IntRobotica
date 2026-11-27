(function (root) {
  'use strict';

  // Aerospace JPL / Industrial Hardware Palette (warm charcoal & international orange)
  const PALETTE = {
    frameBg: '#0b0c0f',
    deckBase: '#14161c',
    deckAlt: '#171a21',
    gridLine: '#232732',
    gridMajor: '#383e4d',
    axisText: '#9ca3af',
    cellText: '#3f4554',
    trail: 'rgba(255, 90, 31, 0.34)',
    roverChassis: '#232731',
    roverTrim: '#ff5a1f',
    roverSteel: '#d1d5db',
    clawArm: '#e5e7eb',
    clawJoint: '#ff5a1f',
    moduleGold: '#fbbf24',
    moduleCore: '#fef08a',
    moduleGlow: 'rgba(251, 191, 36, 0.24)',
    deliveryGreen: '#22c55e',
    obstacleBody: '#1e212a',
    obstacleRim: '#6b7280',
    obstacleStripe: '#3a3f4b',
    danger: '#ef4444'
  };

  class ArenaRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.hoverCell = null;
      this.layout = {
        padLeft: 36,
        padTop: 34,
        padRight: 16,
        padBottom: 16,
        cellSize: 64
      };
    }

    resize() {
      const parent = this.canvas.parentElement;
      const dpr = root.devicePixelRatio || 1;
      const isGameMode = typeof document !== 'undefined' && document.body.classList.contains('is-game-mode');
      const cap = isGameMode ? 960 : 560;
      const maxDim = Math.min(parent.clientWidth - 16 || 480, parent.clientHeight - 16 || 480, cap);
      const size = Math.max(280, maxDim);
      this.canvas.style.width = `${size}px`;
      this.canvas.style.height = `${size}px`;
      this.canvas.width = Math.round(size * dpr);
      this.canvas.height = Math.round(size * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.logicalSize = size;
    }

    getCellFromPointer(clientX, clientY, scenario) {
      const rect = this.canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const { padLeft, padTop, cellSize } = this.layout;
      const col = Math.floor((x - padLeft) / cellSize) + 1;
      const row = Math.floor((y - padTop) / cellSize) + 1;
      if (row >= 1 && row <= scenario.rows && col >= 1 && col <= scenario.cols) {
        return [row, col];
      }
      return null;
    }

    _cellCenter(row, col) {
      const { padLeft, padTop, cellSize } = this.layout;
      return {
        cx: padLeft + (col - 0.5) * cellSize,
        cy: padTop + (row - 0.5) * cellSize
      };
    }

    render(physics, scenario, simState, timeSec, isEditing) {
      if (!this.logicalSize) this.resize();
      const ctx = this.ctx;
      const size = this.logicalSize;
      const rows = scenario.rows;
      const cols = scenario.cols;

      const availW = size - this.layout.padLeft - this.layout.padRight;
      const availH = size - this.layout.padTop - this.layout.padBottom;
      const cellSize = Math.floor(Math.min(availW / cols, availH / rows));
      this.layout.cellSize = cellSize;

      const boardW = cellSize * cols;
      const boardH = cellSize * rows;
      const ox = this.layout.padLeft;
      const oy = this.layout.padTop;

      // Clear background
      ctx.fillStyle = PALETTE.frameBg;
      ctx.fillRect(0, 0, size, size);

      // Axis ruler labels (1-indexed)
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PALETTE.axisText;

      for (let c = 1; c <= cols; c += 1) {
        ctx.fillText(String(c), ox + (c - 0.5) * cellSize, oy - 16);
      }
      for (let r = 1; r <= rows; r += 1) {
        ctx.fillText(String(r), ox - 18, oy + (r - 0.5) * cellSize);
      }

      // Metallic station deck tiles (subtle alternating plating + corner rivets)
      for (let r = 1; r <= rows; r += 1) {
        for (let c = 1; c <= cols; c += 1) {
          const x = ox + (c - 1) * cellSize;
          const y = oy + (r - 1) * cellSize;
          ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.deckBase : PALETTE.deckAlt;
          ctx.fillRect(x, y, cellSize, cellSize);

          ctx.strokeStyle = PALETTE.gridLine;
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, cellSize, cellSize);

          // Tiny corner rivets for physical deck feel
          ctx.fillStyle = '#262b36';
          ctx.fillRect(x + 3, y + 3, 2, 2);
          ctx.fillRect(x + cellSize - 5, y + cellSize - 5, 2, 2);

          ctx.fillStyle = PALETTE.cellText;
          ctx.font = '500 9.5px "JetBrains Mono", ui-monospace, monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(`${r},${c}`, x + 6, y + 5);
        }
      }

      // Outer calibrated frame
      ctx.strokeStyle = PALETTE.gridMajor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, boardW, boardH);

      // Visited tire track / telemetry trail
      if (physics.visited.length > 1) {
        ctx.save();
        ctx.strokeStyle = PALETTE.trail;
        ctx.lineWidth = Math.max(2.5, cellSize * 0.06);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        physics.visited.forEach(([r, c], idx) => {
          const pt = this._cellCenter(r, c);
          if (idx === 0) ctx.moveTo(pt.cx, pt.cy);
          else ctx.lineTo(pt.cx, pt.cy);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Start bay
      this._drawStartPad(scenario.start[0], scenario.start[1], cellSize);

      // Delivery docking bay
      this._drawDeliveryPad(
        scenario.deliveryPos[0],
        scenario.deliveryPos[1],
        cellSize,
        physics.moduleState === 'entregado',
        timeSec
      );

      // Bulkhead obstacles
      scenario.obstacles.forEach(([r, c]) => {
        this._drawObstacle(r, c, cellSize);
      });

      // Collision highlight on blocked cell or perimeter wall
      if (physics.impactCell && physics.impactAlpha > 0) {
        const [ir, ic] = physics.impactCell;
        if (ir >= 1 && ir <= rows && ic >= 1 && ic <= cols) {
          const x = ox + (ic - 1) * cellSize;
          const y = oy + (ir - 1) * cellSize;
          ctx.save();
          ctx.strokeStyle = PALETTE.danger;
          ctx.fillStyle = `rgba(239, 68, 68, ${0.22 * physics.impactAlpha})`;
          ctx.lineWidth = 2.5;
          ctx.fillRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
          ctx.strokeRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
          ctx.restore();
        } else {
          const clampedR = Math.max(1, Math.min(rows, ir));
          const clampedC = Math.max(1, Math.min(cols, ic));
          const x = ox + (clampedC - 1) * cellSize;
          const y = oy + (clampedR - 1) * cellSize;
          ctx.save();
          ctx.strokeStyle = PALETTE.danger;
          ctx.lineWidth = 4;
          ctx.beginPath();
          if (ir < 1) { ctx.moveTo(x, oy); ctx.lineTo(x + cellSize, oy); }
          if (ir > rows) { ctx.moveTo(x, oy + boardH); ctx.lineTo(x + cellSize, oy + boardH); }
          if (ic < 1) { ctx.moveTo(ox, y); ctx.lineTo(ox, y + cellSize); }
          if (ic > cols) { ctx.moveTo(ox + boardW, y); ctx.lineTo(ox + boardW, y + cellSize); }
          ctx.stroke();
          ctx.restore();
        }
      }

      // Module when available or delivered
      if (physics.moduleState !== 'a bordo') {
        this._drawModule(
          physics.modulePosVisual.y,
          physics.modulePosVisual.x,
          cellSize,
          physics.moduleState === 'entregado',
          timeSec
        );
      }

      // Rover + articulated 2-link claw
      this._drawRover(physics, simState, cellSize);

      // Module clamped inside claw when carried
      if (physics.moduleState === 'a bordo') {
        this._drawModule(
          physics.modulePosVisual.y,
          physics.modulePosVisual.x,
          cellSize * 0.76,
          false,
          timeSec
        );
      }

      // Shockwaves & spark particles
      physics.shockwaves.forEach((sw) => {
        const pt = this._cellCenter(sw.y, sw.x);
        ctx.save();
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = Math.max(0, sw.alpha);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.cx, pt.cy, sw.radius * cellSize * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      physics.particles.forEach((p) => {
        const pt = this._cellCenter(p.y, p.x);
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.beginPath();
        ctx.arc(pt.cx, pt.cy, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Map editor hover outline
      if (isEditing && this.hoverCell) {
        const [hr, hc] = this.hoverCell;
        const x = ox + (hc - 1) * cellSize;
        const y = oy + (hr - 1) * cellSize;
        ctx.save();
        ctx.strokeStyle = PALETTE.roverTrim;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(x + 3, y + 3, cellSize - 6, cellSize - 6);
        ctx.restore();
      }
    }

    _drawStartPad(row, col, cellSize) {
      const { cx, cy } = this._cellCenter(row, col);
      const r = cellSize * 0.34;
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 90, 31, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(255, 90, 31, 0.55)';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('BASE', cx, cy + r - 10);
      ctx.restore();
    }

    _drawDeliveryPad(row, col, cellSize, docked, timeSec) {
      const { cx, cy } = this._cellCenter(row, col);
      const s = cellSize * 0.38;
      const b = cellSize * 0.14;
      const ctx = this.ctx;
      const pulse = docked ? 1 : 0.72 + 0.28 * Math.sin(timeSec * 3.5);

      ctx.save();
      ctx.fillStyle = docked ? 'rgba(34, 197, 94, 0.2)' : 'rgba(34, 197, 94, 0.07)';
      ctx.fillRect(cx - s, cy - s, s * 2, s * 2);

      // Corner alignment brackets
      ctx.strokeStyle = PALETTE.deliveryGreen;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 2.4;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(cx + sx * s, cy + sy * (s - b));
        ctx.lineTo(cx + sx * s, cy + sy * s);
        ctx.lineTo(cx + sx * (s - b), cy + sy * s);
        ctx.stroke();
      });

      // Docking ring
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.38, 0, Math.PI * 2);
      ctx.moveTo(cx - s * 0.55, cy);
      ctx.lineTo(cx + s * 0.55, cy);
      ctx.moveTo(cx, cy - s * 0.55);
      ctx.lineTo(cx, cy + s * 0.55);
      ctx.stroke();

      ctx.fillStyle = PALETTE.deliveryGreen;
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('ENSAMBLAJE', cx, cy + s - 2);
      ctx.restore();
    }

    _drawObstacle(row, col, cellSize) {
      const { cx, cy } = this._cellCenter(row, col);
      const s = cellSize * 0.37;
      const ch = s * 0.25;
      const ctx = this.ctx;

      ctx.save();
      // Drop shadow for physical volume
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(cx - s + 3, cy - s + 4, s * 2, s * 2);

      // Beveled bulkhead container
      ctx.beginPath();
      ctx.moveTo(cx - s + ch, cy - s);
      ctx.lineTo(cx + s - ch, cy - s);
      ctx.lineTo(cx + s, cy - s + ch);
      ctx.lineTo(cx + s, cy + s - ch);
      ctx.lineTo(cx + s - ch, cy + s);
      ctx.lineTo(cx - s + ch, cy + s);
      ctx.lineTo(cx - s, cy + s - ch);
      ctx.lineTo(cx - s, cy - s + ch);
      ctx.closePath();

      ctx.fillStyle = PALETTE.obstacleBody;
      ctx.fill();
      ctx.strokeStyle = PALETTE.obstacleRim;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.save();
      ctx.clip();
      ctx.strokeStyle = PALETTE.obstacleStripe;
      ctx.lineWidth = 3.5;
      for (let d = -s * 2; d <= s * 2; d += 9) {
        ctx.beginPath();
        ctx.moveTo(cx + d - s, cy - s);
        ctx.lineTo(cx + d + s, cy + s);
        ctx.stroke();
      }
      ctx.restore();

      // Inner structural cross
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = 1.8;
      const r = s * 0.28;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
      ctx.restore();
    }

    _drawModule(rowPos, colPos, cellSize, docked, timeSec) {
      const { cx, cy } = this._cellCenter(rowPos, colPos);
      const r = cellSize * 0.24;
      const ctx = this.ctx;

      ctx.save();
      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.beginPath();
      ctx.arc(cx + 2, cy + 3, r, 0, Math.PI * 2);
      ctx.fill();

      // RF Beacon pulse
      const halo = r * (1.35 + 0.14 * Math.sin(timeSec * 4));
      ctx.fillStyle = docked ? 'rgba(34, 197, 94, 0.24)' : PALETTE.moduleGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, halo, 0, Math.PI * 2);
      ctx.fill();

      // Hexagonal transponder chassis
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = docked ? '#14532d' : '#78350f';
      ctx.fill();
      ctx.strokeStyle = docked ? PALETTE.deliveryGreen : PALETTE.moduleGold;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Twin dipole antennas
      ctx.strokeStyle = docked ? '#86efac' : '#fde68a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.45, cy - r * 0.7);
      ctx.lineTo(cx - r * 0.65, cy - r * 1.15);
      ctx.moveTo(cx + r * 0.45, cy - r * 0.7);
      ctx.lineTo(cx + r * 0.65, cy - r * 1.15);
      ctx.stroke();

      // Core LED
      ctx.fillStyle = docked ? '#4ade80' : PALETTE.moduleCore;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.33, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawRover(physics, simState, cellSize) {
      const { cx, cy } = this._cellCenter(physics.rover.y, physics.rover.x);
      const ctx = this.ctx;
      const bodyW = cellSize * 0.48;
      const bodyH = cellSize * 0.38;

      ctx.save();
      ctx.translate(cx, cy);

      // Velocity vector arrow when moving fast (physics telemetry visual)
      if (physics.rover.speed > 0.25) {
        const vx = physics.rover.vx;
        const vy = physics.rover.vy;
        const vLen = Math.min(cellSize * 0.55, Math.hypot(vx, vy) * cellSize * 0.14);
        const vAng = Math.atan2(vy, vx);
        ctx.save();
        ctx.rotate(vAng);
        ctx.strokeStyle = 'rgba(255, 90, 31, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(vLen, 0);
        ctx.lineTo(vLen - 5, -3);
        ctx.moveTo(vLen, 0);
        ctx.lineTo(vLen - 5, 3);
        ctx.stroke();
        ctx.restore();
      }

      ctx.rotate(physics.rover.angle);

      // Subtle forward optical sensor beam
      const grad = ctx.createLinearGradient(bodyW * 0.4, 0, bodyW * 1.35, 0);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bodyW * 0.4, -bodyH * 0.18);
      ctx.lineTo(bodyW * 1.35, -bodyH * 0.55);
      ctx.lineTo(bodyW * 1.35, bodyH * 0.55);
      ctx.lineTo(bodyW * 0.4, bodyH * 0.18);
      ctx.closePath();
      ctx.fill();

      // Chassis drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(-bodyW * 0.48 + 2, -bodyH * 0.44 + 3, bodyW * 0.96, bodyH * 0.88);

      // Articulated 2-Link Telescopic Claw
      const extPx = cellSize * (0.11 + physics.claw.extension * 0.25);
      const jawSpread = cellSize * (0.04 + physics.claw.jawOpen * 0.14);
      const tipX = bodyW * 0.38 + extPx;
      const fingerLen = cellSize * 0.13;

      ctx.strokeStyle = PALETTE.clawArm;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bodyW * 0.38, -bodyH * 0.24);
      ctx.lineTo(tipX, -jawSpread * 0.65);
      ctx.moveTo(bodyW * 0.38, bodyH * 0.24);
      ctx.lineTo(tipX, jawSpread * 0.65);
      ctx.stroke();

      ctx.strokeStyle = PALETTE.roverTrim;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tipX, -jawSpread * 0.65);
      ctx.lineTo(tipX + fingerLen * 0.7, -jawSpread);
      ctx.lineTo(tipX + fingerLen, -jawSpread * 0.42);
      ctx.moveTo(tipX, jawSpread * 0.65);
      ctx.lineTo(tipX + fingerLen * 0.7, jawSpread);
      ctx.lineTo(tipX + fingerLen, jawSpread * 0.42);
      ctx.stroke();

      ctx.fillStyle = PALETTE.clawJoint;
      ctx.beginPath();
      ctx.arc(tipX, -jawSpread * 0.65, 2.5, 0, Math.PI * 2);
      ctx.arc(tipX, jawSpread * 0.65, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // 4 Motorized Treads
      const wheelPositions = [
        [-bodyW * 0.32, -bodyH * 0.58],
        [bodyW * 0.28, -bodyH * 0.58],
        [-bodyW * 0.32, bodyH * 0.58],
        [bodyW * 0.28, bodyH * 0.58]
      ];
      const wheelW = cellSize * 0.18;
      const wheelH = cellSize * 0.1;

      wheelPositions.forEach(([wx, wy]) => {
        ctx.fillStyle = '#0f1116';
        ctx.strokeStyle = '#6b7280';
        ctx.lineWidth = 1.4;
        ctx.fillRect(wx - wheelW / 2, wy - wheelH / 2, wheelW, wheelH);
        ctx.strokeRect(wx - wheelW / 2, wy - wheelH / 2, wheelW, wheelH);

        const treadShift = ((Math.abs(physics.rover.wheelPhase) % (Math.PI * 2)) / (Math.PI * 2)) * wheelW;
        const barX = wx - wheelW / 2 + treadShift;
        ctx.strokeStyle = '#9ca3af';
        ctx.beginPath();
        ctx.moveTo(barX, wy - wheelH / 2);
        ctx.lineTo(barX, wy + wheelH / 2);
        ctx.stroke();
      });

      // Rover Chassis
      ctx.fillStyle = PALETTE.roverChassis;
      ctx.strokeStyle = simState.missionStatus === 'error' ? PALETTE.danger : PALETTE.roverTrim;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-bodyW * 0.5, -bodyH * 0.45);
      ctx.lineTo(bodyW * 0.34, -bodyH * 0.45);
      ctx.lineTo(bodyW * 0.52, -bodyH * 0.2);
      ctx.lineTo(bodyW * 0.52, bodyH * 0.2);
      ctx.lineTo(bodyW * 0.34, bodyH * 0.45);
      ctx.lineTo(-bodyW * 0.5, bodyH * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Aerospace Orange nose cowl + optical visor
      ctx.fillStyle = PALETTE.roverTrim;
      ctx.fillRect(bodyW * 0.22, -bodyH * 0.24, bodyW * 0.14, bodyH * 0.48);

      // Onboard energy bar
      const energyRatio = simState.maxEnergy > 0 ? simState.energy / simState.maxEnergy : 0;
      const barW = bodyW * 0.52;
      ctx.fillStyle = '#0b0c0f';
      ctx.fillRect(-bodyW * 0.36, -bodyH * 0.15, barW, bodyH * 0.3);
      ctx.fillStyle = energyRatio > 0.35 ? PALETTE.deliveryGreen : energyRatio > 0 ? PALETTE.moduleGold : PALETTE.danger;
      ctx.fillRect(-bodyW * 0.36, -bodyH * 0.15, barW * energyRatio, bodyH * 0.3);

      ctx.restore();
    }
  }

  const api = { ArenaRenderer };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SimApp = root.SimApp || {};
    root.SimApp.Renderer = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
