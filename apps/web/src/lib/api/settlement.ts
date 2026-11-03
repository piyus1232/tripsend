import { apiFetch } from "./client";
import type { ExpenseParticipant } from "./expense";

export interface Settlement {
  id: string;
  amount: number;
  currency: string;
  from: ExpenseParticipant;
  to: ExpenseParticipant;
  recordedBy: ExpenseParticipant;
  createdAt: string;
}

export interface RecordSettlementInput {
  fromUserId: string;
  toUserId: string;
  amount: number;
  currency: string;
}

export function recordSettlement(groupId: string, input: RecordSettlementInput): Promise<Settlement> {
  return apiFetch<Settlement>(`/expense-groups/${groupId}/settlements`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listSettlements(groupId: string): Promise<{ settlements: Settlement[] }> {
  return apiFetch<{ settlements: Settlement[] }>(`/expense-groups/${groupId}/settlements`);
}

export function deleteSettlement(groupId: string, settlementId: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/expense-groups/${groupId}/settlements/${settlementId}`, {
    method: "DELETE",
  });
}
