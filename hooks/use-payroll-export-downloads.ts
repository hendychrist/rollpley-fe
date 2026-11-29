"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { ExportFile } from "@/type/payroll";
import { toApiClientError } from "@/utils/api-error";

/**
 * One-click bulk download of the current bank export files.
 *
 * Owns download orchestration only — server export state stays in RTK Query
 * (`usePayrollDetail` → `exportsQuery` / `exportStatusQuery`). No new Redux
 * state is introduced; download state lives in a small per-tab registry in
 * this module (see below) so it is bound to its batch and survives remounts.
 *
 * Reuses the exact same authenticated transport as the individual "Unduh"
 * button (`downloadExport`) — bulk download calls `downloadOne` N times,
 * sequentially, so a failure in one file never blocks the others and a
 * double click can never start two bulk operations at once.
 */

/** Bank groups that make up a payroll payment output. */
export const PAYROLL_EXPORT_GROUPS: readonly string[] = ["BCA", "OTHER", "SUMSEL"];

/** A file group is downloadable when its current export record is `uploaded`. */
export function isExportDownloadable(file: ExportFile | undefined | null): boolean {
  return file?.status === "uploaded";
}

/**
 * Pick the current export record per required group — the same records the
 * File bank UI displays. The list is newest-first, so stale/duplicate
 * history records of the same group are skipped in favor of the latest one.
 */
export function currentExportsByGroup(files: ExportFile[] | undefined | null): Map<string, ExportFile> {
  const byGroup = new Map<string, ExportFile>();
  for (const file of files ?? []) {
    const group = file.output_group;
    if (!byGroup.has(group)) byGroup.set(group, file);
  }
  return byGroup;
}

/** Bulk download is eligible only when every required group has an `uploaded` record. */
export function allExportsReady(files: ExportFile[] | undefined | null): boolean {
  const byGroup = currentExportsByGroup(files);
  return PAYROLL_EXPORT_GROUPS.every((group) => isExportDownloadable(byGroup.get(group)));
}

/** The ready files, in the canonical BCA → OTHER → SUMSEL order. */
export function readyExportFiles(files: ExportFile[] | undefined | null): ExportFile[] {
  const byGroup = currentExportsByGroup(files);
  return PAYROLL_EXPORT_GROUPS.map((group) => byGroup.get(group)).filter((file): file is ExportFile => Boolean(file && isExportDownloadable(file)));
}

export type BulkDownloadResult = {
  successful: string[];
  failed: Array<{ group: string; message: string }>;
};

export type BulkDownloadState = {
  /** A bulk operation is running (button locked, individual buttons for the same file disabled). */
  isDownloadingAll: boolean;
  /** Export id currently being fetched inside the bulk operation (null when idle). */
  downloadingExportId: string | null;
  /** Files finished (success + failure) in the current bulk run. */
  completedCount: number;
  /** Total files in the current bulk run (0 when idle). */
  totalCount: number;
  /** Result of the last completed bulk run; null while running or before the first run. */
  result: BulkDownloadResult | null;
};

/** Label for the in-progress bulk button: "Mengunduh 2 dari 3…".
 *  Only rendered while `isDownloadingAll` is true (loadingLabel of Button). */
export function bulkDownloadProgressLabel(state: Pick<BulkDownloadState, "completedCount" | "totalCount">): string {
  // `completedCount` = files finished before the in-flight one, so the file
  // currently being fetched is the (completedCount + 1)-th of totalCount.
  const current = Math.min(state.completedCount + 1, Math.max(state.totalCount, 1));
  return `Mengunduh ${current} dari ${state.totalCount}…`;
}

/** User-facing outcome of a completed bulk run, or null while running / before the first run. */
export function bulkDownloadSummary(result: BulkDownloadResult | null): { tone: "success" | "warning"; message: string } | null {
  if (result == null) return null;
  if (result.failed.length === 0) {
    return {
      tone: "success",
      message: result.successful.length === 1
        ? "1 file dikirim ke browser. Jika browser meminta izin beberapa unduhan, pilih Izinkan."
        : `${result.successful.length} file dikirim ke browser. Jika browser meminta izin beberapa unduhan, pilih Izinkan.`,
    };
  }
  if (result.successful.length > 0) {
    return {
      tone: "warning",
      message: `${result.successful.length} file berhasil dikirim. ${result.failed.length} file gagal diunduh: ${result.failed.map((item) => item.group).join(", ")}.`,
    };
  }
  return { tone: "warning", message: "Tidak ada file yang berhasil diunduh." };
}

function isHttpStatus(error: unknown, status: number): boolean {
  const apiError = toApiClientError(error, { method: "GET", endpoint: "export download" });
  return apiError.status === status;
}

function downloadErrorSummary(error: unknown, group: string): string {
  // User-friendly summary for the bulk result line; the full ApiClientError
  // (status, endpoint, request id, backend message) stays in the app's
  // existing error system for the individual download buttons.
  return `${group} gagal diunduh`;
}

