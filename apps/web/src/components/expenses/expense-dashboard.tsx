"use client";

import { AlertCircle, Lock, Loader2, Plus, Receipt, Search, SearchX, Settings2, Wallet } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AddExpenseDialog } from "@/components/expenses/add-expense-dialog";
import { BalancesSection } from "@/components/expenses/balances-section";
import { ExpenseRow } from "@/components/expenses/expense-row";
import { SpendingChart } from "@/components/expenses/spending-chart";
import { CATEGORY_LABEL } from "@/components/expenses/expense-category";
import { CreateGroupDialog } from "@/components/expenses/create-group-dialog";
import { GroupSettingsDialog } from "@/components/expenses/group-settings-dialog";
import { GroupSwitcher } from "@/components/expenses/group-switcher";
import { AvatarStack } from "@/components/members/avatar-stack";
import { EmptyState } from "@/components/shell/empty-state";
import { PageHeader } from "@/components/shell/page-header";
import { StatCard } from "@/components/shell/stat-card";
import { StatusMessage } from "@/components/shell/status-message";
import { useReadyTrip, useTrip } from "@/components/trips/trip-provider";
import { ApiError } from "@/lib/api/client";
import {
  getExpenseGroup,
  listExpenseGroups,
  type ExpenseGroupWithMemberCount,
} from "@/lib/api/expense-group";
import {
  EXPENSE_CATEGORIES,
  listExpenses,
  type Expense,
  type ExpenseParticipant,
  type ExpenseWithParticipants,
} from "@/lib/api/expense";
import type { TripMemberWithUser } from "@/lib/api/trips";
import { formatDate, formatMoney } from "@/lib/format";

type State =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "unauthorized" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      groupId: string;
      /** null for the main group, whose members are the whole trip. */
      memberIds: Set<string> | null;
      items: ExpenseWithParticipants[];
      nextCursor: string | null;
    };

type Totals = Map<string, { amount: number; count: number }>;

function totalsByCurrency(items: ExpenseWithParticipants[]): Totals {
  const totals: Totals = new Map();
  for (const item of items) {
    const existing = totals.get(item.currency) ?? { amount: 0, count: 0 };
    totals.set(item.currency, { amount: existing.amount + item.amount, count: existing.count + 1 });
  }
  return totals;
}

function addToTotals(totals: Totals, currency: string, amount: number) {
  const existing = totals.get(currency) ?? { amount: 0, count: 0 };
  totals.set(currency, { amount: existing.amount + amount, count: existing.count + 1 });
}

function subtractFromTotals(totals: Totals, currency: string, amount: number) {
  const existing = totals.get(currency);
  if (!existing) return;
  const count = existing.count - 1;
  if (count <= 0) {
    totals.delete(currency);
  } else {
    totals.set(currency, { amount: existing.amount - amount, count });
  }
}

// The create endpoint returns the raw row (paidByUserId/createdByUserId as
// plain ids), not the joined shape listExpenses/getExpense return — enrich it
// from the trip's already-loaded member list instead of an extra round trip.
function participantFor(members: TripMemberWithUser[], userId: string): ExpenseParticipant {
  const member = members.find((m) => m.userId === userId);
  return { userId, name: member?.name ?? null, email: member?.email ?? "" };
}

