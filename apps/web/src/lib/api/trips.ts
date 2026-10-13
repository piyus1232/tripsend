import { apiFetch } from "./client";

export interface Trip {
  id: string;
  name: string;
  status: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface TripMembership {
  id: string;
  tripId: string;
  userId: string;
  permissions: "owner" | "member";
  createdAt: string;
}

export interface CreateTripResult {
  trip: Trip;
  membership: TripMembership;
}

export interface GeneratedInvite {
  id: string;
  tripId: string;
  expiresAt: string;
  maxUses: number | null;
  usesCount: number;
  createdAt: string;
}

export interface GenerateInviteResult {
  invite: GeneratedInvite;
  token: string;
}

export interface JoinViaInviteResult {
  tripId: string;
  membership: TripMembership;
  alreadyMember: boolean;
}

export function createTrip(name: string): Promise<CreateTripResult> {
  return apiFetch<CreateTripResult>("/trips", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function generateInvite(tripId: string): Promise<GenerateInviteResult> {
  return apiFetch<GenerateInviteResult>(`/trips/${tripId}/invites`, {
    method: "POST",
  });
}

export function joinViaInvite(token: string): Promise<JoinViaInviteResult> {
  return apiFetch<JoinViaInviteResult>("/invites/join", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}
