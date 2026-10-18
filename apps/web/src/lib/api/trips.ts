import { apiFetch } from "./client";

export interface Trip {
  id: string;
  name: string;
  status: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface TripWithMemberCount extends Trip {
  memberCount: number;
}

export interface TripMembership {
  id: string;
  tripId: string;
  userId: string;
  permissions: "owner" | "member";
  createdAt: string;
}

export interface TripMemberWithUser {
  userId: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  permissions: "owner" | "member";
  joinedAt: string;
}

export interface TripDetail extends Trip {
  members: TripMemberWithUser[];
  memberCount: number;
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

export function getTrip(tripId: string): Promise<TripDetail> {
  return apiFetch<TripDetail>(`/trips/${tripId}`);
}

export function listTrips(): Promise<{ trips: TripWithMemberCount[] }> {
  return apiFetch<{ trips: TripWithMemberCount[] }>("/trips");
}

export function renameTrip(tripId: string, name: string): Promise<Trip> {
  return apiFetch<Trip>(`/trips/${tripId}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function deleteTrip(tripId: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/trips/${tripId}`, {
    method: "DELETE",
  });
}

export function removeMember(tripId: string, userId: string): Promise<{ removed: boolean }> {
  return apiFetch<{ removed: boolean }>(`/trips/${tripId}/members/${userId}`, {
    method: "DELETE",
  });
}

export function leaveTrip(tripId: string): Promise<{ left: boolean }> {
  return apiFetch<{ left: boolean }>(`/trips/${tripId}/leave`, {
    method: "POST",
  });
}