export function ExpenseDashboard() {
  const trip = useReadyTrip();
  const { currentUserId } = useTrip();
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [dialogTarget, setDialogTarget] = useState<"closed" | "add" | ExpenseWithParticipants>("closed");
  const [balancesRefreshKey, setBalancesRefreshKey] = useState(0);
  const [allItems, setAllItems] = useState<ExpenseWithParticipants[] | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Which ledger we're looking at. Held in the URL so a group view is
  // linkable and survives a refresh; absent means the trip's main group.
  const searchParams = useSearchParams();
  const requestedGroupId = searchParams.get("group");
  const [groups, setGroups] = useState<ExpenseGroupWithMemberCount[] | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupsRefreshKey, setGroupsRefreshKey] = useState(0);

  const tripId = trip.id;
  const mainGroupId = groups?.find((group) => group.isDefault)?.id ?? null;
  const activeGroup =
    groups?.find((group) => group.id === requestedGroupId) ??
    groups?.find((group) => group.isDefault) ??
    null;
  const activeGroupId = activeGroup?.id ?? null;

  function selectGroup(groupId: string) {
    const query = groupId === mainGroupId ? "" : `?group=${groupId}`;
    router.replace(`/trips/${tripId}/expenses${query}`, { scroll: false });
  }

  // The group list drives the switcher and resolves which group is active.
  useEffect(() => {
    let active = true;
    listExpenseGroups(tripId)
      .then((result) => {
        if (active) setGroups(result.groups);
      })
      .catch(() => {
        if (active) setGroups([]);
      });
    return () => {
      active = false;
    };
  }, [tripId, groupsRefreshKey]);



  useEffect(() => {
    const openDialog = () => setDialogTarget("add");
    window.addEventListener("trip:add-expense", openDialog);
    return () => window.removeEventListener("trip:add-expense", openDialog);
  }, []);

  useEffect(() => {
    if (!activeGroupId) return;
    const groupId = activeGroupId;
    const isMainGroup = activeGroup?.isDefault === true;
    let active = true;
    async function load() {
      try {
        // Splits and the "paid by" picker must offer this group's members, not
        // the trip's — a trip member outside a private group is rejected as
        // payer by the server.
        const [expensesResult, memberIds] = await Promise.all([
          listExpenses(groupId),
          isMainGroup
            ? Promise.resolve(null)
            : getExpenseGroup(groupId).then(
                (detail) => new Set(detail.members.map((member) => member.userId)),
              ),
        ]);
        if (!active) return;
        setAllItems(null);
        setState({
          status: "ready",
          groupId,
          memberIds,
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
  }, [activeGroupId, activeGroup?.isDefault, groupsRefreshKey, router]);

  // Computes the "total recorded" figure across every page, independent of the
  // visible (paginated) list — walked once per groupId, not re-triggered by loadMore.
  const [totals, setTotals] = useState<Totals | null>(null);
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
      setAllItems(all);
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

  function handleCreated(expense: Expense) {
    toast.success("Expense added");
    const enriched: ExpenseWithParticipants = {
      ...expense,
      paidBy: participantFor(activeMembers, expense.paidByUserId),
      createdBy: participantFor(activeMembers, expense.createdByUserId),
    };
    setAllItems((prev) => prev ? [enriched, ...prev] : prev);
    setState((prev) => {
      if (prev.status !== "ready") return prev;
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
    toast.success("Expense updated");
    const enriched: ExpenseWithParticipants = {
      ...updated,
      paidBy: participantFor(activeMembers, updated.paidByUserId),
      createdBy: previous.createdBy,
    };
    setAllItems((prev) => prev?.map((item) => item.id === updated.id ? enriched : item) ?? prev);
    setState((prev) => {
      if (prev.status !== "ready") return prev;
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
    setAllItems((prev) => prev?.filter((item) => item.id !== deleted.id) ?? prev);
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

  if (state.status === "ready" && state.groupId !== activeGroupId) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (state.status === "not-found") {
    return (
      <StatusMessage
        icon={SearchX}
        title="No expenses for this trip"
        backHref={`/trips/${tripId}`}
        backLabel="Back to trip"
      />
    );
  }

  if (state.status === "unauthorized") {
    return (
      <StatusMessage
        icon={Lock}
        title="You don't have access to these expenses"
        backHref={`/trips/${tripId}`}
        backLabel="Back to trip"
      />
    );
  }

  if (state.status === "error") {
    return (
      <Alert variant="destructive">
        <AlertCircle />
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  }

  const { items, nextCursor, groupId } = state;

  // Trip members restricted to this group, so avatars, the "paid by" picker
  // and the split preview all reflect who actually shares these expenses.
  const activeMembers = state.memberIds
    ? trip.members.filter((member) => state.memberIds!.has(member.userId))
    : trip.members;
  const canManageGroup =
    activeGroup !== null &&
    !activeGroup.isDefault &&
    (activeGroup.createdByUserId === currentUserId ||
      trip.members.some((m) => m.userId === currentUserId && m.permissions === "owner"));
  const listedItems = allItems ?? items;
  const filteredItems = listedItems.filter((expense) =>
    (categoryFilter === "all" || expense.category === categoryFilter) &&
    (!search.trim() || `${expense.description} ${expense.paidBy.name ?? expense.paidBy.email} ${CATEGORY_LABEL[expense.category]}`.toLowerCase().includes(search.trim().toLowerCase())),
  );
  const groupedItems = new Map<string, ExpenseWithParticipants[]>();
  for (const expense of filteredItems) {
    groupedItems.set(expense.expenseDate, [...(groupedItems.get(expense.expenseDate) ?? []), expense]);
  }
  const today = new Date().toLocaleDateString("en-CA");
  const expenseCount = totals
    ? Array.from(totals.values()).reduce((sum, t) => sum + t.count, 0)
    : null;

  return (
    <div className="flex flex-col gap-12">
      <PageHeader
        level="section"
        title="Expenses"
        description={
          activeGroup?.isDefault === false
            ? "Private to this group's members"
            : "Everything the group has spent on this trip"
        }
        actions={
          <>
            {groups && activeGroupId && (
              <GroupSwitcher
                groups={groups}
                activeGroupId={activeGroupId}
                onSelect={selectGroup}
                onCreate={() => setCreateGroupOpen(true)}
              />
            )}
            {canManageGroup && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Group settings"
                onClick={() => setSettingsOpen(true)}
              >
                <Settings2 />
              </Button>
            )}
            <Button type="button" onClick={() => setDialogTarget("add")}>
              <Plus />
              Add expense
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap gap-6">
        <StatCard
          icon={Wallet}
          tone="teal"
          value={
            totals === null ? (
              <Skeleton className="h-6 w-24" />
            ) : totals.size === 0 ? (
              "—"
            ) : (
              <span className="flex flex-wrap items-baseline gap-x-2">
                {Array.from(totals.entries()).map(([currency, total]) => (
                  <span key={currency}>{formatMoney(total.amount, currency)}</span>
                ))}
              </span>
            )
          }
          label="Total recorded"
        />
        <StatCard
          icon={Receipt}
          tone="indigo"
          value={expenseCount === null ? <Skeleton className="h-6 w-10" /> : expenseCount}
          label="Expenses logged"
        />
        <StatCard
          leading={<AvatarStack members={activeMembers} max={3} size="sm" />}
          value={
            <Badge variant={activeGroup?.isDefault === false ? "default" : "outline"}>
              {activeGroup?.name ?? "Main group"}
            </Badge>
          }
          label={`Split between ${activeMembers.length} ${activeMembers.length === 1 ? "person" : "people"}`}
        />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <BalancesSection groupId={groupId} currentUserId={currentUserId} refreshKey={balancesRefreshKey} />
        <SpendingChart expenses={listedItems} />
      </div>

      <div className="flex flex-col gap-6">
        <PageHeader level="section" title="Recent expenses" />
        {listedItems.length > 10 && <div className="flex flex-wrap gap-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search expenses" placeholder="Search expenses" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
          </div>
          <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground">
            <option value="all">All categories</option>
            {EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{CATEGORY_LABEL[category]}</option>)}
          </select>
        </div>}
        {listedItems.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No expenses yet"
            description="Add the first expense for this trip."
            action={<Button onClick={() => setDialogTarget("add")}>Add expense</Button>}
          />
        ) : filteredItems.length === 0 ? (
          <EmptyState icon={Search} title="No matching expenses" description="Try another search or category." className="py-10" />
        ) : (
          <>
            <div className="flex flex-col gap-6">
              {Array.from(groupedItems, ([date, expenses]) => <section key={date} className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-muted-foreground">{date === today ? "Today" : formatDate(date)}</h3>
                <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
                  {expenses.map((expense) => <ExpenseRow key={expense.id} expense={expense} onEdit={setDialogTarget} onDeleted={handleDeleted} />)}
                </div>
              </section>)}
            </div>
            {!allItems && nextCursor && (
              <Button
                type="button"
                variant="outline"
                className="self-start"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore && <Loader2 className="animate-spin" />}
                Load more
              </Button>
            )}
          </>
        )}
      </div>

      <CreateGroupDialog
        open={createGroupOpen}
        onOpenChange={setCreateGroupOpen}
        tripId={tripId}
        members={trip.members.filter((m) => m.userId !== currentUserId)}
        currentUserId={currentUserId}
        onCreated={(group) => {
          setGroupsRefreshKey((key) => key + 1);
          selectGroup(group.id);
        }}
      />

      {activeGroup && !activeGroup.isDefault && settingsOpen && (
        <GroupSettingsDialog
          key={activeGroup.id}
          open
          onOpenChange={setSettingsOpen}
          groupId={activeGroup.id}
          groupName={activeGroup.name}
          tripMembers={trip.members}
          onChanged={() => setGroupsRefreshKey((key) => key + 1)}
          onRemoved={() => {
            setSettingsOpen(false);
            setGroupsRefreshKey((key) => key + 1);
            if (mainGroupId) selectGroup(mainGroupId);
          }}
        />
      )}

      <AddExpenseDialog
        key={dialogTarget === "closed" || dialogTarget === "add" ? dialogTarget : dialogTarget.id}
        open={dialogTarget !== "closed"}
        onOpenChange={(open) => {
          if (!open) setDialogTarget("closed");
        }}
        groupId={groupId}
        members={activeMembers}
        currentUserId={currentUserId}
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
