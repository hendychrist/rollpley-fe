"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { BaseErrorState } from "@/components/base/error-state";
import { RangePagination } from "@/components/base/range-pagination";
import { useGetPayrollDecisionHistoryQuery } from "@/redux/api/payroll.rtk";
import type { PayrollDecisionEvent } from "@/type/payroll";
import { formatCurrency, formatDateTime } from "@/utils/format";

const PAGE_SIZE = 5;

function decisionLabel(event: PayrollDecisionEvent) {
  switch (event.action) {
    case "excluded": return "Dikeluarkan";
    case "confirmed": return "Dikonfirmasi";
    case "returned_to_review": return event.previous_status === "rejected" ? "Dari Dikeluarkan ke antrean pemeriksaan" : "Dikembalikan ke antrean pemeriksaan";
    case "payment_method_set": return "Cara bayar diubah";
    case "loan_deduction_set": return "Potongan pinjaman diubah";
    default: return "Status pemeriksaan diubah";
  }
}

export function DecisionHistory({ batchId }: { batchId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const history = useGetPayrollDecisionHistoryQuery({ batchId, page, pageSize: PAGE_SIZE }, { skip: !open });
  const data = history.currentData;

  return (
    <div className="resolved-queue">
      <button type="button" className="resolved-queue__toggle" aria-expanded={open} aria-controls="decision-history-body" onClick={() => setOpen(!open)}>
        <span className="resolved-queue__eyebrow">Riwayat perubahan</span>
        <ChevronDown aria-hidden size={16} className={`resolved-queue__chevron${open ? " is-open" : ""}`} />
      </button>
      <div id="decision-history-body" className="collapse" data-open={open} inert={!open}>
        <div className="collapse__inner"><div className="resolved-queue__body">
          <p className="resolved-queue__hint">Keputusan yang berlaku ditandai di riwayat. Total menggunakan keputusan terkini untuk setiap baris.</p>
          {history.isError ? <BaseErrorState compact error={history.error} onRetry={history.refetch} />
            : history.isFetching && !data ? <p className="muted" role="status">Memuat riwayat perubahan…</p>
              : data?.rows.length ? <div className="table-wrap review-table">
                <table className="data-table">
                  <caption className="sr-only">Riwayat perubahan batch payroll</caption>
                  <thead><tr><th scope="col">Waktu</th><th scope="col">Baris</th><th scope="col">Perubahan</th><th scope="col">Alasan</th><th scope="col">Status keputusan</th></tr></thead>
                  <tbody>{data.rows.map((event) => (
                    <tr key={event.id}>
                      <td>{formatDateTime(event.occurred_at)}</td>
                      <td>{event.raw_name || "—"}{event.page > 0 ? <div>Hal. {event.page}{event.row_number != null ? ` · Baris ${event.row_number}` : ""}</div> : null}</td>
                      <td>{decisionLabel(event)}{event.payment_method_before || event.payment_method_after ? (
                        <div>{event.payment_method_before === "cash" ? "Tunai" : event.payment_method_before === "bank_transfer" ? "Transfer" : "Belum dipilih"} → {event.payment_method_after === "cash" ? "Tunai" : event.payment_method_after === "bank_transfer" ? "Transfer" : "Belum dipilih"}</div>
                      ) : null}{event.loan_deduction_before != null || event.loan_deduction_after != null ? (
                        <div>{formatCurrency(event.loan_deduction_before)} → {formatCurrency(event.loan_deduction_after)}</div>
                      ) : null}</td>
                      <td className="review-table__reason">{event.reason?.trim() || "Alasan tidak tercatat"}</td>
                      <td>{event.contributes_to_totals ? "Berlaku untuk total" : "Tidak dihitung ke total"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div> : <p className="resolved-queue__empty">Belum ada perubahan tercatat.</p>}
          {data ? <RangePagination page={page} pageSize={PAGE_SIZE} total={data.meta.total} loadingPage={history.isFetching ? page : null} onChange={setPage} ariaLabel="Paginasi riwayat perubahan" /> : null}
        </div></div>
      </div>
    </div>
  );
}
