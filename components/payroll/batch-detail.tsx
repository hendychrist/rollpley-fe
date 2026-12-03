"use client";
import { ArrowLeft, Download, FileCheck2, Play, RefreshCw, CalendarClock, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/base/alert";
import { BaseErrorState, BaseInlineError } from "@/components/base/error-state";
import { EmptyState } from "@/components/base/empty-state";
import { Button } from "@/components/base/button";
import { Panel } from "@/components/base/panel";
import { Skeleton } from "@/components/base/skeleton";
import { StatusBadge } from "@/components/base/status-badge";
import { BATCH_STATUS } from "@/constants/status";
import { usePayrollDetail } from "@/hooks/use-payroll-detail";
import { usePayrollExportDownloads, allExportsReady, readyExportFiles, bulkDownloadProgressLabel, bulkDownloadSummary } from "@/hooks/use-payroll-export-downloads";
import { formatCurrency, formatDateTime, periodLabel } from "@/utils/format";
import { ReviewQueue } from "@/components/payroll/review-queue";
import { SourceWarnings } from "@/components/payroll/source-warnings";
import { DecisionHistory } from "@/components/payroll/decision-history";
import { ReconciliationSummary } from "@/components/payroll/reconciliation-summary";
import { ProcessingCard } from "@/components/payroll/processing-card";
import { FinalizeFlowDialog, type FinalizeFlowView } from "@/components/payroll/finalize-flow-dialog";
import { getApiError } from "@/redux/api";
import type { ApiClientError } from "@/type/api";
import type { EmployeeInput } from "@/type/employee";
import type { ExportFile, ReconciliationIssue } from "@/type/payroll";

const OPERATION_LABELS = {
  start: "Starting match",
  review: "Saving decision",
  createEmployee: "Creating employee",
  finalize: "Memfinalisasi…",
  generate: "Membuat Excel…",
  finalizeAndExport: "Finalisasi & buat Excel…",
  confirmPeriod: "Menyimpan periode…",
} as const;
type Operation = keyof typeof OPERATION_LABELS;

function focusDetail(id: string) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "nearest" });
}

function reconciliationBlockerLabel(blocker: string): string {
  const normalized = blocker.trim().toLowerCase().replace(/\.$/, "");
  return normalized === "approved transfer calculation is incomplete"
    ? "Perhitungan total transfer belum lengkap."
    : blocker;
}

// Issue reasons are shown exactly as the backend states them (e.g. the account
// rule now refers to the currently valid account, not the payroll period).
function issueReasonLabel(issue: ReconciliationIssue): string {
  return issue.reason;
}

const EXPORT_STATUS: Record<ExportFile["status"], { label: string; tone: "success" | "pending" | "danger" | "neutral" }> = {
  pending: { label: "Menunggu diproses", tone: "pending" },
  uploading: { label: "Sedang menyiapkan file…", tone: "pending" },
  uploaded: { label: "Siap diunduh", tone: "success" },
  failed: { label: "Gagal membuat file", tone: "danger" },
};

const MONTHS: Array<[string, string]> = [
  ["01", "Januari"], ["02", "Februari"], ["03", "Maret"], ["04", "April"],
  ["05", "Mei"], ["06", "Juni"], ["07", "Juli"], ["08", "Agustus"],
  ["09", "September"], ["10", "Oktober"], ["11", "November"], ["12", "Desember"],
];

const YEARS: number[] = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() + i - 2);

