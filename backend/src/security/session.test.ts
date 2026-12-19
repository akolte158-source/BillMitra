import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { requireSession, type Session } from "./session";
import type { Env } from "../index";

const secret = "test-session-secret-that-is-long-enough";

async function createToken(session: Record<string, unknown>) {
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(session))))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  const signatureHex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${encoded}.${signatureHex}`;
}

function createTestApp(isSessionActive: () => boolean) {
  const db = {
    prepare: () => ({
      bind: () => ({
        first: async () => isSessionActive() ? { active: 1 } : null,
      }),
    }),
  } as unknown as D1Database;
  const app = new Hono<{ Bindings: Env; Variables: { session: Session } }>();
  app.use("*", requireSession);
  app.get("/protected", (c) => c.json({ authenticated: true }));
  return { app, env: { DB: db, SESSION_SECRET: secret } as unknown as Env };
}

describe("session authentication", () => {
  it("rejects a signed token after its server-side session is revoked", async () => {
    let active = true;
    const { app, env } = createTestApp(() => active);
    const token = await createToken({
      sub: "user-1",
      businessId: "business-1",
      storeId: "store-1",
      role: "owner",
      exp: Math.floor(Date.now() / 1000) + 60,
      jti: "session-1",
    });
    const request = () => app.request("/protected", {
      headers: { Cookie: `__Host-kolte_session=${token}` },
    }, env);
    expect((await request()).status).toBe(200);
    active = false;
    expect((await request()).status).toBe(401);
  });
});
