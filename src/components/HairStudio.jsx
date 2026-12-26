import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Play, RotateCcw } from "lucide-react";
import AnimatedSection, { AnimatedItem } from "./AnimatedSection";
import { hairStudio as copy } from "../data/portfolio";

const mono = { fontFamily: "'JetBrains Mono', ui-monospace, monospace" };
const asset = (path) => `${import.meta.env.BASE_URL}${path}`;
const VIEWS = ["front", "left", "right", "back", "top"];
const GROW_MS = 3600;
const noop = () => {};

const chip = (on) =>
  `min-h-11 px-4 rounded-full text-sm font-medium border transition-colors duration-200 disabled:opacity-40 ${
    on
      ? "bg-white text-black border-white"
      : "text-[#c4c7c8] border-white/[0.14] hover:text-white hover:border-white/[0.32]"
  }`;

const monthLabel = (m) => (m < 0.1 ? "Day 0" : `Month ${m < 1 ? m.toFixed(1) : Math.round(m)}`);

const look = (engine, key, shadeName) => ({
  ...engine.GROOM_PRESETS.find((p) => p.key === key).style,
  rgb: engine.HAIR_SHADES.find((s) => s.name === shadeName).rgb,
});

function Group({ label, children }) {
  return (
    <div role="group" aria-label={label}>
      <p className="text-xs text-[#9a9aa1] mb-2.5" style={mono}>{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/**
 * The FixMyHair hair engine on a mannequin. The engine is the clinic app's own code,
 * compiled (src/vendor) and only fetched when the panel comes near the screen.
 */
export default function HairStudio() {
  const reduceMotion = useReducedMotion();
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const engineRef = useRef(null);
  const startLineRef = useRef(null);
  const lineRef = useRef(null);
  const growRef = useRef(0);
  const [status, setStatus] = useState("idle"); // idle | loading | ready | failed
  // Building the head can hold a slow phone for a second or two, so touch screens ask first.
  const [wanted, setWanted] = useState(() => !window.matchMedia("(pointer: coarse)").matches);
  const [options, setOptions] = useState({ styles: [], shades: [], shapes: [] });
  const [step, setStep] = useState("hair");
  const [styleKey, setStyleKey] = useState("textured");
  const [shade, setShade] = useState("Dark brown");
  const [months, setMonths] = useState(12);

  const showMonths = (m) => {
    setMonths(m);
    sceneRef.current?.setMonths(m);
  };

  const stopGrowing = () => cancelAnimationFrame(growRef.current);

  const playGrowth = () => {
    stopGrowing();
    if (reduceMotion) return showMonths(12);
    const start = performance.now();
    const frame = (now) => {
      const t = Math.min(1, Math.max(0, now - start) / GROW_MS);
      showMonths(12 * t);
      if (t < 1) growRef.current = requestAnimationFrame(frame);
    };
    growRef.current = requestAnimationFrame(frame);
  };

  const setLine = (line) => {
    lineRef.current = line;
    sceneRef.current?.setLine(line);
  };

  useEffect(() => {
    if (!wanted) return;
    const mount = mountRef.current;
    let gone = false;
    const io = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setStatus("loading");
        try {
          const engine = await import("../vendor/hair-studio.min.js");
          if (gone) return;
          engineRef.current = engine;
          const scene = engine.createHairScene(mount, null, {
            onReady: ({ startLine }) => {
              startLineRef.current = startLine;
              setLine(startLine);
              setOptions({ styles: engine.GROOM_PRESETS, shades: engine.HAIR_SHADES, shapes: engine.LINE_SHAPES });
              setStatus("ready");
            },
            onFailed: () => setStatus("failed"),
            onLine: setLine,
            onStrokeStart: noop, onStroke: noop, onLineStart: noop, onBrow: noop, onFront: noop, onTape: noop, onTurn: noop,
          });
          sceneRef.current = scene;
          if (!scene) return setStatus("failed");
          scene.setStyle(look(engine, "textured", "Dark brown"));
          scene.setStep("hair");
        } catch {
          if (!gone) setStatus("failed");
        }
      },
      { rootMargin: "300px" }
    );
    io.observe(mount);
    return () => {
      gone = true;
      io.disconnect();
      cancelAnimationFrame(growRef.current);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [wanted]);

  // A drag up or down edits the hairline, so the page only gives up vertical swipes in that step.
  useEffect(() => {
    const canvas = mountRef.current?.querySelector("canvas");
    if (canvas) canvas.style.touchAction = step === "line" ? "none" : "pan-y";
  }, [step, status]);

  const chooseStep = (next) => {
    stopGrowing();
    setStep(next);
    sceneRef.current?.setStep(next);
    if (next === "line") sceneRef.current?.setView("front");
    else showMonths(12);
  };

  const dress = (key, shadeName) => {
    setStyleKey(key);
    setShade(shadeName);
    sceneRef.current?.setStyle(look(engineRef.current, key, shadeName));
  };

  const ready = status === "ready";

  return (
    <div id="hair-studio" className="mb-16 sm:mb-20">
      <AnimatedSection className="mb-8 grid gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-end">
        <AnimatedItem>
          <p className="text-xs font-medium text-[#2997ff] mb-3" style={mono}>{copy.kicker}</p>
          <h3 className="text-2xl sm:text-4xl font-semibold text-white tracking-tight leading-[1.1] text-balance">
            {copy.title}
          </h3>
        </AnimatedItem>
        <AnimatedItem>
          <p className="text-sm sm:text-base text-[#b4b4ba] leading-relaxed">{copy.summary}</p>
        </AnimatedItem>
      </AnimatedSection>

      <div className="rounded-3xl overflow-hidden border border-white/[0.09] bg-[#0b0b0d] grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Stage */}
        <div className="relative h-[400px] sm:h-[520px] lg:h-auto lg:min-h-[680px] bg-[radial-gradient(circle_at_50%_40%,#3a3d44_0%,#17181b_62%,#0b0b0d_100%)]">
          {!ready && (
            <img
              src={asset("img/hair-studio.jpg")}
              alt="A mannequin head wearing a textured hairstyle grown by the hair engine"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div
            ref={mountRef}
            role="img"
            aria-label="3D mannequin head. Drag to turn it, or use the view buttons."
            data-head={asset("models/mannequin-head.glb")}
            className={`absolute inset-0 transition-opacity duration-300 ${ready ? "opacity-100 cursor-grab active:cursor-grabbing" : "opacity-0"}`}
          />
          <p role="status" className="absolute top-4 left-4 text-xs text-[#d2d2d7] pointer-events-none" style={mono}>
            {status === "failed"
              ? "3D is not available in this browser. Showing a still."
              : ready
                ? step === "line" ? "Drag the line to move it" : "Drag to turn"
                : wanted ? "Loading the 3D head" : ""}
          </p>
          {!wanted && (
            <button
              type="button"
              onClick={() => setWanted(true)}
              className="absolute left-1/2 bottom-6 -translate-x-1/2 min-h-12 px-6 rounded-full bg-[#0071e3] text-white text-sm font-medium whitespace-nowrap active:bg-[#0062c4] transition-colors duration-200"
            >
              Open the 3D head
            </button>
          )}
          <div role="group" aria-label="View" className={`absolute bottom-4 inset-x-3 justify-center gap-1 ${wanted ? "flex" : "hidden"}`}>
            {VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                disabled={!ready}
                onClick={() => sceneRef.current?.setView(v)}
                className="min-h-11 px-3 sm:px-4 rounded-full text-sm capitalize text-[#d2d2d7] bg-black/50 hover:bg-black/80 hover:text-white active:bg-black transition-colors duration-200 disabled:opacity-40"
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Controls */}
        <div className="p-5 sm:p-8 flex flex-col gap-6 border-t lg:border-t-0 lg:border-l border-white/[0.09]">
          <Group label="Step">
            <button type="button" disabled={!ready} aria-pressed={step === "line"} onClick={() => chooseStep("line")} className={chip(step === "line")}>
              1. Hairline
            </button>
            <button type="button" disabled={!ready} aria-pressed={step === "hair"} onClick={() => chooseStep("hair")} className={chip(step === "hair")}>
              2. Hair
            </button>
          </Group>

          {step === "line" ? (
            <Group label="Hairline shape">
              {options.shapes.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setLine(engineRef.current.shapeLine(s.values, startLineRef.current))}
                  className={chip(false)}
                >
                  {s.name}
                </button>
              ))}
              <button type="button" onClick={() => setLine(startLineRef.current)} className={`${chip(false)} inline-flex items-center gap-2`}>
                <RotateCcw size={14} aria-hidden="true" /> Reset
              </button>
            </Group>
          ) : (
            <>
              <Group label="Style">
                {options.styles.map((p) => (
                  <button key={p.key} type="button" aria-pressed={styleKey === p.key} onClick={() => dress(p.key, shade)} className={chip(styleKey === p.key)}>
                    {p.name}
                  </button>
                ))}
              </Group>
              <Group label="Colour">
                {options.shades.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    aria-label={s.name}
                    title={s.name}
                    aria-pressed={shade === s.name}
                    onClick={() => dress(styleKey, s.name)}
                    className={`w-11 h-11 rounded-full border-2 transition-colors duration-200 ${shade === s.name ? "border-white" : "border-white/25 hover:border-white/60"}`}
                    style={{ background: `rgb(${s.rgb.map((c) => Math.round(255 * c)).join(" ")})` }}
                  />
                ))}
              </Group>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="hair-months" className="text-xs text-[#9a9aa1]" style={mono}>Growth after a transplant</label>
                  <output htmlFor="hair-months" className="text-sm font-medium text-white tabular-nums">{monthLabel(months)}</output>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    id="hair-months"
                    type="range"
                    min="0"
                    max="12"
                    step="0.25"
                    value={months}
                    disabled={!ready}
                    aria-valuetext={monthLabel(months)}
                    onChange={(e) => {
                      stopGrowing();
                      showMonths(Number(e.target.value));
                    }}
                    className="flex-1 min-w-0 h-11 accent-[#2997ff] cursor-pointer"
                  />
                  <button type="button" disabled={!ready} onClick={playGrowth} className={`${chip(false)} inline-flex items-center gap-2`}>
                    <Play size={14} aria-hidden="true" /> Play
                  </button>
                </div>
                <p className="mt-1 text-xs text-[#9a9aa1] leading-relaxed">{copy.caveat}</p>
              </div>
            </>
          )}

          <dl className="mt-auto grid grid-cols-3 gap-4 pt-6 border-t border-white/[0.09]">
            {copy.facts.map((f) => (
              <div key={f.v}>
                <dt className="sr-only">{f.v}</dt>
                <dd>
                  <span className="block text-xl sm:text-2xl font-semibold text-white tabular-nums tracking-tight">{f.k}</span>
                  <span aria-hidden="true" className="block text-xs text-[#9a9aa1] mt-0.5 leading-snug">{f.v}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-3">
        {copy.work.map((w) => (
          <div key={w.title}>
            <h4 className="text-base font-semibold text-white mb-1.5">{w.title}</h4>
            <p className="text-sm text-[#b4b4ba] leading-relaxed">{w.text}</p>
          </div>
        ))}
      </div>
      <p className="mt-5 text-xs text-[#9a9aa1] leading-relaxed">
        {copy.note} Head: Lee Perry-Smith by{" "}
        <a href="https://www.ir-ltd.net/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">Infinite Realities</a>,{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">CC BY 3.0</a>, recoloured.
      </p>
    </div>
  );
}
