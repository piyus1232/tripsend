const PENDING_REDIRECT_KEY = "tripsend:pending-redirect";

export function setPendingRedirect(path: string): void {
  sessionStorage.setItem(PENDING_REDIRECT_KEY, path);
}

export function consumePendingRedirect(): string | null {
  const path = sessionStorage.getItem(PENDING_REDIRECT_KEY);
  if (path) {
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
  }
  return path;
}
