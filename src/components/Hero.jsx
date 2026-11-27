import { lazy, Suspense, useState, useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { itemVariants } from "./AnimatedSection";
import GlassButton from "./GlassButton";
import HeroChatCTA from "./HeroChatCTA";
import LoadingOverlay from "./LoadingOverlay";
import IntroCurtain from "./IntroCurtain";
import { personal } from "../data/portfolio";

// Lazy-load Three.js scene so first paint isn't blocked by ~400KB of 3D code
const ConsoleScene = lazy(() => import("./ConsoleScene"));

const containerVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.08, delayChildren: 0.2 },
  },
};

export default function Hero() {
  const [entered, setEntered] = useState(false);
  const [curtainDone, setCurtainDone] = useState(false);
  const [gameActive, setGameActive] = useState(false);
  const reduceMotion = useReducedMotion();

  // Hide the hero text block while the arcade game is in play/dead mode.
  // ConsoleScene broadcasts 'game-mode' when its internal mode state changes.
  useEffect(() => {
    const onMode = (e) => setGameActive(e.detail !== "idle");
    window.addEventListener("game-mode", onMode);
    return () => window.removeEventListener("game-mode", onMode);
  }, []);

  const scrollTo = (id) =>
    document.querySelector(id)?.scrollIntoView({ behavior: "smooth" });

  return (
    <section className="hero-section relative min-h-svh overflow-hidden pt-20 md:pt-0">
      {/* 3D room scene — fills hero on desktop, sits in dedicated right column on mobile landscape */}
      <div className="hero-stage relative z-0 h-[40svh] min-h-[240px] max-h-[400px] md:absolute md:inset-0 md:h-auto md:min-h-0 md:max-h-none">
        <Suspense fallback={<div className="w-full h-full bg-black" />}>
          <ConsoleScene />
        </Suspense>
      </div>

      {/* Loading screen (sits above everything until the user clicks ENTER) */}
      {!entered && <LoadingOverlay onEnter={() => setEntered(true)} />}
      {/* Full-viewport theatre curtain: slab wall over the WHOLE page (nav,
          text, chat button), blown away on ENTER. Own transparent Canvas. */}
      {!curtainDone && (
        <IntroCurtain reduceMotion={reduceMotion} onDone={() => setCurtainDone(true)} />
      )}

      {/* Bottom strip on desktop / left column on mobile landscape so the 3D room stays unobstructed */}
      <div
        className="hero-overlay relative z-10 pointer-events-none md:absolute md:inset-x-0 md:bottom-0"
        style={{
          opacity: gameActive ? 0 : 1,
          visibility: gameActive ? "hidden" : "visible",
          transition: "opacity 300ms ease-out, visibility 300ms",
        }}
      >
        {/* fade backdrop (hidden in landscape split layout) */}
        <div
          aria-hidden
          className="hero-overlay__fade absolute inset-x-0 bottom-0 h-[150%]"
          style={{
            background:
              "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0.92) 100%)",
          }}
        />

        <motion.div
          className="hero-overlay__inner relative pointer-events-auto max-w-6xl mx-auto px-5 sm:px-6 pb-20 md:pb-8 pt-2 md:pt-6 flex flex-col md:flex-row md:items-end md:justify-between gap-4 md:gap-8"
          variants={containerVariants}
          initial="hidden"
          animate={entered && !gameActive ? "visible" : "hidden"}
          style={{ textShadow: "0 2px 18px rgba(0,0,0,0.7)" }}
        >
          {/* Identity */}
          <div className="hero-identity min-w-0">
            <motion.div variants={itemVariants} className="flex items-center gap-2 mb-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2997ff]" />
              <span className="text-[10px] font-medium tracking-[0.18em] uppercase text-[#2997ff]">
                Available · Liverpool, UK
              </span>
            </motion.div>
            <motion.h1
              variants={itemVariants}
              className="hero-name text-2xl md:text-3xl font-semibold tracking-[-0.025em] text-white leading-tight"
            >
              {personal.name}
            </motion.h1>
            <motion.p
              variants={itemVariants}
              className="hero-subtitle text-sm font-light tracking-tight mt-1 leading-relaxed"
              style={{ color: "#9aa3b5" }}
            >
              {personal.title}
              <span style={{ color: "#86868b" }}> · </span>
              {personal.subtitle}
            </motion.p>
            <div className="hero-game-links flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1.5">
              <motion.button
                type="button"
                variants={itemVariants}
                onClick={() => window.dispatchEvent(new CustomEvent("play-flappy"))}
                className="inline-flex min-h-11 items-center gap-1.5 text-xs text-[#86868b] hover:text-[#2997ff] transition-colors duration-200"
                style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
              >
                <span>▸</span>
                <span>FLAPPY CABINET</span>
              </motion.button>
              <motion.button
                type="button"
                variants={itemVariants}
                onClick={() => window.dispatchEvent(new CustomEvent('play-pool'))}
                className="inline-flex min-h-11 items-center gap-1.5 text-xs text-[#bca77e] hover:text-white transition-colors duration-200"
                style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
              >
                <span>8 · PLAY POOL</span>
              </motion.button>
            </div>
          </div>

          {/* Actions */}
          <motion.div
            variants={itemVariants}
            className="hero-actions grid grid-cols-2 items-stretch gap-2.5 sm:flex sm:flex-wrap sm:items-center md:justify-end shrink-0"
          >
            <HeroChatCTA compact />
            <GlassButton variant="primary" onClick={() => scrollTo("#projects")}>
              View Projects
            </GlassButton>
            <GlassButton variant="glass" onClick={() => scrollTo("#contact")}>
              Contact
            </GlassButton>
          </motion.div>
        </motion.div>
      </div>

    </section>
  );
}
