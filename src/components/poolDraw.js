import { WIDTH, HEIGHT, RADIUS, KITCHEN_X, POCKETS, computeAimPreview, qRotateVec } from './poolSim';

// Classic billiard ball palette matching standard tournament & 247 Pool colors
export const BALL_COLORS = [
  '#f8f6ee', // 0 cue
  '#f4c21c', // 1 yellow
  '#1f5cc9', // 2 blue
  '#d92a27', // 3 red
  '#6a2ca8', // 4 purple
  '#f26c1d', // 5 orange
  '#19a356', // 6 green (distinct contrast against emerald felt)
  '#8c1f24', // 7 maroon
  '#17191d', // 8 black
];

export const CANVAS_W = 1140;
export const CANVAS_H = 640;
export const PAD = 70; // Felt offset inside 1140x640 canvas (1000x500 felt)

// 6 Aramith Pro-Cup red dots on the cue ball (±X, ±Y, ±Z) so spin & roll are unmistakably visible
const PRO_CUP_SPOTS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

// Draw the curved 3D equatorial stripe band of a striped ball (9–15) projected onto the visible hemisphere.
function drawCurvedStripeBand(g, q, color, r) {
  // Ball's local stripe band spans latitude y_local in [-BAND_SIN, +BAND_SIN] around the equatorial plane (normal = local Y)
  const bandHalf = 0.56;
  const bandCos = Math.sqrt(1 - bandHalf * bandHalf);
  const steps = 20;

  // Compute front-hemisphere points along upper and lower latitude circles of the band
  const upper = [];
  const lower = [];
  for (let i = 0; i <= steps; i++) {
    const phi = (i / steps) * Math.PI * 2;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const u = qRotateVec(q, [bandCos * c, bandHalf, bandCos * s]);
    const l = qRotateVec(q, [bandCos * c, -bandHalf, bandCos * s]);
    upper.push(u);
    lower.push(l);
  }

  // Paint the band cleanly using small spherical quads for every segment whose midpoint faces the camera (z > -0.15)
  g.fillStyle = color;
  for (let i = 0; i < steps; i++) {
    const u0 = upper[i];
    const u1 = upper[i + 1];
    const l0 = lower[i];
    const l1 = lower[i + 1];
    // Skip back-facing quads behind the limb
    if (u0[2] < -0.18 && u1[2] < -0.18 && l0[2] < -0.18 && l1[2] < -0.18) continue;
    g.beginPath();
    g.moveTo(u0[0] * r, u0[1] * r);
    g.lineTo(u1[0] * r, u1[1] * r);
    g.lineTo(l1[0] * r, l1[1] * r);
    g.lineTo(l0[0] * r, l0[1] * r);
    g.closePath();
    g.fill();
  }
}

// Draw a foreshortened circular disc/number on a 3D surface point of the sphere
function drawProjectedNumberDisc(g, id, p, tangentX, r) {
  const [px, py, pz] = p;
  if (pz <= 0.12) return; // Back hemisphere or grazing edge

  const sx = px * r;
  const sy = py * r;
  const discR = r * 0.48;
  // Perspective foreshortening perpendicular to the limb
  const radLen = Math.hypot(px, py);
  const limbAngle = radLen > 1e-4 ? Math.atan2(py, px) : 0;
  const digitRot = Math.atan2(tangentX[1], tangentX[0]);

  g.save();
  g.translate(sx, sy);

  // Foreshortened ivory number circle
  g.save();
  g.rotate(limbAngle);
  g.scale(Math.max(0.18, pz), 1);
  g.fillStyle = '#fcfaf2';
  g.beginPath();
  g.arc(0, 0, discR, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.16)';
  g.lineWidth = 0.6;
  g.stroke();
  g.restore();

  // Foreshortened & rotated number text so the digit rolls with the ball
  g.save();
  g.globalAlpha *= Math.min(1, (pz - 0.12) * 2.4);
  g.rotate(limbAngle);
  g.scale(Math.max(0.22, pz), 1);
  g.rotate(digitRot - limbAngle);
  g.fillStyle = '#14161a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${Math.max(7, Math.round(r * 0.66))}px system-ui, -apple-system, sans-serif`;
  g.fillText(String(id), 0, 0.5);
  // Subtle underline under 6 and 9 like real billiard balls
  if (id === 6 || id === 9) {
    g.fillRect(-r * 0.16, r * 0.25, r * 0.32, 0.9);
  }
  g.restore();

  g.restore();
}

