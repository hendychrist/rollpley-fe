"use client";
/*
 * Success checkmark for SuccessDialog (decorative, aria-hidden).
 *
 * Mode is chosen once, at mount:
 * - lottie: eligible desktop viewport (same rule as the sidebar illustration,
 *   which usually has the runtime cached already). The inline SVG shows frame
 *   0 (circle, no check) until the canvas paints, then the original RollPley
 *   animation plays once. If the runtime is not loaded within 500ms, or the
 *   runtime/asset fails, it falls back to the static completed check.
 * - css: mobile / short viewports draw the same SVG check with CSS; the
 *   runtime is never downloaded there.
 * - static: reduced motion, the completed check immediately.
 * The SVG geometry mirrors public/animations/finalize-success-check.lottie.
 */
import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import type { DotLottie, DotLottieReactProps, RenderConfig } from "@lottiefiles/dotlottie-react";
import { DOTLOTTIE_WASM_URL } from "@/constants/animations";

const SRC = "/animations/finalize-success-check.lottie";
const MEDIA_LOTTIE = "(min-width: 901px) and (min-height: 560px)";
const MEDIA_REDUCED = "(prefers-reduced-motion: reduce)";
const READY_DEADLINE_MS = 500;

type Mode = "lottie" | "css" | "static";
type Player = ComponentType<DotLottieReactProps>;

let playerPromise: Promise<Player> | null = null;
function loadPlayer() {
  playerPromise ??= import("@lottiefiles/dotlottie-react").then((mod) => {
    mod.setWasmUrl(new URL(DOTLOTTIE_WASM_URL, window.location.origin).href);
    return mod.DotLottieReact;
  });
  // A failed import may succeed later (e.g. a transient network error).
  playerPromise.catch(() => { playerPromise = null; });
  return playerPromise;
}

function initialMode(): Mode {
  if (typeof window === "undefined" || window.matchMedia(MEDIA_REDUCED).matches) return "static";
  return window.matchMedia(MEDIA_LOTTIE).matches ? "lottie" : "css";
}

export function SuccessCheck() {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [Player, setPlayer] = useState<Player | null>(null);
  const [painted, setPainted] = useState(false);
  const [renderConfig] = useState<RenderConfig>(() => ({
    autoResize: true,
    devicePixelRatio: typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 2),
  }));
  const loadedRef = useRef(false);
  const detachRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (mode !== "lottie") return;
    let cancelled = false;
    loadPlayer().then(
      (loaded) => { if (!cancelled) setPlayer(() => loaded); },
      () => { if (!cancelled) setMode("static"); },
    );
    // Never animate late: the dialog is already readable without it.
    const deadline = setTimeout(() => { if (!loadedRef.current) setMode("static"); }, READY_DEADLINE_MS);
    return () => { cancelled = true; clearTimeout(deadline); };
  }, [mode]);

  const handleInstance = useCallback((player: DotLottie | null) => {
    detachRef.current?.();
    detachRef.current = null;
    if (!player) return;
    const onLoad = () => { loadedRef.current = true; player.play(); };
    const onRender = () => { setPainted(true); player.removeEventListener("render", onRender); };
    const onError = () => setMode("static");
    player.addEventListener("load", onLoad);
    player.addEventListener("render", onRender);
    player.addEventListener("loadError", onError);
    detachRef.current = () => {
      player.removeEventListener("load", onLoad);
      player.removeEventListener("render", onRender);
      player.removeEventListener("loadError", onError);
    };
  }, []);

  useEffect(() => () => { detachRef.current?.(); detachRef.current = null; }, []);

  return (
    <span className="success-check" data-mode={mode} data-painted={mode === "lottie" && painted ? "true" : "false"} aria-hidden="true">
      <svg className="success-check__svg" viewBox="0 0 120 120" focusable="false">
        <circle className="sc-ring" cx="60" cy="60" r="52" />
        <circle className="sc-core" cx="60" cy="60" r="36" />
        <circle className="sc-accent" cx="15" cy="30" r="4" />
        <circle className="sc-accent sc-accent--late" cx="104" cy="91" r="3" />
        <path className="sc-check" d="M45 61l10 10 21-21" pathLength={1} />
      </svg>
      {mode === "lottie" && Player ? (
        <Player
          className="success-check__player"
          src={SRC}
          autoplay={false}
          loop={false}
          renderConfig={renderConfig}
          dotLottieRefCallback={handleInstance}
        />
      ) : null}
    </span>
  );
}
