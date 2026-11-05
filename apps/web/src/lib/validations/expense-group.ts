import { z } from "zod";

// Mirrors apps/api/src/routes/expense-group.routes.ts's name field (used for
// both create and rename — the backend accepts the same bounds for both).
export const expenseGroupNameSchema = z
  .string()
  .trim()
  .min(1, "Group name is required")
  .max(100, "Group name must be 100 characters or fewer");
