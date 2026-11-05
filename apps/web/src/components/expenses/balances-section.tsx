"use client";

import { CheckCircle2, Loader2, Scale, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RouteLine } from "@/components/brand/route-line";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getMainGroupBalances, type CurrencyBalances, type MemberBalance, type SuggestedTransfer } from "@/lib/api/balance";
import { ApiError } from "@/lib/api/client";
import { deleteSettlement, listSettlements, recordSettlement, type Settlement } from "@/lib/api/settlement";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; balances: CurrencyBalances[]; settlements: Settlement[] };

function MemberBalanceRow({ member, currency }: { member: MemberBalance; currency: string }) {
  const isSettled = member.netBalance === 0;
  const getsBack = member.netBalance > 0;

  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="flex items-center gap-1.5 truncate text-foreground">
        <span className="truncate">{member.name ?? member.email}</span>
        {!member.isCurrentMember && (
          <Badge variant="outline" className="shrink-0">
            Left the trip
          </Badge>
        )}
      </span>
      <span
        className={cn(
          "shrink-0 font-medium",
          isSettled && "text-muted-foreground",
          getsBack && "text-primary",
          !isSettled && !getsBack && "text-destructive",
        )}
      >
        {isSettled
          ? "Settled"
          : getsBack
            ? `Gets back ${formatMoney(member.netBalance, currency)}`
            : `Owes ${formatMoney(-member.netBalance, currency)}`}
      </span>
    </div>
  );
}

