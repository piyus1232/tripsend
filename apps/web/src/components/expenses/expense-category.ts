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

export const CATEGORY_TONE: Record<ExpenseCategory, string> = {
  food: "bg-orange-500/10 text-orange-400",
  accommodation: "bg-sky-500/10 text-sky-400",
  transport: "bg-blue-500/10 text-blue-400",
  activities: "bg-violet-500/10 text-violet-400",
  shopping: "bg-pink-500/10 text-pink-400",
  other: "bg-muted text-muted-foreground",
};
