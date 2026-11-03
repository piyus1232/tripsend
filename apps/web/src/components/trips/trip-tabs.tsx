"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useReadyTrip } from "@/components/trips/trip-provider";
import { listExpenseGroups } from "@/lib/api/expense-group";
import { listExpenses } from "@/lib/api/expense";
import { cn } from "@/lib/utils";

/** Overview / Expenses / Members, underlined like the design's tab bar. */
export function TripTabs({ tripId }: { tripId: string }) {
  const pathname = usePathname();
  const trip = useReadyTrip();
  const [expenseCount, setExpenseCount] = useState<number | null>(null);
  const base = `/trips/${tripId}`;

  useEffect(() => {
    let active = true;
    async function countExpenses() {
      const groups = await listExpenseGroups(tripId);
      const main = groups.groups.find((group) => group.isDefault);
      if (!main) return;
      let count = 0;
      let cursor: string | undefined;
      do {
        const page = await listExpenses(main.id, cursor);
        count += page.items.length;
        cursor = page.nextCursor ?? undefined;
      } while (cursor && active);
      if (active) setExpenseCount(count);
    }
    void countExpenses().catch(() => undefined);
    return () => { active = false; };
  }, [tripId, pathname]);

  const tabs = [
    { href: base, label: "Overview", count: null },
    { href: `${base}/expenses`, label: "Expenses", count: expenseCount },
    { href: `${base}/members`, label: "Members", count: trip.memberCount },
  ];

  return (
    <nav aria-label="Trip sections" className="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-border">
      {tabs.map((tab) => {
        const isActive = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "-mb-px flex shrink-0 items-center gap-2 border-b-2 py-3 text-sm transition-colors duration-150",
              isActive
                ? "border-primary font-semibold text-primary"
                : "border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
            {tab.count !== null && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{tab.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
