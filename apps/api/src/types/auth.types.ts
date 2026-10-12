export interface GoogleIdTokenClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

export interface SessionTokenPayload {
  sub: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}
