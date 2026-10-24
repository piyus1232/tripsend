export type {
  ExpenseGroupMemberRow,
  ExpenseGroupRow,
  NewExpenseGroupMemberRow,
  NewExpenseGroupRow,
} from "@/models";

export interface ExpenseGroupMemberSummary {
  userId: string;
  name: string | null;
  email: string;
}
