import type { TripInviteRow, TripMemberRow, TripRow } from "@/models";

export type {
  NewTripInviteRow,
  NewTripMemberRow,
  NewTripRow,
  TripInviteRow,
  TripMemberRow,
  TripRow,
} from "@/models";

export interface CreateTripResult {
  trip: TripRow;
  membership: TripMemberRow;
}

export interface GenerateInviteResult {
  invite: Pick<
    TripInviteRow,
    "id" | "tripId" | "expiresAt" | "maxUses" | "usesCount" | "createdAt"
  >;
  token: string;
}

export interface JoinViaInviteResult {
  tripId: string;
  membership: TripMemberRow;
  alreadyMember: boolean;
}

export interface TripMemberWithUser {
  userId: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  permissions: "owner" | "member";
  joinedAt: Date;
}

export interface TripDetail extends TripRow {
  members: TripMemberWithUser[];
  memberCount: number;
}
