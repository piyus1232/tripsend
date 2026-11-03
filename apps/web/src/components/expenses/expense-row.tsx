"use client";

import { ChevronDown, Loader2, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CATEGORY_ICON, CATEGORY_LABEL, CATEGORY_TONE } from "@/components/expenses/expense-category";
import { ApiError } from "@/lib/api/client";
import { deleteExpense, type ExpenseWithParticipants } from "@/lib/api/expense";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ExpenseRow({
  expense,
  onEdit,
  onDeleted,
}: {
  expense: ExpenseWithParticipants;
  onEdit: (expense: ExpenseWithParticipants) => void;
  onDeleted: (expense: ExpenseWithParticipants) => void;
}) {
  const Icon = CATEGORY_ICON[expense.category];
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [expanded, setExpanded] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteExpense(expense.id);
      onDeleted(expense);
      toast.success("Expense deleted");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't delete expense";
      toast.error(message);
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3 transition-colors duration-150 hover:bg-muted/30">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:flex sm:gap-3">
        <span className={cn("row-span-2 flex size-10 shrink-0 items-center justify-center rounded-lg sm:row-span-1", CATEGORY_TONE[expense.category])}>
          <Icon className="size-[18px]" />
        </span>
        <div className="col-span-2 min-w-0 overflow-hidden sm:flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{expense.description}</p>
          <p className="truncate text-xs text-muted-foreground">
            {CATEGORY_LABEL[expense.category]} · Paid by {expense.paidBy.name ?? expense.paidBy.email}
          </p>
        </div>
        <p className="col-start-2 shrink-0 text-sm font-semibold text-foreground sm:col-auto">
          {formatMoney(expense.amount, expense.currency)}
        </p>
        <div className="col-start-3 flex shrink-0 items-center gap-0.5 sm:col-auto">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={expanded ? "Hide split details" : "Show split details"}
            title={expanded ? "Hide split details" : "Show split details"}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown className={cn("size-4 transition-transform duration-150", expanded && "rotate-180")} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Edit expense"
            title="Edit expense"
            onClick={() => onEdit(expense)}
          >
            <Pencil className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Delete expense"
            title="Delete expense"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      {expanded && <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-2 sm:ml-13">
        <p className="mb-1 text-xs text-tertiary-foreground">{formatDate(expense.expenseDate)} · Added by {expense.createdBy.name ?? expense.createdBy.email}</p>
        {expense.splits.length === 0 ? (
          <p className="text-xs text-muted-foreground">Split details not available for this expense.</p>
        ) : (
          expense.splits.map((split) => (
            <div key={split.userId} className="flex items-center justify-between text-xs">
              <span className="truncate text-muted-foreground">{split.name ?? split.email}</span>
              <span className="shrink-0 font-semibold text-foreground">
                {formatMoney(split.shareAmount, expense.currency)}
              </span>
            </div>
          ))
        )}
      </div>}

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{expense.description}&quot; will be removed from the list and totals. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={handleDelete}>
              {deleting && <Loader2 className="animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
