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
