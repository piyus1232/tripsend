"use client";

import { ArrowRight, Scale } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { getMainGroupBalances, type CurrencyBalances, type MemberBalance } from "@/lib/api/balance";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; balances: CurrencyBalances[] };

function MemberBalanceRow({ member, currency }: { member: MemberBalance; currency: string }) {
  const isSettled = member.netBalance === 0;
  const getsBack = member.netBalance > 0;

  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="flex items-center gap-1.5 truncate text-foreground">
        <span className="truncate">{member.name ?? member.email}</span>
        {!member.isCurrentMember && (
          <Badge variant="outline" className="shrink-0 text-[10px]">
            Left the trip
          </Badge>
        )}
      </span>
      <span
        className={cn(
          "shrink-0 font-medium",
          isSettled && "text-muted-foreground",
          getsBack && "text-emerald-600 dark:text-emerald-400",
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

function CurrencyBalanceCard({ group }: { group: CurrencyBalances }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-foreground">{group.currency}</h3>
      </div>
      <div className="flex flex-col divide-y divide-border">
        {group.members.map((member) => (
          <MemberBalanceRow key={member.userId} member={member} currency={group.currency} />
        ))}
      </div>
      {group.suggestedTransfers.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-md bg-muted/40 px-3 py-2">
          <p className="text-xs text-muted-foreground">Suggested</p>
          {group.suggestedTransfers.map((transfer, index) => {
            const from = group.members.find((m) => m.userId === transfer.fromUserId);
            const to = group.members.find((m) => m.userId === transfer.toUserId);
            return (
              <p key={index} className="flex items-center gap-1.5 text-sm text-foreground">
                <span className="truncate">{from?.name ?? from?.email ?? "Someone"}</span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{to?.name ?? to?.email ?? "someone"}</span>
                <span className="ml-auto shrink-0 font-medium">{formatMoney(transfer.amount, group.currency)}</span>
              </p>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function BalancesSection({ groupId, refreshKey }: { groupId: string; refreshKey: number }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    getMainGroupBalances(groupId)
      .then((result) => {
        if (active) setState({ status: "ready", balances: result.balances });
      })
      .catch((err) => {
        if (!active) return;
        const message = err instanceof ApiError ? err.message : "Couldn't load balances. Try again.";
        setState({ status: "error", message });
      });
    return () => {
      active = false;
    };
  }, [groupId, refreshKey]);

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
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-foreground">Balances</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {state.balances.map((group) => (
          <CurrencyBalanceCard key={group.currency} group={group} />
        ))}
      </div>
    </div>
  );
}
