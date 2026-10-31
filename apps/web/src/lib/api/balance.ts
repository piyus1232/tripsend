import { apiFetch } from "./client";

export interface MemberBalance {
  userId: string;
  name: string | null;
  email: string;
  totalPaid: number;
  totalShare: number;
  netBalance: number;
  // false for someone who paid/owed money while a member but has since left
  // the trip — their historical numbers still count.
  isCurrentMember: boolean;
}

export interface SuggestedTransfer {
  fromUserId: string;
  toUserId: string;
  amount: number;
}

export interface CurrencyBalances {
  currency: string;
  members: MemberBalance[];
  suggestedTransfers: SuggestedTransfer[];
}

export function getMainGroupBalances(groupId: string): Promise<{ balances: CurrencyBalances[] }> {
  return apiFetch<{ balances: CurrencyBalances[] }>(`/expense-groups/${groupId}/balances`);
}
