// Clean-room deterministic 8-ball pool simulation with 3D quaternion ball rotation,
// English/spin physics, ball-in-hand & break placement, trajectory preview,
// audio event stream, and 4-tier CPU AI.
// Coordinates are in table units: 1000 x 500 felt.
export const WIDTH = 1000;
export const HEIGHT = 500;
export const RADIUS = 12;
export const POCKET_R = 27;
export const KITCHEN_X = 250;
export const POCKETS = [
  [0, 0],
  [500, 0],
  [1000, 0],
  [0, 500],
  [500, 500],
  [1000, 500],
];

export const groupOf = (id) => (id === 0 || id === 8 ? null : id < 8 ? 'solids' : 'stripes');

// ─── Minimal 3D Quaternion helpers for true physical ball rolling ───
export function qNormalize(q) {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function qAxisAngle(ax, ay, az, angle) {
  const half = angle * 0.5;
  const s = Math.sin(half);
  return [Math.cos(half), ax * s, ay * s, az * s];
}

export function qMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

export function qRotateVec(q, v) {
  const [w, x, y, z] = q;
  const [vx, vy, vz] = v;
  // v' = v + 2 * q_vec × (q_vec × v + w * v)
  const cx1 = y * vz - z * vy + w * vx;
  const cy1 = z * vx - x * vz + w * vy;
  const cz1 = x * vy - y * vx + w * vz;
  return [
    vx + 2 * (y * cz1 - z * cy1),
    vy + 2 * (z * cx1 - x * cz1),
    vz + 2 * (x * cy1 - y * cx1),
  ];
}

// Deterministic initial ball orientation so racked balls look naturally seated
function initialOrientation(id) {
  if (id === 0) return [1, 0, 0, 0];
  if (id === 8) return qNormalize(qAxisAngle(0.15, -0.25, 0.95, 0.3));
  // Slight varied tilt while keeping numbers readable on the rack
  const a1 = ((id * 73) % 360) * (Math.PI / 180);
  const tilt = 0.25 + ((id * 29) % 100) / 160;
  const qz = qAxisAngle(0, 0, 1, a1);
  const qt = qAxisAngle(Math.cos(a1), Math.sin(a1), 0, tilt);
  return qNormalize(qMul(qt, qz));
}

const ball = (id, x, y) => ({
  id,
  x,
  y,
  vx: 0,
  vy: 0,
  sunk: false,
  spinX: 0,
  spinY: 0,
  hitSpinApplied: false,
  q: initialOrientation(id),
});

export class PoolSim {
  constructor(mode = 'practice', options = {}) {
    this.mode = mode; // 'practice' | 'versus' | 'cpu'
    this.difficulty = options.difficulty || 'medium'; // 'easy' | 'medium' | 'hard' | 'expert'
    this.balls = [ball(0, 250, 250)];
    // Standard 8-ball rack: apex 1, 8 in the middle (x = 752.4), solid & stripe on rear corners.
    const rack = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 6, 13, 7, 14, 15];
    let index = 0;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        this.balls.push(ball(rack[index++], 710 + row * 21.2, 250 + (col - row / 2) * 24.5));
      }
    }
    this.player = options.startingPlayer ?? 0; // 0 = Player 1 (You), 1 = Player 2 / Computer
    this.groups = [null, null];
    this.shots = 0;
    this.playerShots = [0, 0];
    this.moving = false;
    this.inHand = false;
    this.breakInHand = false;
    this.winner = null;
    this.foul = false;
    this.message =
      this.mode === 'cpu' && this.player === 1
        ? 'Computer will break.'
        : 'You will break. Drag cue ball behind line or aim.';
    this.potted = [];
    this.pocketedHistory = [];
    this.events = [];
    this.firstHit = null;
    this.railAfterHit = false;
    this.target = null;
    this.onEight = false;
  }

  remaining(group) {
    return this.balls.filter(
      (b) => !b.sunk && groupOf(b.id) === group && b.id !== 0 && b.id !== 8
    ).length;
  }

  pottedInGroup(group) {
    return this.balls
      .filter((b) => b.sunk && groupOf(b.id) === group && b.id !== 0 && b.id !== 8)
      .map((b) => b.id);
  }

  canPlaceCue(x, y, restrictToKitchen = this.breakInHand) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const maxX = restrictToKitchen ? KITCHEN_X : WIDTH - RADIUS;
    if (x < RADIUS || x > maxX || y < RADIUS || y > HEIGHT - RADIUS) return false;
    if (POCKETS.some(([px, py]) => Math.hypot(x - px, y - py) < 30)) return false;
    if (
      this.balls.some(
        (b) => b.id && !b.sunk && Math.hypot(x - b.x, y - b.y) < RADIUS * 2 + 1
      )
    ) {
      return false;
    }
    return true;
  }

  // Find nearest valid spot for the cue ball (used to show a live draggable ball after a foul/scratch)
  findSafeCueSpot(preferredX = 250, preferredY = 250, restrictToKitchen = false) {
    const maxX = restrictToKitchen ? KITCHEN_X : WIDTH - RADIUS;
    const cx = Math.max(RADIUS, Math.min(maxX, preferredX));
    const cy = Math.max(RADIUS, Math.min(HEIGHT - RADIUS, preferredY));
    if (this.canPlaceCue(cx, cy, restrictToKitchen)) return { x: cx, y: cy };
    for (let ring = 14; ring <= 420; ring += 14) {
      for (let step = 0; step < 16; step++) {
        const a = (step / 16) * Math.PI * 2;
        const tx = cx + Math.cos(a) * ring;
        const ty = cy + Math.sin(a) * ring;
        if (this.canPlaceCue(tx, ty, restrictToKitchen)) return { x: tx, y: ty };
      }
    }
    return { x: 250, y: 250 };
  }

  // Allow dragging the cue ball freely behind the head string before the break shot
  moveCueOnBreak(x, y) {
    if (this.shots !== 0 || this.moving || this.winner !== null) return false;
    if (!this.canPlaceCue(x, y, true)) return false;
    Object.assign(this.balls[0], {
      x,
      y,
      vx: 0,
      vy: 0,
      sunk: false,
      spinX: 0,
      spinY: 0,
      hitSpinApplied: false,
    });
    return true;
  }

  placeCue(x, y) {
    if (!this.inHand || !this.canPlaceCue(x, y, this.breakInHand)) return false;
    Object.assign(this.balls[0], {
      x,
      y,
      vx: 0,
      vy: 0,
      sunk: false,
      spinX: 0,
      spinY: 0,
      hitSpinApplied: false,
      q: [1, 0, 0, 0],
    });
    this.inHand = false;
    this.breakInHand = false;
    this.foul = false;
    this.message =
      this.mode === 'cpu'
        ? this.player === 0
          ? 'Cue ball placed. Take your shot.'
          : 'Computer placed the cue ball.'
        : this.mode === 'versus'
          ? `Player ${this.player + 1} to shoot.`
          : 'Cue ball placed. Aim your shot.';
    return true;
  }

  drainEvents() {
    if (!this.events.length) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  shoot(angle, power, spinX = 0, spinY = 0) {
    if (
      this.moving ||
      this.inHand ||
      this.winner !== null ||
      !Number.isFinite(angle) ||
      !Number.isFinite(power)
    ) {
      return false;
    }
    const clampedPower = Math.max(0, Math.min(1, power));
    const speed = 140 + clampedPower * 1400;
    const cue = this.balls[0];
    cue.vx = Math.cos(angle) * speed;
    cue.vy = Math.sin(angle) * speed;
    cue.spinX = Math.max(-1, Math.min(1, Number.isFinite(spinX) ? spinX : 0));
    cue.spinY = Math.max(-1, Math.min(1, Number.isFinite(spinY) ? spinY : 0));
    cue.hitSpinApplied = false;

    this.firstHit = null;
    this.railAfterHit = false;
    this.potted = [];
    this.foul = false;
    this.target = this.groups[this.player];
    this.onEight = this.target !== null && this.remaining(this.target) === 0;
    this.shots++;
    this.playerShots[this.player] = (this.playerShots[this.player] || 0) + 1;
    this.moving = true;
    this.message =
      this.mode === 'cpu' && this.player === 1 ? 'Computer shooting…' : 'Balls in motion…';
    this.events.push({ type: 'cue', power: clampedPower });
    return true;
  }

  step(dt) {
    if (!this.moving) return;
    // Substeps keep travel below a quarter ball diameter at maximum cue speed.
    const count = Math.max(1, Math.ceil(dt / (1 / 360)));
    const h = dt / count;
    for (let sub = 0; sub < count; sub++) {
      for (const b of this.balls) {
        if (b.sunk) continue;
        const stepDx = b.vx * h;
        const stepDy = b.vy * h;
        b.x += stepDx;
        b.y += stepDy;

        // Integrate true 3D no-slip rolling rotation into ball quaternion
        const dist = Math.hypot(stepDx, stepDy);
        if (dist > 1e-5) {
          const ux = stepDx / dist;
          const uy = stepDy / dist;
          // Axis perpendicular to horizontal motion: (-uy, ux, 0) rolls top surface toward (ux, uy)
          const rollAngle = (dist / RADIUS) * (b.id === 0 ? 1 + b.spinY * 0.45 : 1);
          const dq = qAxisAngle(-uy, ux, 0, rollAngle);
          b.q = qNormalize(qMul(dq, b.q));
        }

        // Visual + physical sidespin (English) around vertical Z axis
        if (b.id === 0 && Math.abs(b.spinX) > 0.02) {
          const dSpin = qAxisAngle(0, 0, 1, b.spinX * 6.5 * h);
          b.q = qNormalize(qMul(dSpin, b.q));
          const sp = Math.hypot(b.vx, b.vy);
          if (sp > 25) {
            const perpX = -b.vy / sp;
            const perpY = b.vx / sp;
            const curve = b.spinX * 26 * h;
            b.vx += perpX * curve;
            b.vy += perpY * curve;
            b.spinX *= Math.max(0, 1 - 1.1 * h);
          }
        }

        // Pocket check
        if (POCKETS.some(([x, y]) => Math.hypot(b.x - x, b.y - y) < POCKET_R)) {
          b.sunk = true;
          b.vx = b.vy = 0;
          b.spinX = b.spinY = 0;
          this.potted.push(b.id);
          if (b.id !== 0 && !this.pocketedHistory.includes(b.id)) {
            this.pocketedHistory.push(b.id);
          }
          this.events.push({ type: 'pocket', id: b.id, x: b.x, y: b.y });
          continue;
        }

        // Cushion collisions + sidespin English throw on rails
        let rail = false;
        let impactSpeed = 0;
        if (b.x < RADIUS || b.x > WIDTH - RADIUS) {
          const hitRight = b.x > WIDTH - RADIUS;
          b.x = Math.max(RADIUS, Math.min(WIDTH - RADIUS, b.x));
          impactSpeed = Math.abs(b.vx);
          b.vx *= -0.84;
          if (b.id === 0 && Math.abs(b.spinX) > 0.02) {
            b.vy += (hitRight ? 1 : -1) * b.spinX * Math.min(260, impactSpeed * 0.32);
            b.spinX *= 0.45;
          }
          rail = true;
        }
        if (b.y < RADIUS || b.y > HEIGHT - RADIUS) {
          const hitBottom = b.y > HEIGHT - RADIUS;
          b.y = Math.max(RADIUS, Math.min(HEIGHT - RADIUS, b.y));
          impactSpeed = Math.max(impactSpeed, Math.abs(b.vy));
          b.vy *= -0.84;
          if (b.id === 0 && Math.abs(b.spinX) > 0.02) {
            b.vx += (hitBottom ? -1 : 1) * b.spinX * Math.min(260, impactSpeed * 0.32);
            b.spinX *= 0.45;
          }
          rail = true;
        }
        if (rail) {
          if (this.firstHit !== null) this.railAfterHit = true;
          if (impactSpeed > 18) this.events.push({ type: 'rail', speed: impactSpeed });
        }

        // Realistic two-regime cloth friction: subtle viscous drag + smooth rolling resistance
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > 0) {
          const decel = (105 + speed * 0.055) * h;
          const next = Math.max(0, speed - decel);
          if (next < 3) {
            b.vx = b.vy = 0;
            b.spinX = b.spinY = 0;
          } else {
            const scale = next / speed;
            b.vx *= scale;
            b.vy *= scale;
          }
        }
      }

      // Ball-to-ball elastic collisions
      for (let i = 0; i < this.balls.length; i++) {
        const a = this.balls[i];
        if (a.sunk) continue;
        for (let j = i + 1; j < this.balls.length; j++) {
          const b = this.balls[j];
          if (b.sunk) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d >= RADIUS * 2) continue;
          const nx = d ? dx / d : 1;
          const ny = d ? dy / d : 0;
          const overlap = (RADIUS * 2 - d) / 2 + 0.001;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
          const impulse = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (impulse <= 0) continue;

          a.vx -= impulse * 0.98 * nx;
          a.vy -= impulse * 0.98 * ny;
          b.vx += impulse * 0.98 * nx;
          b.vy += impulse * 0.98 * ny;

          if (impulse > 10) {
            this.events.push({ type: 'ball', speed: impulse });
          }

          if (a.id === 0) {
            if (this.firstHit === null) this.firstHit = b.id;
            // Apply follow (topspin: spinY > 0) or draw (backspin: spinY < 0)
            if (!a.hitSpinApplied && Math.abs(a.spinY) > 0.04) {
              a.hitSpinApplied = true;
              const followImpulse = a.spinY * impulse * 0.42;
              a.vx += nx * followImpulse;
              a.vy += ny * followImpulse;
              a.spinY *= 0.25;
            }
          }
        }
      }
    }
    if (this.balls.every((b) => b.sunk || (!b.vx && !b.vy))) this.finishShot();
  }

  finishShot() {
    this.moving = false;
    const scratch = this.potted.includes(0);
    const nameOf = (p) =>
      this.mode === 'cpu' ? (p === 0 ? 'You' : 'Computer') : `Player ${p + 1}`;

    if (this.mode === 'practice') {
      if (this.balls.slice(1).every((b) => b.sunk)) {
        this.winner = 0;
        this.message = 'Table cleared!';
      } else {
        this.inHand = scratch;
        this.foul = scratch;
        this.message = scratch
          ? 'Scratch! Drag or tap to place the cue ball.'
          : this.potted.length
            ? 'Nice shot! Shoot again.'
            : 'Line up your next shot.';
      }
      return;
    }

    const wrongFirst =
      this.firstHit === null ||
      (this.target
        ? this.onEight
          ? this.firstHit !== 8
          : groupOf(this.firstHit) !== this.target
        : this.firstHit === 8);
    const foul = scratch || wrongFirst || (!this.railAfterHit && !this.potted.length);

    if (this.potted.includes(8)) {
      const legal = !foul && (this.onEight || (this.shots === 1 && !scratch));
      this.winner = legal ? this.player : 1 - this.player;
      if (this.mode === 'cpu') {
        this.message =
          this.winner === 0
            ? legal
              ? 'You win!'
              : 'You win — Computer fouled the 8-ball!'
            : legal
              ? 'Computer wins.'
              : 'Computer wins — early or foul 8-ball.';
      } else {
        this.message = `Player ${this.winner + 1} wins${legal ? '!' : ' — early or foul 8-ball.'}`;
      }
      return;
    }

    // Mini-game / 247-style rule: first legal pot assigns groups, including the break.
    let justAssigned = false;
    if (!foul && !this.target) {
      const first = this.potted.find((id) => groupOf(id));
      if (first) {
        this.groups[this.player] = groupOf(first);
        this.groups[1 - this.player] = groupOf(first) === 'solids' ? 'stripes' : 'solids';
        justAssigned = true;
      }
    }

    const keepsTurn =
      !foul && this.potted.some((id) => groupOf(id) === this.groups[this.player]);
    if (!keepsTurn) this.player = 1 - this.player;
    this.inHand = foul;
    this.foul = foul;

    if (foul) {
      const reason = scratch
        ? 'Scratch'
        : this.firstHit === null
          ? 'Missed all balls'
          : wrongFirst
            ? 'Wrong ball hit first'
            : 'No rail hit';
      this.message =
        this.mode === 'cpu'
          ? this.player === 0
            ? `Foul (${reason})! Drag or tap to place the cue ball.`
            : `Foul (${reason})! Computer gets ball in hand.`
          : `Foul (${reason}) — Player ${this.player + 1}, drag or tap to place cue ball.`;
    } else if (keepsTurn) {
      if (this.shots === 1) {
        this.message =
          this.mode === 'cpu' && this.player === 1
            ? 'Computer potted off the break!'
            : 'Great break! Shoot again.';
      } else if (justAssigned) {
        const g = this.groups[this.player];
        this.message =
          this.mode === 'cpu' && this.player === 0
            ? `You are ${g}! Shoot again.`
            : `${nameOf(this.player)} takes ${g}. Shoot again.`;
      } else {
        this.message =
          this.mode === 'cpu' && this.player === 1
            ? 'Computer shoots again.'
            : this.mode === 'cpu'
              ? 'Shoot again.'
              : `Player ${this.player + 1} shoots again.`;
      }
    } else {
      this.message =
        this.mode === 'cpu'
          ? this.player === 0
            ? 'Your turn.'
            : "Computer's turn."
          : `Player ${this.player + 1} to shoot.`;
    }
  }
}

