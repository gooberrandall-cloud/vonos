"use client";

import { useEffect, useState } from "react";
import type { Payroll } from "@vonos/types";
import { Hq6Modal, Hq6ModalSaveClose } from "@/components/hq6/Hq6Modal";
import {
  Hq6AddPaymentFormFields,
  Hq6AddPaymentWellsRow,
} from "@/components/hq6/Hq6AddPaymentForm";
import { payPayrolls } from "@/lib/api/hrm";
import { useAppMutation } from "@/lib/hooks/useAppMutation";
import { paymentAmountSchema } from "@/lib/validation/schemas";
import { parseForm } from "@/lib/validation/parseForm";
import { formatHq6Currency } from "@/lib/utils/hq6Format";
import { toast } from "@/stores/toastStore";

function nowPaidOnLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function paidOnToIso(value: string): string {
  if (!value) return new Date().toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/** Net pay still owed on a payroll row (full net minus payments received). */
export function payrollRowRemaining(row: Payroll): number {
  return Math.max(
    0,
    Math.round(((row.netPay || 0) - (row.paidToDate ?? 0)) * 100) / 100,
  );
}

type RowPayVariables = {
  accountId: string;
  method: string;
  paidOn: string;
  /** Amount for this run — any value from a token up to the remaining net pay. */
  amount: number;
  note?: string;
};

/**
 * Payroll row “Add payment” modal (Payroll list → Actions → Add payment).
 * Partial payments allowed: enter any amount ≤ remaining net pay; the row,
 * its invoice, the wage expense and the group totals re-sync on the server.
 */
export function PayrollRowPayModal({
  open,
  payroll,
  tenantId,
  onClose,
}: {
  open: boolean;
  payroll: Payroll | null;
  tenantId: string | null;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [accountId, setAccountId] = useState("");
  const [note, setNote] = useState("");
  const [paidOn, setPaidOn] = useState(nowPaidOnLocal);

  const remaining = payroll ? payrollRowRemaining(payroll) : 0;
  const paidToDate = payroll?.paidToDate ?? 0;

  useEffect(() => {
    if (!open || !payroll) return;
    const due = payrollRowRemaining(payroll);
    setAmount(due > 0 ? due.toFixed(2) : "");
    setMethod("cash");
    setAccountId("");
    setNote("");
    setPaidOn(nowPaidOnLocal());
  }, [open, payroll?.id]);

  const enteredValue = Number(amount.trim());
  const exceedsRemaining =
    amount.trim() !== "" &&
    Number.isFinite(enteredValue) &&
    enteredValue > remaining + 0.01;

  const payMutation = useAppMutation({
    mutationFn: async (vars: RowPayVariables) => {
      if (!tenantId || !payroll) {
        throw new Error("No payroll selected");
      }
      return payPayrolls(tenantId, {
        payrollIds: [payroll.id],
        accountId: vars.accountId,
        method: vars.method,
        paidOn: vars.paidOn,
        note: vars.note,
        amounts: { [payroll.id]: vars.amount },
      });
    },
    progressLabel: "Recording payment",
    successMessage: (result) => {
      const name = payroll?.employeeName ?? "employee";
      if (result.paid === 0 && result.skipped > 0) {
        return `${name} is already fully paid — nothing was recorded`;
      }
      const recorded = formatHq6Currency(result.totalDebited, "NGN");
      return result.partial > 0
        ? `Recorded ${recorded} for ${name} — balance still due`
        : `Recorded ${recorded} for ${name} — fully paid`;
    },
    invalidateKeys: [
      ["payrolls"],
      ["payroll-groups"],
      ["payroll-group"],
      ["payroll-payments"],
      ["payment-accounts"],
    ],
    onSuccess: () => {
      onClose();
    },
  });

  function submitPay() {
    if (!payroll || !tenantId) return;
    if (!accountId.trim()) {
      toast.error(
        "Select a Payment Account so this payment posts to the account book",
      );
      return;
    }
    const parsed = parseForm(paymentAmountSchema, { amount });
    if (!parsed) return;
    const value = Math.round(Number(parsed.amount) * 100) / 100;
    if (value > remaining + 0.01) {
      toast.error(
        `Payment cannot exceed the ${formatHq6Currency(remaining, "NGN")} remaining on this payroll`,
      );
      return;
    }
    payMutation.mutate({
      accountId: accountId.trim(),
      method,
      paidOn: paidOnToIso(paidOn),
      amount: value,
      note: note.trim() || undefined,
    });
  }

  const hintInvalid =
    amount.trim() !== "" && (!Number.isFinite(enteredValue) || exceedsRemaining);

  return (
    <Hq6Modal
      open={open}
      onClose={onClose}
      title="Add Payment"
      size="lg"
      bodyClassName="hq6-add-payment-body"
      footer={
        <Hq6ModalSaveClose
          onSave={() => void submitPay()}
          onClose={onClose}
          saving={payMutation.isPending}
          savingLabel="Recording…"
          saveLabel="Save"
        />
      }
    >
      <Hq6AddPaymentWellsRow
        wells={{
          partyLabel: "Employee",
          partyName: payroll?.employeeName ?? "—",
          docLabel: "Reference No",
          docRef: payroll?.referenceNo?.trim() || payroll?.id.slice(-8) || "—",
          locationName: payroll?.locationCode ?? null,
          totalAmount: formatHq6Currency(payroll?.netPay ?? 0, "NGN"),
          paymentDue: formatHq6Currency(remaining, "NGN"),
          paymentNotePreview:
            paidToDate > 0
              ? `Paid ${formatHq6Currency(paidToDate, "NGN")} of ${formatHq6Currency(payroll?.netPay ?? 0, "NGN")}`
              : null,
        }}
      />
      <Hq6AddPaymentFormFields
        amount={amount}
        onAmountChange={setAmount}
        method={method}
        onMethodChange={setMethod}
        accountId={accountId}
        onAccountChange={setAccountId}
        paidOn={paidOn}
        onPaidOnChange={setPaidOn}
        note={note}
        onNoteChange={setNote}
        tenantId={tenantId}
      />
      <p
        className={`hq6-payroll-pay-amount-hint${hintInvalid ? " is-invalid" : ""}`}
      >
        {exceedsRemaining
          ? `enter 0 – ${formatHq6Currency(remaining, "NGN")}`
          : `pays partially — any amount up to the remaining ${formatHq6Currency(remaining, "NGN")}. Leave the full amount to settle in one go.`}
      </p>
    </Hq6Modal>
  );
}
