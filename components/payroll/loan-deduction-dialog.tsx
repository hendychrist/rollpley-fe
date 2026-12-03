"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { ModalShell } from "@/components/base/modal-shell";
import { Alert } from "@/components/base/alert";
import { Button } from "@/components/base/button";
import { getApiError } from "@/redux/api";
import { useSetLoanDeductionMutation, useSetPaymentMethodMutation } from "@/redux/api/payroll.rtk";
import type { ApiClientError } from "@/type/api";
import type { PaymentMethod, PayrollMatch } from "@/type/payroll";
import { decodeReopenGuardReason } from "@/utils/alias-conflict";
import { formatCurrency } from "@/utils/format";

function deductionErrorMessage(error: ApiClientError) {
  if (error.uncertainMutation) return "Status penyimpanan belum bisa dipastikan. Tutup dialog untuk memeriksa nominal terbaru.";
  const reason = decodeReopenGuardReason(error);
  if (reason === "batch_already_finalized") return "Batch sudah difinalisasi. Potongan terkunci.";
  if (error.status === 404 || error.status === 409) return "Data payroll sudah berubah. Tutup dialog dan periksa baris terbaru.";
  if (error.status === 400 && (error.backendMessage === "amount exceeds the maximum loan deduction" || error.backendMessage === "loan deduction exceeds the maximum for a bank transfer")) {
    const details = error.backendError?.details;
    let maxAmount: unknown;
    try {
      const parsed = typeof details === "string" ? JSON.parse(details) : details;
      maxAmount = parsed?.max_amount;
    } catch {
      maxAmount = undefined;
    }
    return typeof maxAmount === "number" && Number.isSafeInteger(maxAmount)
      ? `Potongan maksimum ${formatCurrency(maxAmount)} setelah memperhitungkan biaya transfer.`
      : "Potongan melebihi batas setelah memperhitungkan biaya transfer.";
  }
  if (error.status === 422) return "Periksa nominal gaji, rekening, dan kebijakan biaya transfer sebelum menyimpan potongan.";
  if (error.backendMessage === "reason is required for a cash payment") return "Isi alasan pembayaran tunai.";
  return error.explanation;
}

interface LoanDeductionDialogProps {
  batchId: string;
  match: PayrollMatch;
  name: string;
  period: string;
  onCancel: () => void;
  onSaving: (saving: boolean) => void;
  onRecoveryNeeded: () => void;
  returnFocus: () => HTMLElement | null;
  editable: boolean;
}

