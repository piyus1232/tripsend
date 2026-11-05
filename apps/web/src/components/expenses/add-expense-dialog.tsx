"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORY_ICON, CATEGORY_LABEL } from "@/components/expenses/expense-category";
import { ApiError } from "@/lib/api/client";
import { createExpense, EXPENSE_CATEGORIES, updateExpense, type Expense, type ExpenseCategory } from "@/lib/api/expense";
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { formatMoney } from "@/lib/format";
import { calculateEqualSplits } from "@/lib/split";
import { expenseFormSchema } from "@/lib/validations/expense";
import type { TripMemberWithUser } from "@/lib/api/trips";

function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function AddExpenseDialog({
  open,
  onOpenChange,
  groupId,
  members,
  currentUserId,
  editingExpense,
  onCreated,
  onUpdated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  members: TripMemberWithUser[];
  currentUserId: string | undefined;
  editingExpense?: Expense;
  onCreated: (expense: Expense) => void;
  onUpdated: (expense: Expense) => void;
}) {
  const formId = useId();
  const [description, setDescription] = useState(editingExpense?.description ?? "");
  const [amount, setAmount] = useState(
    editingExpense ? (editingExpense.amount / 100).toString() : "",
  );
  const [category, setCategory] = useState<ExpenseCategory>(editingExpense?.category ?? "food");
  const [currency, setCurrency] = useState(editingExpense?.currency ?? DEFAULT_CURRENCY);
  const [currencySearch, setCurrencySearch] = useState("");
  const [paidByUserId, setPaidByUserId] = useState(
    editingExpense?.paidByUserId ?? currentUserId ?? members[0]?.userId ?? "",
  );
  const [expenseDate, setExpenseDate] = useState(editingExpense?.expenseDate ?? todayIsoDate());
  const [submitting, setSubmitting] = useState(false);

  const filteredCurrencies = currencySearch.trim()
    ? SUPPORTED_CURRENCIES.filter((code) => code.includes(currencySearch.trim().toUpperCase()))
    : SUPPORTED_CURRENCIES;

  function resetForm() {
    setDescription(editingExpense?.description ?? "");
    setAmount(editingExpense ? (editingExpense.amount / 100).toString() : "");
    setCategory(editingExpense?.category ?? "food");
    setCurrency(editingExpense?.currency ?? DEFAULT_CURRENCY);
    setCurrencySearch("");
    setPaidByUserId(editingExpense?.paidByUserId ?? currentUserId ?? members[0]?.userId ?? "");
    setExpenseDate(editingExpense?.expenseDate ?? todayIsoDate());
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetForm();
    onOpenChange(next);
  }

  // Number(amount) silently loses precision past Number.MAX_SAFE_INTEGER, so
  // an absurdly long input (e.g. 30 digits) turns into a corrupted float that
  // would otherwise sail through a naive >0/isFinite check and produce a
  // garbage split preview. The amountMinorUnits.max() rule below is what
  // actually rejects it — Number.isInteger/isFinite still both say "yes" for
  // that corrupted float, since the float itself is a valid (huge) number.
  const rawAmountMinorUnits = Math.round(Number(amount) * 100);

  const validation = expenseFormSchema.safeParse({
    description,
    amountMinorUnits: rawAmountMinorUnits,
    currency,
    category,
    paidByUserId,
    expenseDate,
  });
  const fieldErrors = validation.success ? null : validation.error.flatten().fieldErrors;
  const amountMinorUnits = validation.success ? validation.data.amountMinorUnits : Number.NaN;

  // Create: split preview covers every current Main group member. Edit: the
  // amount-change preview must cover the expense's ORIGINAL stored
  // participants (never current membership) — matches recalculateSplitsForExpense
  // on the backend exactly. A legacy expense (no stored splits) has nothing to
  // preview, since editing it leaves it without split rows too.
  const splitParticipants = editingExpense
    ? editingExpense.splits
    : members.map((member) => ({ userId: member.userId, name: member.name, email: member.email }));
  const isLegacyEditWithNoSplitData = Boolean(editingExpense) && splitParticipants.length === 0;
  const previewShares =
    Number.isFinite(amountMinorUnits) && amountMinorUnits > 0 && splitParticipants.length > 0
      ? calculateEqualSplits(amountMinorUnits, splitParticipants.map((p) => p.userId))
      : null;

  const canSubmit = validation.success && !submitting;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!validation.success) return;

    setSubmitting(true);
    try {
      const input = {
        description: validation.data.description,
        amount: validation.data.amountMinorUnits,
        currency: validation.data.currency,
        category: validation.data.category,
        paidByUserId: validation.data.paidByUserId,
        expenseDate: validation.data.expenseDate,
      };
      if (editingExpense) {
        const expense = await updateExpense(editingExpense.id, input);
        onUpdated(expense);
      } else {
        const expense = await createExpense(groupId, input);
        onCreated(expense);
      }
      handleOpenChange(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't save expense";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{editingExpense ? "Edit expense" : "Add expense"}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-description`}>Description</Label>
            <Input
              id={`${formId}-description`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={200}
              placeholder="Dinner at the beach shack"
              autoFocus
              disabled={submitting}
              aria-invalid={Boolean(description.length > 0 && fieldErrors?.description)}
            />
            {description.length > 0 && fieldErrors?.description && (
              <p className="text-xs text-destructive">{fieldErrors.description[0]}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${formId}-amount`}>Amount</Label>
              <Input
                id={`${formId}-amount`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                disabled={submitting}
                aria-invalid={Boolean(amount.trim() && fieldErrors?.amountMinorUnits)}
              />
              {amount.trim().length > 0 && fieldErrors?.amountMinorUnits && (
                <p className="text-xs text-destructive">{fieldErrors.amountMinorUnits[0]}</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Currency</Label>
              <Combobox
                items={filteredCurrencies}
                value={currency}
                onValueChange={(value) => setCurrency(value as string)}
                onInputValueChange={setCurrencySearch}
                disabled={submitting}
              >
                <ComboboxInput placeholder="INR" />
                <ComboboxContent>
                  <ComboboxEmpty>No currency found</ComboboxEmpty>
                  <ComboboxList>
                    {(code: string) => <ComboboxItem key={code} value={code}>{code}</ComboboxItem>}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label>Category</Label>
              <Select value={category} onValueChange={(value) => setCategory(value as ExpenseCategory)} disabled={submitting}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((value) => {
                    const Icon = CATEGORY_ICON[value];
                    return (
                      <SelectItem key={value} value={value}>
                        <Icon className="size-4" />
                        {CATEGORY_LABEL[value]}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${formId}-date`}>Date</Label>
              <Input
                id={`${formId}-date`}
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                max={todayIsoDate()}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Split</Label>
            {isLegacyEditWithNoSplitData ? (
              <p className="rounded-lg border border-dashed border-border p-2.5 text-xs text-muted-foreground">
                Split details aren&apos;t available for this older expense.
              </p>
            ) : (
              <div className="flex flex-col gap-1 rounded-lg border border-border p-2.5">
                <p className="text-xs text-muted-foreground">Split equally among all Main group members</p>
                {previewShares && (
                  <div className="mt-1 flex flex-col divide-y divide-border">
                    {splitParticipants.map((participant) => (
                      <div
                        key={participant.userId}
                        className="flex items-center justify-between py-1 text-sm"
                      >
                        <span className="truncate text-foreground">
                          {participant.name ?? participant.email}
                        </span>
                        <span className="shrink-0 font-medium text-foreground">
                          {formatMoney(previewShares.get(participant.userId) ?? 0, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Paid by</Label>
            <Select value={paidByUserId} onValueChange={(value) => setPaidByUserId(value as string)} disabled={submitting}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a member">
                  {members.find((member) => member.userId === paidByUserId)?.name ??
                    members.find((member) => member.userId === paidByUserId)?.email ??
                    "Select a member"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {members.map((member, index) => (
                  <SelectItem key={index} value={member.userId}>
                    {member.name ?? member.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {submitting && <Loader2 className="animate-spin" />}
              {editingExpense ? "Save changes" : "Add expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
