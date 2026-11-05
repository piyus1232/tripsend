import { z } from "zod";
import { EXPENSE_CATEGORIES, MAX_EXPENSE_AMOUNT_MINOR_UNITS, MAX_EXPENSE_DESCRIPTION_LENGTH } from "@/lib/api/expense";

// Mirrors apps/api/src/routes/expense.routes.ts's expenseBody exactly, so a
// bad value is always caught here before it reaches the network.
export const expenseFormSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(MAX_EXPENSE_DESCRIPTION_LENGTH, `Description must be ${MAX_EXPENSE_DESCRIPTION_LENGTH} characters or fewer`),
  // Minor units (e.g. paise) — the dialog converts the typed decimal amount
  // into this before validating, same as what the API receives.
  amountMinorUnits: z
    .number()
    .int("Amount must be a whole number of minor units")
    .min(1, "Amount must be greater than 0")
    .max(
      MAX_EXPENSE_AMOUNT_MINOR_UNITS,
      `Amount can't exceed ${(MAX_EXPENSE_AMOUNT_MINOR_UNITS / 100).toLocaleString()}`,
    ),
  currency: z.string().regex(/^[A-Z]{3}$/, "Pick a valid currency"),
  category: z.enum(EXPENSE_CATEGORIES),
  paidByUserId: z.string().min(1, "Choose who paid"),
  expenseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date")
    .optional(),
});

export type ExpenseFormInput = z.infer<typeof expenseFormSchema>;
