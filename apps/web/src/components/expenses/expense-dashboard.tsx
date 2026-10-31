"use client";

import { AlertCircle, ArrowLeft, Lock, Loader2, Pencil, Plus, Receipt, Search, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AddExpenseDialog } from "@/components/expenses/add-expense-dialog";
import { BalancesSection } from "@/components/expenses/balances-section";
import { CATEGORY_ICON, CATEGORY_LABEL } from "@/components/expenses/expense-category";
import { ApiError } from "@/lib/api/client";
import { listExpenseGroups } from "@/lib/api/expense-group";
import {
  deleteExpense,
  listExpenses,
  type Expense,
  type ExpenseParticipant,
  type ExpenseWithParticipants,
} from "@/lib/api/expense";
import { getTrip, type TripDetail, type TripMemberWithUser } from "@/lib/api/trips";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import { initialsFor } from "@/lib/initials";

type State =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "unauthorized" }
  | { status: "error"; message: string }
  | {
    status: "ready";
    trip: TripDetail;
    groupId: string;
    items: ExpenseWithParticipants[];
    nextCursor: string | null;
  };

const MAX_VISIBLE_AVATARS = 5;

function CenteredMessage({
  icon: Icon,
  title,
  tripId,
}: {
  icon: typeof Lock;
  title: string;
  tripId?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <Icon className="size-8 text-muted-foreground" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <Link href={tripId ? `/trips/${tripId}` : "/trips"} className={buttonVariants({ variant: "outline" })}>
        Back to {tripId ? "trip" : "my trips"}
      </Link>
    </div>
  );
}

function totalsByCurrency(items: ExpenseWithParticipants[]): Map<string, { amount: number; count: number }> {
  const totals = new Map<string, { amount: number; count: number }>();
  for (const item of items) {
    const existing = totals.get(item.currency) ?? { amount: 0, count: 0 };
    totals.set(item.currency, { amount: existing.amount + item.amount, count: existing.count + 1 });
  }
  return totals;
}