/**
 * Raycast the cue shot to compute the exact 247-style aiming beam, ghost ball,
 * target object-ball trajectory, cue deflection line, and rail rebound.
 */
export function computeAimPreview(sim, angle, spinX = 0, spinY = 0) {
  const cue = sim.balls[0];
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  let dist = 1600;
  let hitRail = null;
  if (dx > 1e-6) {
    const t = (WIDTH - RADIUS - cue.x) / dx;
    if (t < dist) {
      dist = t;
      hitRail = 'x';
    }
  } else if (dx < -1e-6) {
    const t = (RADIUS - cue.x) / dx;
    if (t < dist) {
      dist = t;
      hitRail = 'x';
    }
  }
  if (dy > 1e-6) {
    const t = (HEIGHT - RADIUS - cue.y) / dy;
    if (t < dist) {
      dist = t;
      hitRail = 'y';
    }
  } else if (dy < -1e-6) {
    const t = (RADIUS - cue.y) / dy;
    if (t < dist) {
      dist = t;
      hitRail = 'y';
    }
  }

  let hitBall = null;
  for (const b of sim.balls) {
    if (b.id === 0 || b.sunk) continue;
    const rx = b.x - cue.x;
    const ry = b.y - cue.y;
    const along = rx * dx + ry * dy;
    if (along <= 0) continue;
    const side = rx * dy - ry * dx;
    const minSep = RADIUS * 2;
    if (Math.abs(side) >= minSep) continue;
    const hitDist = Math.max(0, along - Math.sqrt(minSep * minSep - side * side));
    if (hitDist < dist) {
      dist = hitDist;
      hitBall = b;
      hitRail = null;
    }
  }

  const gx = cue.x + dx * dist;
  const gy = cue.y + dy * dist;

  let legalTarget = true;
  if (hitBall && sim.mode !== 'practice') {
    const grp = sim.groups[sim.player];
    const onEight = grp !== null && sim.remaining(grp) === 0;
    if (grp) {
      legalTarget = onEight ? hitBall.id === 8 : groupOf(hitBall.id) === grp;
    } else {
      legalTarget = hitBall.id !== 8;
    }
  }

  let targetDir = null;
  let cueDeflectDir = null;
  let railReflectDir = null;

  if (hitBall) {
    const nx = hitBall.x - gx;
    const ny = hitBall.y - gy;
    const nLen = Math.hypot(nx, ny) || 1;
    const tnx = nx / nLen;
    const tny = ny / nLen;
    targetDir = { x: tnx, y: tny };

    const dot = dx * tnx + dy * tny;
    const cx = dx - dot * tnx + tnx * spinY * 0.42 * dot;
    const cy = dy - dot * tny + tny * spinY * 0.42 * dot;
    const cLen = Math.hypot(cx, cy);
    if (cLen > 0.06) {
      cueDeflectDir = { x: cx / cLen, y: cy / cLen, strength: Math.min(1, cLen) };
    }
  } else if (hitRail) {
    let rx = hitRail === 'x' ? -dx : dx;
    let ry = hitRail === 'y' ? -dy : dy;
    if (Math.abs(spinX) > 0.02) {
      if (hitRail === 'x') ry += (dx > 0 ? 1 : -1) * spinX * 0.28;
      else rx += (dy > 0 ? -1 : 1) * spinX * 0.28;
      const rl = Math.hypot(rx, ry) || 1;
      rx /= rl;
      ry /= rl;
    }
    railReflectDir = { x: rx, y: ry };
  }

  return {
    ghostX: gx,
    ghostY: gy,
    dist,
    hitBall,
    legalTarget,
    targetDir,
    cueDeflectDir,
    railReflectDir,
  };
}

