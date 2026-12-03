"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import { Button } from "@/components/base/button";
import { Alert } from "@/components/base/alert";
import { RangePagination } from "@/components/base/range-pagination";
import { ExceptionReview } from "@/components/payroll/exception-review";
import { LoanDeductionDialog } from "@/components/payroll/loan-deduction-dialog";
import { ReopenMatchDialog } from "@/components/payroll/reopen-match-dialog";
import { Skeleton } from "@/components/base/skeleton";
import type { PayrollActionResult, ReviewCallResult } from "@/hooks/use-payroll-detail";
import type { Employee, EmployeeInput } from "@/type/employee";
import type { PayrollMatch } from "@/type/payroll";
import { formatCurrency, periodLabel } from "@/utils/format";

export type ReviewFilter = "all" | "identity" | "account";

/**
 * BE serializes ParsedRow without JSON tags (parse.go) — the real wire keys
 * are Go field names. Read the PascalCase fields, fall back to the legacy
 * lowercase ones, and return "" when a field is genuinely absent so the UI
 * omits the segment instead of printing a bare "Hal. · Baris".
 */
export function resolvedRowMeta(match: PayrollMatch): { name: string; position: string; location: string } {
  const row = match.Row;
  const name = row.RawName ?? row.raw_name ?? "";
  const position = row.RawPosition ?? row.position ?? "";
  const page = row.Page ?? row.source_page;
  const number = row.RowNumber ?? row.source_row;
  const location = [page != null ? `Hal. ${page}` : null, number != null ? `Baris ${number}` : null].filter(Boolean).join(" · ");
  return { name, position, location };
}

function categoryFor(match: PayrollMatch): Exclude<ReviewFilter, "all"> {
  return match.Status === "pending_account" || match.Status === "pending_bank_routing" || match.ReasonCode === "missing_destination_routing_code" ? "account" : "identity";
}

