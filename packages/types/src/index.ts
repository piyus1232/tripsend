export interface User {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

export type TripMemberRole = "owner" | "member";

export interface Trip {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  coverPhotoUrl: string | null;
  createdBy: string;
  createdAt: string;
}

export interface TripMember {
  tripId: string;
  userId: string;
  role: TripMemberRole;
  joinedAt: string;
}

export interface TripInvite {
  id: string;
  tripId: string;
  token: string;
  createdBy: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface Photo {
  id: string;
  tripId: string;
  uploadedBy: string;
  storagePath: string;
  takenAt: string | null;
  isDuplicateOf: string | null;
  createdAt: string;
}

export type ExpenseSplitType = "equal" | "unequal";

export interface Expense {
  id: string;
  tripId: string;
  description: string;
  amount: number;
  currency: string;
  paidBy: string;
  splitType: ExpenseSplitType;
  receiptPhotoId: string | null;
  spentAt: string | null;
  createdAt: string;
}

export interface ExpenseParticipant {
  expenseId: string;
  userId: string;
  shareAmount: number;
}
