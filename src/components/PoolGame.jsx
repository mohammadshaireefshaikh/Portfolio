import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Home, Volume2, VolumeX, RotateCcw, HelpCircle, X, Play, Star } from 'lucide-react';
import {
  PoolSim,
  WIDTH,
  HEIGHT,
  RADIUS,
  KITCHEN_X,
  chooseCpuShot,
  chooseCpuPlacement,
} from './poolSim';
import { drawPool, BALL_COLORS, CANVAS_W, CANVAS_H, PAD } from './poolDraw';
import { playPoolEvent } from './poolAudio';
import './pool.css';

const subscribePortrait = (cb) => {
  const q = window.matchMedia('(orientation: portrait) and (max-width: 760px)');
  q.addEventListener('change', cb);
  return () => q.removeEventListener('change', cb);
};
const isPortrait = () =>
  window.matchMedia('(orientation: portrait) and (max-width: 760px)').matches;

const BEST_KEY = 'pool247.bestShots';
function readBest() {
  try {
    const v = parseInt(localStorage.getItem(BEST_KEY) || '', 10);
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
function flipCoin() {
  return Math.random() < 0.5 ? 0 : 1;
}
function saveBest(shots) {
  const prev = readBest();
  if (!prev || shots < prev) {
    try {
      localStorage.setItem(BEST_KEY, String(shots));
    } catch {
      /* ignore storage errors */
    }
    return shots;
  }
  return prev;
}

function normDeg(rad) {
  let d = Math.round((rad * 180) / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}

function clampToTable(pt, restrictToKitchen = false) {
  const maxX = restrictToKitchen ? KITCHEN_X : WIDTH - RADIUS;
  return {
    x: Math.max(RADIUS, Math.min(maxX, pt.x)),
    y: Math.max(RADIUS, Math.min(HEIGHT - RADIUS, pt.y)),
  };
}

function MiniBall({ id }) {
  if (!id) return <span className="p247-slot p247-slot--empty" aria-hidden="true" />;
  const isStripe = id > 8;
  const color = isStripe ? BALL_COLORS[id - 8] : BALL_COLORS[id];
  return (
    <span
      className={`p247-slot p247-ball ${isStripe ? 'p247-ball--stripe' : ''}`}
      style={{ '--ball-col': color }}
      title={`Ball ${id}`}
    >
      <span className="p247-ball__num">{id}</span>
    </span>
  );
}

export default function PoolGame({ onExit }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const game = useRef(null);

  const aim = useRef(0);
  const powerRef = useRef(0);
  const pullActive = useRef(false);
  const spinRef = useRef({ x: 0, y: 0 });
  // Cue-ball drag & ball-in-hand state
  const cueDragMode = useRef(null); // null | 'break' | 'inHand'
  const inHandPos = useRef(null); // live {x, y} while player has ball-in-hand
  const lastValidInHandPos = useRef({ x: 250, y: 250 });

  const mutedRef = useRef(false);
  const paused = useRef(false);
  const cpuState = useRef(null);
  // Preserves active match settings so "Re-rack Same Mode" resets cleanly without returning to menus
  const matchConfig = useRef({ mode: 'practice', difficulty: 'medium', startingPlayer: 0 });

  // Navigation screen: 'menu' | 'difficulty' | 'break' | 'play'
  const [screen, setScreen] = useState('menu');
  const [difficulty, setDifficulty] = useState('medium');
  const [view, setView] = useState(null);
  const [angleDeg, setAngleDeg] = useState(0);
  const [powerPct, setPowerPct] = useState(0);
  const [spin, setSpin] = useState({ x: 0, y: 0 });
  const [muted, setMuted] = useState(false);
  const [help, setHelp] = useState(false);
  const [restartConfirm, setRestartConfirm] = useState(false);
  const [viewFinalTable, setViewFinalTable] = useState(false);
  const [bestShots, setBestShots] = useState(readBest);
  const portrait = useSyncExternalStore(subscribePortrait, isPortrait);

  useEffect(() => {
    const prevFocus = document.activeElement;
    dialog.current?.showModal();
    return () => prevFocus?.focus?.();
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    paused.current = portrait || help || restartConfirm || screen !== 'play';
  }, [portrait, help, restartConfirm, screen]);

  function publish() {
    const s = game.current;
    if (!s) return;

    // When a human player gets ball in hand (after a foul/scratch), immediately spawn a visible draggable cue ball
    const humanTurn = !(s.mode === 'cpu' && s.player === 1);
    if (s.inHand && humanTurn && s.winner === null) {
      if (!inHandPos.current) {
        const cue = s.balls[0];
        const safe = s.findSafeCueSpot(cue.sunk ? 250 : cue.x, cue.sunk ? 250 : cue.y, s.breakInHand);
        inHandPos.current = safe;
        lastValidInHandPos.current = safe;
      }
    } else if (!s.inHand) {
      inHandPos.current = null;
    }

    const solidsPotted = s.pottedInGroup('solids');
    const stripesPotted = s.pottedInGroup('stripes');
    if (s.winner === 0 && (s.mode === 'practice' || s.mode === 'cpu')) {
      setBestShots(saveBest(s.playerShots[0] || s.shots));
      playPoolEvent({ type: 'win' }, mutedRef.current);
    }
    setView({
      mode: s.mode,
      difficulty: s.difficulty,
      message: s.message,
      moving: s.moving,
      inHand: s.inHand,
      foul: s.foul,
      shots: s.shots,
      playerShots: [...s.playerShots],
      player: s.player,
      groups: [...s.groups],
      solidsPotted,
      stripesPotted,
      pocketedHistory: [...s.pocketedHistory],
      winner: s.winner,
      cleared: s.balls.slice(1).filter((b) => b.sunk).length,
    });
  }

  function startMatch(mode, opts = {}) {
    const resolvedDiff = opts.difficulty ?? difficulty;
    const resolvedStarter = opts.startingPlayer ?? 0;
    matchConfig.current = {
      mode,
      difficulty: resolvedDiff,
      startingPlayer: resolvedStarter,
    };

    const s = new PoolSim(mode, {
      difficulty: resolvedDiff,
      startingPlayer: resolvedStarter,
    });
    game.current = s;
    aim.current = 0;
    powerRef.current = 0;
    pullActive.current = false;
    cueDragMode.current = null;
    inHandPos.current = null;
    spinRef.current = { x: 0, y: 0 };
    cpuState.current = null;

    setAngleDeg(0);
    setPowerPct(0);
    setSpin({ x: 0, y: 0 });
    setHelp(false);
    setRestartConfirm(false);
    setViewFinalTable(false);
    setScreen('play');
    publish();
  }

  // Immediately re-rack using the exact same game mode, difficulty, and starting player
  function rerackSameMode() {
    const { mode, difficulty: diff, startingPlayer } = matchConfig.current;
    startMatch(mode, { difficulty: diff, startingPlayer });
  }

  function openCpuFlow() {
    setRestartConfirm(false);
    setScreen('difficulty');
  }

  function selectDifficulty(diff) {
    setDifficulty(diff);
    setRestartConfirm(false);
    setHelp(false);
    // Preview racked table behind the "Who Breaks?" dialog, matching 247 Pool
    const preview = new PoolSim('cpu', { difficulty: diff, startingPlayer: 0 });
    game.current = preview;
    aim.current = 0;
    powerRef.current = 0;
    cueDragMode.current = null;
    inHandPos.current = null;
    spinRef.current = { x: 0, y: 0 };
    cpuState.current = null;
    setAngleDeg(0);
    setPowerPct(0);
    setSpin({ x: 0, y: 0 });
    setViewFinalTable(false);
    setScreen('break');
    publish();
  }

  function pickBreaker(who) {
    const starter = who === 'coin' ? flipCoin() : who;
    startMatch('cpu', { difficulty, startingPlayer: starter });
  }

  function isHumanTurn(s) {
    if (!s || s.moving || s.winner !== null) return false;
    if (s.mode === 'cpu' && s.player === 1) return false;
    return true;
  }

  function fireShot(overridePower) {
    const s = game.current;
    if (paused.current || !isHumanTurn(s) || s.inHand) return;
    const p = overridePower ?? (powerRef.current > 0.04 ? powerRef.current : 0.65);
    if (s.shoot(aim.current, p, spinRef.current.x, spinRef.current.y)) {
      powerRef.current = 0;
      pullActive.current = false;
      setPowerPct(0);
      spinRef.current = { x: 0, y: 0 };
      setSpin({ x: 0, y: 0 });
      publish();
    }
  }

  // Main 120Hz physics + 60fps render + smooth CPU opponent animation loop
  useEffect(() => {
    let frame;
    let last = 0;
    let acc = 0;

    const tick = (now) => {
      const s = game.current;
      if (s && canvas.current) {
        const dt = Math.min((now - (last || now)) / 1000, 0.05);

        if (!paused.current && !document.hidden) {
          if (s.mode === 'cpu' && s.player === 1 && !s.moving && s.winner === null) {
            if (!cpuState.current) {
              if (s.inHand) {
                const pos = chooseCpuPlacement(s);
                s.placeCue(pos.x, pos.y);
                publish();
              }
              const plan = chooseCpuShot(s, s.difficulty);
              cpuState.current = {
                stage: 'aim',
                startAt: now,
                startAngle: aim.current,
                targetAngle: plan.angle,
                targetPower: plan.power,
                spinX: plan.spinX,
                spinY: plan.spinY,
              };
            } else {
              const c = cpuState.current;
              const elapsed = now - c.startAt;
              if (c.stage === 'aim') {
                const t = Math.min(1, elapsed / 650);
                const ease = 1 - Math.pow(1 - t, 3);
                const diff =
                  ((c.targetAngle - c.startAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
                aim.current = c.startAngle + diff * ease;
                setAngleDeg(normDeg(aim.current));
                if (t >= 1) {
                  c.stage = 'pull';
                  c.startAt = now;
                  pullActive.current = true;
                }
              } else if (c.stage === 'pull') {
                const t = Math.min(1, elapsed / 480);
                powerRef.current = c.targetPower * t;
                setPowerPct(Math.round(powerRef.current * 100));
                if (t >= 1) {
                  pullActive.current = false;
                  const fired = s.shoot(c.targetAngle, c.targetPower, c.spinX, c.spinY);
                  powerRef.current = 0;
                  setPowerPct(0);
                  cpuState.current = null;
                  if (fired) publish();
                }
              }
            }
          }

          acc += dt;
          const wasMoving = s.moving;
          while (acc >= 1 / 120) {
            s.step(1 / 120);
            acc -= 1 / 120;
          }
          const events = s.drainEvents();
          for (const ev of events) playPoolEvent(ev, mutedRef.current);
          if (wasMoving && !s.moving) publish();
        } else {
          acc = 0;
        }

        const el = canvas.current;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.round(el.clientWidth * dpr);
        const h = Math.round(el.clientHeight * dpr);
        if (w > 0 && h > 0 && (el.width !== w || el.height !== h)) {
          el.width = w;
          el.height = h;
        }
        if (el.width > 0 && el.height > 0) {
          const canBreakDrag =
            screen === 'play' && s.shots === 0 && isHumanTurn(s) && !s.inHand;
          drawPool(el.getContext('2d'), s, aim.current, powerRef.current, {
            spinX: spinRef.current.x,
            spinY: spinRef.current.y,
            inHandPoint: inHandPos.current,
            draggingCue: cueDragMode.current !== null,
            canDragBreak: canBreakDrag,
            showGuide: screen === 'play',
            isPulling: pullActive.current,
          });
        }
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [screen]);

  function clientToTable(event) {
    const bounds = canvas.current.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * CANVAS_W - PAD,
      y: ((event.clientY - bounds.top) / bounds.height) * CANVAS_H - PAD,
    };
  }

  function handleTableDown(event) {
    const s = game.current;
    if (!isHumanTurn(s) || paused.current) return;
    const pt = clientToTable(event);

    // 1. Ball-in-hand after foul/scratch: drag cue ball freely across playable table, lock on release
    if (s.inHand) {
      cueDragMode.current = 'inHand';
      const clamped = clampToTable(pt, s.breakInHand);
      inHandPos.current = clamped;
      if (s.canPlaceCue(clamped.x, clamped.y)) {
        lastValidInHandPos.current = clamped;
      }
      return;
    }

    // 2. Break shot (shots === 0): grabbing near the cue ball lets player slide it anywhere behind head string
    const cue = s.balls[0];
    if (s.shots === 0 && Math.hypot(pt.x - cue.x, pt.y - cue.y) <= RADIUS * 3.5) {
      cueDragMode.current = 'break';
      const clamped = clampToTable(pt, true);
      s.moveCueOnBreak(clamped.x, clamped.y);
      return;
    }

    // 3. Normal aiming: clicking directly on an object ball snaps aim straight at it
    const clickedBall = s.balls.find(
      (b) => b.id !== 0 && !b.sunk && Math.hypot(pt.x - b.x, pt.y - b.y) <= RADIUS * 2.2
    );
    if (clickedBall) {
      aim.current = Math.atan2(clickedBall.y - cue.y, clickedBall.x - cue.x);
      setAngleDeg(normDeg(aim.current));
      return;
    }

    aim.current = Math.atan2(pt.y - cue.y, pt.x - cue.x);
    setAngleDeg(normDeg(aim.current));
  }

  function handleTableMove(event) {
    const s = game.current;
    if (!isHumanTurn(s) || paused.current) return;
    const pt = clientToTable(event);

    if (cueDragMode.current === 'inHand' || (s.inHand && event.pointerType === 'mouse')) {
      const clamped = clampToTable(pt, s.breakInHand);
      inHandPos.current = clamped;
      if (s.canPlaceCue(clamped.x, clamped.y)) {
        lastValidInHandPos.current = clamped;
      }
      return;
    }

    if (cueDragMode.current === 'break') {
      const clamped = clampToTable(pt, true);
      s.moveCueOnBreak(clamped.x, clamped.y);
      return;
    }

    if (event.buttons && !s.inHand) {
      aim.current = Math.atan2(pt.y - s.balls[0].y, pt.x - s.balls[0].x);
      setAngleDeg(normDeg(aim.current));
    }
  }

  function handleTableUp(event) {
    const s = game.current;
    const drag = cueDragMode.current;
    cueDragMode.current = null;
    if (!s || !isHumanTurn(s) || paused.current) return;

    if (drag === 'inHand' && s.inHand) {
      const clamped = clampToTable(clientToTable(event), s.breakInHand);
      if (s.canPlaceCue(clamped.x, clamped.y)) {
        // Lock the cue ball at the dropped spot until the next foul
        if (s.placeCue(clamped.x, clamped.y)) {
          inHandPos.current = null;
          publish();
        }
      } else {
        // Invalid drop (overlapping ball/pocket): keep ball-in-hand active at last safe spot
        inHandPos.current = { ...lastValidInHandPos.current };
      }
    }
  }

  // Left vertical cue power pull-back bar (signature 247 Pool mechanic)
  const powerBarRef = useRef(null);
  function updatePowerFromPointer(e) {
    const rect = powerBarRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    powerRef.current = ratio;
    setPowerPct(Math.round(ratio * 100));
    return ratio;
  }

  function onPowerDown(e) {
    const s = game.current;
    if (!isHumanTurn(s) || s.inHand || paused.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pullActive.current = true;
    updatePowerFromPointer(e);
  }
  function onPowerMove(e) {
    if (!pullActive.current) return;
    updatePowerFromPointer(e);
  }
  function onPowerUp(e) {
    if (!pullActive.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const p = powerRef.current;
    pullActive.current = false;
    if (p >= 0.05) {
      fireShot(p);
    } else {
      powerRef.current = 0;
      setPowerPct(0);
    }
  }

  // Right vertical fine-angle dial wheel
  const dialDragRef = useRef(null);
  function onDialDown(e) {
    const s = game.current;
    if (!isHumanTurn(s) || s.inHand || paused.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dialDragRef.current = { startY: e.clientY, startAngle: aim.current };
  }
  function onDialMove(e) {
    if (!dialDragRef.current) return;
    const dy = e.clientY - dialDragRef.current.startY;
    aim.current = dialDragRef.current.startAngle + dy * 0.0032;
    setAngleDeg(normDeg(aim.current));
  }
  function onDialUp(e) {
    if (dialDragRef.current && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dialDragRef.current = null;
  }

  // Cue-ball English / spin pad (bottom-right)
  const spinPadRef = useRef(null);
  const spinDrag = useRef(false);
  function updateSpinFromPointer(e) {
    const rect = spinPadRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width * 0.36;
    let dx = (e.clientX - cx) / r;
    let dy = (e.clientY - cy) / r;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    const next = { x: Number(dx.toFixed(2)), y: Number((-dy).toFixed(2)) };
    spinRef.current = next;
    setSpin(next);
  }

  const p1Label = view?.mode === 'cpu' ? 'Player' : 'Player 1';
  const p2Label = view?.mode === 'cpu' ? `Computer (${difficulty})` : 'Player 2';
  const p1Group = view?.groups?.[0];
  const p2Group = view?.groups?.[1];
  const p1Balls = p1Group === 'solids' ? view.solidsPotted : p1Group === 'stripes' ? view.stripesPotted : [];
  const p2Balls = p2Group === 'solids' ? view.solidsPotted : p2Group === 'stripes' ? view.stripesPotted : [];

  const humanCanShoot =
    screen === 'play' &&
    view &&
    !view.moving &&
    !view.inHand &&
    view.winner === null &&
    !(view.mode === 'cpu' && view.player === 1);

  return (
    <dialog
      ref={dialog}
      className="p247-dialog"
      aria-labelledby="p247-title"
      onCancel={(e) => {
        e.preventDefault();
        if (help) setHelp(false);
        else if (restartConfirm) setRestartConfirm(false);
        else if (screen === 'difficulty' || screen === 'break') setScreen('menu');
        else onExit();
      }}
      onKeyDown={(e) => {
        if (screen !== 'play' || !game.current || paused.current) return;
        if (e.target.matches('input, button')) return;
        if (!isHumanTurn(game.current)) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          aim.current += (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.002 : 0.02);
          setAngleDeg(normDeg(aim.current));
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const delta = e.key === 'ArrowUp' ? 0.05 : -0.05;
          powerRef.current = Math.max(0.05, Math.min(1, (powerRef.current || 0.5) + delta));
          setPowerPct(Math.round(powerRef.current * 100));
        } else if (e.code === 'Space') {
          e.preventDefault();
          fireShot();
        }
      }}
    >
      {/* ─── TOP HUD BAR ─── */}
      <header className="p247-topbar">
        <div className="p247-topbar__left">
          {screen !== 'menu' && (
            <button
              type="button"
              className="p247-icon-btn"
              onClick={() => {
                setRestartConfirm(false);
                setScreen('menu');
              }}
              aria-label="Pool home menu"
              title="Main Menu"
            >
              <Home size={16} />
            </button>
          )}
          <button
            type="button"
            className="p247-icon-btn"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute pool sounds' : 'Mute pool sounds'}
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="p247-topbar__center">
          {screen === 'play' || screen === 'break' ? (
            <>
              <div className="p247-banner" role="status" id="p247-title">
                {view?.message || '8-Ball Pool'}
              </div>
              {view?.mode === 'practice' ? (
                <div className="p247-players">
                  <div className="p247-player p247-player--active">
                    <span className="p247-player__name">Solo Practice</span>
                    <span className="p247-player__group">{view.cleared} / 15 potted</span>
                  </div>
                </div>
              ) : (
                <div className="p247-players">
                  <div className={`p247-player ${view?.player === 0 ? 'p247-player--active' : ''}`}>
                    <span className="p247-player__name">{p1Label}</span>
                    <div className="p247-slots" aria-label={`${p1Label} potted balls`}>
                      {Array.from({ length: 7 }).map((_, i) => (
                        <MiniBall key={i} id={p1Balls[i] || 0} />
                      ))}
                    </div>
                    <span className="p247-player__group">
                      {p1Group ? p1Group[0].toUpperCase() + p1Group.slice(1) : 'Open'}
                    </span>
                  </div>
                  <div className={`p247-player ${view?.player === 1 ? 'p247-player--active' : ''}`}>
                    <span className="p247-player__name">{p2Label}</span>
                    <div className="p247-slots" aria-label={`${p2Label} potted balls`}>
                      {Array.from({ length: 7 }).map((_, i) => (
                        <MiniBall key={i} id={p2Balls[i] || 0} />
                      ))}
                    </div>
                    <span className="p247-player__group">
                      {p2Group ? p2Group[0].toUpperCase() + p2Group.slice(1) : 'Open'}
                    </span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <h2 id="p247-title" className="p247-brand-header">
              8-BALL <span>POOL</span>
            </h2>
          )}
        </div>

        <div className="p247-topbar__right">
          {screen === 'play' && (
            <button
              type="button"
              className="p247-icon-btn"
              onClick={() => setRestartConfirm(true)}
              aria-label="New rack"
              title="New Rack"
            >
              <RotateCcw size={16} />
            </button>
          )}
          <button
            type="button"
            className="p247-icon-btn"
            onClick={() => setHelp(true)}
            aria-label="How to play pool"
            title="How to Play"
          >
            <HelpCircle size={16} />
          </button>
          <button
            type="button"
            className="p247-icon-btn p247-icon-btn--exit"
            onClick={onExit}
            aria-label="Exit pool back to portfolio room"
            title="Back to Room"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      {/* ─── MENU SCREENS (SCROLLABLE + 2-COLUMN LANDSCAPE RESPONSIVE) ─── */}
      {screen === 'menu' && (
        <main className="p247-menu">
          <div className="p247-menu__inner">
            <div className="p247-menu__hero">
              <div className="p247-logo-wordmark">
                <span className="p247-logo-white">8-BALL</span>
                <span className="p247-logo-gold">POOL</span>
              </div>
              <div className="p247-emblem" aria-hidden="true">
                <div className="p247-emblem__ball">
                  <span>8</span>
                </div>
              </div>
              <p className="p247-menu-note">
                Pull left cue to shoot · Right dial to aim · Cue ball for spin
              </p>
            </div>
            <div className="p247-menu-stack">
              <button
                type="button"
                className="p247-gloss-btn p247-gloss-btn--gold"
                onClick={openCpuFlow}
              >
                <Play size={16} fill="currentColor" /> Play vs CPU
              </button>
              <button
                type="button"
                className="p247-gloss-btn"
                onClick={() => startMatch('versus', { startingPlayer: 0 })}
              >
                Pass &amp; Play (2P)
              </button>
              <button
                type="button"
                className="p247-gloss-btn"
                onClick={() => startMatch('practice', { startingPlayer: 0 })}
              >
                Solo Practice
              </button>
            </div>
          </div>
        </main>
      )}

      {screen === 'difficulty' && (
        <main className="p247-menu">
          <div className="p247-menu__inner p247-menu__inner--diff">
            <div className="p247-menu__hero">
              <p className="p247-kicker">PLAY VS COMPUTER</p>
              <h3 className="p247-subhead">Select Difficulty</h3>
              <button type="button" className="p247-link-btn" onClick={() => setScreen('menu')}>
                ← Back
              </button>
            </div>
            <div className="p247-menu-stack p247-diff-grid">
              {['easy', 'medium', 'hard', 'expert'].map((diff) => (
                <button
                  key={diff}
                  type="button"
                  className={`p247-gloss-btn ${diff === 'medium' ? 'p247-gloss-btn--gold' : ''}`}
                  onClick={() => selectDifficulty(diff)}
                >
                  {diff[0].toUpperCase() + diff.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* ─── PLAY ARENA (TABLE + 247 VERTICAL SIDE CONTROLS) ─── */}
      {(screen === 'play' || screen === 'break') && (
        <>
          <div className="p247-arena">
            {/* LEFT: 247 Vertical Cue Power Pull-Back Capsule */}
            <aside className="p247-side p247-side--left" aria-label="Shot power control">
              <span className="p247-readout">{powerPct}%</span>
              <div
                ref={powerBarRef}
                className={`p247-power-track ${humanCanShoot ? '' : 'p247-disabled'}`}
                role="slider"
                tabIndex={0}
                aria-label="Pull down to set shot power and release to shoot"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={powerPct}
                onPointerDown={onPowerDown}
                onPointerMove={onPowerMove}
                onPointerUp={onPowerUp}
                onPointerCancel={onPowerUp}
              >
                <div
                  className="p247-power-cue"
                  style={{ transform: `translateY(${powerPct * 0.72}%)` }}
                >
                  <div className="p247-power-cue__tip" />
                  <div className="p247-power-cue__ferrule" />
                  <div className="p247-power-cue__shaft" />
                  <div className="p247-power-cue__butt" />
                </div>
              </div>
              <button
                type="button"
                className="p247-round-btn"
                disabled={!humanCanShoot}
                onClick={() => fireShot(powerRef.current >= 0.05 ? powerRef.current : 0.65)}
                title="Take shot (Space)"
                aria-label="Take shot"
              >
                ↗
              </button>
            </aside>

            {/* CENTER: Pool Table Canvas */}
            <div className="p247-table-wrap">
              <canvas
                ref={canvas}
                className={view?.inHand ? 'p247-canvas--place' : ''}
                tabIndex={0}
                aria-label="8-ball pool table. Drag cue ball behind line on break or anywhere after a foul; click a ball or drag to aim; pull the left cue bar or press Space to shoot."
                onPointerDown={(e) => {
                  e.currentTarget.focus();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handleTableDown(e);
                }}
                onPointerMove={handleTableMove}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  handleTableUp(e);
                }}
                onPointerCancel={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  cueDragMode.current = null;
                }}
              />
            </div>

            {/* RIGHT: 247 Precision Angle Dial + Cue-Ball Spin Pad */}
            <aside className="p247-side p247-side--right" aria-label="Fine angle and spin controls">
              <span className="p247-readout">{angleDeg}°</span>
              <div
                className={`p247-dial-track ${humanCanShoot ? '' : 'p247-disabled'}`}
                role="slider"
                tabIndex={0}
                aria-label="Drag vertically to fine-tune shot angle"
                aria-valuemin={0}
                aria-valuemax={359}
                aria-valuenow={angleDeg}
                onPointerDown={onDialDown}
                onPointerMove={onDialMove}
                onPointerUp={onDialUp}
                onPointerCancel={onDialUp}
              >
                <div
                  className="p247-dial-grooves"
                  style={{ backgroundPositionY: `${(angleDeg % 15) * 4}px` }}
                />
                <span className="p247-dial-arrow" aria-hidden="true" />
              </div>

              <div
                ref={spinPadRef}
                className={`p247-spin-pad ${humanCanShoot ? '' : 'p247-disabled'}`}
                role="application"
                aria-label="Cue ball spin (English). Drag dot for follow, draw, or side spin. Double-click to reset."
                title="Cue ball spin (double-click to center)"
                onDoubleClick={() => {
                  spinRef.current = { x: 0, y: 0 };
                  setSpin({ x: 0, y: 0 });
                }}
                onPointerDown={(e) => {
                  if (!humanCanShoot) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  spinDrag.current = true;
                  updateSpinFromPointer(e);
                }}
                onPointerMove={(e) => {
                  if (spinDrag.current) updateSpinFromPointer(e);
                }}
                onPointerUp={(e) => {
                  spinDrag.current = false;
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
              >
                <span
                  className="p247-spin-dot"
                  style={{
                    left: `${50 + spin.x * 34}%`,
                    top: `${50 - spin.y * 34}%`,
                  }}
                />
              </div>
            </aside>
          </div>

          {/* ─── BOTTOM POCKETED BALL TRAY & SHOT STATS ─── */}
          <footer className="p247-bottombar">
            <div className="p247-stat">
              <strong>{view?.shots ?? 0} Shots</strong>
              <span className="p247-hint">
                {view?.inHand
                  ? 'Drag cue ball to an open spot & release to place'
                  : view?.shots === 0
                    ? 'Drag cue ball behind line or aim & pull left cue to break'
                    : 'Click ball / drag table to aim · Pull left cue or Space to shoot'}
              </span>
            </div>

            <div className="p247-tray" aria-label="Pocketed balls">
              {view?.pocketedHistory?.length ? (
                view.pocketedHistory.map((id) => <MiniBall key={id} id={id} />)
              ) : (
                <span className="p247-tray__empty">Pocketed balls</span>
              )}
            </div>

            <div className="p247-stat p247-stat--right">
              <span>{bestShots ? `${bestShots} Shots` : '-- Shots'}</span>
              <Star size={14} className="p247-star" aria-hidden="true" />
            </div>
          </footer>
        </>
      )}

      {/* ─── "WHO BREAKS?" MODAL OVER TABLE ─── */}
      {screen === 'break' && (
        <div className="p247-modal-cover">
          <section className="p247-modal-card" aria-label="Who breaks">
            <h3>Who Breaks?</h3>
            <div className="p247-menu-stack">
              <button
                type="button"
                className="p247-gloss-btn p247-gloss-btn--gold"
                onClick={() => pickBreaker(0)}
              >
                You Break
              </button>
              <button type="button" className="p247-gloss-btn" onClick={() => pickBreaker(1)}>
                CPU Breaks
              </button>
              <button type="button" className="p247-gloss-btn" onClick={() => pickBreaker('coin')}>
                Flip Coin
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ─── VICTORY / GAME OVER MODAL ─── */}
      {screen === 'play' && view?.winner !== null && view?.winner !== undefined && !viewFinalTable && (
        <div className="p247-modal-cover">
          <section className="p247-modal-card" aria-label="Match result">
            <p className="p247-kicker">RACK COMPLETE</p>
            <h3>{view.message}</h3>
            <p className="p247-modal-copy">
              Finished in <strong>{view.shots}</strong> shots.
            </p>
            <div className="p247-menu-stack">
              <button
                type="button"
                className="p247-gloss-btn p247-gloss-btn--gold"
                onClick={rerackSameMode}
              >
                Play Again
              </button>
              <button
                type="button"
                className="p247-gloss-btn"
                onClick={() => setViewFinalTable(true)}
              >
                View Table
              </button>
              <button type="button" className="p247-gloss-btn" onClick={() => setScreen('menu')}>
                Change Mode
              </button>
              <button type="button" className="p247-link-btn" onClick={onExit}>
                Back to the room
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Floating bar when inspecting final table */}
      {screen === 'play' && view?.winner !== null && view?.winner !== undefined && viewFinalTable && (
        <div className="p247-final-bar">
          <span>{view.message}</span>
          <button
            type="button"
            className="p247-gloss-btn p247-gloss-btn--gold p247-gloss-btn--sm"
            onClick={rerackSameMode}
          >
            New Game
          </button>
          <button
            type="button"
            className="p247-gloss-btn p247-gloss-btn--sm"
            onClick={onExit}
          >
            Back to Room
          </button>
        </div>
      )}

      {/* ─── RESTART CONFIRM / HELP DIALOGS ─── */}
      {(help || restartConfirm) && (
        <div className="p247-modal-cover">
          <section className="p247-modal-card" aria-label={help ? 'How to play' : 'New rack'}>
            {help ? (
              <>
                <p className="p247-kicker">HOW TO PLAY 8-BALL</p>
                <h3>Controls &amp; Rules</h3>
                <p className="p247-modal-copy">
                  <strong>Cue Ball Placement:</strong> Before the break, drag the white cue ball anywhere behind the head string. After a foul, drag or tap anywhere open on the felt and release to place it.
                </p>
                <p className="p247-modal-copy">
                  <strong>Aim:</strong> Click any ball or drag on the felt. Drag the right vertical dial (or press ← / →) for precision aiming.
                </p>
                <p className="p247-modal-copy">
                  <strong>Shoot:</strong> Drag down on the left cue bar and release to strike (or press <strong>Space</strong> / tap ↗).
                </p>
                <p className="p247-modal-copy">
                  <strong>Spin:</strong> Drag the red dot on the bottom-right cue ball for follow, draw, or left/right English. Double-click to reset.
                </p>
                <p className="p247-modal-copy">
                  <strong>8-Ball Rules:</strong> First legal pot assigns Solids or Stripes. Clear your group, then pocket the 8-ball to win. Scratching or hitting the wrong ball first gives ball in hand.
                </p>
                <button
                  type="button"
                  className="p247-gloss-btn p247-gloss-btn--gold"
                  onClick={() => setHelp(false)}
                >
                  Got it
                </button>
              </>
            ) : (
              <>
                <p className="p247-kicker">NEW RACK</p>
                <h3>Start a fresh table?</h3>
                <div className="p247-menu-stack">
                  <button
                    type="button"
                    className="p247-gloss-btn p247-gloss-btn--gold"
                    onClick={rerackSameMode}
                  >
                    Re-rack Same Mode
                  </button>
                  <button
                    type="button"
                    className="p247-gloss-btn"
                    onClick={() => {
                      setRestartConfirm(false);
                      setScreen('menu');
                    }}
                  >
                    Main Menu
                  </button>
                  <button
                    type="button"
                    className="p247-link-btn"
                    onClick={() => setRestartConfirm(false)}
                  >
                    Keep Playing
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* ─── PORTRAIT ROTATE NOTICE FOR NARROW PHONES ─── */}
      {portrait && (
        <div className="p247-modal-cover p247-rotate">
          <div className="p247-modal-card">
            <div className="p247-rotate__icon" aria-hidden="true">↻</div>
            <h3>Rotate to Landscape</h3>
            <p className="p247-modal-copy">
              Turn your phone sideways for the full pool table and cue controls. Your rack stays saved.
            </p>
            <button type="button" className="p247-gloss-btn" onClick={onExit}>
              Back to the room
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
