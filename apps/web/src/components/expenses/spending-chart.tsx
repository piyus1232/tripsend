"use client";

import { useState } from "react";
import { CATEGORY_LABEL } from "@/components/expenses/expense-category";
import type { ExpenseCategory, ExpenseWithParticipants } from "@/lib/api/expense";
import { formatMoney } from "@/lib/format";

const COLORS: Record<ExpenseCategory, string> = {
  food: "#FB923C",
  accommodation: "#38BDF8",
  transport: "#60A5FA",
  activities: "#A78BFA",
  shopping: "#F472B6",
  other: "#94A3B8",
};

export function SpendingChart({ expenses }: { expenses: ExpenseWithParticipants[] }) {
  const currencies = Array.from(new Set(expenses.map((expense) => expense.currency)));
  const [selected, setSelected] = useState<string | null>(null);
  const currency = selected && currencies.includes(selected) ? selected : currencies[0];
  const amounts = new Map<ExpenseCategory, number>();
  for (const expense of expenses) {
    if (expense.currency !== currency) continue;
    amounts.set(expense.category, (amounts.get(expense.category) ?? 0) + expense.amount);
  }
  const total = Array.from(amounts.values()).reduce((sum, value) => sum + value, 0);
  const segments = Array.from(amounts.entries()).reduce<{ stops: string[]; offset: number }>(
    (result, [category, amount]) => {
      const end = result.offset + amount / total * 100;
      return {
        stops: [...result.stops, `${COLORS[category]} ${result.offset}% ${end}%`],
        offset: end,
      };
    },
    { stops: [], offset: 0 },
  ).stops;

  return (
    <section className="flex h-full flex-col gap-5 rounded-xl border border-border bg-card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Spending by category</h2>
        {currencies.length > 1 && <select aria-label="Chart currency" value={currency} onChange={(event) => setSelected(event.target.value)} className="rounded-md border border-border bg-background px-2 py-1 text-xs">{currencies.map((code) => <option key={code}>{code}</option>)}</select>}
      </div>
      {!total ? <p className="text-sm text-muted-foreground">No spending to chart yet.</p> : <>
        <div className="relative mx-auto size-44 rounded-full" style={{ backgroundImage: `conic-gradient(${segments.join(", ")})` }} role="img" aria-label={`Spending categories in ${currency}`}>
          <div className="absolute inset-8 flex flex-col items-center justify-center rounded-full bg-card text-center">
            <span className="text-xs text-muted-foreground">Total</span>
            <span className="text-base font-semibold">{formatMoney(total, currency!)}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          {Array.from(amounts, ([category, amount]) => <div key={category} className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: COLORS[category] }} />
            <span className="truncate text-muted-foreground">{CATEGORY_LABEL[category]}</span>
            <span className="ml-auto font-medium text-foreground">{Math.round(amount / total * 100)}%</span>
          </div>)}
        </div>
      </>}
    </section>
  );
}
