import { apiFetch } from "./client";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export interface Me {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

export function getMe(): Promise<Me> {
  return apiFetch<Me>("/auth/me");
}

export function logout(): Promise<{ loggedOut: boolean }> {
  return apiFetch<{ loggedOut: boolean }>("/auth/logout", { method: "POST" });
}

export function googleSignInUrl(): string {
  return `${API_URL}/auth/google`;
}
