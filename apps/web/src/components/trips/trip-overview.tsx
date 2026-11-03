"use client";

import { Activity, ImageIcon, Receipt, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { TripMediaSection } from "@/components/media/trip-media-section";
import { EmptyState } from "@/components/shell/empty-state";
import { PageHeader } from "@/components/shell/page-header";
import { StatCard } from "@/components/shell/stat-card";
import { useReadyTrip, useTrip } from "@/components/trips/trip-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { getMainGroupBalances, type CurrencyBalances } from "@/lib/api/balance";
import { listExpenseGroups } from "@/lib/api/expense-group";
import { listExpenses, type ExpenseWithParticipants } from "@/lib/api/expense";
import { listTripMedia, type TripMedia } from "@/lib/api/media";
import { formatMoney, formatRelativeTime } from "@/lib/format";

type Summary = {
  expenses: ExpenseWithParticipants[];
  media: TripMedia[];
  balances: CurrencyBalances[];
};

export function TripOverview() {
  const trip = useReadyTrip();
  const { currentUserId, isTripOwner } = useTrip();
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const [groupsResult, mediaResult] = await Promise.all([listExpenseGroups(trip.id), listTripMedia(trip.id)]);
      const main = groupsResult.groups.find((group) => group.isDefault);
      const expenses: ExpenseWithParticipants[] = [];
      let balances: CurrencyBalances[] = [];
      if (main) {
        let cursor: string | undefined;
        do {
          const page = await listExpenses(main.id, cursor);
          expenses.push(...page.items);
          cursor = page.nextCursor ?? undefined;
        } while (cursor && active);
        balances = (await getMainGroupBalances(main.id)).balances;
      }
      if (active) setSummary({ expenses, media: mediaResult.media, balances });
    }
    void load().catch(() => { if (active) setSummary({ expenses: [], media: [], balances: [] }); });
    return () => { active = false; };
  }, [trip.id]);

  const totals = new Map<string, number>();
  for (const expense of summary?.expenses ?? []) {
    totals.set(expense.currency, (totals.get(expense.currency) ?? 0) + expense.amount);
  }
  const myBalances = summary?.balances.map((group) => ({
    currency: group.currency,
    amount: group.members.find((member) => member.userId === currentUserId)?.netBalance ?? 0,
  })) ?? [];

  const activity = [
    ...(summary?.expenses ?? []).map((expense) => ({
      id: `expense-${expense.id}`,
      at: expense.createdAt,
      icon: Receipt,
      text: `${expense.createdBy.name ?? expense.createdBy.email} added ${expense.description} ${formatMoney(expense.amount, expense.currency)}`,
    })),
    ...(summary?.media ?? []).map((item) => ({
      id: `media-${item.id}`,
      at: item.createdAt,
      icon: ImageIcon,
      text: `${trip.members.find((member) => member.userId === item.uploaderUserId)?.name ?? "A member"} uploaded ${item.originalFilename}`,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 5);

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-6">
        <PageHeader level="section" title="At a glance" />
        <div className="grid gap-6 sm:grid-cols-3">
          <StatCard icon={Wallet} tone="teal" label="Total spent" value={summary ? (totals.size ? Array.from(totals, ([currency, amount]) => <span key={currency} className="mr-2 inline-block">{formatMoney(amount, currency)}</span>) : "—") : <Skeleton className="h-7 w-24" />} />
          <StatCard icon={Activity} tone="indigo" label="Your balance" value={summary ? (myBalances.length ? myBalances.map(({ currency, amount }) => <span key={currency} className="mr-2 inline-block">{amount < 0 ? "Owe " : amount > 0 ? "Owed " : "Settled "}{amount !== 0 && formatMoney(Math.abs(amount), currency)}</span>) : "All settled") : <Skeleton className="h-7 w-24" />} />
          <StatCard icon={ImageIcon} tone="sky" label="Photos and videos" value={summary ? summary.media.length : <Skeleton className="h-7 w-12" />} />
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <PageHeader level="section" title="Recent activity" />
        {!summary ? <Skeleton className="h-32 w-full rounded-xl" /> : activity.length === 0 ? (
          <EmptyState icon={Activity} title="No activity yet" description="Add an expense or upload a photo to get things started." className="py-10" />
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {activity.map((item) => {
              const Icon = item.icon;
              return <div key={item.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" /></span>
                <span className="min-w-0 flex-1 truncate text-foreground">{item.text}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeTime(item.at)}</span>
              </div>;
            })}
          </div>
        )}
      </section>

      <TripMediaSection tripId={trip.id} currentUserId={currentUserId} isTripOwner={isTripOwner} />
    </div>
  );
}
