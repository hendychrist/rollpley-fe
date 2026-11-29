"use client";
/*
 * Decorative sidebar illustration.
 * "Woman working on a laptop" by Anu Menon (LottieFiles), Lottie Simple License.
 * The teal file and poster are color-modified derivatives; see
 * public/animations/LICENSE.md. The WASM is self-hosted and pinned to the
 * installed runtime; see public/vendor/dotlottie-web/<version>/README.md.
 *
 * Lifecycle: the static poster renders on the server (no layout shift). On an
 * eligible desktop viewport without reduced motion, the runtime is imported
 * at idle time, plays one ~3s intro cycle and rests on its last frame (which
 * is identical to the poster). Hover loops it; leaving lets the current cycle
 * finish. A hidden tab pauses it. Any failure keeps the poster.
 */
import { type ComponentType, memo, useCallback, useEffect, useRef, useState } from "react";
import type { DotLottie, DotLottieReactProps, RenderConfig } from "@lottiefiles/dotlottie-react";
import { DOTLOTTIE_WASM_URL as WASM_URL } from "@/constants/animations";

const SRC = "/animations/workspace-assistant-teal.lottie";
const POSTER = "/animations/workspace-assistant-poster.webp";
// Keep in sync with the `.sidebar__art` hide rule in styles/globals.css.
const MEDIA_ELIGIBLE = "(min-width: 901px) and (min-height: 560px)";
const MEDIA_REDUCED = "(prefers-reduced-motion: reduce)";
const MEDIA_HOVER = "(hover: hover)";

type Player = ComponentType<DotLottieReactProps>;
let playerPromise: Promise<Player> | null = null;
let renderConfig: RenderConfig | undefined;

// One runtime import per page lifetime; the WASM URL is set before any
// instance exists, so the runtime never falls back to a CDN.
function loadPlayer() {
  playerPromise ??= import("@lottiefiles/dotlottie-react").then((mod) => {
    mod.setWasmUrl(new URL(WASM_URL, window.location.origin).href);
    renderConfig = {
      autoResize: true,
      freezeOnOffscreen: true,
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    };
    return mod.DotLottieReact;
  });
  return playerPromise;
}

function useMedia(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function WorkspaceIllustrationImpl() {
  const eligible = useMedia(MEDIA_ELIGIBLE);
  const reduced = useMedia(MEDIA_REDUCED);
  const [Player, setPlayer] = useState<Player | null>(null);
  const [painted, setPainted] = useState(false);
  const [failed, setFailed] = useState(false);
  const instanceRef = useRef<DotLottie | null>(null);
  const detachRef = useRef<(() => void) | null>(null);
  const hoveringRef = useRef(false);
  const introDoneRef = useRef(false);
  const resumeRef = useRef(false); // paused by a hidden tab mid-cycle

  // Lazy-load the runtime only where the illustration can animate.
  useEffect(() => {
    if (!eligible || reduced || failed || Player) return;
    let cancelled = false;
    const start = () => {
      loadPlayer().then(
        (loaded) => { if (!cancelled) setPlayer(() => loaded); },
        () => { if (!cancelled) setFailed(true); },
      );
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start, { timeout: 2000 });
      return () => { cancelled = true; window.cancelIdleCallback(id); };
    }
    const id = setTimeout(start, 200);
    return () => { cancelled = true; clearTimeout(id); };
  }, [eligible, reduced, failed, Player]);

  useEffect(() => {
    const onVisibility = () => {
      const player = instanceRef.current;
      if (!player?.isLoaded) return;
      if (document.hidden) {
        if (player.isPlaying) { resumeRef.current = true; player.pause(); }
        return;
      }
      const resumeIntro = !introDoneRef.current;
      if (resumeRef.current || resumeIntro) {
        resumeRef.current = false;
        introDoneRef.current = true;
        player.play();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Called by DotLottieReact with its instance (or null on teardown). Listeners
  // are detached before re-attaching, so they never stack.
  const handleInstance = useCallback((player: DotLottie | null) => {
    detachRef.current?.();
    detachRef.current = null;
    instanceRef.current = player;
    if (!player) { setPainted(false); return; }
    const playIntro = () => {
      if (introDoneRef.current || document.hidden) return; // a hidden tab defers the intro
      introDoneRef.current = true;
      player.play();
    };
    const onRender = () => { setPainted(true); player.removeEventListener("render", onRender); };
    const onError = () => setFailed(true);
    player.addEventListener("load", playIntro);
    player.addEventListener("render", onRender);
    player.addEventListener("loadError", onError);
    detachRef.current = () => {
      player.removeEventListener("load", playIntro);
      player.removeEventListener("render", onRender);
      player.removeEventListener("loadError", onError);
    };
    if (player.isLoaded) { playIntro(); setPainted(true); }
  }, []);

  useEffect(() => () => { detachRef.current?.(); detachRef.current = null; }, []);

  const onMouseEnter = () => {
    hoveringRef.current = true;
    const player = instanceRef.current;
    if (!player?.isLoaded || document.hidden || !window.matchMedia(MEDIA_HOVER).matches) return;
    player.setLoop(true);
    if (!player.isPlaying) player.play();
  };
  // Stop looping; the running cycle completes and rests on the poster frame.
  const onMouseLeave = () => {
    hoveringRef.current = false;
    instanceRef.current?.setLoop(false);
  };

  const animate = Player && !reduced && !failed;
  return (
    <div
      className="sidebar__art"
      aria-hidden="true"
      data-ready={animate && painted ? "true" : "false"}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static decorative poster, lazy so hidden (mobile) layouts never fetch it */}
      <img className="sidebar__art-poster" src={POSTER} alt="" width={400} height={252} loading="lazy" decoding="async" draggable={false} />
      {animate ? (
        <Player
          className="sidebar__art-player"
          src={SRC}
          autoplay={false}
          loop={false}
          renderConfig={renderConfig}
          dotLottieRefCallback={handleInstance}
        />
      ) : null}
    </div>
  );
}

// No props: memo keeps AppShell's route re-renders from reaching the player.
export const WorkspaceIllustration = memo(WorkspaceIllustrationImpl);
