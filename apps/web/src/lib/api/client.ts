const API_URL = process.env.NEXT_PUBLIC_API_URL;

if (!API_URL) {
  throw new Error("NEXT_PUBLIC_API_URL is not set");
}

export type ApiResult<T> =
  | { success: true; data: T }
  | { success: false; error: { message: string; code?: string } };

export class ApiError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  const body = (await response.json().catch(() => null)) as ApiResult<T> | null;

  if (!response.ok || !body || body.success === false) {
    const message = body && body.success === false ? body.error.message : "Something went wrong";
    const code = body && body.success === false ? body.error.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  return body.data;
}
