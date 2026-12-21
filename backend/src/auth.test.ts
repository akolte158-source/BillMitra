import { describe, expect, it } from "vitest";
import app, { type Env } from "./index";
import { hashPassword, verifyPassword } from "./security/session";

function authEnvironment(user: Record<string, unknown>) {
  let sessionActive = false;
  const db = {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async first() {
          if (/FROM\s+"?users"?/i.test(query)) return user;
          if (/FROM\s+auth_sessions/i.test(query)) return sessionActive ? { active: 1 } : null;
          return null;
        },
        async raw() {
          if (/FROM\s+"?users"?/i.test(query) && /password_hash/i.test(query)) {
            return [[user.id, user.business_id, user.store_id, user.name, user.email, user.password_hash,
              user.email_verified_at ?? null, user.role, user.active, user.created_at, user.updated_at]];
          }
          if (/FROM\s+"?users"?/i.test(query)) return [[user.id, user.name, user.email, user.role]];
          return [];
        },
        async all() {
          return { results: [] };
        },
        async run() {
          if (/INSERT INTO auth_sessions/i.test(query)) sessionActive = true;
          if (/UPDATE auth_sessions SET revoked_at/i.test(query)) sessionActive = false;
          return { meta: { changes: 1 }, success: true };
        },
      };
      return statement;
    },
    async batch() {
      return [];
    },
  } as unknown as D1Database;
  const cache = {
    get: async () => null,
    put: async () => undefined,
    delete: async () => undefined,
  } as unknown as KVNamespace;
  return {
    env: { DB: db, CACHE: cache, SESSION_SECRET: "test-session-secret-that-is-long-enough", APP_ORIGIN: "https://billmitra-lm54.onrender.com" } as Env,
  };
}

function registrationEnvironment() {
  const registeredUsers = new Map<string, Record<string, unknown>>();
  const cacheValues = new Map<string, string>();
  const db = {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async raw() {
          if (!/FROM\s+"?users"?/i.test(query)) return [];
          const user = [...registeredUsers.values()].find((candidate) =>
            String(candidate.email).toLowerCase() === String(params[0]).toLowerCase());
          if (!user) return [];
          if (/password_hash/i.test(query)) {
            return [[user.id, user.business_id, user.store_id, user.name, user.email, user.password_hash,
              user.email_verified_at ?? null, user.role, user.active, user.created_at, user.updated_at]];
          }
          return [[user.id]];
        },
        async first() {
          return null;
        },
        async all() {
          return { results: [] };
        },
        async run() {
          if (/INSERT INTO users/i.test(query)) {
            const [id, businessId, storeId, name, email, passwordHash, createdAt, updatedAt] = params;
            registeredUsers.set(String(email), {
              id, business_id: businessId, store_id: storeId, name, email, password_hash: passwordHash,
              role: "owner", active: 1, created_at: createdAt, updated_at: updatedAt,
            });
          }
          return { meta: { changes: 1 }, success: true };
        },
      };
      return statement;
    },
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      for (const statement of statements) await statement.run();
      return [];
    },
  } as unknown as D1Database;
  const cache = {
    get: async (key: string) => cacheValues.get(key) ?? null,
    put: async (key: string, value: string) => { cacheValues.set(key, value); },
    delete: async (key: string) => { cacheValues.delete(key); },
  } as unknown as KVNamespace;
  return {
    env: { DB: db, CACHE: cache, SESSION_SECRET: "test-session-secret-that-is-long-enough", APP_ORIGIN: "https://billmitra-lm54.onrender.com" } as Env,
    registeredUsers,
  };
}