function isPathClear(sim, x1, y1, x2, y2, ignoreIds) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return true;
  const ux = dx / len;
  const uy = dy / len;
  for (const b of sim.balls) {
    if (b.sunk || ignoreIds.includes(b.id)) continue;
    const rx = b.x - x1;
    const ry = b.y - y1;
    const along = rx * ux + ry * uy;
    if (along <= 0 || along >= len) continue;
    const perp = Math.abs(rx * uy - ry * ux);
    if (perp < RADIUS * 2.08) return false;
  }
  return true;
}

/**
 * Pick a legal cue-ball placement when the CPU has ball in hand.
 */
export function chooseCpuPlacement(sim) {
  const grp = sim.groups[sim.player];
  const onEight = grp !== null && sim.remaining(grp) === 0;
  const targets = sim.balls.filter((b) => {
    if (b.sunk || b.id === 0) return false;
    if (onEight) return b.id === 8;
    if (grp) return groupOf(b.id) === grp;
    return b.id !== 8;
  });

  let best = null;
  for (const t of targets) {
    for (const [px, py] of POCKETS) {
      if (!isPathClear(sim, t.x, t.y, px, py, [0, t.id])) continue;
      const dx = t.x - px;
      const dy = t.y - py;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      for (const dist of [130, 190, 260, 90]) {
        const cx = t.x + ux * dist;
        const cy = t.y + uy * dist;
        if (sim.canPlaceCue(cx, cy) && isPathClear(sim, cx, cy, t.x, t.y, [0, t.id])) {
          const score = 1000 - d - Math.abs(dist - 160);
          if (!best || score > best.score) best = { x: cx, y: cy, score };
        }
      }
    }
  }
  if (best) return { x: best.x, y: best.y };
  return sim.findSafeCueSpot(250, 250, false);
}

