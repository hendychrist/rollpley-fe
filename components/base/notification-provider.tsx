"use client";

import { AlertCircle, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { BaseTechnicalDetails } from "@/components/base/error-state";
import type { ApiClientError } from "@/type/api";
import { notificationDiagnostic } from "@/utils/api-error";
import styles from "./notification-provider.module.css";

type Notification = {
  type: "error" | "success" | "warning";
  title: string;
  description: string;
  diagnostic?: ApiClientError;
};
type NotificationItem = Notification & { id: number; occurrences: number };
const NotifyContext = createContext<((notification: Notification) => void) | null>(null);
const durations = { error: 8000, success: 4500, warning: 7000 };
const icons = { error: AlertCircle, success: CheckCircle2, warning: AlertTriangle };
const queueLimit = 5;

export function useNotify() {
  const notify = useContext(NotifyContext);
  if (!notify) throw new Error("NotificationProvider is required");
  return notify;
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const sequence = useRef(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const active = items[0];
  const notify = useCallback((notification: Notification) => {
    const item = { ...notification, id: ++sequence.current, occurrences: 1 };
    setItems((current) => {
      if (current.length < queueLimit + 1) return [...current, item];
      const disposable = current.findIndex((entry, index) => index > 0 && entry.type !== "error");
      if (disposable !== -1) return [...current.filter((_, index) => index !== disposable), item];
      if (item.type !== "error") return current;
      const last = current[current.length - 1];
      return [...current.slice(0, -1), {
        ...last,
        title: "Beberapa operasi perlu ditinjau",
        description: "Periksa data terbaru dan hasil operasi sebelum mencoba lagi.",
        diagnostic: undefined,
        occurrences: last.occurrences + 1,
      }];
    });
  }, []);

  const remove = useCallback((id: number) => {
    setItems((current) => current[0]?.id === id ? current.slice(1) : current);
  }, []);

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      <div className={styles.viewport}>
        {active ? (
          <NotificationCard
            key={active.id}
            item={active}
            queued={items.length > 1}
            remove={remove}
          />
        ) : null}
      </div>
    </NotifyContext.Provider>
  );
}

function NotificationCard({ item, queued, remove }: {
  item: NotificationItem;
  queued: boolean;
  remove: (id: number) => void;
}) {
  const [phase, setPhase] = useState<"enter" | "visible" | "exit">("enter");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const persistent = item.type === "error" && item.description.length > 240;
  const remaining = useRef(persistent ? 15000 : durations[item.type]);
  const Icon = icons[item.type];
  const body = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const dismissRequested = useRef(false);
  const completedPhase = useRef<"enter" | "exit" | null>(null);

  function dismiss() {
    if (phase === "enter") dismissRequested.current = true;
    if (phase === "visible") setPhase("exit");
  }

  const completeAnimation = useCallback(() => {
    if (phase === "visible" || completedPhase.current === phase) return;
    completedPhase.current = phase;
    if (phase === "enter") {
      setPhase(dismissRequested.current ? "exit" : "visible");
      return;
    }
    const target = previousFocus.current;
    if (target?.isConnected && card.current?.contains(document.activeElement)) {
      target.focus({ preventScroll: true });
    }
    remove(item.id);
  }, [phase, item.id, remove]);

  useEffect(() => {
    const node = body.current;
    function syncDetails(event: Event) {
      if (event.target instanceof HTMLDetailsElement) setDetailsOpen(event.target.open);
    }
    node?.addEventListener("toggle", syncDetails, true);
    return () => node?.removeEventListener("toggle", syncDetails, true);
  }, []);

  useEffect(() => {
    if (phase === "visible") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced ? 120 : phase === "enter" ? 420 : 350;
    const timer = window.setTimeout(completeAnimation, duration + 50);
    return () => window.clearTimeout(timer);
  }, [phase, completeAnimation]);

  useEffect(() => {
    if (phase !== "visible" || hovered || focused || detailsOpen || (persistent && !queued)) return;
    const started = performance.now();
    const timer = window.setTimeout(() => setPhase("exit"), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
    };
  }, [phase, hovered, focused, detailsOpen, persistent, queued]);

  return (
    <section
      ref={card}
      className={styles.card}
      data-phase={phase}
      data-type={item.type}
      onPointerEnter={(event) => { if (event.pointerType !== "touch") setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => {
        const from = event.relatedTarget;
        if (from instanceof HTMLElement && !event.currentTarget.contains(from)) previousFocus.current = from;
        setFocused(true);
      }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          dismiss();
        }
      }}
    >
      <div
        className={styles.surface}
        aria-hidden
        onAnimationEnd={completeAnimation}
      />
      <div className={styles.content}>
        <Icon size={20} aria-hidden className={styles.icon} />
        <div className={styles.body} ref={body}>
          <div role={item.type === "error" ? "alert" : "status"} aria-atomic="true">
            <strong>{item.title}{item.occurrences > 1 ? ` (${item.occurrences})` : ""}</strong>
            <p>{item.description}</p>
          </div>
          {item.diagnostic ? <BaseTechnicalDetails error={notificationDiagnostic(item.diagnostic)} /> : null}
        </div>
        <button type="button" className={styles.dismiss} aria-label="Tutup notifikasi" onClick={dismiss}>
          <X size={18} aria-hidden />
        </button>
      </div>
    </section>
  );
}
