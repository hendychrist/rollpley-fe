"use client";
/*
 * Shared modal infrastructure (extracted from SuccessDialog): backdrop, dialog
 * container, Escape, optional backdrop dismissal, focus trap, scroll lock,
 * focus restoration, and the opt-in fade/scale entrance + fade exit.
 * Content is a render prop that receives `requestClose`, so buttons inside use
 * the same (optionally animated) exit as Escape. Content may change while open
 * (one backdrop, one scroll lock); the open effects run only when `open` flips.
 */
import { type AnimationEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

const EXIT_ANIMATION = "success-dialog-out";
const EXIT_FALLBACK_MS = 400;
const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export type ModalShellProps = {
  open: boolean;
  /** Called after Escape / backdrop / requestClose (after the exit animation when animated). */
  onClose: () => void;
  labelledBy: string;
  describedBy?: string;
  /** Class of the dialog container. */
  className: string;
  dismissOnBackdrop?: boolean;
  /** Prevent a close request while an operation is still pending. */
  canClose?: () => boolean;
  animated?: boolean;
  trapFocus?: boolean;
  lockScroll?: boolean;
  /** Element focused when the dialog opens. */
  initialFocus?: () => HTMLElement | null;
  /** Element focused after the dialog closes. */
  returnFocus?: () => HTMLElement | null;
  children: (requestClose: () => void) => ReactNode;
};

export function ModalShell({
  open, onClose, labelledBy, describedBy, className, dismissOnBackdrop = true, animated = false, canClose,
  trapFocus = false, lockScroll = false, initialFocus, returnFocus, children,
}: ModalShellProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  // Latest callbacks without re-running the open effects on every parent render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const initialFocusRef = useRef(initialFocus);
  initialFocusRef.current = initialFocus;
  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;

  const finishClose = useCallback(() => {
    if (!closingRef.current) return;
    closingRef.current = false;
    setClosing(false);
    onCloseRef.current();
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current || canClose?.() === false) return;
    if (!animated || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { onCloseRef.current(); return; }
    closingRef.current = true;
    setClosing(true);
  }, [animated, canClose]);
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  // Closed by the parent mid-exit: the next open must start fresh.
  useEffect(() => {
    if (open) return;
    closingRef.current = false;
    setClosing(false);
  }, [open]);

  // Safety net if the exit animation never reports its end.
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(finishClose, EXIT_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [closing, finishClose]);

  useEffect(() => {
    if (!open) return;
    initialFocusRef.current?.()?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { requestCloseRef.current(); return; }
      if (!trapFocus || event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialogRef.current.contains(active))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || !dialogRef.current.contains(active))) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, trapFocus]);

  useEffect(() => {
    if (!open) return;
    const target = returnFocusRef;
    return () => { target.current?.()?.focus(); };
  }, [open]);

  useEffect(() => {
    if (!open || !lockScroll) return;
    const { body, documentElement } = document;
    const previous = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    const scrollbar = window.innerWidth - documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    return () => { body.style.overflow = previous.overflow; body.style.paddingRight = previous.paddingRight; };
  }, [open, lockScroll]);

  if (!open) return null;
  const onAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && event.animationName === EXIT_ANIMATION) finishClose();
  };
  return <div
    className={`dialog-backdrop success-dialog-backdrop${animated ? " success-dialog-backdrop--animated" : ""}${closing ? " is-closing" : ""}`}
    role="presentation"
    onMouseDown={(event) => { if (dismissOnBackdrop && event.target === event.currentTarget) requestClose(); }}
    onAnimationEnd={onAnimationEnd}
  >
    <section ref={dialogRef} className={className} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {children(requestClose)}
    </section>
  </div>;
}