/**
 * Evaluate all legal shots for the Computer opponent according to 247 Pool's
 * 4 difficulty levels: easy, medium, hard, expert.
 */
export function chooseCpuShot(sim, difficulty = 'medium') {
  const cue = sim.balls[0];
  const jitterByDiff = {
    easy: 0.075,
    medium: 0.032,
    hard: 0.012,
    expert: 0.003,
  };
  const jitter = jitterByDiff[difficulty] ?? 0.032;

  if (sim.shots === 0) {
    const apex = sim.balls.find((b) => b.id === 1 && !b.sunk) || sim.balls[1];
    const baseAngle = Math.atan2(apex.y - cue.y, apex.x - cue.x);
    return {
      angle: baseAngle + (Math.random() - 0.5) * (jitter * 0.6),
      power: 0.92 + Math.random() * 0.08,
      spinX: 0,
      spinY: 0.15,
    };
  }

  const grp = sim.groups[sim.player];
  const onEight = grp !== null && sim.remaining(grp) === 0;
  const targets = sim.balls.filter((b) => {
    if (b.sunk || b.id === 0) return false;
    if (onEight) return b.id === 8;
    if (grp) return groupOf(b.id) === grp;
    return b.id !== 8;
  });

  const candidates = [];
  for (const t of targets) {
    for (const [px, py] of POCKETS) {
      const aimPx = px === 0 ? 12 : px === WIDTH ? WIDTH - 12 : px;
      const aimPy = py === 0 ? 12 : py === HEIGHT ? HEIGHT - 12 : py;
      const toPx = aimPx - t.x;
      const toPy = aimPy - t.y;
      const pocketDist = Math.hypot(toPx, toPy);
      if (pocketDist < 1) continue;
      const pux = toPx / pocketDist;
      const puy = toPy / pocketDist;

      const gx = t.x - pux * (RADIUS * 2);
      const gy = t.y - puy * (RADIUS * 2);
      if (gx < RADIUS || gx > WIDTH - RADIUS || gy < RADIUS || gy > HEIGHT - RADIUS) continue;

      const toGx = gx - cue.x;
      const toGy = gy - cue.y;
      const cueDist = Math.hypot(toGx, toGy);
      if (cueDist < 1) continue;
      const cux = toGx / cueDist;
      const cuy = toGy / cueDist;

      const alignment = cux * pux + cuy * puy;
      if (alignment < 0.22) continue;

      if (!isPathClear(sim, cue.x, cue.y, gx, gy, [0, t.id])) continue;
      if (!isPathClear(sim, t.x, t.y, aimPx, aimPy, [0, t.id])) continue;

      const angle = Math.atan2(toGy, toGx);
      const power = Math.min(0.88, Math.max(0.28, (cueDist + pocketDist * 1.15) / 1150));
      const score = alignment * 120 - (cueDist + pocketDist) * 0.08;
      candidates.push({ angle, power, score, spinX: 0, spinY: alignment > 0.85 ? -0.15 : 0.1 });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  if (candidates.length > 0) {
    const pickIdx =
      difficulty === 'easy' && candidates.length > 1 && Math.random() < 0.45 ? 1 : 0;
    const chosen = candidates[pickIdx];
    const error = (Math.random() - 0.5) * 2 * jitter;
    return {
      angle: chosen.angle + error,
      power: Math.max(0.22, Math.min(0.95, chosen.power + (Math.random() - 0.5) * 0.08)),
      spinX: chosen.spinX,
      spinY: chosen.spinY,
    };
  }

  let fallback = targets[0];
  let minD = Infinity;
  for (const t of targets) {
    const d = Math.hypot(t.x - cue.x, t.y - cue.y);
    if (d < minD && isPathClear(sim, cue.x, cue.y, t.x, t.y, [0, t.id])) {
      minD = d;
      fallback = t;
    }
  }
  if (fallback) {
    return {
      angle: Math.atan2(fallback.y - cue.y, fallback.x - cue.x) + (Math.random() - 0.5) * jitter,
      power: 0.45,
      spinX: 0,
      spinY: 0,
    };
  }
  return { angle: 0, power: 0.4, spinX: 0, spinY: 0 };
}