export function LoanDeductionDialog({ batchId, match, name, period, onCancel, onSaving, onRecoveryNeeded, returnFocus, editable }: LoanDeductionDialogProps) {
  const titleId = useId();
  const hintId = useId();
  const headerRef = useRef<HTMLHeadingElement>(null);
  const methodSaveRef = useRef<HTMLButtonElement>(null);
  const loanSaveRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [save, { isLoading }] = useSetLoanDeductionMutation();
  const [saveMethod, { isLoading: savingMethod }] = useSetPaymentMethodMutation();
  const initialMethod = match.PaymentMethodConfirmationRequired ? "" : match.PaymentMethod ?? "bank_transfer";
  const [savedMethod, setSavedMethod] = useState<PaymentMethod | "">(initialMethod);
  const [method, setMethod] = useState<PaymentMethod | "">(initialMethod);
  const [savedReason, setSavedReason] = useState(match.PaymentMethodReason?.trim() ?? "");
  const [reason, setReason] = useState(savedReason);
  const [confirmed, setConfirmed] = useState(match.Status === "auto_matched");
  const [methodSaved, setMethodSaved] = useState(false);
  const [loanSaved, setLoanSaved] = useState(false);
  const [cashAmount, setCashAmount] = useState<number | null>(null);
  const [savedLoan, setSavedLoan] = useState(match.LoanDeduction ?? 0);
  const [input, setInput] = useState(String(savedLoan));
  const [methodError, setMethodError] = useState<ApiClientError | null>(null);
  const [loanError, setLoanError] = useState<ApiClientError | null>(null);
  const net = match.Row.GajiDiterima ?? match.Row.net_amount;
  const amount = /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(input) ? Number(input.replace(/\./g, "")) : NaN;
  const valid = Number.isSafeInteger(amount) && (amount === 0 || (net != null && amount < net));
  const locked = [methodError, loanError].some((error) => error && (error.status === 404 || error.status === 409 || error.uncertainMutation));
  const methodChanged = method !== savedMethod || (method === "cash" && reason.trim() !== savedReason);
  const loanChanged = amount !== savedLoan;
  const cashPreview = method === "cash";

  const saving = isLoading || savingMethod;
  const canSaveLoan = editable && confirmed && savedMethod !== "" && !locked;

  async function persist(change: "method" | "loan") {
    if (!editable || locked || submitting.current || !match.MatchedEmployeeID) return;
    if (change === "loan" && (!canSaveLoan || !valid || !loanChanged)) return;
    if (change === "method" && (!methodChanged || !method || (method === "cash" ? !reason.trim() : !confirmed))) return;

    const saveButton = (change === "method" ? methodSaveRef : loanSaveRef).current;
    const focusWasOnSave = saveButton != null && document.activeElement === saveButton;
    submitting.current = true;
    onSaving(true);
    const setError = change === "method" ? setMethodError : setLoanError;
    setError(null);
    const target = { batchId, matchId: match.ID, expected_employee_id: match.MatchedEmployeeID };
    try {
      if (change === "method" && method) {
        const result = await saveMethod({ ...target, payment_method: method, reason: method === "cash" ? reason.trim() : "" }).unwrap();
        setSavedMethod(result.payment_method);
        setSavedReason(result.reason ?? "");
        setReason(result.reason ?? "");
        setConfirmed(result.status === "auto_matched");
        setCashAmount(result.cash_amount);
        setMethodSaved(true);
      } else {
        const result = await save({ ...target, amount }).unwrap();
        setCashAmount(result.payment_method === "cash" || savedMethod === "cash" ? result.transfer_amount : null);
        setSavedLoan(result.loan_deduction);
        setInput(String(result.loan_deduction));
        setLoanSaved(true);
      }
      if (focusWasOnSave && (document.activeElement === saveButton || document.activeElement === document.body)) {
        headerRef.current?.focus({ preventScroll: true });
      }
    } catch (cause) {
      const failure = getApiError(cause);
      if (failure.status === 404 || failure.status === 409 || failure.uncertainMutation) onRecoveryNeeded();
      setError(failure);
    } finally {
      submitting.current = false;
      onSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void persist("loan");
  }

  return (
    <ModalShell open className="dialog-card loan-deduction-dialog" labelledBy={titleId}
      onClose={onCancel} canClose={() => !submitting.current} initialFocus={() => headerRef.current} returnFocus={returnFocus}
      dismissOnBackdrop={false} animated trapFocus lockScroll>
      {(requestClose) => <>
        <header className="loan-deduction-dialog__header">
          <h3 id={titleId} ref={headerRef} tabIndex={-1}>Atur pembayaran</h3>
          <p className="loan-deduction-dialog__byline">{[name, period].filter(Boolean).join(" · ")}</p>
          <Button type="button" variant="ghost" className="loan-deduction-dialog__close" aria-label="Tutup panel" disabled={saving} onClick={requestClose}>
            <X size={18} aria-hidden />
          </Button>
        </header>
        <div className="loan-deduction-dialog__body">
          <fieldset className="payment-method-options" disabled={!editable || saving || locked}>
            <legend>Cara bayar</legend>
            <div className="payment-method-options__choices">
              <label><input type="radio" name="payment-method" checked={method === "bank_transfer"} disabled={!confirmed}
                onChange={() => { setMethod("bank_transfer"); setMethodError(null); }} />Transfer</label>
              <label><input type="radio" name="payment-method" checked={method === "cash"}
                onChange={() => { setMethod("cash"); setMethodError(null); }} />Bayar tunai</label>
            </div>
            {!confirmed && match.MatchedEmployeeID ? <p className="field-help">Untuk transfer, <Link href={`/master-karyawan/${match.MatchedEmployeeID}?setup=account&returnTo=${encodeURIComponent(`/payroll/${batchId}?review=${match.ID}`)}`}>selesaikan rekening karyawan</Link> dan konfirmasi baris dari antrean.</p> : null}
            {method === "cash" ? <label className="loan-deduction-dialog__field">Alasan pembayaran tunai
              <textarea required rows={2} value={reason} onChange={(event) => { setReason(event.target.value); setMethodError(null); }} />
            </label> : null}
            {methodChanged ? <Button ref={methodSaveRef} type="button" variant="secondary" loading={savingMethod}
              disabled={!method || (method === "cash" && !reason.trim())}
              onClick={() => void persist("method")}>Simpan cara bayar</Button> : null}
            {methodSaved ? <p className="loan-deduction-dialog__success" role="status">Cara bayar tersimpan · {savedMethod === "cash" ? "Tunai" : "Transfer"}</p> : null}
            {methodError ? <Alert tone="error">{deductionErrorMessage(methodError)}</Alert> : null}
          </fieldset>

          <form className="loan-deduction-dialog__loan" onSubmit={submit}>
            <dl className="reconciliation-amounts">
              <div><dt>Neto PDF</dt><dd>{formatCurrency(net)}</dd></div>
            </dl>
            <label className="loan-deduction-dialog__field">
              <span>Potongan pinjaman manual</span>
              <span className="loan-deduction-dialog__input"><span aria-hidden>Rp</span><input type="text" inputMode="numeric" value={input}
                aria-describedby={hintId} disabled={saving || !canSaveLoan}
                onChange={(event) => { setInput(event.target.value); setLoanError(null); }} /></span>
            </label>
            <p id={hintId} className="field-help">{canSaveLoan ? "Isi 0 untuk menghapus potongan." : "Simpan cara bayar terlebih dahulu."}</p>
            {!valid && input !== "" ? <Alert tone="error">Masukkan rupiah bulat di bawah neto PDF, atau isi 0.</Alert> : null}
            {valid && net != null ? <dl className="reconciliation-amounts">
              <div><dt>{cashPreview ? "Nominal tunai" : "Neto setelah potongan"}
                {!cashPreview ? <small>Sebelum biaya transfer</small> : loanChanged || methodChanged ? <small>Pratinjau</small> : null}
              </dt><dd>{formatCurrency(cashPreview && !loanChanged && !methodChanged ? cashAmount ?? net - amount : net - amount)}</dd></div>
            </dl> : null}
            {loanChanged ? <Button ref={loanSaveRef} type="submit" disabled={!canSaveLoan || !valid || saving} loading={isLoading}
              loadingLabel="Menyimpan…">Simpan potongan</Button> : null}
            {loanSaved ? <p className="loan-deduction-dialog__success" role="status">Potongan tersimpan · {formatCurrency(savedLoan)}</p> : null}
            {loanError ? <Alert tone="error">{deductionErrorMessage(loanError)}</Alert> : null}
          </form>
        </div>
      </>}
    </ModalShell>
  );
}
