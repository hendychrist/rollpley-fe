"use client";
/*
 * Finalize & export feedback in ONE modal (one backdrop, one scroll lock):
 * processing (finalizing → exporting → confirming, same mounted illustration,
 * only the text changes) → success (approved SuccessCheck content) or an
 * uncertain-status notice. BatchDetail derives `view` from its existing
 * finalize state; this component only presents it.
 * Processing can be hidden (top-right close icon / Escape); that never cancels the
 * request. The backdrop never dismisses.
 */
import { AlertTriangle, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { ModalShell } from "@/components/base/modal-shell";
import { SuccessCheck } from "@/components/base/success-check";
import { SuccessDialogBody } from "@/components/base/success-dialog";
import { DataPipelineIllustration } from "@/components/payroll/data-pipeline-illustration";

export type FinalizeFlowView = "finalizing" | "exporting" | "confirming" | "success" | "uncertain";

const PROCESSING_COPY: Record<"finalizing" | "exporting" | "confirming", { title: string; message: string }> = {
  finalizing: { title: "Memfinalisasi payroll", message: "Sedang memproses data payroll. Proses ini dapat memerlukan beberapa saat." },
  exporting: { title: "Menyiapkan file Excel", message: "Sedang membuat file sesuai format masing-masing bank." },
  confirming: { title: "Memastikan status finalisasi", message: "Sedang memastikan status payroll terbaru." },
};

export function FinalizeFlowDialog({ open, view, onHide, onClose, returnFocus }: {
  open: boolean;
  view: FinalizeFlowView;
  /** Hides the processing modal; the request keeps running. */
  onHide: () => void;
  /** Dismisses the success / uncertain content. */
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
}) {
  const titleId = useId();
  const messageId = useId();
  const hideRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const processing = view === "finalizing" || view === "exporting" || view === "confirming";
  const group = processing ? "processing" : view;
  // Height of the visible processing content, so a visible processing → result
  // swap keeps the card height (no jump). Measured after commit, not per frame.
  const contentRef = useRef<HTMLDivElement>(null);
  const processingHeightRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!open) processingHeightRef.current = null;
    else if (group === "processing" && contentRef.current) processingHeightRef.current = contentRef.current.offsetHeight;
  });

  // Moving between content groups while open: focus the new primary control.
  useEffect(() => {
    if (!open) return;
    (group === "processing" ? hideRef : actionRef).current?.focus();
  }, [open, group]);

  return <ModalShell
    open={open}
    onClose={processing ? onHide : onClose}
    labelledBy={titleId}
    describedBy={messageId}
    className="success-dialog success-dialog--finalize finalize-flow"
    dismissOnBackdrop={false}
    animated
    trapFocus
    lockScroll
    initialFocus={() => (group === "processing" ? hideRef : actionRef).current}
    returnFocus={returnFocus}
  >
    {(requestClose) => (
      <div
        key={group}
        ref={contentRef}
        className="finalize-flow__content"
        style={!processing && processingHeightRef.current ? { minHeight: processingHeightRef.current } : undefined}
      >
        {processing ? <>
          <DataPipelineIllustration />
          <div className="finalize-flow__status" role="status">
            <h2 id={titleId}>{PROCESSING_COPY[view].title}</h2>
            <p id={messageId}>{PROCESSING_COPY[view].message}</p>
          </div>
          <span className="finalize-flow__dots" aria-hidden="true"><i /><i /><i /></span>
          {/* Hides the modal only; the finalize/export requests keep running. */}
          <button ref={hideRef} type="button" className="success-dialog__close" onClick={requestClose} aria-label="Tutup dialog"><X size={19} aria-hidden /></button>
        </> : view === "success" ? (
          <SuccessDialogBody
            icon={<SuccessCheck />}
            title="Finalisasi berhasil!"
            message="Payroll berhasil difinalisasi. Data payroll telah dikunci."
            actionLabel="Selesai"
            titleId={titleId}
            messageId={messageId}
            actionRef={actionRef}
            onClose={requestClose}
          />
        ) : (
          <SuccessDialogBody
            icon={<AlertTriangle className="finalize-flow__warning" size={52} aria-hidden />}
            title="Status finalisasi belum dapat dipastikan"
            message="Permintaan finalisasi sudah dikirim, tetapi status terbaru belum dapat dipastikan. Periksa status batch sebelum mencoba lagi."
            titleId={titleId}
            messageId={messageId}
            actionRef={actionRef}
            onClose={requestClose}
          />
        )}
      </div>
    )}
  </ModalShell>;
}