export function ReviewQueue({ matches, pendingTotal, pendingQueueLoading, batchId, period, initialActiveId, initialFilter, pendingPage, setPendingPage, pendingLoadingPage, pendingError, retryPendingPage, save, createEmployee, createError, busy, removeAlias, reopen, resolvedMatches, resolvedPage, setResolvedPage, resolvedSearch, setResolvedSearch, rejectedMatches, rejectedPage, setRejectedPage, retryRejectedPage, resolvedOpen, setResolvedOpen, rejectedOpen, setRejectedOpen, canEditDeduction, onSavingDeduction, onDeductionRecoveryNeeded }: { matches: PayrollMatch[]; pendingTotal: number; pendingQueueLoading: boolean; batchId: string; period?: string; initialActiveId?: string; initialFilter: ReviewFilter; pendingPage: number; setPendingPage: (page: number) => void; pendingLoadingPage: number | null; pendingError: unknown; retryPendingPage: () => void; save: (id: string, status: string, employeeId?: string, reason?: string, saveNameVariant?: boolean) => Promise<ReviewCallResult>; createEmployee: (body: EmployeeInput) => Promise<Employee | null>; createError: string | null; busy: boolean; removeAlias?: (employeeId: string, aliasId: string) => Promise<PayrollActionResult>; reopen?: (matchId: string, reason: string) => Promise<PayrollActionResult>; resolvedMatches?: { data?: { rows: PayrollMatch[]; meta: { total: number } }; isLoading: boolean; isFetching?: boolean; isError: boolean }; resolvedPage: number; setResolvedPage: (page: number) => void; resolvedSearch: string; setResolvedSearch: (query: string) => void; rejectedMatches: { data?: { rows: PayrollMatch[]; meta: { total: number } }; isLoading: boolean; isFetching: boolean; isError: boolean }; rejectedPage: number; setRejectedPage: (page: number) => void; retryRejectedPage: () => void; resolvedOpen: boolean; setResolvedOpen: (open: boolean) => void; rejectedOpen: boolean; setRejectedOpen: (open: boolean) => void; canEditDeduction: boolean; onSavingDeduction: (saving: boolean) => void; onDeductionRecoveryNeeded: () => void }) {
  // The pending queue is server-filtered (status=pending, 5 rows/page).
  // `matches` already contains only pending rows for the current page.
  const pending = matches;
  // Fix #11: confirmed rows come from their own paginated query
  // (status=auto_matched, 5 per page) — independent of the pending queue.
  // Section visibility is data-driven, never a loading assumption:
  // - guided review block (heading/temuan/antrean/filters/empty state):
  //   rendered only when the pending total is known (> 0); an unknown total
  //   (initial load in flight or a page error) keeps the existing loading
  //   behavior, and a confirmed total of 0 removes the whole block from the DOM.
  // - "Sudah dikonfirmasi": rendered only once its total is known and > 0.
  // - "Dikeluarkan": rendered only once the rejected total is known and > 0;
  //   "Memuat…" / error copy live inside the body, not on a visible card.
  const showPendingSection = !pendingQueueLoading && pendingError == null && pendingTotal > 0;
  const showResolvedSection = !resolvedMatches?.isLoading && !resolvedMatches?.isError && (resolvedMatches?.data?.meta?.total ?? 0) > 0;
  const showRejectedSection = (rejectedMatches.data?.meta?.total ?? 0) > 0;
  const [filter, setFilter] = useState<ReviewFilter>(initialFilter);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [reopenFor, setReopenFor] = useState<PayrollMatch | null>(null);
  const [reopenMode, setReopenMode] = useState<"confirmed" | "rejected">("confirmed");
  const deductionTrigger = useRef<HTMLButtonElement | null>(null);
  const [deductionFor, setDeductionFor] = useState<PayrollMatch | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resolvedSearchInput, setResolvedSearchInput] = useState(resolvedSearch);
  const resolvedSearchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const handleResolvedSearchChange = useCallback((value: string) => {
    setResolvedSearchInput(value);
    if (resolvedSearchTimerRef.current) clearTimeout(resolvedSearchTimerRef.current);
    resolvedSearchTimerRef.current = setTimeout(() => setResolvedSearch(value), 300);
  }, [setResolvedSearch]);
  useEffect(() => () => { if (resolvedSearchTimerRef.current) clearTimeout(resolvedSearchTimerRef.current); }, []);
  const resolvedRows = resolvedMatches?.data?.rows ?? [];
  const resolvedTotal = resolvedMatches?.data?.meta?.total ?? 0;
  const lastResolvedPage = Math.max(1, Math.ceil(resolvedTotal / 5));
  // ponytail: clamp once per data change — reopening the last row of the last
  // page refetches the empty page, and this lands on the nearest valid page.
  useEffect(() => {
    if (resolvedPage > lastResolvedPage) setResolvedPage(lastResolvedPage);
  }, [resolvedPage, lastResolvedPage, setResolvedPage]);
  const rejectedRows = rejectedMatches.data?.rows ?? [];
  const rejectedTotal = rejectedMatches.data?.meta?.total;
  const lastRejectedPage = Math.max(1, Math.ceil((rejectedTotal ?? 0) / 5));
  useEffect(() => {
    if (rejectedTotal != null && rejectedPage > lastRejectedPage) setRejectedPage(lastRejectedPage);
  }, [rejectedPage, rejectedTotal, lastRejectedPage, setRejectedPage]);
  const counts = useMemo(() => ({ identity: pending.filter((match) => categoryFor(match) === "identity").length, account: pending.filter((match) => categoryFor(match) === "account").length }), [pending]);
  const visible = useMemo(() => pending.filter((match) => filter === "all" || categoryFor(match) === filter), [filter, pending]);

  const autoOpenedRef = useRef(false);
  const restoreScrollIdRef = useRef<string | null>(initialActiveId ?? null);
  useEffect(() => {
    if (autoOpenedRef.current || !visible.length) return;
    autoOpenedRef.current = true;
    const restored = initialActiveId ? visible.find((match) => match.ID === initialActiveId) : undefined;
    // If a specific match was requested via deep link but it's not on this
    // page, don't open a different finding in its place.
    setActiveId(restored?.ID ?? (initialActiveId ? null : visible[0].ID));
    if (!restored && initialActiveId) restoreScrollIdRef.current = null;
  }, [initialActiveId, visible]);

  useLayoutEffect(() => {
    if (!activeId || restoreScrollIdRef.current !== activeId) return;
    const element = document.getElementById(`finding-${activeId}`);
    if (!element) return;
    restoreScrollIdRef.current = null;
    const bounds = element.getBoundingClientRect();
    if (bounds.top >= 0 && bounds.bottom <= window.innerHeight) return;
    element.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [activeId]);

  useEffect(() => {
    if (activeId && !visible.some((match) => match.ID === activeId)) setActiveId(null);
  }, [activeId, visible]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (activeId) params.set("review", activeId);
    if (pendingPage > 1) params.set("reviewPage", String(pendingPage));
    if (filter !== "all") params.set("reviewFilter", filter);
    const query = params.toString();
    const url = `/payroll/${batchId}${query ? `?${query}` : ""}`;
    if (`${window.location.pathname}${window.location.search}` !== url) window.history.replaceState(window.history.state, "", url);
  }, [activeId, batchId, filter, pendingPage]);

  const filters = ([
    { id: "all", label: "Semua", count: pending.length },
    { id: "identity", label: "Identitas", count: counts.identity },
    { id: "account", label: "Rekening", count: counts.account },
  ] satisfies Array<{ id: ReviewFilter; label: string; count: number }>).filter((item) => item.id === "all" || item.count > 0);
  const activeIndex = visible.findIndex((match) => match.ID === activeId);
  const scrollToFinding = (id: string, delay: number) => window.setTimeout(() => document.getElementById(`finding-${id}`)?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), delay);
  const moveTo = (index: number) => { const target = visible[index]; if (!target) return; setActiveId(target.ID); scrollToFinding(target.ID, 0); };
  const handleResolved = (id: string) => { const index = visible.findIndex((match) => match.ID === id); const next = visible[index + 1] ?? visible[index - 1]; setActiveId(next?.ID ?? null); if (next) scrollToFinding(next.ID, 260); };
  const returnUrlFor = (matchId: string) => {
    const params = new URLSearchParams({ review: matchId });
    if (pendingPage > 1) params.set("reviewPage", String(pendingPage));
    if (filter !== "all") params.set("reviewFilter", filter);
    return `/payroll/${batchId}?${params.toString()}`;
  };

  function openPayment(match: PayrollMatch, trigger: HTMLButtonElement) {
    deductionTrigger.current = trigger;
    setDeductionFor(match);
  }

  const anySectionVisible = showPendingSection || showResolvedSection || showRejectedSection || pendingQueueLoading || pendingError != null || resolvedMatches?.isLoading || resolvedMatches?.isError || rejectedMatches.isLoading || rejectedMatches.isError || rejectedMatches.isFetching;
  if (!anySectionVisible && !deductionFor) return null;

  return <section className="workflow-section payroll-review">
    {showPendingSection ? <div className="review-pending-block">
      <div className="review-heading"><div><span className="review-eyebrow">Guided payroll review</span><h2 id="review-heading">Perlu diperiksa</h2><p>Bandingkan bukti PDF dengan master karyawan, lalu ambil satu keputusan pada satu waktu.</p></div><span className="review-heading__count"><strong>{pendingTotal}</strong> temuan</span></div>
      <div className="review-toolbar"><div><strong>Antrean temuan</strong><span>Pilih satu temuan untuk membuka perbandingan.</span></div><div className="review-filters" role="group" aria-label="Filter temuan">{filters.map((item) => <button key={item.id} type="button" className={filter === item.id ? "is-active" : ""} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}<span>{item.count}</span></button>)}</div></div>
      {activeIndex >= 0 ? <nav className="queue-navigation" aria-label="Navigasi antrean pemeriksaan"><span>Temuan <strong>{activeIndex + 1}</strong> dari <strong>{visible.length}</strong> pada halaman ini</span><div>{activeIndex > 0 ? <button type="button" onClick={() => moveTo(activeIndex - 1)}><ChevronLeft aria-hidden size={16} />Sebelumnya</button> : null}{activeIndex < visible.length - 1 ? <button type="button" onClick={() => moveTo(activeIndex + 1)}>Berikutnya<ChevronRight aria-hidden size={16} /></button> : null}</div></nav> : null}
      <div className="match-list">{visible.map((match, index) => <Fragment key={match.ID}><ExceptionReview match={match} order={(pendingPage - 1) * 5 + pending.findIndex((item) => item.ID === match.ID) + 1 || index + 1} batchId={batchId} period={period} returnTo={returnUrlFor(match.ID)} open={activeId === match.ID} onOpen={() => setActiveId(match.ID)} onClose={() => setActiveId(null)} onResolved={() => handleResolved(match.ID)} save={save} createEmployee={createEmployee} createError={createError} busy={busy} removeAlias={removeAlias} />
        {match.PaymentMethodConfirmationRequired ? <p className="field-help">Pilih cara bayar setelah karyawan dikonfirmasi.</p> : null}
        {canEditDeduction && match.MatchedEmployeeID && ["pending_account", "pending_bank_routing"].includes(match.Status) ? (
          <Button type="button" variant="secondary" disabled={busy} aria-label={`Atur pembayaran ${resolvedRowMeta(match).name || "baris ini"}`} onClick={(event) => openPayment(match, event.currentTarget)}>
            {match.PaymentMethodConfirmationRequired ? "Pilih cara bayar" : "Atur pembayaran"}
          </Button>
        ) : null}
      </Fragment>)}</div>
      <RangePagination page={pendingPage} pageSize={5} total={pendingTotal} loadingPage={pendingLoadingPage} onChange={(page) => setPendingPage(page)} />
    </div> : null}
    {pendingQueueLoading ? <div className="match-list" aria-busy="true">{visible.length ? <div className="match-list__refreshing"><p className="muted" role="status">Memperbarui antrean pemeriksaan…</p></div> : <Skeleton lines={4} />}</div> : null}
    {pendingError != null ? <div className="range-pager-retry"><span>Gagal memuat halaman {pendingPage}.</span><Button variant="secondary" onClick={retryPendingPage}>Coba lagi</Button></div> : null}
    {notice ? <Alert tone="success">{notice}</Alert> : null}
    {showResolvedSection ? <div className="resolved-queue">
        <button type="button" id="resolved-queue-toggle" className="resolved-queue__toggle" aria-expanded={resolvedOpen} aria-controls="resolved-queue-body" onClick={() => setResolvedOpen(!resolvedOpen)}>
          <span className="resolved-queue__eyebrow">Sudah dikonfirmasi</span>
          <span className="resolved-queue__count">{resolvedTotal} baris</span>
          <ChevronDown className={`resolved-queue__chevron${resolvedOpen ? " is-open" : ""}`} aria-hidden size={16} />
        </button>
        {/* Always mounted so it can slide up on close; inert while closed. */}
        <div id="resolved-queue-body" className="collapse" data-open={resolvedOpen} inert={!resolvedOpen}><div className="collapse__inner">
          <div className="resolved-queue__body" aria-label="Baris yang sudah dikonfirmasi">
            {/* `reopen` is only provided while the batch is not finalized (decisions are locked after finalization). */}
            <p className="resolved-queue__hint">{reopen ? "Memperbaiki kesalahan: batalkan kecocokan untuk mengembalikan baris ke antrean pemeriksaan." : "Batch sudah difinalisasi, jadi kecocokan tidak dapat dibatalkan lagi. Hubungi admin untuk koreksi data."}</p>
            <div className="resolved-queue__search">
              <label htmlFor="resolved-search">Cari nama di baris terkonfirmasi</label>
              <input id="resolved-search" type="search" className="review-search-input" placeholder="Cari nama…" value={resolvedSearchInput} onChange={(e) => handleResolvedSearchChange(e.target.value)} />
            </div>
            {/* Same audit-table pattern as "Peringatan sumber". The action column only
                exists while the batch is not finalized. */}
            {resolvedMatches?.isLoading ? <p className="muted" role="status">Memuat baris terkonfirmasi…</p>
              : resolvedRows.length ? (
                <div className="table-wrap review-table">
                  <table className="data-table confirmed-payment-table">
                    <caption className="sr-only">Baris payroll yang sudah dikonfirmasi</caption>
                    <thead>
                      <tr>
                        <th scope="col">Nama di PDF</th>
                        <th scope="col">Jabatan</th>
                        <th scope="col">Lokasi</th>
                        <th scope="col" className="num">Neto PDF</th>
                        <th scope="col">Pembayaran</th>
                        {reopen ? <th scope="col"><span className="sr-only">Aksi</span></th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {resolvedRows.map((match) => {
                        const meta = resolvedRowMeta(match);
                        const deduction = match.LoanDeduction;
                        const net = match.Row.GajiDiterima ?? match.Row.net_amount;
                        const payee = meta.name || "baris ini";
                        const method = match.PaymentMethodConfirmationRequired
                          ? "Pilih cara bayar"
                          : match.PaymentMethod === "cash" ? "Tunai" : "Transfer";
                        const cashAmount = method === "Tunai" && net != null && !match.Row.UnknownAmounts?.length
                          ? net - (deduction ?? 0) : null;
                        const canEdit = canEditDeduction && typeof deduction === "number" && Boolean(match.MatchedEmployeeID)
                          && match.Status === "auto_matched" && !match.Row.UnknownAmounts?.length;
                        const actionsId = `confirmed-payment-actions-${match.ID}`;
                        return (
                          <tr key={match.ID}>
                            <td className="review-table__name">{meta.name || "Nama tidak terbaca"}</td>
                            <td className="review-table__muted">{meta.position || "—"}</td>
                            <td className="review-table__muted">{meta.location || "—"}</td>
                            <td className="num review-table__amount">{formatCurrency(net)}</td>
                            <td className="review-table__payment">
                              {canEdit ? (
                                <Button type="button" variant="ghost" className="review-table__payment-trigger"
                                  disabled={busy || resolvedMatches?.isFetching} aria-label={`${method} — Atur pembayaran ${payee}`}
                                  onClick={(event) => openPayment(match, event.currentTarget)}>
                                  {method}<ChevronRight size={16} aria-hidden />
                                </Button>
                              ) : <span>{method}</span>}
                              {cashAmount != null || (deduction != null && deduction > 0) ? (
                                <small className="review-table__deduction">
                                  {cashAmount != null ? formatCurrency(cashAmount) : null}
                                  {cashAmount != null && deduction != null && deduction > 0 ? " · " : null}
                                  {deduction != null && deduction > 0 ? `Potongan ${formatCurrency(deduction)}` : null}
                                </small>
                              ) : null}
                            </td>
                            {reopen ? <td className="review-table__action">
                              <Button type="button" variant="ghost" className="review-table__more"
                                disabled={busy} aria-label={`Aksi untuk ${payee}`} popoverTarget={actionsId}
                                onClick={(event) => {
                                  const target = document.getElementById(actionsId);
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  target?.style.setProperty("--action-top", `${rect.bottom}px`);
                                  target?.style.setProperty("--action-right", `${window.innerWidth - rect.right}px`);
                                }}>
                                <Ellipsis size={18} aria-hidden />
                              </Button>
                              <div id={actionsId} popover="auto" className="review-table__row-actions">
                                <Button type="button" variant="ghost" disabled={busy} onClick={(event) => {
                                  event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                                  setReopenMode("confirmed");
                                  setReopenFor(match);
                                }}>
                                  Batalkan kecocokan
                                </Button>
                              </div>
                            </td> : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p className="resolved-queue__empty">{resolvedSearch.trim() ? "Tidak ada nama yang cocok." : "Belum ada baris yang dikonfirmasi di halaman ini."}</p>}
            <RangePagination page={resolvedPage} pageSize={5} total={resolvedTotal} loadingPage={resolvedMatches?.isFetching ? resolvedPage : null} onChange={(page) => setResolvedPage(Math.min(Math.max(1, page), lastResolvedPage))} ariaLabel="Paginasi baris terkonfirmasi" />
          </div>
        </div></div>
      </div> : null}
    {showRejectedSection ? <div className="resolved-queue rejected-queue">
      <button type="button" id="rejected-queue-toggle" className="resolved-queue__toggle" aria-expanded={rejectedOpen} aria-controls="rejected-queue-body" onClick={() => setRejectedOpen(!rejectedOpen)}>
        <span className="resolved-queue__eyebrow">Dikeluarkan</span>
        <span className="resolved-queue__count">{rejectedTotal == null ? (rejectedMatches.isError ? "Gagal dimuat" : "Memuat…") : `${rejectedTotal} baris`}</span>
        <ChevronDown className={`resolved-queue__chevron${rejectedOpen ? " is-open" : ""}`} aria-hidden size={16} />
      </button>
      <div id="rejected-queue-body" className="collapse" data-open={rejectedOpen} inert={!rejectedOpen}><div className="collapse__inner">
      <div className="resolved-queue__body" aria-label="Baris yang dikeluarkan">
        <p className="resolved-queue__hint">Riwayat baris yang tidak disertakan dalam payroll dan ekspor bank batch ini.</p>
        {rejectedMatches.isLoading || (rejectedMatches.isFetching && !rejectedMatches.data) ? <p className="muted" role="status">Memuat baris yang dikeluarkan…</p>
          : rejectedMatches.isError ? <div className="range-pager-retry"><span>Gagal memuat baris yang dikeluarkan.</span><Button variant="secondary" onClick={retryRejectedPage}>Coba lagi</Button></div>
            : rejectedRows.length ? <div className="table-wrap review-table">
              <table className="data-table">
                <caption className="sr-only">Baris payroll yang dikeluarkan</caption>
                <thead>
                  <tr>
                    <th scope="col">Nama di PDF</th>
                    <th scope="col">Lokasi</th>
                    <th scope="col" className="num">Neto PDF</th>
                    <th scope="col">Alasan</th>
                    {reopen ? <th scope="col"><span className="sr-only">Aksi</span></th> : null}
                  </tr>
                </thead>
                <tbody>
                  {rejectedRows.map((match) => {
                    const meta = resolvedRowMeta(match);
                    return <tr key={match.ID}>
                      <td className="review-table__name">{meta.name || "Nama tidak terbaca"}</td>
                      <td className="review-table__muted">{meta.location || "—"}</td>
                      <td className="num review-table__amount">{formatCurrency(match.Row.GajiDiterima ?? match.Row.net_amount)}</td>
                      <td className="review-table__reason">{match.ReviewReason?.trim() || "Alasan tidak tercatat"}</td>
                      {reopen ? <td className="review-table__action">
                        <Button type="button" variant="secondary" disabled={busy} aria-label={`Periksa kembali ${meta.name || "baris ini"}`} onClick={() => { setReopenMode("rejected"); setReopenFor(match); }}>Periksa kembali</Button>
                      </td> : null}
                    </tr>;
                  })}
                </tbody>
              </table>
            </div> : <p className="resolved-queue__empty">Belum ada baris yang dikeluarkan.</p>}
        {rejectedTotal != null ? <RangePagination page={rejectedPage} pageSize={5} total={rejectedTotal} loadingPage={rejectedMatches.isFetching ? rejectedPage : null} onChange={(page) => setRejectedPage(Math.min(Math.max(1, page), lastRejectedPage))} ariaLabel="Paginasi baris yang dikeluarkan" /> : null}
      </div>
      </div></div>
    </div> : null}
    {deductionFor ? <LoanDeductionDialog
      batchId={batchId}
      match={deductionFor}
      name={resolvedRowMeta(deductionFor).name}
      period={period ? periodLabel(period) : ""}
      onCancel={() => setDeductionFor(null)}
      onSaving={onSavingDeduction}
      onRecoveryNeeded={onDeductionRecoveryNeeded}
      returnFocus={() => deductionTrigger.current?.isConnected ? deductionTrigger.current : document.getElementById("resolved-queue-toggle")}
      editable={canEditDeduction}
    /> : null}
    {reopen && reopenFor ? <ReopenMatchDialog
      open
      match={reopenFor}
      mode={reopenMode}
      onCancel={() => setReopenFor(null)}
      onReopen={(reason) => reopen(reopenFor.ID, reason)}
      // ponytail: no navigation — the refetched match now sits in the pending queue
      onSuccess={() => { setReopenFor(null); setNotice(reopenMode === "rejected" ? "Baris dikembalikan ke antrean pemeriksaan." : "Kecocokan dibatalkan dan baris dikembalikan ke antrean pemeriksaan."); }}
      busy={busy}
    /> : null}
  </section>;
}
