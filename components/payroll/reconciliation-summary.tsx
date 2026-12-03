import { ChevronDown } from "lucide-react";
import { StatusBadge } from "@/components/base/status-badge";
import type { ExportFile, Reconciliation } from "@/type/payroll";
import { formatCurrency, formatSignedCurrency } from "@/utils/format";

const GROUP_NAMES: Record<ExportFile["output_group"], string> = {
  SUMSEL: "Sumsel",
  OTHER: "BCA Beda Bank",
  BCA: "BCA Sesama BCA",
};

interface ReconciliationSummaryProps {
  data: Reconciliation;
  current: boolean;
  roundingCount: number;
  files?: ExportFile[];
  finalized: boolean;
  onShowRounding: () => void;
  onShowExcluded: () => void;
  onShowDeductions: () => void;
}

export function ReconciliationSummary({ data, current, roundingCount, files = [], finalized, onShowRounding, onShowExcluded, onShowDeductions }: ReconciliationSummaryProps) {
  const sourceKnown = data.source_totals_complete === true;
  const sourceCalculated = sourceKnown ? data.source_calculated_net_total : null;
  const rounding = data.rounding_delta_total == null ? null : -data.rounding_delta_total;
  const arithmetic = data.source_other_arithmetic_delta_total;
  const groups = data.amount_source === (finalized ? "snapshot" : "live") ? data.payment_groups ?? [] : [];
  const paymentKnown = data.payment_totals_complete === true && data.amount_source === (finalized ? "snapshot" : "live");
  const loan = data.loan_deduction_total;
  const recipients = paymentKnown ? groups.reduce((sum, group) => sum + group.recipient_count, 0) : null;
  const total = sourceKnown && paymentKnown && loan != null
    ? data.transfer_total + (data.cash_total ?? 0) + data.fee_total + loan + data.excluded_source_net_total + data.unresolved_source_net_total
    : null;
  const difference = current && sourceKnown && paymentKnown ? data.batch_difference ?? null : null;
  const balanced = data.batch_balanced === true && difference === 0;
  const status = balanced ? "Seimbang" : difference == null || difference === 0 ? "Belum lengkap" : "Periksa nominal";
  const exportMismatch = finalized && groups.some((group) => group.export_matches === false);
  const knownAmount = (value: number | null | undefined, known: boolean) => known && value != null ? formatCurrency(value) : "Belum lengkap";

  return <>
    <div className="reconciliation-columns">
      <section className="reconciliation-column" aria-label="Sumber gaji">
        <h3>Sumber gaji</h3>
        <dl className="reconciliation-amounts">
          <div><dt>Neto hasil perhitungan sumber</dt><dd>{knownAmount(sourceCalculated, sourceKnown)}</dd></div>
          {roundingCount > 0 || (rounding != null && rounding !== 0) ? <div>
            <dt>{roundingCount > 0 ? <button className="reconciliation-detail-link" type="button" onClick={onShowRounding}>Penyesuaian pembulatan · {roundingCount} baris<ChevronDown aria-hidden size={15} /></button> : "Penyesuaian pembulatan"}</dt>
            <dd>{sourceKnown && rounding != null ? formatSignedCurrency(rounding) : "Belum lengkap"}</dd>
          </div> : null}
          {sourceKnown && arithmetic != null && arithmetic !== 0 ? <div><dt>Penyesuaian aritmetika lain</dt><dd>{formatSignedCurrency(-arithmetic)}</dd></div> : null}
          {sourceKnown && data.extraction_difference != null && data.extraction_difference !== 0 ? <div><dt>Penyesuaian ekstraksi</dt><dd>{formatSignedCurrency(data.extraction_difference)}</dd></div> : null}
        </dl>
        <dl className="reconciliation-amounts reconciliation-column__total">
          <div><dt>Neto PDF <small>· {data.source_rows} baris</small></dt><dd>{knownAmount(data.printed_net_total, true)}</dd></div>
        </dl>
      </section>
      <section className="reconciliation-column" aria-label="Rincian pembayaran">
        <h3>Rincian pembayaran</h3>
        <div className="reconciliation-payments">
          <details className="reconciliation-transfer">
            <summary><span>Transfer{recipients != null ? ` · ${recipients} penerima` : ""}<ChevronDown aria-hidden size={15} /></span><strong>{knownAmount(data.transfer_total, paymentKnown)}</strong></summary>
            {groups.length ? <dl className="reconciliation-amounts">
              {groups.map((group) => {
                const file = files.find((item) => item.output_group === group.output_group);
                return <div key={group.output_group}>
                  <dt>{GROUP_NAMES[group.output_group]} · {group.recipient_count} penerima
                    {finalized && file ? <small> · File: {file.status}</small> : null}
                    {group.export_matches === false ? <small> · Ekspor: {formatCurrency(group.export_total_amount)} / {group.export_recipient_count ?? "—"} penerima</small> : null}
                  </dt>
                  <dd>{formatCurrency(group.transfer_total)}{!paymentKnown ? <small> · parsial</small> : null}</dd>
                </div>;
              })}
            </dl> : <p>Rincian grup belum tersedia.</p>}
          </details>
          <dl className="reconciliation-amounts">
            <div><dt>Tunai{paymentKnown && data.cash_recipient_count != null ? ` · ${data.cash_recipient_count} penerima` : ""}</dt><dd>{knownAmount(data.cash_total, paymentKnown)}</dd></div>
            <div><dt>Biaya transfer</dt><dd>{knownAmount(data.fee_total, paymentKnown)}</dd></div>
            <div>
              <dt>Potongan pinjaman manual {!finalized ? <button type="button" className="reconciliation-detail-link" onClick={onShowDeductions}>Tambah potongan<ChevronDown aria-hidden size={15} /></button> : null}</dt>
              <dd>{knownAmount(loan, paymentKnown)}</dd>
            </div>
            <div>
              <dt>{data.excluded_rows > 0 ? <button className="reconciliation-detail-link" type="button" onClick={onShowExcluded}>Dikeluarkan · {data.excluded_rows} baris<ChevronDown aria-hidden size={15} /></button> : "Dikeluarkan"}</dt>
              <dd>{knownAmount(data.excluded_source_net_total, sourceKnown)}</dd>
            </div>
            {data.unresolved_rows > 0 ? <div><dt><a className="reconciliation-detail-link" href="#review-heading">Belum selesai · {data.unresolved_rows} baris</a></dt><dd>{knownAmount(data.unresolved_source_net_total, sourceKnown)}</dd></div> : null}
          </dl>
        </div>
        <dl className="reconciliation-amounts reconciliation-column__total">
          <div><dt>Total rekonsiliasi</dt><dd>{knownAmount(total, true)}</dd></div>
        </dl>
      </section>
    </div>
    <div className="reconciliation-balance" aria-live="polite">
      <dl className="reconciliation-amounts"><div><dt>Selisih rekonsiliasi</dt><dd>{difference == null ? "—" : formatSignedCurrency(difference)}</dd></div></dl>
      <StatusBadge label={status} tone={balanced ? "success" : "warning"} />
    </div>
    {!sourceKnown ? <p className="reconciliation-summary-note">Nominal sumber belum lengkap.</p> : null}
    {exportMismatch ? <p className="reconciliation-summary-note">Nominal atau jumlah penerima ekspor berbeda dari snapshot pembayaran.</p> : null}
  </>;
}