function ExpenseRow({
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

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteExpense(expense.id);
      onDeleted(expense);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't delete expense";
      toast.error(message);
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <div className="flex-1 overflow-hidden">
          <p className="truncate text-sm font-medium text-foreground">{expense.description}</p>
          <p className="text-xs text-muted-foreground">
            {CATEGORY_LABEL[expense.category]} · Paid by {expense.paidBy.name ?? expense.paidBy.email} ·{" "}
            {formatDate(expense.expenseDate)} · Added by {expense.createdBy.name ?? expense.createdBy.email}
          </p>
        </div>
        <p className="shrink-0 text-sm font-medium text-foreground">{formatMoney(expense.amount, expense.currency)}</p>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Edit expense"
            onClick={() => onEdit(expense)}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Delete expense"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="ml-12 flex flex-col gap-1 rounded-md bg-muted/40 px-3 py-2">
        {expense.splits.length === 0 ? (
          <p className="text-xs text-muted-foreground">Split details not available for this expense.</p>
        ) : (
          expense.splits.map((split) => (
            <div key={split.userId} className="flex items-center justify-between text-xs">
              <span className="truncate text-muted-foreground">{split.name ?? split.email}</span>
              <span className="shrink-0 font-medium text-foreground">
                {formatMoney(split.shareAmount, expense.currency)}
              </span>
            </div>
          ))
        )}
      </div>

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

export function ExpenseDashboard({ tripId }: { tripId: string }) {
  const { status: authStatus, user } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [dialogTarget, setDialogTarget] = useState<"closed" | "add" | ExpenseWithParticipants>("closed");
  const [balancesRefreshKey, setBalancesRefreshKey] = useState(0);

  useEffect(() => {
    if (authStatus !== "authenticated") return;

    let active = true;
    async function load() {
      try {
        const [trip, groupsResult] = await Promise.all([getTrip(tripId), listExpenseGroups(tripId)]);
        const mainGroup = groupsResult.groups.find((group) => group.isDefault);
        if (!mainGroup) {
          throw new Error("This trip has no main expense group");
        }
        const expensesResult = await listExpenses(mainGroup.id);
        if (!active) return;
        setState({
          status: "ready",
          trip,
          groupId: mainGroup.id,
          items: expensesResult.items,
          nextCursor: expensesResult.nextCursor,
        });
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setState({ status: "not-found" });
        } else if (err instanceof ApiError && err.status === 403) {
          setState({ status: "unauthorized" });
        } else if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
        } else {
          const message = err instanceof ApiError ? err.message : "Couldn't load expenses. Try again.";
          setState({ status: "error", message });
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [tripId, authStatus, router]);

  // Computes the "total recorded" figure across every page, independent of the
  // visible (paginated) list — walked once per groupId, not re-triggered by loadMore.
  const [totals, setTotals] = useState<Map<string, { amount: number; count: number }> | null>(null);
  useEffect(() => {
    if (state.status !== "ready") return;
    const groupId = state.groupId;

    let active = true;
    async function walk() {
      let cursor: string | undefined;
      const all: ExpenseWithParticipants[] = [];
      do {
        const page = await listExpenses(groupId, cursor);
        all.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor && active);
      if (!active) return;
      setTotals(totalsByCurrency(all));
    }
    void walk().catch(() => {
      if (active) setTotals(new Map());
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-walk only when the group changes, not on every item append
  }, [state.status === "ready" ? state.groupId : null]);

  const handleLoadMore = useCallback(async () => {
    if (state.status !== "ready" || !state.nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await listExpenses(state.groupId, state.nextCursor);
      setState((prev) =>
        prev.status === "ready"
          ? { ...prev, items: [...prev.items, ...page.items], nextCursor: page.nextCursor }
          : prev,
      );
    } catch {
      // Load-more failures are non-fatal — the list already shown stays usable.
    } finally {
      setLoadingMore(false);
    }
  }, [state]);

  // The create endpoint returns the raw row (paidByUserId/createdByUserId as
  // plain ids), not the joined shape listExpenses/getExpense return — enrich it
  // from the trip's already-loaded member list instead of an extra round trip.
  function participantFor(members: TripMemberWithUser[], userId: string): ExpenseParticipant {
    const member = members.find((m) => m.userId === userId);
    return { userId, name: member?.name ?? null, email: member?.email ?? "" };
  }

  function addToTotals(
    totals: Map<string, { amount: number; count: number }>,
    currency: string,
    amount: number,
  ) {
    const existing = totals.get(currency) ?? { amount: 0, count: 0 };
    totals.set(currency, { amount: existing.amount + amount, count: existing.count + 1 });
  }

  function subtractFromTotals(
    totals: Map<string, { amount: number; count: number }>,
    currency: string,
    amount: number,
  ) {
    const existing = totals.get(currency);
    if (!existing) return;
    const count = existing.count - 1;
    if (count <= 0) {
      totals.delete(currency);
    } else {
      totals.set(currency, { amount: existing.amount - amount, count });
    }
  }

  function handleCreated(expense: Expense) {
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      const enriched: ExpenseWithParticipants = {
        ...expense,
        paidBy: participantFor(prev.trip.members, expense.paidByUserId),
        createdBy: participantFor(prev.trip.members, expense.createdByUserId),
      };
      return { ...prev, items: [enriched, ...prev.items] };
    });
    setTotals((prev) => {
      const next = new Map(prev ?? []);
      addToTotals(next, expense.currency, expense.amount);
      return next;
    });
    setBalancesRefreshKey((key) => key + 1);
  }

  function handleUpdated(previous: ExpenseWithParticipants, updated: Expense) {
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      const enriched: ExpenseWithParticipants = {
        ...updated,
        paidBy: participantFor(prev.trip.members, updated.paidByUserId),
        createdBy: previous.createdBy,
      };
      return { ...prev, items: prev.items.map((item) => (item.id === updated.id ? enriched : item)) };
    });
    setTotals((prev) => {
      const next = new Map(prev ?? []);
      subtractFromTotals(next, previous.currency, previous.amount);
      addToTotals(next, updated.currency, updated.amount);
      return next;
    });
    setBalancesRefreshKey((key) => key + 1);
  }

  function handleDeleted(deleted: ExpenseWithParticipants) {
    setState((prev) =>
      prev.status === "ready" ? { ...prev, items: prev.items.filter((item) => item.id !== deleted.id) } : prev,
    );
    setTotals((prev) => {
      const next = new Map(prev ?? []);
      subtractFromTotals(next, deleted.currency, deleted.amount);
      return next;
    });
    setBalancesRefreshKey((key) => key + 1);
  }

  if (state.status === "loading" || authStatus !== "authenticated") {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (state.status === "not-found") {
    return <CenteredMessage icon={Search} title="Trip not found" />;
  }

  if (state.status === "unauthorized") {
    return <CenteredMessage icon={Lock} title="You don't have access to this trip" />;
  }

  if (state.status === "error") {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const { trip, items, nextCursor, groupId } = state;
  const visibleMembers = trip.members.slice(0, MAX_VISIBLE_AVATARS);
  const hiddenMemberCount = trip.members.length - visibleMembers.length;

  return (
    <div className="flex max-w-screen flex-col gap-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link
          href={`/trips/${trip.id}`}
          aria-label="Back to trip"
          className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <Link href={`/trips/${trip.id}`} className="hover:text-foreground">
          {trip.name}
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Expenses</h1>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant="outline">Main group</Badge>
            <div className="flex -space-x-2">
              {visibleMembers.map((member) => (
                <Avatar key={member.userId} className="size-6 border-2 border-background">
                  <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
                  <AvatarFallback className="text-[10px]">{initialsFor(member.name, member.email)}</AvatarFallback>
                </Avatar>
              ))}
              {hiddenMemberCount > 0 && (
                <span className="flex size-6 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px] font-medium text-muted-foreground">
                  +{hiddenMemberCount}
                </span>
              )}
            </div>
          </div>
        </div>
        <Button type="button" onClick={() => setDialogTarget("add")}>
          <Plus />
          Add expense
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Total recorded</p>
          {totals === null ? (
            <Skeleton className="mt-2 h-7 w-24" />
          ) : totals.size === 0 ? (
            <p className="mt-1 text-lg font-semibold text-foreground">—</p>
          ) : (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              {Array.from(totals.entries()).map(([currency, total]) => (
                <p key={currency} className="text-lg font-semibold text-foreground">
                  {formatMoney(total.amount, currency)}
                </p>
              ))}
            </div>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Expenses logged</p>
          {totals === null ? (
            <Skeleton className="mt-2 h-7 w-12" />
          ) : (
            <p className="mt-1 text-lg font-semibold text-foreground">
              {Array.from(totals.values()).reduce((sum, t) => sum + t.count, 0)}
            </p>
          )}
        </Card>
        <Card className="flex flex-col gap-1 border-dashed p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5" />
            AI insights
          </div>
          <p className="text-sm text-muted-foreground">Coming later.</p>
        </Card>
      </div>

      <BalancesSection groupId={groupId} refreshKey={balancesRefreshKey} />

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input disabled placeholder="Search expenses — coming soon" className="pl-8" />
        </div>
        <Button type="button" variant="outline" disabled>
          <SlidersHorizontal />
          Filter
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Recent expenses</h2>
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Receipt className="size-6" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">No expenses yet</p>
              <p className="text-sm text-muted-foreground">Add the first expense for this trip.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {items.map((expense) => (
                <ExpenseRow
                  key={expense.id}
                  expense={expense}
                  onEdit={setDialogTarget}
                  onDeleted={handleDeleted}
                />
              ))}
            </div>
            {nextCursor && (
              <Button type="button" variant="outline" disabled={loadingMore} onClick={() => void handleLoadMore()}>
                {loadingMore && <Loader2 className="animate-spin" />}
                Load more
              </Button>
            )}
          </>
        )}
      </div>

      <AddExpenseDialog
        key={dialogTarget === "closed" || dialogTarget === "add" ? dialogTarget : dialogTarget.id}
        open={dialogTarget !== "closed"}
        onOpenChange={(open) => {
          if (!open) setDialogTarget("closed");
        }}
        groupId={groupId}
        members={trip.members}
        currentUserId={user?.id}
        editingExpense={dialogTarget !== "closed" && dialogTarget !== "add" ? dialogTarget : undefined}
        onCreated={handleCreated}
        onUpdated={(updated) => {
          if (dialogTarget !== "closed" && dialogTarget !== "add") {
            handleUpdated(dialogTarget, updated);
          }
        }}
      />
    </div>
  );
}
