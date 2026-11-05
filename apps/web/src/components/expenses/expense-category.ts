import {
  BedDouble,
  Car,
  MoreHorizontal,
  ShoppingBag,
  Ticket,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { ExpenseCategory } from "@/lib/api/expense";

export const CATEGORY_ICON: Record<ExpenseCategory, LucideIcon> = {
  food: Utensils,
  accommodation: BedDouble,
  transport: Car,
  activities: Ticket,
  shopping: ShoppingBag,
  other: MoreHorizontal,
};

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  food: "Food",
  accommodation: "Accommodation",
  transport: "Transport",
  activities: "Activities",
  shopping: "Shopping",
  other: "Other",
};

// One mapping drives both this chip color and the spending-chart donut/legend
// (see CATEGORY_CHART_COLOR below) so the same category never renders two
// different colors depending on which screen you're looking at.
export const CATEGORY_TONE: Record<ExpenseCategory, string> = {
  food: "bg-chart-4/10 text-chart-4",
  accommodation: "bg-chart-3/10 text-chart-3",
  transport: "bg-chart-2/10 text-chart-2",
  activities: "bg-chart-1/10 text-chart-1",
  shopping: "bg-chart-5/10 text-chart-5",
  other: "bg-muted text-muted-foreground",
};

export const CATEGORY_CHART_COLOR: Record<ExpenseCategory, string> = {
  food: "var(--chart-4)",
  accommodation: "var(--chart-3)",
  transport: "var(--chart-2)",
  activities: "var(--chart-1)",
  shopping: "var(--chart-5)",
  other: "var(--muted-foreground)",
};