export function drawBallSprite(g, id, x, y, r = RADIUS, alpha = 1, q = [1, 0, 0, 0]) {
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);

  // 1. Directional cast shadow away from overhead center pool lamp + tight contact shadow
  const lampDx = (x - WIDTH * 0.5) / (WIDTH * 0.5);
  const lampDy = (y - HEIGHT * 0.5) / (HEIGHT * 0.5);
  const shX = 2.2 + lampDx * 3.8;
  const shY = 3.2 + lampDy * 2.4;

  const castGrad = g.createRadialGradient(shX, shY, r * 0.15, shX, shY, r * 1.15);
  castGrad.addColorStop(0, 'rgba(0, 0, 0, 0.44)');
  castGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.22)');
  castGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = castGrad;
  g.beginPath();
  g.ellipse(shX, shY, r * 1.12, r * 1.02, 0, 0, Math.PI * 2);
  g.fill();

  // Tight ambient occlusion directly underneath ball contact point
  g.fillStyle = 'rgba(0, 0, 0, 0.45)';
  g.beginPath();
  g.ellipse(0.6, 1.4, r * 0.82, r * 0.72, 0, 0, Math.PI * 2);
  g.fill();

  // 2. Sphere base fill
  const isStripe = id > 8;
  const baseColor = isStripe ? '#f6f3e8' : BALL_COLORS[id] || '#f6f3e8';
  g.fillStyle = baseColor;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();

  // 3. Clip to sphere silhouette for 3D rotating texture + realistic phenolic lighting
  g.save();
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.clip();

  if (isStripe) {
    drawCurvedStripeBand(g, q, BALL_COLORS[id - 8], r);
  }

  // Opposite-pole number spots (front +Z and back -Z) so a number rolls naturally into & out of view
  if (id > 0) {
    const frontPole = qRotateVec(q, [0, 0, 1]);
    const frontTan = qRotateVec(q, [1, 0, 0]);
    drawProjectedNumberDisc(g, id, frontPole, frontTan, r);

    const backPole = [-frontPole[0], -frontPole[1], -frontPole[2]];
    const backTan = [-frontTan[0], -frontTan[1], -frontTan[2]];
    drawProjectedNumberDisc(g, id, backPole, backTan, r);
  } else {
    // Aramith Pro-Cup 6-dot cue ball: dots visibly tumble with roll & English spin!
    for (const spot of PRO_CUP_SPOTS) {
      const p = qRotateVec(q, spot);
      if (p[2] <= 0.14) continue;
      const limbAngle = Math.atan2(p[1], p[0]);
      g.save();
      g.translate(p[0] * r, p[1] * r);
      g.rotate(limbAngle);
      g.scale(Math.max(0.2, p[2]), 1);
      g.fillStyle = `rgba(205, 32, 32, ${Math.min(0.85, p[2] * 1.15)})`;
      g.beginPath();
      g.arc(0, 0, Math.max(1.5, r * 0.145), 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  // 4. Realistic 3D spherical lighting: overhead pool-lamp shading + deep bottom limb shadow
  const lightX = -r * 0.28 - lampDx * r * 0.16;
  const lightY = -r * 0.34 - lampDy * r * 0.14;
  const bodyShade = g.createRadialGradient(lightX, lightY, r * 0.08, 0, 0, r * 1.06);
  bodyShade.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  bodyShade.addColorStop(0.38, 'rgba(255, 255, 255, 0.02)');
  bodyShade.addColorStop(0.72, 'rgba(0, 0, 0, 0.18)');
  bodyShade.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
  g.fillStyle = bodyShade;
  g.fillRect(-r, -r, r * 2, r * 2);

  // Subtle green felt bounce light reflecting onto lower rim of the sphere
  const bounce = g.createRadialGradient(0, r * 0.92, r * 0.1, 0, r * 0.85, r * 0.85);
  bounce.addColorStop(0, 'rgba(34, 165, 92, 0.32)');
  bounce.addColorStop(1, 'rgba(34, 165, 92, 0)');
  g.fillStyle = bounce;
  g.fillRect(-r, -r, r * 2, r * 2);

  // Crisp glossy phenolic studio reflection (overhead lamp soft sheen + sharp specular hotspot)
  const gloss = g.createRadialGradient(lightX, lightY, 0, lightX, lightY, r * 0.56);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
  gloss.addColorStop(0.3, 'rgba(255, 255, 255, 0.22)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = gloss;
  g.beginPath();
  g.arc(lightX, lightY, r * 0.56, 0, Math.PI * 2);
  g.fill();

  // Sharp overhead light-bar pinpoint glint
  g.fillStyle = 'rgba(255, 255, 255, 0.88)';
  g.beginPath();
  g.ellipse(lightX * 0.92, lightY * 0.92, r * 0.18, r * 0.11, -0.45, 0, Math.PI * 2);
  g.fill();

  g.restore(); // end sphere clip

  // Subtle glass Fresnel edge rim (keeps dark balls crisp against the felt)
  g.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  g.lineWidth = 0.85;
  g.beginPath();
  g.arc(0, 0, r - 0.35, 0, Math.PI * 2);
  g.stroke();

  g.restore();
}

export function drawPool(g, sim, angle, power, options = {}) {
  const {
    spinX = 0,
    spinY = 0,
    inHandPoint = null,
    draggingCue = false,
    canDragBreak = false,
    showGuide = true,
    isPulling = false,
  } = options;

  const canvas = g.canvas;
  g.setTransform(canvas.width / CANVAS_W, 0, 0, canvas.height / CANVAS_H, 0, 0);
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Outer drop shadow under table frame
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.75)';
  g.shadowBlur = 24;
  g.shadowOffsetY = 8;
  g.fillStyle = '#2d150b';
  g.beginPath();
  g.roundRect(14, 14, CANVAS_W - 28, CANVAS_H - 28, 34);
  g.fill();
  g.restore();

  // Warm mahogany wood rail frame (247 Pool signature glossy walnut/mahogany)
  const woodGrad = g.createLinearGradient(0, 14, 0, CANVAS_H - 14);
  woodGrad.addColorStop(0, '#7c3f1d');
  woodGrad.addColorStop(0.12, '#5a2910');
  woodGrad.addColorStop(0.5, '#6a3316');
  woodGrad.addColorStop(0.88, '#4e220c');
  woodGrad.addColorStop(1, '#391708');
  g.fillStyle = woodGrad;
  g.beginPath();
  g.roundRect(16, 16, CANVAS_W - 32, CANVAS_H - 32, 32);
  g.fill();

  // Subtle wood highlight bevel
  g.strokeStyle = 'rgba(255, 214, 170, 0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(18, 18, CANVAS_W - 36, CANVAS_H - 36, 30);
  g.stroke();

  // Brushed chrome/steel corner & middle pocket castings
  const drawChromeCorner = (rectX, rectY, rw, rh) => {
    g.save();
    const cg = g.createLinearGradient(rectX, rectY, rectX + rw, rectY + rh);
    cg.addColorStop(0, '#eef1f4');
    cg.addColorStop(0.32, '#c5cbd2');
    cg.addColorStop(0.65, '#7e8690');
    cg.addColorStop(1, '#d9dfe6');
    g.fillStyle = cg;
    g.beginPath();
    g.roundRect(rectX, rectY, rw, rh, 24);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  };

  drawChromeCorner(16, 16, 86, 86);
  drawChromeCorner(CANVAS_W - 102, 16, 86, 86);
  drawChromeCorner(16, CANVAS_H - 102, 86, 86);
  drawChromeCorner(CANVAS_W - 102, CANVAS_H - 102, 86, 86);

  const sideMetalGrad = (x, y, w) => {
    const mg = g.createLinearGradient(x, y, x + w, y);
    mg.addColorStop(0, '#8d959e');
    mg.addColorStop(0.3, '#e7ecf0');
    mg.addColorStop(0.7, '#b5bdc6');
    mg.addColorStop(1, '#7a828b');
    return mg;
  };
  g.fillStyle = sideMetalGrad(CANVAS_W / 2 - 42, 16, 84);
  g.beginPath();
  g.roundRect(CANVAS_W / 2 - 42, 16, 84, 44, 12);
  g.fill();
  g.fillStyle = sideMetalGrad(CANVAS_W / 2 - 42, CANVAS_H - 60, 84);
  g.beginPath();
  g.roundRect(CANVAS_W / 2 - 42, CANVAS_H - 60, 84, 44, 12);
  g.fill();

  // Inner dark green cushion surround
  g.fillStyle = '#074826';
  g.beginPath();
  g.roundRect(54, 54, CANVAS_W - 108, CANVAS_H - 108, 12);
  g.fill();

  // Ivory diamond sights on wood rails
  g.save();
  g.fillStyle = '#f2ead7';
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 2;
  const drawDiamond = (dx, dy) => {
    g.beginPath();
    g.moveTo(dx, dy - 4.5);
    g.lineTo(dx + 3.5, dy);
    g.lineTo(dx, dy + 4.5);
    g.lineTo(dx - 3.5, dy);
    g.closePath();
    g.fill();
  };
  for (const fx of [125, 250, 375, 625, 750, 875]) {
    drawDiamond(PAD + fx, 36);
    drawDiamond(PAD + fx, CANVAS_H - 36);
  }
  for (const fy of [125, 250, 375]) {
    drawDiamond(36, PAD + fy);
    drawDiamond(CANVAS_W - 36, PAD + fy);
  }
  g.restore();

  // Translate into 1000x500 playing felt coordinates
  g.save();
  g.translate(PAD, PAD);

  // Rich emerald tournament felt with overhead pool-lamp glow
  const feltGrad = g.createRadialGradient(
    WIDTH * 0.5,
    HEIGHT * 0.48,
    40,
    WIDTH * 0.5,
    HEIGHT * 0.5,
    WIDTH * 0.68
  );
  feltGrad.addColorStop(0, '#13894c');
  feltGrad.addColorStop(0.55, '#0b6e3b');
  feltGrad.addColorStop(1, '#064d28');
  g.fillStyle = feltGrad;
  g.fillRect(0, 0, WIDTH, HEIGHT);

  // Cushion inner bevel shadows
  const topSh = g.createLinearGradient(0, 0, 0, 18);
  topSh.addColorStop(0, 'rgba(0,0,0,0.44)');
  topSh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = topSh;
  g.fillRect(0, 0, WIDTH, 18);

  const botSh = g.createLinearGradient(0, HEIGHT, 0, HEIGHT - 16);
  botSh.addColorStop(0, 'rgba(0,0,0,0.34)');
  botSh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = botSh;
  g.fillRect(0, HEIGHT - 16, WIDTH, 16);

  const leftSh = g.createLinearGradient(0, 0, 18, 0);
  leftSh.addColorStop(0, 'rgba(0,0,0,0.4)');
  leftSh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = leftSh;
  g.fillRect(0, 0, 18, HEIGHT);

  const rightSh = g.createLinearGradient(WIDTH, 0, WIDTH - 18, 0);
  rightSh.addColorStop(0, 'rgba(0,0,0,0.4)');
  rightSh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rightSh;
  g.fillRect(WIDTH - 18, 0, 18, HEIGHT);

  // Head string (baulk line) & foot spot
  g.strokeStyle = draggingCue && canDragBreak ? 'rgba(255, 207, 64, 0.55)' : 'rgba(255, 255, 255, 0.16)';
  g.lineWidth = draggingCue && canDragBreak ? 2 : 1.2;
  g.beginPath();
  g.moveTo(KITCHEN_X, 0);
  g.lineTo(KITCHEN_X, HEIGHT);
  g.stroke();

  // Subtle kitchen highlight when dragging cue ball on break
  if (draggingCue && canDragBreak) {
    g.fillStyle = 'rgba(255, 207, 64, 0.08)';
    g.fillRect(0, 0, KITCHEN_X, HEIGHT);
  }

  g.fillStyle = 'rgba(255, 255, 255, 0.25)';
  g.beginPath();
  g.arc(710, 250, 3.5, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#04381d';
  g.lineWidth = 2.5;
  g.strokeRect(0, 0, WIDTH, HEIGHT);

  // Six deep black pockets
  for (const [px, py] of POCKETS) {
    const isCorner = px === 0 || px === WIDTH;
    const pr = isCorner ? 27 : 24;
    const ox = px === 0 ? -4 : px === WIDTH ? 4 : 0;
    const oy = py === 0 ? -4 : py === HEIGHT ? 4 : 0;
    const pg = g.createRadialGradient(px + ox, py + oy, 4, px + ox, py + oy, pr);
    pg.addColorStop(0, '#000000');
    pg.addColorStop(0.75, '#07090b');
    pg.addColorStop(1, '#1e242a');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(px + ox, py + oy, pr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.lineWidth = 2;
    g.stroke();
  }

  // Ball-in-hand playable area highlight after a foul
  if (sim.inHand && sim.winner === null) {
    g.save();
    g.fillStyle = 'rgba(255, 215, 90, 0.05)';
    g.fillRect(0, 0, sim.breakInHand ? KITCHEN_X : WIDTH, HEIGHT);
    g.restore();
  }

  // 247-style Precision Aiming Guide (hidden while dragging cue ball)
  const cue = sim.balls[0];
  const canShowAim =
    showGuide && !draggingCue && !sim.moving && !sim.inHand && sim.winner === null && !cue.sunk;

  if (canShowAim) {
    const preview = computeAimPreview(sim, angle, spinX, spinY);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const perpX = -dy;
    const perpY = dx;

    g.save();
    const beamTint = preview.legalTarget ? '255, 255, 255' : '255, 92, 92';

    g.fillStyle = `rgba(${beamTint}, 0.08)`;
    g.beginPath();
    g.moveTo(cue.x + perpX * (RADIUS * 0.45), cue.y + perpY * (RADIUS * 0.45));
    g.lineTo(preview.ghostX + perpX * (RADIUS * 0.45), preview.ghostY + perpY * (RADIUS * 0.45));
    g.lineTo(preview.ghostX - perpX * (RADIUS * 0.45), preview.ghostY - perpY * (RADIUS * 0.45));
    g.lineTo(cue.x - perpX * (RADIUS * 0.45), cue.y - perpY * (RADIUS * 0.45));
    g.closePath();
    g.fill();

    g.strokeStyle = `rgba(${beamTint}, 0.48)`;
    g.lineWidth = 1.25;
    for (const sign of [-1, 1]) {
      g.beginPath();
      g.moveTo(cue.x + perpX * RADIUS * 0.45 * sign, cue.y + perpY * RADIUS * 0.45 * sign);
      g.lineTo(
        preview.ghostX + perpX * RADIUS * 0.45 * sign,
        preview.ghostY + perpY * RADIUS * 0.45 * sign
      );
      g.stroke();
    }

    g.strokeStyle = `rgba(${beamTint}, 0.85)`;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(preview.ghostX, preview.ghostY, RADIUS, 0, Math.PI * 2);
    g.stroke();

    if (preview.hitBall && preview.targetDir) {
      const b = preview.hitBall;
      const guideLen = preview.legalTarget ? 145 : 70;
      const ex = b.x + preview.targetDir.x * guideLen;
      const ey = b.y + preview.targetDir.y * guideLen;
      const grad = g.createLinearGradient(b.x, b.y, ex, ey);
      grad.addColorStop(0, `rgba(${beamTint}, 0.85)`);
      grad.addColorStop(1, `rgba(${beamTint}, 0.05)`);
      g.strokeStyle = grad;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(b.x, b.y);
      g.lineTo(ex, ey);
      g.stroke();

      if (preview.cueDeflectDir) {
        const dLen = 46 * preview.cueDeflectDir.strength;
        g.strokeStyle = 'rgba(255, 226, 125, 0.55)';
        g.lineWidth = 1.5;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(preview.ghostX, preview.ghostY);
        g.lineTo(
          preview.ghostX + preview.cueDeflectDir.x * dLen,
          preview.ghostY + preview.cueDeflectDir.y * dLen
        );
        g.stroke();
        g.setLineDash([]);
      }
    } else if (preview.railReflectDir) {
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = 1.5;
      g.setLineDash([5, 5]);
      g.beginPath();
      g.moveTo(preview.ghostX, preview.ghostY);
      g.lineTo(
        preview.ghostX + preview.railReflectDir.x * 80,
        preview.ghostY + preview.railReflectDir.y * 80
      );
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
  }

  // Draw all active object balls (and cue ball when NOT being replaced by in-hand ghost)
  for (const b of sim.balls) {
    if (b.sunk) continue;
    if (b.id === 0 && sim.inHand && inHandPoint) continue;
    drawBallSprite(g, b.id, b.x, b.y, RADIUS, 1, b.q);
  }

  // Subtle draggable ring on cue ball during break so player knows it can be repositioned in kitchen
  if (canDragBreak && !sim.moving && !sim.inHand && sim.winner === null && !cue.sunk) {
    g.save();
    g.strokeStyle = draggingCue ? '#ffcf33' : 'rgba(255, 207, 51, 0.65)';
    g.lineWidth = draggingCue ? 2.4 : 1.5;
    g.setLineDash(draggingCue ? [] : [4, 4]);
    g.beginPath();
    g.arc(cue.x, cue.y, RADIUS + (draggingCue ? 8 : 6), 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  // Draggable live cue ball during ball-in-hand (after foul / scratch)
  if (sim.inHand && sim.winner === null && inHandPoint) {
    const valid = sim.canPlaceCue(inHandPoint.x, inHandPoint.y);
    drawBallSprite(g, 0, inHandPoint.x, inHandPoint.y, RADIUS, valid ? 0.96 : 0.45, [1, 0, 0, 0]);
    g.save();
    g.strokeStyle = valid ? '#ffcf33' : '#ff4d4d';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(inHandPoint.x, inHandPoint.y, RADIUS + 7, 0, Math.PI * 2);
    g.stroke();
    // Directional crosshair ticks showing it is draggable
    const tick = RADIUS + 12;
    g.lineWidth = 1.8;
    for (const [tx, ty] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.beginPath();
      g.moveTo(inHandPoint.x + tx * (RADIUS + 8), inHandPoint.y + ty * (RADIUS + 8));
      g.lineTo(inHandPoint.x + tx * tick, inHandPoint.y + ty * tick);
      g.stroke();
    }
    g.restore();
  }

  // Classic 247-style tapered crimson-and-maple billiard cue stick
  if (canShowAim) {
    g.save();
    g.translate(cue.x, cue.y);
    g.rotate(angle);

    const pullback = (isPulling ? power * 95 : power * 28) + 18;
    const cueLen = 330;
    const tipX = -pullback;
    const buttX = tipX - cueLen;

    g.fillStyle = 'rgba(0, 0, 0, 0.35)';
    g.beginPath();
    g.moveTo(tipX, 4);
    g.lineTo(buttX, 7);
    g.lineTo(buttX, 13);
    g.lineTo(tipX, 8);
    g.closePath();
    g.fill();

    const shaftMid = tipX - cueLen * 0.56;
    const shaftGrad = g.createLinearGradient(0, -4, 0, 4);
    shaftGrad.addColorStop(0, '#f3d9a8');
    shaftGrad.addColorStop(0.5, '#d7ab66');
    shaftGrad.addColorStop(1, '#8c622b');
    g.fillStyle = shaftGrad;
    g.beginPath();
    g.moveTo(tipX - 8, -2.5);
    g.lineTo(shaftMid, -4.1);
    g.lineTo(shaftMid, 4.1);
    g.lineTo(tipX - 8, 2.5);
    g.closePath();
    g.fill();

    const buttGrad = g.createLinearGradient(0, -6, 0, 6);
    buttGrad.addColorStop(0, '#c62828');
    buttGrad.addColorStop(0.45, '#8e1414');
    buttGrad.addColorStop(1, '#3d0707');
    g.fillStyle = buttGrad;
    g.beginPath();
    g.moveTo(shaftMid, -4.1);
    g.lineTo(buttX, -5.8);
    g.lineTo(buttX, 5.8);
    g.lineTo(shaftMid, 4.1);
    g.closePath();
    g.fill();

    g.fillStyle = '#181414';
    g.fillRect(buttX + 18, -5.4, 52, 10.8);
    g.fillStyle = '#252525';
    g.fillRect(buttX - 5, -5.6, 6, 11.2);

    g.fillStyle = '#f4f0e4';
    g.fillRect(tipX - 8, -2.5, 6, 5);
    g.fillStyle = '#2a79c9';
    g.beginPath();
    g.roundRect(tipX - 2, -2.4, 3.5, 4.8, 1.2);
    g.fill();

    g.restore();
  }

  g.restore();
}