export function BatchDetail({ id, reviewId, reviewPage = 1, reviewFilter = "all" }: { id: string; reviewId?: string; reviewPage?: number; reviewFilter?: "all" | "identity" | "account" }) {
  const state = usePayrollDetail(id, reviewPage);
  const [createError, setCreateError] = useState<string | null>(null);
  const [periodError, setPeriodError] = useState<ApiClientError | null>(null);
  const [finalizePhase, setFinalizePhase] = useState<"idle" | "finalizing" | "exporting">("idle");
  const [periodMonth, setPeriodMonth] = useState("");
  const [periodYear, setPeriodYear] = useState("");
  const [showPeriodDialog, setShowPeriodDialog] = useState(false);
  const [roundingOpen, setRoundingOpen] = useState(false);
  const [resolvedOpen, setResolvedOpen] = useState(false);
  const [rejectedOpen, setRejectedOpen] = useState(false);
  const [savingDeduction, setSavingDeduction] = useState(false);
  const [deductionRefreshRequired, setDeductionRefreshRequired] = useState(false);
  const [refreshingDeduction, setRefreshingDeduction] = useState(false);
  const deductionRefreshRef = useRef(false);
  const lastErrorRef = useRef<ApiClientError | null>(null);
  // Operations owned by this component's guard(). The ref is the synchronous
  // lock; the state drives rendering. Review decisions are NOT guarded here
  // (they are scoped per finding card), so they never make these controls busy.
  const activeOperationRef = useRef<Operation | null>(null);
  const [activeOperation, setActiveOperation] = useState<Operation | null>(null);
  const activeBusy = activeOperation !== null;
  // Handler-level lock for the whole finalize → export flow, acquired before window.confirm.
  const finalizingRef = useRef(false);
  const bulkDownload = usePayrollExportDownloads(id);
  // Finalize feedback modal (presentation only; business state stays in
  // finalizePhase / celebrate / the batch query):
  // - `flow` starts when the confirm dialog is accepted, scoped to this batch
  //   id, and holds only presentation (hidden, settled outcome).
  // - `celebrate` is set only after this page's finalize call resolved.
  // - Success needs the settled local sequence AND the authoritative
  //   `finalized` batch status; it consumes the trigger once
  //   (`successShownRef`). Everything resets when the batch id changes.
  const [celebrate, setCelebrate] = useState<{ batchId: string } | null>(null);
  const [flow, setFlow] = useState<{ batchId: string; token: number; outcome: "success" | "uncertain" | null; hidden: boolean } | null>(null);
  if (celebrate && celebrate.batchId !== id) setCelebrate(null);
  if (flow && flow.batchId !== id) setFlow(null);
  const currentIdRef = useRef(id);
  currentIdRef.current = id;
  const successShownRef = useRef<string | null>(null);
  const flowTokenRef = useRef(0);
  const confirmStartedRef = useRef(0);
  const confirmedFinalized = state.batch.data?.id === id && state.batch.data.status === "finalized";
  const flowView: FinalizeFlowView | null = !flow || flow.batchId !== id ? null
    : flow.outcome ?? (
      finalizePhase === "finalizing" ? "finalizing"
        : finalizePhase === "exporting" ? "exporting"
          : celebrate?.batchId !== id ? null // settled without a successful finalize: close
            : confirmedFinalized ? "success" : "confirming");
  const batchRefetchRef = useRef(state.batch.refetch);
  batchRefetchRef.current = state.batch.refetch;
  useEffect(() => {
    if (!flow || flow.outcome) return;
    if (flowView === "success") {
      successShownRef.current = flow.batchId;
      setCelebrate(null);
      setFlow({ ...flow, outcome: "success", hidden: false });
    } else if (flowView === null && finalizePhase === "idle") {
      setFlow(null);
    } else if (flowView === "confirming" && confirmStartedRef.current !== flow.token) {
      // Bounded confirmation read (each read uses the 60s request timeout):
      // the first may join a request that started before finalize settled, so
      // a non-finalized answer gets one fresh read. Still not finalized, or a
      // failed read, means "uncertain" — never success, never assumed failure.
      confirmStartedRef.current = flow.token;
      const { batchId, token } = flow;
      void (async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const latest = await batchRefetchRef.current().unwrap();
            if (latest.status === "finalized") return; // the store update drives success
          } catch { break; }
        }
        setFlow((current) => current && current.batchId === batchId && current.token === token && !current.outcome ? { ...current, outcome: "uncertain", hidden: false } : current);
      })();
    }
  }, [flow, flowView, finalizePhase]);
  const fileBankHeadingRef = useRef<HTMLHeadingElement>(null);
  const batchTitleRef = useRef<HTMLHeadingElement>(null);
  const hideFlow = useCallback(() => setFlow((current) => current ? { ...current, hidden: true } : current), []);
  const closeFlow = useCallback(() => setFlow(null), []);
  // Stable targets only: the finalize button can unmount right after a failed
  // or timed-out request (a refetch may reveal the batch is finalized).
  const flowReturnFocus = useCallback(() => fileBankHeadingRef.current ?? batchTitleRef.current, []);

  // The File bank shows one current record per bank group (newest first).
  // Bulk download is eligible only when BCA, OTHER and SUMSEL are all ready.
  const readyExports = readyExportFiles(state.exportsQuery.data);
  const allReady = allExportsReady(state.exportsQuery.data);

  function guard<T>(operation: Operation, fn: () => Promise<T>) {
    if (activeOperationRef.current !== null) return Promise.reject(lastErrorRef.current ?? getApiError(new Error("Another payroll action is already in progress. Check the latest server state before trying again.")));
    activeOperationRef.current = operation;
    setActiveOperation(operation);
    const release = () => { activeOperationRef.current = null; setActiveOperation(null); };
    return fn()
      .then((value) => { lastErrorRef.current = null; release(); return value; })
      .catch((reason) => { lastErrorRef.current = getApiError(reason); release(); throw reason; });
  }

  if (state.batch.isLoading) return <div className="content-wrap"><Skeleton lines={7} /></div>;
  if (!state.batch.data) return <div className="content-wrap"><BaseErrorState error={state.batch.error} onRetry={state.batch.refetch} /></div>;

  const batch = state.batch.data;
  const processing = state.processing.data;
  const reconciliation = state.reconciliation.data;

  const pendingRows = state.pendingMatches.data?.rows ?? [];
  const pendingTotal = state.pendingMatches.data?.meta?.total ?? 0;

  // Processing card visibility, from backend state only:
  // 1. The run status is authoritative: "processing" shows the card; an explicit
  //    "completed"/"failed" always hides it (review flow / error take over).
  // 2. Before the first status response arrives (initial polling gap), the batch
  //    status is used: the backend sets "parsing"/"matching" only while a run is
  //    active (run is created first; success → "matched", failure → "upload_failed").
  //    Never for "uploaded" without a run, and not when the status request failed.
  const runStatus = processing?.Status;
  const showProcessing = runStatus === "processing"
    || (!runStatus && !state.processing.isError && (batch.status === "parsing" || batch.status === "matching"));

  const processingFailure: ApiClientError | null = processing?.Status === "failed"
    ? { status: "CUSTOM_ERROR", code: processing.ErrorCode ?? "PROCESSING_FAILED", message: "Payroll processing failed.", title: "Payroll processing failed", explanation: "The uploaded data is still stored. Review the backend error code before starting another processing attempt.", kind: "unknown", method: "GET", endpoint: `/payroll/batches/${id}/processing-status`, timestamp: processing.UpdatedAt ?? batch.updated_at, retryable: false }
    : null;

  // Downloads are owned by usePayrollExportDownloads: per-file and per-batch
  // locks (synchronous), individual ↔ bulk exclusion within a batch, and
  // errors/summaries bound to their originating batch.
  const downloadError = bulkDownload.downloadError ? getApiError(bulkDownload.downloadError) : null;
  function download(file: ExportFile) { void bulkDownload.downloadFile(file); }
  // One click attempts all three ready files in sequence. A single-file
  // failure never blocks the others; a 401/403 stops the run because the
  // session itself is broken.
  async function downloadAllReady() { await bulkDownload.downloadAll(readyExports); }

  const bulkSummary = bulkDownloadSummary(bulkDownload.state.result);

  async function handleConfirmPeriod() {
    if (!periodMonth || !periodYear) { setPeriodError(getApiError(new Error("Pilih bulan dan tahun terlebih dahulu."))); return; }
    const period = `${periodYear}-${periodMonth}`;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) { setPeriodError(getApiError(new Error("Format periode tidak valid."))); return; }
    setPeriodError(null);
    const ok = await guard("confirmPeriod", () => state.confirmPeriod(period)).catch(() => false);
    if (ok) { setShowPeriodDialog(false); setPeriodMonth(""); setPeriodYear(""); }
  }

  // One click: POST /finalize then POST /exports.
  // If export generation fails, the reviewer can retry just the export
  // via the "Buat / coba ulang ekspor" button without re-finalizing.
  async function handleFinalizeAndExport() {
    if (finalizingRef.current || activeOperationRef.current !== null || savingDeduction || deductionRefreshRequired) return;
    finalizingRef.current = true;
    try {
      if (!window.confirm("Finalisasi bersifat utuh dan tidak dapat diubah. Lanjutkan hanya jika seluruh ringkasan sudah benar.")) return;
      setFlow({ batchId: id, token: ++flowTokenRef.current, outcome: null, hidden: false });
      setFinalizePhase("finalizing");
      const finalizeOk = await guard("finalize", () => state.finalize()).catch(() => false);
      if (finalizeOk) {
        if (currentIdRef.current === id && successShownRef.current !== id) setCelebrate({ batchId: id });
        setFinalizePhase("exporting");
        await guard("generate", () => state.generate()).catch(() => undefined);
      }
    } finally {
      finalizingRef.current = false;
      setFinalizePhase("idle");
    }
  }

  async function refreshDeductionState() {
    if (deductionRefreshRef.current) return;
    deductionRefreshRef.current = true;
    setRefreshingDeduction(true);
    try {
      await Promise.all([
        state.batch.refetch().unwrap(),
        state.resolvedMatches.refetch().unwrap(),
        state.pendingMatches.refetch().unwrap(),
        state.reconciliation.refetch().unwrap(),
      ]);
      setDeductionRefreshRequired(false);
    } catch {
      // Keep the lock until all three reads succeed.
    } finally {
      deductionRefreshRef.current = false;
      setRefreshingDeduction(false);
    }
  }

  async function startProcessing() { await guard("start", () => state.start()).catch(() => undefined); }
  async function generateExports() { await guard("generate", () => state.generate()).catch(() => undefined); }
  async function createFromReview(body: EmployeeInput) {
    setCreateError(null);
    const employee = await guard("createEmployee", () => state.createEmployee(body)).catch(() => null);
    if (!employee) setCreateError("Gagal menyimpan data karyawan. Periksa koneksi lalu coba lagi.");
    return employee;
  }

  const reconciliationIssues = reconciliation?.issues ?? [];
  // Severity is authoritative for new payloads. Category-only grouping below
  // preserves the previous warning presentation for older payloads.
  const toleranceIssues: ReconciliationIssue[] = reconciliationIssues.filter(
    (issue) => issue.category === "source_arithmetic_tolerance" && issue.severity !== "blocking",
  );
  const blockingIssues: ReconciliationIssue[] = reconciliationIssues.filter(
    (issue) => issue.severity === "blocking",
  );
  const isSourceArithmeticCategory = (issue: ReconciliationIssue) => issue.category === "extraction_amount" || issue.category === "source_arithmetic_reviewed";
  // gross-potongan != gaji_diterima rows: still warnings (shown in the nominal
  // panel), but informational — the PDF net is authoritative and they never block.
  const sourceArithmeticWarnings: ReconciliationIssue[] = reconciliationIssues.filter(
    (issue) => issue.severity === "informational" && isSourceArithmeticCategory(issue),
  );
  const informationalIssues: ReconciliationIssue[] = reconciliationIssues.filter(
    (issue) => issue.severity === "informational" && issue.category !== "source_arithmetic_tolerance" && !isSourceArithmeticCategory(issue),
  );
  const legacyArithmeticIssues: ReconciliationIssue[] = reconciliationIssues.filter(
    (issue) => !issue.severity && issue.category !== "source_arithmetic_tolerance" && isSourceArithmeticCategory(issue),
  );
  // Source warnings that still genuinely block (e.g. component sum, unreadable
  // cells, or an older backend). Detailed in their own panel, not in the alert.
  const unresolvedIssues = [...blockingIssues.filter(isSourceArithmeticCategory), ...legacyArithmeticIssues];
  // Per-row blockers listed in the alert: genuine non-source-arithmetic rows only (e.g. routing).
  const blockerRowIssues = blockingIssues.filter((issue) => !isSourceArithmeticCategory(issue));
  const hasFinalizationBlockers = Boolean(reconciliation?.blockers.length || blockingIssues.length);

  const periodMissing = !batch.period;
  const showPeriodAction = periodMissing && batch.status !== "finalized";
  const reconciliationInitialLoading = !reconciliation && state.reconciliation.isLoading;
  const reconciliationRefreshing = Boolean(reconciliation && state.reconciliation.isFetching);
  const reconciliationCurrent = Boolean(reconciliation && !state.reconciliation.isFetching && !state.reconciliation.isError);

  return <div className="content-wrap">
    <Link href="/payroll" className="back-link"><ArrowLeft size={16} />Payroll</Link>
    <header className="batch-header">
      <div>
        <h1 ref={batchTitleRef} tabIndex={-1}>{[batch.period ? periodLabel(batch.period) : null, batch.unit || null].filter(Boolean).join(" · ") || "Batch payroll"}</h1>
        <p>{batch.original_filename} · diperbarui {formatDateTime(batch.updated_at)}</p>
      </div>
      <StatusBadge label={BATCH_STATUS[batch.status] ?? batch.status} tone={batch.status === "finalized" ? "success" : batch.status.includes("failed") ? "danger" : "pending"} />
    </header>
    {state.error ? <BaseInlineError error={state.error} /> : null}
    {state.batch.isError ? <BaseInlineError error={state.batch.error} /> : null}
    {downloadError ? <BaseInlineError error={downloadError} /> : null}
    {periodError ? <BaseInlineError error={periodError} /> : null}

    {batch.status === "uploaded" && !processing?.Status ? (
      <Panel className="next-action">
        <div><h2>PDF siap diproses</h2><p>Backend akan membaca dokumen dan mencocokkan identitas dengan master karyawan.</p></div>
        <Button onClick={() => void startProcessing()} loading={activeOperation === "start"} disabled={activeBusy} loadingLabel={OPERATION_LABELS.start}><Play size={17} />Mulai pencocokan</Button>
      </Panel>
    ) : null}

    {state.processing.isError ? <BaseInlineError error={state.processing.error} /> : null}
    {showProcessing ? <ProcessingCard /> : null}
    {processingFailure ? <BaseInlineError error={processingFailure} /> : null}
    {state.pendingMatches.isError ? <BaseInlineError error={state.pendingMatches.error} /> : null}

    {state.pendingMatches.isLoading ? <section className="workflow-section" aria-label="Memuat antrean review"><Skeleton lines={4} /></section> : null}

    {/* Review queue — always available when the batch is reviewable.
        The pending cards section shows an empty state when there are no
        pending rows; the confirmed card is always reachable. */}
    {deductionRefreshRequired ? <Alert tone="warning" title="Periksa status potongan pinjaman">
      <p>Muat ulang batch, baris terkonfirmasi, dan rekonsiliasi sebelum mengubah pembayaran lagi.</p>
      <Button type="button" variant="secondary" loading={refreshingDeduction} disabled={savingDeduction || state.batch.isFetching || state.resolvedMatches.isFetching || state.reconciliation.isFetching} onClick={() => void refreshDeductionState()}>Muat ulang data payroll</Button>
    </Alert> : null}
    <ReviewQueue
      matches={pendingRows}
      pendingTotal={pendingTotal}
      pendingQueueLoading={state.pendingMatches.isLoading}
      batchId={id}
      period={batch.period}
      initialActiveId={reviewId}
      initialFilter={reviewFilter}
      pendingPage={state.pendingPage}
      setPendingPage={state.setPendingPage}
      pendingLoadingPage={state.pendingLoadingPage}
      pendingError={state.pendingError}
      retryPendingPage={state.retryPendingPage}
      save={state.review}
      createEmployee={createFromReview}
      createError={createError}
      busy={activeBusy || savingDeduction || deductionRefreshRequired}
      removeAlias={state.removeAlias}
      reopen={batch.status === "finalized" ? undefined : (matchId, reason) => state.reopen(matchId, reason)}
      resolvedMatches={state.resolvedMatches}
      resolvedPage={state.resolvedPage}
      setResolvedPage={state.setResolvedPage}
      resolvedSearch={state.resolvedSearch}
      setResolvedSearch={state.setResolvedSearch}
      rejectedMatches={state.rejectedMatches}
      rejectedPage={state.rejectedPage}
      setRejectedPage={state.setRejectedPage}
      retryRejectedPage={state.retryRejectedPage}
      resolvedOpen={resolvedOpen}
      setResolvedOpen={setResolvedOpen}
      rejectedOpen={rejectedOpen}
      setRejectedOpen={setRejectedOpen}
      canEditDeduction={!deductionRefreshRequired && ["matched", "reconciled"].includes(batch.status)}
      onSavingDeduction={setSavingDeduction}
      onDeductionRecoveryNeeded={() => setDeductionRefreshRequired(true)}
    />

    {state.reconciliation.isError ? <BaseInlineError error={state.reconciliation.error} /> : null}

    {reconciliationInitialLoading ? (
      <section className="workflow-section reconciliation-section" aria-busy="true" aria-live="polite">
        <div className="section-heading">
          <div><h2>Rekonsiliasi</h2><p>Menghitung rekonsiliasi…</p></div>
          <span className="reconciliation-loading-label"><RefreshCw className="spin" aria-hidden size={15} />Menghitung rekonsiliasi…</span>
        </div>
        <Panel>
          <p className="reconciliation-helper">Memeriksa nominal, rekening, biaya transfer, dan blocker.</p>
          <div className="metric-grid reconciliation-skeleton" aria-hidden="true">
            {["Neto PDF", "Transfer", "Biaya transfer", "Selisih"].map((label) => <div key={label}><span>{label}</span><i /></div>)}
          </div>
          <div className="population-row reconciliation-skeleton-chips" aria-hidden="true"><i /><i /><i /></div>
          <div className="reconciliation-skeleton-blocker" aria-hidden="true"><i /><i /></div>
        </Panel>
      </section>
    ) : null}

    {reconciliation ? (
      <section className="workflow-section">
        <div className="section-heading">
          <div><h2>Rekonsiliasi</h2></div>
          {reconciliationRefreshing ? <span className="reconciliation-loading-label" role="status"><RefreshCw className="spin" aria-hidden size={15} />Memperbarui rekonsiliasi…</span> : state.reconciliation.isError ? <StatusBadge label="Perlu dimuat ulang" tone="warning" /> : !reconciliation.finalizable && batch.status !== "finalized" ? <StatusBadge label="Belum siap" tone="warning" /> : null /* ready is shown by the enabled Finalisasi button; a finalized batch needs no reconciliation badge */}
        </div>
        <Panel>
          <ReconciliationSummary
            data={reconciliation}
            current={reconciliationCurrent && !savingDeduction}
            roundingCount={toleranceIssues.length}
            files={state.exportsQuery.currentData}
            finalized={batch.status === "finalized"}
            onShowRounding={() => { setRoundingOpen(true); focusDetail("source-warnings-toggle"); }}
            onShowExcluded={() => { setRejectedOpen(true); focusDetail("rejected-queue-toggle"); }}
            onShowDeductions={() => { setResolvedOpen(true); focusDetail(document.getElementById("resolved-queue-toggle") ? "resolved-queue-toggle" : "review-heading"); }}
          />

          {hasFinalizationBlockers ? (
            <div className="blocker-actions">
              <Alert tone="warning" title="Finalisasi masih diblokir">
                <ul>
                  {reconciliation.blockers.map((blocker) => <li key={blocker}>{reconciliationBlockerLabel(blocker)}</li>)}
                  {blockerRowIssues.map((issue, index) => <li key={`${issue.category}-${issue.page}-${issue.row}-${index}`}><strong>Hal. {issue.page} · Baris {issue.row}:</strong> {issueReasonLabel(issue)}</li>)}
                </ul>
              </Alert>
              <div className="blocker-action-buttons">
                {showPeriodAction ? (
                  <Button variant="secondary" onClick={() => setShowPeriodDialog(true)}>
                    <CalendarClock size={16} />Konfirmasi periode
                  </Button>
                ) : null}
                {unresolvedIssues.length > 0 ? (
                  <Button variant="secondary" onClick={() => document.getElementById("reconciliation-warning-details")?.scrollIntoView({ behavior: "smooth", block: "nearest" })}>
                    <AlertTriangle size={16} />Lihat rincian peringatan
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {showPeriodDialog ? (
            <div className="period-dialog" role="dialog" aria-label="Konfirmasi periode">
              <div className="dialog-card">
                <h3>Konfirmasi periode payroll</h3>
                <p>Pilih bulan dan tahun yang tercantum pada rekap gaji.</p>
                <div className="period-dialog__fields">
                  <label className="period-dialog__field">
                    <span>Bulan</span>
                    <select value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)}>
                      <option value="" disabled>Pilih bulan</option>
                      {MONTHS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="period-dialog__field">
                    <span>Tahun</span>
                    <select value={periodYear} onChange={(e) => setPeriodYear(e.target.value)}>
                      <option value="" disabled>Pilih tahun</option>
                      {YEARS.map((year) => <option key={year} value={String(year)}>{year}</option>)}
                    </select>
                  </label>
                </div>
                {periodError ? <Alert tone="error" title="Periode tidak tersimpan">{periodError.explanation}</Alert> : null}
                <div className="dialog-actions">
                  <Button variant="secondary" onClick={() => { setShowPeriodDialog(false); setPeriodMonth(""); setPeriodYear(""); setPeriodError(null); }}>Batal</Button>
                  <Button
                    onClick={() => void handleConfirmPeriod()}
                    disabled={!periodMonth || !periodYear || activeBusy}
                    loading={activeOperation === "confirmPeriod"}
                    loadingLabel={OPERATION_LABELS.confirmPeriod}
                  >
                    <CalendarClock size={16} />Simpan periode
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Informational source warnings: collapsed summary, details on demand. */}
          <DecisionHistory key={id} batchId={id} />
          <SourceWarnings nominal={sourceArithmeticWarnings} rounding={toleranceIssues} roundingTotal={reconciliation.rounding_delta_total} open={roundingOpen} onToggle={() => setRoundingOpen(!roundingOpen)} />

          {informationalIssues.length > 0 ? (
            <div className="arithmetic-issues informational-issues">
              <h3>Informasi rekonsiliasi · {informationalIssues.length}</h3>
              <div className="issue-list">
                {informationalIssues.map((issue, idx) => <div key={`${issue.category}-${issue.page}-${issue.row}-${idx}`} className="issue-card issue-card--informational"><span className="issue-ref">Hal. {issue.page} · Baris {issue.row}</span><span className="issue-reason">{issueReasonLabel(issue)}</span></div>)}
              </div>
            </div>
          ) : null}

          {unresolvedIssues.length > 0 ? (
            <div id="reconciliation-warning-details" className="arithmetic-issues">
              <h3>{unresolvedIssues.length} peringatan nominal</h3>
              <div className="issue-list">
                {unresolvedIssues.map((issue, idx) => (
                  <div key={`${issue.category}-${issue.page}-${issue.row}-${idx}`} className="issue-card">
                    <span className="issue-ref">Hal. {issue.page} · Baris {issue.row}</span>
                    <span className="issue-reason">{issue.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {batch.status !== "finalized" ? (
            <div className="finalize-action">
              <p>{reconciliationCurrent ? "Finalisasi membuat snapshot tetap untuk seluruh batch. Jika satu baris tidak valid, tidak ada bagian batch yang difinalkan." : "Menunggu rekonsiliasi terbaru sebelum kelayakan finalisasi dapat dipastikan."}</p>
              <Button
                onClick={() => void handleFinalizeAndExport()}
                loading={finalizePhase !== "idle"}
                loadingLabel={finalizePhase === "exporting" ? OPERATION_LABELS.generate : finalizePhase === "finalizing" ? OPERATION_LABELS.finalizeAndExport : undefined}
                disabled={!reconciliationCurrent || !reconciliation.finalizable || finalizePhase !== "idle" || activeBusy || savingDeduction || deductionRefreshRequired}
              >
                <FileCheck2 size={17} />{reconciliationCurrent ? "Finalisasi & buat Excel" : "Menunggu rekonsiliasi"}
              </Button>
            </div>
          ) : null}
        </Panel>
      </section>
    ) : null}

    {batch.status === "finalized" ? (
      <section className="workflow-section">
        <div className="section-heading">
          <div>
            <h2 ref={fileBankHeadingRef} tabIndex={-1}>File bank</h2>
            <p>File siap diunduh berarti artefak tersimpan, bukan bukti transfer bank telah dilakukan.</p>
          </div>
          {allReady ? (
            <Button
              onClick={() => void downloadAllReady()}
              loading={bulkDownload.state.isDownloadingAll}
              disabled={bulkDownload.individualDownloadActive}
              loadingLabel={bulkDownloadProgressLabel(bulkDownload.state)}
            >
              <Download size={17} />Unduh semua file
            </Button>
          ) : (
            <Button
              onClick={() => void generateExports()}
              loading={activeOperation === "generate" || state.hasActiveExportRow}
              loadingLabel={activeOperation === "generate" ? OPERATION_LABELS.generate : "Sedang membuat file…"}
              disabled={activeBusy}
            >
              <RefreshCw size={17} />Buat / coba ulang ekspor
            </Button>
          )}
        </div>
        <Panel>
          {state.exportsQuery.isLoading ? <Skeleton lines={2} /> : state.exportsQuery.isError ? <BaseInlineError error={state.exportsQuery.error} /> : state.exportsQuery.data?.length ? (
            <div className="export-list">
              {state.exportStatusQuery.isError ? (
                <p className="export-list__stale"><AlertTriangle aria-hidden size={14} />Status belum bisa diperbarui</p>
              ) : null}
              {state.exportsQuery.data.map((file) => {
                const config = EXPORT_STATUS[file.status];
                // Pause the bar when the last status poll failed: the server
                // state is unknown, so an animating bar would imply a fresh
                // backend update. Resume on the next successful poll.
                const isStale = state.exportStatusQuery.isError && file.status === "uploading";
                // Every individual "Unduh" is unavailable for the whole bulk run,
                // including files the sequence has not reached yet.
                const isDownloading = bulkDownload.state.isDownloadingAll;
                return (
                  <div key={file.id}>
                    <span><strong>{file.output_group}</strong><small>{file.filename} · {file.recipient_count} penerima · {formatCurrency(file.total_amount)}</small></span>
                    {file.status === "uploading" ? (
                      <div className={`file-progress${isStale ? " file-progress--paused" : ""}`}>
                        <span className="file-progress__label">{isStale ? "Status belum bisa diperbarui" : "Menyiapkan file…"}</span>
                        <div className="progress" role="progressbar" aria-label={`Menyiapkan file ${file.output_group}`} aria-busy="true">
                          <span className={`progress__fill progress__fill--indeterminate${isStale ? " progress__fill--paused" : ""}`} />
                        </div>
                      </div>
                    ) : file.status === "uploaded" ? null : (
                      // Ready is implied by the "Unduh" button; only exceptions get a status label.
                      <StatusBadge label={config.label} tone={config.tone} />
                    )}
                    {file.status === "uploaded" ? <Button variant="secondary" onClick={() => download(file)} disabled={isDownloading} loading={bulkDownload.isFileDownloading(file.id)} loadingLabel="Unduh" aria-label={`Unduh file ${file.output_group}`}><Download size={17} aria-hidden />Unduh</Button> : null}
                  </div>
                );
              })}
              {bulkSummary ? <Alert tone={bulkSummary.tone}>{bulkSummary.message}</Alert> : null}
            </div>
          ) : (
            <EmptyState compact illustration="export" title="File ekspor belum tersedia" description="Buat file bank setelah finalisasi berhasil. Status ini tidak berarti transfer sudah dijalankan." />
          )}
        </Panel>
      </section>
    ) : null}

    {/* Finalization feedback only; export readiness stays in the File bank section. */}
    <FinalizeFlowDialog
      open={flowView !== null && !flow?.hidden}
      view={flowView ?? "finalizing"}
      onHide={hideFlow}
      onClose={closeFlow}
      returnFocus={flowReturnFocus}
    />
  </div>;
}
