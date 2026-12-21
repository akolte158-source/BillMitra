import { createMiddleware } from "hono/factory";
import bcrypt from "bcryptjs";
import type { Env } from "../index";

export type Session = { sub: string; businessId: string; storeId: string | null; role: string; exp: number; jti: string };

export const requireSession = createMiddleware<{ Bindings: Env; Variables: { session: Session } }>(async (c, next) => {
  if (
    c.req.path === "/api/auth/login" ||
    c.req.path === "/api/auth/register" ||
    c.req.path === "/api/auth/resend-verification" ||
    c.req.path === "/api/auth/verify-email" ||
    c.req.path === "/api/auth/forgot-password" ||
    c.req.path === "/api/auth/reset-password" ||
    c.req.path === "/api/auth/setup" ||
    c.req.path === "/api/auth/setup-status" ||
    c.req.path === "/api/health" ||
    c.req.path === "/api/v1/health" ||
    c.req.path === "/api/payments/webhooks/razorpay"
  ) return next();
  const cookieToken = c.req.header("Cookie")?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("__Host-kolte_session="))
    ?.slice("__Host-kolte_session=".length);
  const token = cookieToken ?? c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
  const secret = c.env.SESSION_SECRET;
  if (!token || !secret || secret.length < 32) {
    c.header("Set-Cookie", "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return c.json({ error: "Authentication required." }, 401);
  }
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra) {
    c.header("Set-Cookie", "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return c.json({ error: "Invalid session." }, 401);
  }
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const supplied = Uint8Array.from(signature.match(/.{2}/g) ?? [], (part) => parseInt(part, 16));
  const valid = await crypto.subtle.verify("HMAC", key, supplied, new TextEncoder().encode(encoded));
  if (!valid) {
    c.header("Set-Cookie", "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return c.json({ error: "Invalid session." }, 401);
  }
  let session: Session;
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    session = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)))) as Session;
  } catch {
    c.header("Set-Cookie", "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return c.json({ error: "Invalid session." }, 401);
  }
  if (!session.sub || !session.businessId || !session.storeId || !session.jti || session.exp <= Date.now() / 1000) {
    c.header("Set-Cookie", "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return c.json({ error: "Session expired or incomplete." }, 401);
  }
  const activeSession = await c.env.DB.prepare(
    "SELECT 1 AS active FROM auth_sessions WHERE id = ? AND user_id = ? AND expires_at > ? AND revoked_at IS NULL",
  ).bind(session.jti, session.sub, Date.now()).first<{ active: number }>();
  if (!activeSession) {
    c.header("Set-Cookie", "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return c.json({ error: "Session is no longer active. Please sign in again." }, 401);
  }
  c.set("session", session);
  await next();
});

export async function verifyPassword(password: string, encoded: string) {
  if (/^\$2[aby]\$\d\d\$/.test(encoded)) return bcrypt.compare(password, encoded);
  const [saltHex, hashHex, iterationsValue] = encoded.split("$");
  const iterations = Number(iterationsValue);
  if (!saltHex || !hashHex || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) return false;
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], (part) => parseInt(part, 16));
  const expected = Uint8Array.from(hashHex.match(/.{2}/g) ?? [], (part) => parseInt(part, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, expected.length * 8);
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  actual.forEach((value, index) => mismatch |= value ^ expected[index]);
  return mismatch === 0;
}

export async function hashPassword(password: string) {
  if (password.length < 12) throw new RangeError("Password must contain at least 12 characters.");
  if (new TextEncoder().encode(password).length > 72) throw new RangeError("Password must not exceed bcrypt's 72-byte limit.");
  return bcrypt.hash(password, 12);
}