async function passwordResetEnvironment(token: string) {
  const tokenHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  const user = {
    id: "reset-user",
    email_verified_at: Date.now(),
    password_hash: await hashPassword("old secure password 123"),
  };
  let usedAt: number | null = null;
  let claimId: string | null = null;
  const db = {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async first() {
          if (/FROM password_reset_tokens/i.test(query) && params[0] === tokenHash && usedAt === null) {
            return { user_id: user.id };
          }
          return null;
        },
        async run() {
          if (/UPDATE password_reset_tokens SET used_at/i.test(query) && params[2] === tokenHash && usedAt === null) {
            usedAt = Number(params[0]);
            claimId = String(params[1]);
            return { meta: { changes: 1 } };
          }
          if (/UPDATE users SET password_hash/i.test(query) && params[2] === user.id && params[4] === claimId) {
            user.password_hash = String(params[0]);
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
      return statement;
    },
    async batch(statements: Array<{ run: () => Promise<{ meta: { changes: number } }> }>) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  } as unknown as D1Database;
  return {
    user,
    env: { DB: db, SESSION_SECRET: "test-session-secret-that-is-long-enough", APP_ORIGIN: "https://billmitra-lm54.onrender.com" } as Env,
  };
}

describe("cookie authentication flow", () => {
  it("validates and stores public contact inquiries", async () => {
    const { env } = registrationEnvironment();
    const invalid = await app.request("/api/contact-inquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName: "A", email: "bad", phone: "x", subject: "", message: "short" }),
    }, env);
    expect(invalid.status).toBe(400);

    const valid = await app.request("/api/contact-inquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Test Customer",
        businessName: "Test Store",
        email: "test.customer@example.com",
        phone: "9691889878",
        subject: "BillMitra demo",
        businessType: "Retail",
        message: "Please share information about BillMitra.",
      }),
    }, env);
    expect(valid.status).toBe(201);
    expect(await valid.json()).toMatchObject({ message: expect.stringContaining("submitted successfully") });
  });

  it("creates a bcrypt-backed account and rejects duplicate email registration", async () => {
    const { env, registeredUsers } = registrationEnvironment();
    const payload = { fullName: "New Account", email: "New.User@example.com", password: "correct horse battery staple" };
    const register = () => app.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, env);
    const created = await register();
    expect(created.status).toBe(201);
    const body = await created.json() as { registered?: boolean };
    expect(body.registered).toBe(true);
    const stored = [...registeredUsers.values()][0];
    expect(stored.email).toBe("new.user@example.com");
    expect(stored.password_hash).toMatch(/^\$2[aby]\$12\$/);
    expect(stored.password_hash).not.toBe(payload.password);
    expect((await register()).status).toBe(409);
  });

  it("logs in with a persistent HttpOnly cookie, protects session access, and revokes it on logout", async () => {
    const passwordHash = await hashPassword("correct horse battery staple");
    const { env } = authEnvironment({
      id: "user-1",
      business_id: "business-1",
      store_id: "store-1",
      name: "Test User",
      email: "test@example.com",
      password_hash: passwordHash,
      role: "owner",
      active: 1,
      created_at: Date.now(),
      updated_at: Date.now(),
    });

    const invalidLogin = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "incorrect password" }),
    }, env);
    expect(invalidLogin.status).toBe(401);

    const anonymous = await app.request("/api/auth/session", {}, env);
    expect(anonymous.status).toBe(401);

    const login = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.com", password: "correct horse battery staple", rememberMe: true }),
    }, env);
    expect(login.status).toBe(200);
    const cookieHeader = login.headers.get("Set-Cookie") ?? "";
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("Secure");
    expect(cookieHeader).toContain("SameSite=Lax");
    expect(cookieHeader).toContain("Max-Age=2592000");
    expect(await login.json()).not.toHaveProperty("token");
    const cookie = cookieHeader.split(";")[0];

    const session = await app.request("/api/auth/session", { headers: { Cookie: cookie } }, env);
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({ authenticated: true });

    const logout = await app.request("/api/auth/logout", { method: "POST", headers: { Cookie: cookie } }, env);
    expect(logout.status).toBe(200);
    expect(logout.headers.get("Set-Cookie")).toContain("Max-Age=0");

    const protectedRequest = await app.request("/api/auth/session", { headers: { Cookie: cookie } }, env);
    expect(protectedRequest.status).toBe(401);
  });

  it("uses a reset token once and stores only a newly hashed password", async () => {
    const resetToken = "single-use-reset-token";
    const { env, user } = await passwordResetEnvironment(resetToken);
    const reset = () => app.request("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: resetToken, password: "new secure password 456" }),
    }, env);
    const response = await reset();
    expect(response.status).toBe(200);
    expect(user.password_hash).not.toBe("new secure password 456");
    await expect(verifyPassword("new secure password 456", user.password_hash)).resolves.toBe(true);
    expect((await reset()).status).toBe(400);
  });
});