function SuggestedTransferRow({
  transfer,
  currency,
  members,
  currentUserId,
  groupId,
  onSettled,
}: {
  transfer: SuggestedTransfer;
  currency: string;
  members: MemberBalance[];
  currentUserId: string | undefined;
  groupId: string;
  onSettled: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const from = members.find((m) => m.userId === transfer.fromUserId);
  const to = members.find((m) => m.userId === transfer.toUserId);
  const canMarkAsPaid = currentUserId === transfer.fromUserId || currentUserId === transfer.toUserId;

  async function handleConfirm() {
    setRecording(true);
    try {
      await recordSettlement(groupId, {
        fromUserId: transfer.fromUserId,
        toUserId: transfer.toUserId,
        amount: transfer.amount,
        currency,
      });
      setConfirmOpen(false);
      onSettled();
      toast.success("Settlement recorded");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't record this settlement";
      toast.error(message);
    } finally {
      setRecording(false);
    }
  }

  return (
    <>
      <p className="flex items-center gap-1.5 text-sm text-foreground">
        <span className="truncate">{from?.name ?? from?.email ?? "Someone"}</span>
        <RouteLine className="w-10 shrink-0 text-muted-foreground" state="pending" />
        <span className="truncate">{to?.name ?? to?.email ?? "someone"}</span>
        <span className="ml-auto shrink-0 font-medium">{formatMoney(transfer.amount, currency)}</span>
        {canMarkAsPaid && (
          <Button type="button" size="xs" variant="outline" onClick={() => setConfirmOpen(true)}>
            Mark as paid
          </Button>
        )}
      </p>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark this as paid?</AlertDialogTitle>
            <AlertDialogDescription>
              This records that {from?.name ?? from?.email} paid {to?.name ?? to?.email}{" "}
              {formatMoney(transfer.amount, currency)}. It updates balances for everyone — make sure the payment
              actually happened.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={recording}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={recording} onClick={handleConfirm}>
              {recording && <Loader2 className="animate-spin" />}
              Mark as paid
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SettlementHistoryRow({
  settlement,
  groupId,
  onUndone,
}: {
  settlement: Settlement;
  groupId: string;
  onUndone: () => void;
}) {
  const [undoing, setUndoing] = useState(false);

  async function handleUndo() {
    setUndoing(true);
    try {
      await deleteSettlement(groupId, settlement.id);
      onUndone();
      toast.success("Settlement undone");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't undo this settlement";
      toast.error(message);
      setUndoing(false);
    }
  }

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <RouteLine className="w-6 shrink-0" state="complete" />
      <span className="truncate">
        {settlement.from.name ?? settlement.from.email} paid {settlement.to.name ?? settlement.to.email}{" "}
        {formatMoney(settlement.amount, settlement.currency)} · {formatDate(settlement.createdAt)}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Undo this settlement"
        title="Undo this settlement"
        className="ml-auto shrink-0"
        disabled={undoing}
        onClick={() => void handleUndo()}
      >
        {undoing ? <Loader2 className="animate-spin" /> : <Undo2 />}
      </Button>
    </div>
  );
}

function CurrencyBalanceCard({
  group,
  settlements,
  currentUserId,
  groupId,
  onChanged,
}: {
  group: CurrencyBalances;
  settlements: Settlement[];
  currentUserId: string | undefined;
  groupId: string;
  onChanged: () => void;
}) {
  const myBalance = group.members.find((member) => member.userId === currentUserId)?.netBalance ?? 0;

  return (
    <Card className="flex w-full flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-muted-foreground">{group.currency} balance</h3>
      </div>
      <p className={cn("text-[30px] font-semibold leading-tight", myBalance > 0 ? "text-primary" : myBalance < 0 ? "text-destructive" : "text-foreground")}>
        {myBalance > 0 ? `You are owed ${formatMoney(myBalance, group.currency)}` : myBalance < 0 ? `You owe ${formatMoney(-myBalance, group.currency)}` : "You are settled up"}
      </p>
      <div className="flex flex-col divide-y divide-border">
        {group.members.map((member) => (
          <MemberBalanceRow key={member.userId} member={member} currency={group.currency} />
        ))}
      </div>
      {group.suggestedTransfers.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-md bg-muted/40 px-3 py-2">
          <p className="text-xs text-muted-foreground">Suggested</p>
          {group.suggestedTransfers.map((transfer, index) => (
            <SuggestedTransferRow
              key={index}
              transfer={transfer}
              currency={group.currency}
              members={group.members}
              currentUserId={currentUserId}
              groupId={groupId}
              onSettled={onChanged}
            />
          ))}
        </div>
      )}
      {settlements.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-border pt-2">
          <p className="text-xs text-muted-foreground">Settled</p>
          {settlements.map((settlement) => (
            <SettlementHistoryRow
              key={settlement.id}
              settlement={settlement}
              groupId={groupId}
              onUndone={onChanged}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

export function BalancesSection({
  groupId,
  currentUserId,
  refreshKey,
}: {
  groupId: string;
  currentUserId: string | undefined;
  refreshKey: number;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [localRefreshKey, setLocalRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getMainGroupBalances(groupId), listSettlements(groupId)])
      .then(([balancesResult, settlementsResult]) => {
        if (active) {
          setState({ status: "ready", balances: balancesResult.balances, settlements: settlementsResult.settlements });
        }
      })
      .catch((err) => {
        if (!active) return;
        const message = err instanceof ApiError ? err.message : "Couldn't load balances. Try again.";
        setState({ status: "error", message });
      });
    return () => {
      active = false;
    };
  }, [groupId, refreshKey, localRefreshKey]);

  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Balances</h2>
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <Alert variant="destructive">
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  }

  if (state.balances.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Balances</h2>
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-10 text-center">
          <Scale className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No expenses yet, so there&apos;s nothing to balance.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold text-foreground">Balances</h2>
      {state.balances.every((group) => group.members.every((member) => member.netBalance === 0)) && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-5">
          <CheckCircle2 className="size-6 shrink-0 text-primary" />
          <div>
            <p className="font-semibold text-foreground">All settled up</p>
            <p className="text-sm text-muted-foreground">Everyone is square for now.</p>
          </div>
        </div>
      )}
      <div className="grid gap-6">
        {state.balances.map((group) => (
          <CurrencyBalanceCard
            key={group.currency}
            group={group}
            settlements={state.settlements.filter((s) => s.currency === group.currency)}
            currentUserId={currentUserId}
            groupId={groupId}
            onChanged={() => setLocalRefreshKey((key) => key + 1)}
          />
        ))}
      </div>
    </div>
  );
}
