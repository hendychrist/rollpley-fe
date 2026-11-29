"use client";
import { CircleCheck, X } from "lucide-react";
import { type ReactNode, type Ref, useId, useRef } from "react";
import { Button } from "@/components/base/button";
import { ModalShell } from "@/components/base/modal-shell";

type SuccessDialogProps = {
  open: boolean;
  title: string;
  message: string;
  onClose: () => void;
  /** Replaces the default CircleCheck. Render it decorative (aria-hidden). */
  icon?: ReactNode;
  /** Primary button label. Default "Tutup". */
  actionLabel?: string;
  /** Extra class on the dialog card (e.g. a width modifier). */
  className?: string;
  /** Close on a backdrop press. Default true. */
  dismissOnBackdrop?: boolean;
  /** Fade/scale entrance and fade exit; onClose runs after the exit. Default false. */
  animated?: boolean;
  /** Keep Tab / Shift+Tab inside the dialog. Default false. */
  trapFocus?: boolean;
  /** Lock page scroll while open. Default false. */
  lockScroll?: boolean;
  /** Element focused on open. Default "close". */
  initialFocus?: "close" | "action";
  /** Element to focus after the dialog closes. Default: none. */
  returnFocus?: () => HTMLElement | null;
};

/** Success content (close icon, icon, title, message, action). Shared with FinalizeFlowDialog. */
export function SuccessDialogBody({ icon, title, message, actionLabel = "Tutup", titleId, messageId, closeRef, actionRef, onClose }: {
  icon?: ReactNode;
  title: string;
  message: string;
  actionLabel?: string;
  titleId: string;
  messageId: string;
  closeRef?: Ref<HTMLButtonElement>;
  actionRef?: Ref<HTMLButtonElement>;
  onClose: () => void;
}) {
  return <>
    <button ref={closeRef} type="button" className="success-dialog__close" onClick={onClose} aria-label="Tutup dialog"><X size={19} /></button>
    {icon ?? <CircleCheck className="success-dialog__icon" size={58} aria-hidden />}
    <h2 id={titleId}>{title}</h2>
    <p id={messageId}>{message}</p>
    <Button ref={actionRef} type="button" onClick={onClose}>{actionLabel}</Button>
  </>;
}

export function SuccessDialog({
  open, title, message, onClose, icon, actionLabel = "Tutup", className, dismissOnBackdrop = true,
  animated = false, trapFocus = false, lockScroll = false, initialFocus = "close", returnFocus,
}: SuccessDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  return <ModalShell
    open={open}
    onClose={onClose}
    labelledBy={titleId}
    describedBy={messageId}
    className={`success-dialog${className ? ` ${className}` : ""}`}
    dismissOnBackdrop={dismissOnBackdrop}
    animated={animated}
    trapFocus={trapFocus}
    lockScroll={lockScroll}
    initialFocus={() => (initialFocus === "action" ? actionRef : closeRef).current}
    returnFocus={returnFocus}
  >
    {(requestClose) => <SuccessDialogBody icon={icon} title={title} message={message} actionLabel={actionLabel} titleId={titleId} messageId={messageId} closeRef={closeRef} actionRef={actionRef} onClose={requestClose} />}
  </ModalShell>;
}
