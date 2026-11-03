import { apiFetch } from "./client";

export interface Trip {
  id: string;
  name: string;
  status: "active" | "completed" | "archived";
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  currency: string;
  coverGradient: "teal" | "ocean" | "sunset" | "slate";
  coverMediaId: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface TripWithMemberCount extends Trip {
  memberCount: number;
  spending: Array<{ currency: string; amount: number }>;
  coverUrl: string | null;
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

export interface CreateTripInput {
  name: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  currency?: string;
  coverGradient?: Trip["coverGradient"];
}

export function createTrip(input: CreateTripInput): Promise<CreateTripResult> {
  return apiFetch<CreateTripResult>("/trips", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateTripDetails(tripId: string, details: Partial<Pick<Trip, "destination" | "startDate" | "endDate" | "currency" | "coverGradient" | "coverMediaId" | "status">>): Promise<Trip> {
  return apiFetch<Trip>(`/trips/${tripId}/details`, {
    method: "PATCH",
    body: JSON.stringify(details),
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
