import { describe, expect, it } from "bun:test";
import { app } from "@/app";

describe("GET /auth/google", () => {
  it("redirects to Google's OAuth consent screen and sets a state cookie", async () => {
    const response = await app.handle(
      new Request("http://localhost/auth/google", { redirect: "manual" }),
    );

    expect(response.status).toBe(302);

    const location = response.headers.get("location");
    expect(location).toContain("accounts.google.com");

    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain("tripsend_oauth_state");
  });
});

describe("GET /auth/google/callback", () => {
  it("rejects a callback with no state cookie", async () => {
    const response = await app.handle(
      new Request("http://localhost/auth/google/callback?code=abc&state=xyz"),
    );

    expect(response.status).toBe(400);
  });
});

describe("GET /auth/me", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(new Request("http://localhost/auth/me"));

    expect(response.status).toBe(401);
  });
});

describe("POST /auth/logout", () => {
  it("clears the session cookie and returns success", async () => {
    const response = await app.handle(
      new Request("http://localhost/auth/logout", { method: "POST" }),
    );
    const body = (await response.json()) as { success: boolean };

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
  });
});
