"use client";
import { LoaderCircle } from "lucide-react";
import { forwardRef, useCallback, useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, FocusEvent, PointerEvent, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

/*
 * Magnetic action icon (primary buttons only): while a mouse/trackpad pointer
 * is over an enabled primary button that has a text label and a leading (or
 * trailing) decorative icon, that one icon follows the pointer by at most
 * ±5px / ±4px. Only CSS custom properties are written (once per frame, via
 * rAF); no React state, no document-wide listeners, no work while idle.
 * Touch, pen, reduced motion, disabled and loading buttons never move.
 * Styling: `.button--primary[data-magnetic]` in styles/globals.css.
 */
const MAX_X = 5;
const MAX_Y = 4;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type MagneticSession = { rect: DOMRect | null; frame: number; x: number; y: number; detach: (() => void) | null };

/** The single decorative icon that may move: a direct-child SVG at the edge of a labelled button. */
function magneticSide(button: HTMLButtonElement): "lead" | "trail" | null {
  if (!button.textContent?.trim()) return null; // icon-only control
  const first = button.firstElementChild;
  const last = button.lastElementChild;
  const isIcon = (el: Element | null) => el instanceof SVGElement && !el.classList.contains("spin");
  if (isIcon(first)) return "lead";
  if (last !== first && isIcon(last)) return "trail";
  return null;
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; loadingLabel?: ReactNode }>(
  function Button(
    {
      variant = "primary",
      loading = false,
      loadingLabel,
      className = "",
      children,
      disabled,
      onPointerEnter,
      onPointerMove,
      onPointerLeave,
      onPointerCancel,
      onBlur,
      ...props
    },
    ref,
  ) {
    const magnetic = variant === "primary" && !disabled && !loading;
    const elementRef = useRef<HTMLButtonElement | null>(null);
    const sessionRef = useRef<MagneticSession>({ rect: null, frame: 0, x: 0, y: 0, detach: null });

    const setRef = useCallback((node: HTMLButtonElement | null) => {
      elementRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }, [ref]);

    // Ends the session: cancels a pending frame (so it can never re-apply an
    // offset), drops cached geometry and lets CSS ease the icon back to 0.
    const reset = useCallback(() => {
      const session = sessionRef.current;
      if (session.frame) cancelAnimationFrame(session.frame);
      session.frame = 0;
      session.detach?.();
      session.detach = null;
      session.rect = null;
      const button = elementRef.current;
      button?.style.removeProperty("--mag-x");
      button?.style.removeProperty("--mag-y");
    }, []);

    useEffect(() => { if (!magnetic) reset(); }, [magnetic, reset]);
    useEffect(() => reset, [reset]);

    const apply = useCallback(() => {
      const session = sessionRef.current;
      session.frame = 0;
      const button = elementRef.current;
      if (!session.detach || !button || button.disabled) return; // session ended or button became inactive
      if (window.matchMedia(REDUCED_MOTION).matches) { reset(); return; }
      let rect = session.rect ?? button.getBoundingClientRect();
      let nx = (session.x - rect.left) / rect.width;
      let ny = (session.y - rect.top) / rect.height;
      // Pointer far outside the cached box: geometry changed (layout shift) — measure once more.
      if (session.rect && (nx < -0.25 || nx > 1.25 || ny < -0.25 || ny > 1.25)) {
        rect = button.getBoundingClientRect();
        nx = (session.x - rect.left) / rect.width;
        ny = (session.y - rect.top) / rect.height;
      }
      session.rect = rect;
      const clamp = (value: number) => Math.max(-1, Math.min(1, value * 2 - 1));
      button.style.setProperty("--mag-x", `${(clamp(nx) * MAX_X).toFixed(2)}px`);
      button.style.setProperty("--mag-y", `${(clamp(ny) * MAX_Y).toFixed(2)}px`);
    }, [reset]);

    const track = useCallback((event: PointerEvent<HTMLButtonElement>) => {
      if (!magnetic || event.pointerType !== "mouse") return;
      if (window.matchMedia(REDUCED_MOTION).matches) { reset(); return; }
      const session = sessionRef.current;
      if (!session.detach) {
        const button = event.currentTarget;
        const side = magneticSide(button);
        if (!side) { delete button.dataset.magnetic; return; }
        button.dataset.magnetic = side;
        session.rect = button.getBoundingClientRect();
        // Scroll / resize / zoom invalidate the cached box; listeners live only for this hover.
        const invalidate = () => { session.rect = null; };
        window.addEventListener("scroll", invalidate, { capture: true, passive: true });
        window.addEventListener("resize", invalidate, { passive: true });
        session.detach = () => {
          window.removeEventListener("scroll", invalidate, { capture: true });
          window.removeEventListener("resize", invalidate);
        };
      }
      session.x = event.clientX;
      session.y = event.clientY;
      if (!session.frame) session.frame = requestAnimationFrame(apply);
    }, [magnetic, reset, apply]);

    return (
      <button
        ref={setRef}
        className={`button button--${variant} ${className}`}
        disabled={disabled || loading}
        aria-busy={loading}
        onPointerEnter={(event) => { onPointerEnter?.(event); track(event); }}
        onPointerMove={(event) => { onPointerMove?.(event); track(event); }}
        onPointerLeave={(event) => { onPointerLeave?.(event); reset(); }}
        onPointerCancel={(event) => { onPointerCancel?.(event); reset(); }}
        onBlur={(event: FocusEvent<HTMLButtonElement>) => { onBlur?.(event); reset(); }}
        {...props}
      >
        {loading ? <LoaderCircle aria-hidden className="spin" size={17} /> : null}
        {loading && loadingLabel != null ? loadingLabel : children}
      </button>
    );
  },
);