// ── Per-tab download registry (module scope, no provider) ──────────────────
// Every lock, progress value, summary and error is keyed by its batch and
// survives BatchDetail remounts (A → list → A, or switching batch ids), so:
//   • an in-flight file can never be requested a second time,
//   • individual and bulk downloads of the SAME batch exclude each other,
//   • downloads of different batches stay independent,
//   • a navigation never cancels a running download.
// Each operation carries a token; an older operation can never overwrite or
// clear the state written by a newer one.
type BulkRun = { token: number; running: boolean; index: number; files: ExportFile[]; result: BulkDownloadResult | null };
const registry = {
  /** exportId → batchId of every individual download in flight. */
  files: new Map<string, string>(),
  /** batchId → latest bulk run of that batch. */
  bulk: new Map<string, BulkRun>(),
  /** batchId → latest individual download failure of that batch. */
  failures: new Map<string, { token: number; error: unknown }>(),
  version: 0,
};
let tokenSeq = 0;
const listeners = new Set<() => void>();
function emit() { registry.version += 1; listeners.forEach((listener) => listener()); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
const getVersion = () => registry.version;
function individualActive(batchId: string): boolean {
  for (const owner of registry.files.values()) if (owner === batchId) return true;
  return false;
}

// Lazy import keeps the hook transport-independent (and testable): bulk and
// individual downloads share the exact same authenticated fetch
// (GET /payroll/batches/:id/exports/:exportId → blob → anchor).
async function transport(batchId: string, file: ExportFile) {
  const { downloadExport } = await import("@/utils/download");
  await downloadExport(batchId, file.id, file.filename);
}

/** One file. Ignored while the same file is in flight or this batch runs a bulk download. */
async function runIndividual(batchId: string, file: ExportFile) {
  if (registry.bulk.get(batchId)?.running || registry.files.has(file.id)) return; // synchronous lock check
  const token = ++tokenSeq;
  registry.files.set(file.id, batchId);
  registry.failures.delete(batchId);
  emit();
  try { await transport(batchId, file); }
  catch (error) {
    const latest = registry.failures.get(batchId);
    if (!latest || latest.token < token) registry.failures.set(batchId, { token, error });
  }
  finally {
    if (registry.files.get(file.id) === batchId) registry.files.delete(file.id);
    emit();
  }
}

/** All ready files, sequentially; the batch's bulk lock is held for the whole run. */
async function runBulk(batchId: string, files: ExportFile[]) {
  if (files.length === 0 || registry.bulk.get(batchId)?.running || individualActive(batchId)) return; // synchronous lock check
  const token = ++tokenSeq;
  const current = () => registry.bulk.get(batchId)?.token === token;
  registry.bulk.set(batchId, { token, running: true, index: 0, files, result: null });
  registry.failures.delete(batchId);
  emit();
  const successful: string[] = [];
  const failed: Array<{ group: string; message: string }> = [];
  try {
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      if (current()) { registry.bulk.set(batchId, { token, running: true, index, files, result: null }); emit(); }
      try {
        await transport(batchId, file);
        successful.push(file.output_group);
      } catch (error) {
        failed.push({ group: file.output_group, message: downloadErrorSummary(error, file.output_group) });
        // Auth failure (401/403): further requests are pointless — the
        // session/authorization is already broken for the whole operation.
        if (isHttpStatus(error, 401) || isHttpStatus(error, 403)) break;
      }
    }
  } finally {
    if (current()) registry.bulk.set(batchId, { token, running: false, index: files.length, files, result: { successful, failed } });
    emit();
  }
}

export function usePayrollExportDownloads(batchId: string) {
  // Re-render on every registry change; all values below are read for `batchId` only.
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const run = registry.bulk.get(batchId);

  const state: BulkDownloadState = {
    isDownloadingAll: Boolean(run?.running),
    // The file currently in flight: `index` points at the file about to be
    // fetched, and `completedCount === index` while running.
    downloadingExportId: run?.running ? run.files[run.index]?.id ?? null : null,
    completedCount: !run ? 0 : run.running ? run.index : run.result ? run.result.successful.length + run.result.failed.length : 0,
    totalCount: run?.files.length ?? 0,
    result: run && !run.running ? run.result : null,
  };

  const downloadOne = useCallback((file: ExportFile) => transport(batchId, file), [batchId]);
  const downloadAll = useCallback((files: ExportFile[]) => runBulk(batchId, files), [batchId]);
  const downloadFile = useCallback((file: ExportFile) => runIndividual(batchId, file), [batchId]);

  return {
    state,
    downloadOne,
    downloadAll,
    downloadFile,
    /** True while this export file has an individual request in flight. */
    isFileDownloading: (exportId: string) => registry.files.has(exportId),
    /** True while any individual download of this batch is in flight (blocks bulk). */
    individualDownloadActive: individualActive(batchId),
    /** Latest individual download failure of this batch (raw; normalize for display). */
    downloadError: registry.failures.get(batchId)?.error ?? null,
  };
}
