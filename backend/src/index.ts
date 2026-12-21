import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq, sql } from "drizzle-orm";
import { customers, invoices, payments, paymentWebhookEvents, products, users } from "./db/schema";
import { hashPassword, requireSession, type Session, verifyPassword } from "./security/session";
import transactionsApi from "./transactions";
import accountingApi from "./accounting";

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  CACHE: KVNamespace;
  APP_ORIGIN: string;
  SESSION_SECRET: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  RAZORPAY_KEY_ID: string;
  RAZORPAY_KEY_SECRET: string;
  RAZORPAY_WEBHOOK_SECRET: string;
}

type Variables = { session: Session };
type AppContext = Context<{ Bindings: Env; Variables: Variables }>;
const app = new Hono<{ Bindings: Env; Variables: Variables }>();
const maxProductImages = 5;
const maxProductImageBytes = 5 * 1024 * 1024;
const productImageTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

app.use("/api/*", cors({ origin: (origin, c) => origin === c.env.APP_ORIGIN ? origin : null, credentials: true, allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key"], allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] }));
const healthCheck = async (c: AppContext) => {
  try {
    const result = await c.env.DB.prepare("SELECT 1 AS connected").first<{ connected: number }>();
    if (result?.connected !== 1) {
      console.error("D1 health check did not return the expected result.");
      return c.json({ status: "degraded", database: { status: "unavailable" } }, 503);
    }
    return c.json({ status: "ok", database: { status: "connected" } });
  } catch (cause) {
    console.error("D1 health check failed.", cause);
    return c.json({ status: "degraded", database: { status: "unavailable" } }, 503);
  }
};
app.get("/api/health", healthCheck);
app.get("/api/v1/health", healthCheck);
app.use("/api/*", async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method) || c.req.path === "/api/payments/webhooks/razorpay") return next();
  const origin = c.req.header("Origin");
  if (origin && origin !== c.env.APP_ORIGIN) return c.json({ error: "Request origin is not allowed." }, 403);
  await next();
});

app.post("/api/auth/login", async (c) => {
  const body = await c.req.json<{ email?: string; password?: string; rememberMe?: boolean }>();
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email) || typeof body.password !== "string" || !body.password || body.password.length > 256) {
    return c.json({ error: "Enter a valid email address and password." }, 400);
  }
  const rateKey = await loginRateKey(c.req.header("CF-Connecting-IP") ?? "unknown", email);
  const attempts = Number(await c.env.CACHE.get(rateKey) ?? "0");
  if (attempts >= 8) return c.json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
  const db = drizzle(c.env.DB);
  const user = await db.select().from(users).where(sql`${users.email} = ${email} COLLATE NOCASE`).get();
  if (!user || !user.active || !(await verifyPassword(body.password, user.passwordHash))) {
    await c.env.CACHE.put(rateKey, String(attempts + 1), { expirationTtl: 900 });
    return c.json({ error: "Invalid email or password." }, 401);
  }
  await c.env.CACHE.delete(rateKey);
  if (!user.passwordHash.startsWith("$2") && new TextEncoder().encode(body.password).length <= 72) {
    await c.env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
      .bind(await hashPassword(body.password), Date.now(), user.id).run();
  }
  const rememberMe = body.rememberMe === true;
  const session = await createSession(c.env.DB, user, c.env.SESSION_SECRET, rememberMe);
  c.header("Set-Cookie", sessionCookie(session.token, session.maxAge));
  return c.json({ authenticated: true, user: { id: user.id, name: user.name, role: user.role, businessId: user.businessId, storeId: user.storeId } });
});

app.post("/api/auth/register", async (c) => {
  const body = await c.req.json<{ fullName?: string; email?: string; password?: string }>();
  const fullName = body.fullName?.trim() ?? "";
  const email = normalizeEmail(body.email);
  if (fullName.length < 2 || fullName.length > 120 || !isValidEmail(email) ||
      typeof body.password !== "string" || body.password.length < 12 || new TextEncoder().encode(body.password).length > 72) {
    return c.json({ error: "Enter a full name, valid email, and a password of 12 or more characters (maximum 72 UTF-8 bytes)." }, 400);
  }
  const registrationKey = `auth:register:${await loginRateKey(c.req.header("CF-Connecting-IP") ?? "unknown", email)}`;
  if (!(await allowAttempt(c.env, registrationKey, 5, 3600))) {
    return c.json({ error: "Too many registration attempts. Try again later." }, 429);
  }
  const existing = await drizzle(c.env.DB).select({ id: users.id }).from(users).where(sql`${users.email} = ${email} COLLATE NOCASE`).get();
  if (existing) return c.json({ error: "An account with this email already exists." }, 409);

  const businessId = crypto.randomUUID();
  const storeId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const now = Date.now();
  const passwordHash = await hashPassword(body.password);
  try {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO businesses (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)")
        .bind(businessId, `${fullName}'s Business`, now, now),
      c.env.DB.prepare("INSERT INTO stores (id, business_id, name, created_at, updated_at) VALUES (?, ?, 'Main Store', ?, ?)")
        .bind(storeId, businessId, now, now),
      c.env.DB.prepare("INSERT INTO users (id, business_id, store_id, name, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'owner', ?, ?)")
        .bind(userId, businessId, storeId, fullName, email, passwordHash, now, now),
      c.env.DB.prepare("INSERT INTO accounts (id, business_id, account_code, name, account_type) VALUES (?, ?, 'RAZORPAY_CLEARING', 'Razorpay Clearing', 'asset')")
        .bind(crypto.randomUUID(), businessId),
      c.env.DB.prepare("INSERT INTO accounts (id, business_id, account_code, name, account_type) VALUES (?, ?, 'ACCOUNTS_RECEIVABLE', 'Accounts Receivable', 'asset')")
        .bind(crypto.randomUUID(), businessId),
      c.env.DB.prepare("INSERT INTO warehouses (id, business_id, store_id, name) VALUES (?, ?, ?, 'Main Warehouse')")
        .bind(crypto.randomUUID(), businessId, storeId),
    ]);
  } catch (cause) {
    if (cause instanceof Error && /UNIQUE constraint failed: users\.email|UNIQUE constraint failed: index 'users_email_ci_unique_idx'/i.test(cause.message)) {
      return c.json({ error: "An account with this email already exists." }, 409);
    }
    throw cause;
  }

  let verificationEmailSent = false;
  const emailConfigured = Boolean(c.env.RESEND_API_KEY && c.env.EMAIL_FROM);
  if (emailConfigured) {
    const verification = await createEmailVerification(c.env.DB, userId);
    try {
      await sendEmail(c.env, email, "Verify your BillMitra email",
        `<p>Hello ${escapeHtml(fullName)},</p><p><a href="${new URL("/verify-email", c.env.APP_ORIGIN)}?token=${encodeURIComponent(verification.token)}">Verify your email address</a></p><p>This link expires in 24 hours.</p>`);
      verificationEmailSent = true;
    } catch (cause) {
      console.error("Email verification delivery failed", cause);
    }
  }
  return c.json({
    registered: true,
    verificationEmailSent,
    message: verificationEmailSent
      ? "Account created. Check your email to verify your address."
      : emailConfigured
        ? "Account created, but the verification email could not be sent. Use the resend link to try again."
        : "Account created. Email delivery is not configured; verification and password recovery require email setup.",
  }, 201);
});

app.post("/api/auth/verify-email", async (c) => {
  const body = await c.req.json<{ token?: string }>();
  if (!body.token) return c.json({ error: "Verification token is required." }, 400);
  const tokenHash = await sha256Hex(body.token);
  const now = Date.now();
  const result = await c.env.DB.prepare(
    "SELECT tokens.user_id, tokens.used_at, users.email_verified_at FROM email_verification_tokens AS tokens JOIN users ON users.id = tokens.user_id WHERE tokens.token_hash = ? AND tokens.expires_at > ?",
  ).bind(tokenHash, now).first<{ user_id: string; used_at: number | null; email_verified_at: number | null }>();
  if (!result) return c.json({ error: "This verification link is invalid or has expired." }, 400);
  if (result.used_at !== null && result.email_verified_at !== null) {
    return c.json({ verified: true, message: "Email verified. You can now sign in." });
  }
  if (result.used_at !== null) return c.json({ error: "This verification link has already been used." }, 400);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?")
      .bind(now, now, result.user_id),
    c.env.DB.prepare("UPDATE email_verification_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL")
      .bind(now, tokenHash),
  ]);
  return c.json({ verified: true, message: "Email verified. You can now sign in." });
});

app.post("/api/auth/resend-verification", async (c) => {
  const body = await c.req.json<{ email?: string }>();
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) return c.json({ error: "Enter a valid email address." }, 400);
  if (!c.env.RESEND_API_KEY || !c.env.EMAIL_FROM) return c.json({ error: "Email verification is not configured. Contact your administrator." }, 503);
  const limitKey = `auth:verify:${await loginRateKey(c.req.header("CF-Connecting-IP") ?? "unknown", email)}`;
  if (!(await allowAttempt(c.env, limitKey, 3, 600))) return c.json({ error: "Too many verification requests. Try again in 10 minutes." }, 429);
  const user = await drizzle(c.env.DB).select().from(users).where(sql`${users.email} = ${email} COLLATE NOCASE`).get();
  if (user?.active && !user.emailVerifiedAt) {
    const verification = await createEmailVerification(c.env.DB, user.id);
    try {
      await sendEmail(c.env, email, "Verify your BillMitra email",
        `<p>Hello ${escapeHtml(user.name)},</p><p><a href="${new URL("/verify-email", c.env.APP_ORIGIN)}?token=${encodeURIComponent(verification.token)}">Verify your email address</a></p><p>This link expires in 24 hours.</p>`);
    } catch (cause) {
      console.error("Email verification delivery failed", cause);
    }
  }
  return c.json({ message: "If an unverified account exists for this address, a verification link has been sent." });
});

app.post("/api/auth/forgot-password", async (c) => {
  const body = await c.req.json<{ email?: string }>();
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) return c.json({ error: "Enter a valid email address." }, 400);
  if (!c.env.RESEND_API_KEY || !c.env.EMAIL_FROM) return c.json({ error: "Password recovery email is not configured. Contact your administrator." }, 503);
  const limitKey = `auth:reset:${await loginRateKey(c.req.header("CF-Connecting-IP") ?? "unknown", email)}`;
  if (!(await allowAttempt(c.env, limitKey, 3, 600))) {
    return c.json({ message: "If an account with a verified email exists, password reset instructions have been sent." });
  }
  const user = await drizzle(c.env.DB).select().from(users).where(sql`${users.email} = ${email} COLLATE NOCASE`).get();
  if (user?.active && user.emailVerifiedAt) {
    const reset = await createPasswordReset(c.env.DB, user.id);
    try {
      await sendEmail(c.env, email, "Reset your BillMitra password",
        `<p>Hello ${escapeHtml(user.name)},</p><p><a href="${new URL("/reset-password", c.env.APP_ORIGIN)}?token=${encodeURIComponent(reset.token)}">Reset your password</a></p><p>This link expires in 30 minutes. If you did not request this, ignore this email.</p>`);
    } catch (cause) {
      console.error("Password recovery email delivery failed", cause);
    }
  }
  return c.json({ message: "If an account with a verified email exists, password reset instructions have been sent." });
});

app.post("/api/auth/reset-password", async (c) => {
  const body = await c.req.json<{ token?: string; password?: string }>();
  if (!body.token || typeof body.password !== "string" || body.password.length < 12 || new TextEncoder().encode(body.password).length > 72) {
    return c.json({ error: "A valid reset token and a password of 12 or more characters (maximum 72 UTF-8 bytes) are required." }, 400);
  }
  const tokenHash = await sha256Hex(body.token);
  const now = Date.now();
  const reset = await c.env.DB.prepare(
    "SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?",
  ).bind(tokenHash, now).first<{ user_id: string }>();
  if (!reset) return c.json({ error: "This password reset link is invalid or has expired." }, 400);
  const passwordHash = await hashPassword(body.password);
  const claimId = crypto.randomUUID();
  const results = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE password_reset_tokens SET used_at = ?, claim_id = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?")
      .bind(now, claimId, tokenHash, now),
    c.env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND email_verified_at IS NOT NULL AND EXISTS (SELECT 1 FROM password_reset_tokens WHERE token_hash = ? AND claim_id = ?)")
      .bind(passwordHash, now, reset.user_id, tokenHash, claimId),
    c.env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM password_reset_tokens WHERE token_hash = ? AND claim_id = ?)")
      .bind(now, reset.user_id, tokenHash, claimId),
  ]);
  if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) {
    return c.json({ error: "This password reset link is invalid or has already been used." }, 400);
  }
  return c.json({ reset: true, message: "Password changed. Sign in with your new password." });
});

app.get("/api/auth/setup-status", async (c) => {
  const result = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{ count: number }>();
  return c.json({ setupRequired: (result?.count ?? 0) === 0 });
});

app.post("/api/auth/setup", async (c) => {
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{ count: number }>();
  if ((count?.count ?? 0) !== 0) return c.json({ error: "Initial setup is already complete." }, 409);
  const body = await c.req.json<{ businessName?: string; storeName?: string; name?: string; email?: string; password?: string }>();
  if (!body.businessName?.trim() || !body.storeName?.trim() || !body.name?.trim() || !body.email?.trim() || !body.password) {
    return c.json({ error: "Business, store, owner, email and password are required." }, 400);
  }
  if (body.password.length < 12 || new TextEncoder().encode(body.password).length > 72) return c.json({ error: "Password must contain at least 12 characters and be no more than 72 UTF-8 bytes." }, 400);
  const businessId = crypto.randomUUID();
  const storeId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const clearingAccountId = crypto.randomUUID();
  const receivableAccountId = crypto.randomUUID();
  const warehouseId = crypto.randomUUID();
  const passwordHash = await hashPassword(body.password);
  const results = await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO businesses (id, name) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM users)")
      .bind(businessId, body.businessName.trim()),
    c.env.DB.prepare("INSERT INTO stores (id, business_id, name) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ?)")
      .bind(storeId, businessId, body.storeName.trim(), businessId),
    c.env.DB.prepare("INSERT INTO users (id, business_id, store_id, name, email, password_hash, role) SELECT ?, ?, ?, ?, ?, ?, 'owner' WHERE EXISTS (SELECT 1 FROM stores WHERE id = ?)")
      .bind(userId, businessId, storeId, body.name.trim(), body.email.trim().toLowerCase(), passwordHash, storeId),
    c.env.DB.prepare("INSERT INTO accounts (id, business_id, account_code, name, account_type) SELECT ?, ?, 'RAZORPAY_CLEARING', 'Razorpay Clearing', 'asset' WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ?)")
      .bind(clearingAccountId, businessId, businessId),
    c.env.DB.prepare("INSERT INTO accounts (id, business_id, account_code, name, account_type) SELECT ?, ?, 'ACCOUNTS_RECEIVABLE', 'Accounts Receivable', 'asset' WHERE EXISTS (SELECT 1 FROM businesses WHERE id = ?)")
      .bind(receivableAccountId, businessId, businessId),
    c.env.DB.prepare("INSERT INTO warehouses (id, business_id, store_id, name) SELECT ?, ?, ?, 'Main Warehouse' WHERE EXISTS (SELECT 1 FROM stores WHERE id = ?)")
      .bind(warehouseId, businessId, storeId, storeId),
  ]);
  if ((results[2]?.meta.changes ?? 0) !== 1) return c.json({ error: "Could not finish initial setup. Try again." }, 409);
  const user = await drizzle(c.env.DB).select().from(users).where(eq(users.id, userId)).get();
  if (!user) return c.json({ error: "Initial owner account could not be loaded." }, 500);
  const session = await createSession(c.env.DB, user, c.env.SESSION_SECRET, false);
  c.header("Set-Cookie", sessionCookie(session.token, session.maxAge));
  return c.json({ authenticated: true, user: { id: user.id, name: user.name, role: user.role } }, 201);
});

app.post("/api/contact-inquiries", async (c) => {
  const body = await c.req.json<{ fullName?: string; businessName?: string; email?: string; phone?: string; subject?: string; businessType?: string; message?: string }>();
  const fullName = body.fullName?.trim() ?? "";
  const businessName = body.businessName?.trim() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const phone = body.phone?.trim() ?? "";
  const subject = body.subject?.trim() ?? "";
  const businessType = body.businessType?.trim() ?? "";
  const message = body.message?.trim() ?? "";
  if (fullName.length < 2 || fullName.length > 120 || !isValidEmail(email) ||
      phone.length < 7 || phone.length > 20 || subject.length < 2 || subject.length > 160 ||
      message.length < 10 || message.length > 5000) {
    return c.json({ error: "Enter valid contact details and a message of at least 10 characters." }, 400);
  }
  if (!/^[0-9+() -]+$/.test(phone)) return c.json({ error: "Enter a valid phone number." }, 400);
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  const rateKey = `contact:${await sha256Hex(`${ip}:${email}`)}`;
  if (!(await allowAttempt(c.env, rateKey, 5, 3600))) {
    return c.json({ error: "Too many inquiries from this address. Try again later." }, 429);
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  await c.env.DB.prepare(
    "INSERT INTO contact_inquiries (id, full_name, business_name, email, phone, subject, business_type, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)",
  ).bind(id, fullName, businessName || null, email, phone, subject, businessType || null, message, now, now).run();
  return c.json({ id, message: "Thank you. Your inquiry was submitted successfully." }, 201);
});

app.use("/api/*", requireSession);
app.route("/api", transactionsApi);
app.route("/api", accountingApi);

app.get("/api/contact-inquiries", async (c) => {
  const session = c.get("session");
  if (!["owner", "admin"].includes(session.role)) return c.json({ error: "Administrator access required." }, 403);
  const result = await c.env.DB.prepare(
    "SELECT id, full_name, business_name, email, phone, subject, business_type, message, status, created_at FROM contact_inquiries ORDER BY created_at DESC LIMIT 500",
  ).all();
  return c.json({ records: result.results ?? [] });
});

app.get("/api/auth/session", async (c) => {
  const session = c.get("session");
  const user = await drizzle(c.env.DB).select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users).where(eq(users.id, session.sub)).get();
  if (!user) return c.json({ error: "User account is unavailable." }, 401);
  return c.json({ authenticated: true, user });
});

app.post("/api/auth/logout", async (c) => {
  const session = c.get("session");
  await c.env.DB.prepare(
    "UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
  ).bind(Date.now(), session.jti, session.sub).run();
  c.header("Set-Cookie", clearSessionCookie());
  return c.json({ signedOut: true });
});

app.post("/api/products/images", async (c) => {
  const session = c.get("session");
  if (!canManageProducts(session)) return c.json({ error: "Only a business owner or administrator can manage product images." }, 403);
  const form = await c.req.formData();
  const files = form.getAll("images").filter((value): value is File => value instanceof File && value.name.length > 0);
  if (!files.length || files.length > maxProductImages || files.some((file) =>
    !productImageTypes[file.type] || file.size < 1 || file.size > maxProductImageBytes,
  )) {
    return c.json({ error: "Upload 1-5 JPEG, PNG or WebP images, each no larger than 5 MB." }, 400);
  }
  const prefix = `products/${session.businessId}/${session.storeId}/`;
  const keys: string[] = [];
  try {
    for (const file of files) {
      const key = `${prefix}${crypto.randomUUID()}.${productImageTypes[file.type]}`;
      await c.env.FILES.put(key, file.stream(), {
        httpMetadata: { contentType: file.type, cacheControl: "private, max-age=300" },
      });
      keys.push(key);
    }
  } catch (cause) {
    await Promise.all(keys.map((key) => c.env.FILES.delete(key)));
    throw cause;
  }
  return c.json({ keys }, 201);
});

app.get("/api/products/images", async (c) => {
  const session = c.get("session");
  const key = c.req.query("key") ?? "";
  if (!key.startsWith(`products/${session.businessId}/${session.storeId}/`)) {
    return c.json({ error: "Product image is unavailable." }, 404);
  }
  const object = await c.env.FILES.get(key);
  if (!object) return c.json({ error: "Product image is unavailable." }, 404);
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});

app.delete("/api/products/images", async (c) => {
  const session = c.get("session");
  if (!canManageProducts(session)) return c.json({ error: "Only a business owner or administrator can manage product images." }, 403);
  const body = await c.req.json<{ key?: string }>();
  const key = typeof body.key === "string" ? body.key : "";
  if (!key.startsWith(`products/${session.businessId}/${session.storeId}/`)) {
    return c.json({ error: "Product image is unavailable." }, 404);
  }
  const reference = await c.env.DB.prepare(
    "SELECT id FROM products WHERE business_id = ? AND store_id = ? AND images_json LIKE ? LIMIT 1",
  ).bind(session.businessId, session.storeId, `%${key}%`).first();
  if (reference) return c.json({ error: "This image is already attached to a product." }, 409);
  await c.env.FILES.delete(key);
  return c.json({ deleted: true });
});

app.get("/api/dashboard", async (c) => {
  const session = c.get("session");
  const db = drizzle(c.env.DB);
  const scope = [eq(invoices.businessId, session.businessId), eq(invoices.storeId, session.storeId ?? "")];
  const [sales, purchases, customersCount, suppliersCount, productsCount, recentInvoices, productStats,
    payments, stock, recentSales, recentPurchases] = await Promise.all([
    c.env.DB.prepare("SELECT COALESCE(SUM(total_paise), 0) AS total FROM sales WHERE business_id = ? AND store_id = ? AND status != 'void'")
      .bind(session.businessId, session.storeId ?? "").first<{ total: number }>(),
    c.env.DB.prepare("SELECT COALESCE(SUM(total_paise), 0) AS total FROM purchases WHERE business_id = ? AND store_id = ? AND status != 'void'")
      .bind(session.businessId, session.storeId ?? "").first<{ total: number }>(),
    db.select({ count: sql<number>`count(*)` }).from(customers).where(and(eq(customers.businessId, session.businessId), eq(customers.storeId, session.storeId ?? ""))).get(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM suppliers WHERE business_id = ? AND store_id = ? AND active = 1")
      .bind(session.businessId, session.storeId ?? "").first<{ count: number }>(),
    db.select({ count: sql<number>`count(*)` }).from(products).where(and(eq(products.businessId, session.businessId), eq(products.storeId, session.storeId ?? ""))).get(),
    db.select({
      id: invoices.id, invoiceNumber: invoices.invoiceNumber, totalPaise: invoices.totalPaise,
      status: invoices.status, invoiceType: invoices.invoiceType, invoiceDate: invoices.invoiceDate,
    })
      .from(invoices).where(and(...scope)).orderBy(desc(invoices.createdAt)).limit(5),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS total, SUM(CASE WHEN p.active = 1 THEN 1 ELSE 0 END) AS active, " +
      "SUM(CASE WHEN p.active = 1 AND COALESCE(s.quantity, 0) > 0 AND COALESCE(s.quantity, 0) <= p.low_stock_threshold THEN 1 ELSE 0 END) AS low_stock, " +
      "SUM(CASE WHEN p.active = 1 AND COALESCE(s.quantity, 0) <= 0 THEN 1 ELSE 0 END) AS out_of_stock, " +
      "COALESCE(SUM(p.purchase_price_paise * MAX(COALESCE(s.quantity, 0), 0)), 0) AS inventory_value_paise " +
      "FROM products p LEFT JOIN (SELECT business_id, store_id, product_id, SUM(quantity) AS quantity FROM stock_movements " +
      "WHERE business_id = ? AND store_id = ? GROUP BY business_id, store_id, product_id) s " +
      "ON s.business_id = p.business_id AND s.store_id = p.store_id AND s.product_id = p.id " +
      "WHERE p.business_id = ? AND p.store_id = ?",
    ).bind(session.businessId, session.storeId ?? "", session.businessId, session.storeId ?? "")
      .first<{ total: number; active: number; low_stock: number; out_of_stock: number; inventory_value_paise: number }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(paid_paise), 0) AS paid, COALESCE(SUM(balance_paise), 0) AS pending " +
      "FROM invoices WHERE business_id = ? AND store_id = ? AND status != 'void'",
    ).bind(session.businessId, session.storeId ?? "").first<{ paid: number; pending: number }>(),
    c.env.DB.prepare(
      "SELECT COALESCE(SUM(sm.quantity), 0) AS quantity FROM stock_movements sm " +
      "JOIN products p ON p.id = sm.product_id AND p.business_id = sm.business_id AND p.store_id = sm.store_id " +
      "WHERE sm.business_id = ? AND sm.store_id = ? AND p.active = 1",
    ).bind(session.businessId, session.storeId ?? "").first<{ quantity: number }>(),
    c.env.DB.prepare(
      "SELECT s.id, s.sale_number AS reference, s.transaction_date, s.total_paise, s.payment_status, c.name AS contact_name " +
      "FROM sales s LEFT JOIN customers c ON c.id = s.customer_id AND c.business_id = s.business_id AND c.store_id = s.store_id " +
      "WHERE s.business_id = ? AND s.store_id = ? AND s.status != 'void' ORDER BY s.transaction_date DESC LIMIT 5",
    ).bind(session.businessId, session.storeId ?? "").all<Record<string, unknown>>(),
    c.env.DB.prepare(
      "SELECT p.id, p.purchase_number AS reference, p.transaction_date, p.total_paise, p.payment_status, " +
      "COALESCE(p.supplier_name, s.name) AS contact_name FROM purchases p " +
      "LEFT JOIN suppliers s ON s.id = p.supplier_id AND s.business_id = p.business_id AND s.store_id = p.store_id " +
      "WHERE p.business_id = ? AND p.store_id = ? AND p.status != 'void' ORDER BY p.transaction_date DESC LIMIT 5",
    ).bind(session.businessId, session.storeId ?? "").all<Record<string, unknown>>(),
  ]);
  return c.json({
    salesTotal: sales?.total ?? 0,
    purchasesTotal: purchases?.total ?? 0,
    customersCount: customersCount?.count ?? 0,
    suppliersCount: suppliersCount?.count ?? 0,
    productsCount: productsCount?.count ?? 0,
    paidTotal: payments?.paid ?? 0,
    pendingTotal: payments?.pending ?? 0,
    stockQuantity: stock?.quantity ?? 0,
    productStats: {
      total: productStats?.total ?? 0,
      active: productStats?.active ?? 0,
      lowStock: productStats?.low_stock ?? 0,
      outOfStock: productStats?.out_of_stock ?? 0,
      inventoryValuePaise: productStats?.inventory_value_paise ?? 0,
    },
    recentInvoices,
    recentSales: recentSales.results ?? [],
    recentPurchases: recentPurchases.results ?? [],
  });
});

const listEntities = {
    sales: { table: "sales", columns: "id, sale_number AS reference, total_paise, status, created_at" },
    purchases: { table: "purchases", columns: "id, purchase_number AS reference, total_paise, status, created_at" },
    products: { table: "products", columns: "id, name, sku, unit_price_paise, gst_rate, active, created_at" },
    customers: { table: "customers", columns: "id, name, phone, email, gstin, created_at" },
    suppliers: { table: "suppliers", columns: "id, name, phone, email, gstin, created_at" },
    accounts: { table: "accounts", columns: "id, account_code, name, account_type, active" },
    users: { table: "users", columns: "id, name, email, role, active, created_at" },
    categories: { table: "categories", columns: "id, name, parent_id" },
    expenses: { table: "expenses", columns: "id, description, amount_paise, incurred_at" },
    invoices: { table: "invoices", columns: "id, invoice_number AS reference, status, total_paise, balance_paise, created_at" },
    payments: { table: "payments", columns: "id, razorpay_order_id, razorpay_payment_id, amount_paise, status, created_at" },
    taxRates: { table: "tax_rates", columns: "id, name, rate" },
  } as const;

  app.get("/api/:entity", async (c) => {
    const entity = c.req.param("entity") as keyof typeof listEntities;
    const config = listEntities[entity];
    if (!config) return c.json({ error: "Unknown business module." }, 404);
    const session = c.get("session");
    if (entity === "products") {
      const rows = await c.env.DB.prepare(
        "SELECT p.id, p.name, p.sku, p.category_id, c.name AS category_name, p.description, p.brand, p.barcode, " +
        "p.unit, p.purchase_price_paise, p.unit_price_paise, p.discount_price_paise, p.images_json, p.gst_rate, " +
        "p.low_stock_threshold, p.active, p.created_at, p.updated_at, COALESCE(SUM(sm.quantity), 0) AS stock_quantity " +
        "FROM products p LEFT JOIN categories c ON c.id = p.category_id AND c.business_id = p.business_id AND c.store_id = p.store_id " +
        "LEFT JOIN stock_movements sm ON sm.product_id = p.id AND sm.business_id = p.business_id AND sm.store_id = p.store_id " +
        "WHERE p.business_id = ? AND p.store_id = ? GROUP BY p.id ORDER BY p.created_at DESC LIMIT 500",
      ).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
      return c.json({ records: rows.results ?? [] });
    }
    const businessOnlyEntities = new Set(["accounts", "taxRates"]);
    const scopedByStore = !businessOnlyEntities.has(entity);
    const orderByName = ["accounts", "categories", "taxRates"].includes(entity);
    const query = `SELECT ${config.columns} FROM ${config.table} WHERE business_id = ?${scopedByStore ? " AND store_id = ?" : ""}${orderByName ? " ORDER BY name" : " ORDER BY created_at DESC"} LIMIT 500`;
    const rows = (scopedByStore
      ? await c.env.DB.prepare(query).bind(session.businessId, session.storeId).all<Record<string, unknown>>()
      : await c.env.DB.prepare(query).bind(session.businessId).all<Record<string, unknown>>());
    return c.json({ records: rows.results ?? [] });
  });

  app.post("/api/:entity", async (c) => {
    const entity = c.req.param("entity") as keyof typeof listEntities;
    if (!(entity in listEntities)) return c.json({ error: "Unknown business module." }, 404);
    const session = c.get("session");
    const body = await c.req.json<Record<string, unknown>>();
    const str = (key: string) => typeof body[key] === "string" ? (body[key] as string).trim() : "";
    const id = crypto.randomUUID();
    const now = Date.now();
    if (entity === "customers" || entity === "suppliers") {
      const table = entity;
      if (!str("name")) return c.json({ error: "Name is required." }, 400);
      await c.env.DB.prepare(`INSERT INTO ${table} (id, business_id, store_id, name, phone, email, gstin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, session.businessId, session.storeId, str("name"), str("phone") || null, str("email") || null, str("gstin") || null, now, now).run();
      return c.json({ id }, 201);
    }
    if (entity === "products") {
      if (!canManageProducts(session)) return c.json({ error: "Only a business owner or administrator can manage products." }, 403);
      const parsed = parseProductBody(body);
      if (!parsed.ok) return c.json({ error: parsed.error }, 400);
      const values = parsed.values;
      if (values.categoryId) {
        const category = await c.env.DB.prepare(
          "SELECT id FROM categories WHERE id = ? AND business_id = ? AND store_id = ?",
        ).bind(values.categoryId, session.businessId, session.storeId).first();
        if (!category) return c.json({ error: "Selected category is not available in this store." }, 400);
      }
      if (values.images.some((key) => !key.startsWith(`products/${session.businessId}/${session.storeId}/`))) {
        return c.json({ error: "One or more product images are not available in this store." }, 400);
      }
      if (await productHasUniqueConflict(c.env.DB, session, values.sku, values.barcode, id)) {
        return c.json({ error: "A product with this SKU or barcode already exists in this store." }, 409);
      }
      let warehouse = await c.env.DB.prepare("SELECT id FROM warehouses WHERE business_id = ? AND store_id = ? LIMIT 1")
        .bind(session.businessId, session.storeId).first<{ id: string }>();
      if (!warehouse) {
        const warehouseId = crypto.randomUUID();
        await c.env.DB.prepare("INSERT INTO warehouses (id, business_id, store_id, name) VALUES (?, ?, ?, 'Main Warehouse')")
          .bind(warehouseId, session.businessId, session.storeId).run();
        warehouse = { id: warehouseId };
      }
      const statements = [
        c.env.DB.prepare(
          "INSERT INTO products (id, business_id, store_id, category_id, name, description, sku, brand, barcode, unit, " +
          "purchase_price_paise, unit_price_paise, discount_price_paise, images_json, low_stock_threshold, gst_rate, active, created_at, updated_at) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).bind(id, session.businessId, session.storeId, values.categoryId, values.name, values.description, values.sku,
          values.brand, values.barcode, values.unit, values.purchasePricePaise, values.sellingPricePaise,
          values.discountPricePaise, JSON.stringify(values.images), values.lowStockThreshold, values.gstRate,
          values.active ? 1 : 0, now, now),
      ];
      if (values.openingQuantity > 0) statements.push(
        c.env.DB.prepare("INSERT INTO stock_movements (id, business_id, store_id, warehouse_id, product_id, quantity, movement_type, reference_type, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?, 'opening_balance', 'product', ?, ?)")
          .bind(crypto.randomUUID(), session.businessId, session.storeId, warehouse.id, id, values.openingQuantity, id, now),
      );
      try {
        await c.env.DB.batch(statements);
      } catch (cause) {
        if (isProductConstraintError(cause)) return c.json({ error: "A product with this SKU or barcode already exists in this store." }, 409);
        throw cause;
      }
      return c.json({ id }, 201);
    }
    if (entity === "accounts") {
      if (!["owner", "admin"].includes(session.role)) return c.json({ error: "Only an administrator can create accounts." }, 403);
      if (!str("name") || !str("accountCode") || !["asset", "liability", "equity", "income", "expense"].includes(str("accountType"))) {
        return c.json({ error: "Name, account code and a valid account type are required." }, 400);
      }
      await c.env.DB.prepare("INSERT INTO accounts (id, business_id, account_code, name, account_type) VALUES (?, ?, ?, ?, ?)")
        .bind(id, session.businessId, str("accountCode"), str("name"), str("accountType")).run();
      return c.json({ id }, 201);
    }
    if (entity === "users") {
      if (session.role !== "owner") return c.json({ error: "Only the business owner can create users." }, 403);
      if (!str("name") || !isValidEmail(normalizeEmail(str("email"))) || typeof body.password !== "string" ||
          body.password.length < 12 || new TextEncoder().encode(body.password).length > 72) {
        return c.json({ error: "A name, valid email and password of 12 or more characters (maximum 72 UTF-8 bytes) are required." }, 400);
      }
      const passwordHash = await hashPassword(body.password);
      await c.env.DB.prepare("INSERT INTO users (id, business_id, store_id, name, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, session.businessId, session.storeId, str("name"), str("email").toLowerCase(), passwordHash, str("role") || "staff", now, now).run();
      return c.json({ id }, 201);
    }
    if (entity === "categories") {
      if (!str("name")) return c.json({ error: "Category name is required." }, 400);
      await c.env.DB.prepare("INSERT INTO categories (id, business_id, store_id, name, parent_id) VALUES (?, ?, ?, ?, ?)")
        .bind(id, session.businessId, session.storeId, str("name"), str("parentId") || null).run();
      return c.json({ id }, 201);
    }
    if (entity === "expenses") {
      const amountPaise = Math.round(Number(body.amount ?? 0) * 100);
      if (!str("description") || !Number.isSafeInteger(amountPaise) || amountPaise < 0) return c.json({ error: "Description and valid amount are required." }, 400);
      await c.env.DB.prepare("INSERT INTO expenses (id, business_id, store_id, amount_paise, description, incurred_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(id, session.businessId, session.storeId, amountPaise, str("description"), now).run();
      return c.json({ id }, 201);
    }
    if (entity === "taxRates") {
      const rate = Number(body.rate ?? -1);
      if (!str("name") || !Number.isFinite(rate) || rate < 0 || rate > 100) return c.json({ error: "Tax name and a rate from 0 to 100 are required." }, 400);
      await c.env.DB.prepare("INSERT INTO tax_rates (id, business_id, name, rate) VALUES (?, ?, ?, ?)")
        .bind(id, session.businessId, str("name"), rate).run();
      return c.json({ id }, 201);
    }
    if (entity === "sales" || entity === "purchases") {
      const items = body.items;
      if (!Array.isArray(items) || items.length === 0) return c.json({ error: "Add at least one product line." }, 400);
      const idempotencyKey = c.req.header("Idempotency-Key")?.trim();
      if (idempotencyKey) {
        if (idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
          return c.json({ error: "Idempotency-Key must be 1-128 safe characters." }, 400);
        }
        const numberColumn = entity === "sales" ? "sale_number" : "purchase_number";
        const existing = await c.env.DB.prepare(
          `SELECT id, ${numberColumn} AS reference, total_paise FROM ${entity} WHERE business_id = ? AND store_id = ? AND ${numberColumn} = ?`,
        ).bind(session.businessId, session.storeId, `IDEMP-${idempotencyKey}`)
          .first<{ id: string; reference: string; total_paise: number }>();
        if (existing) return c.json({ id: existing.id, reference: existing.reference, totalPaise: existing.total_paise, duplicate: true }, 200);
      }
      let total = 0;
      const rows: Array<{ productId: string; quantity: number; unitPrice: number; gstRate: number; lineTotal: number }> = [];
      for (const raw of items) {
        if (!raw || typeof raw !== "object") return c.json({ error: "Invalid product line." }, 400);
        const line = raw as Record<string, unknown>;
        const productId = typeof line.productId === "string" ? line.productId : "";
        const quantity = Number(line.quantity);
        if (!productId || !Number.isFinite(quantity) || quantity <= 0) return c.json({ error: "Each line needs a product and positive quantity." }, 400);
        const transactionPrice = entity === "sales"
          ? "COALESCE(discount_price_paise, unit_price_paise)"
          : "CASE WHEN purchase_price_paise = 0 THEN unit_price_paise ELSE purchase_price_paise END";
        const product = await c.env.DB.prepare(`SELECT ${transactionPrice} AS unit_price_paise, gst_rate FROM products WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1`)
          .bind(productId, session.businessId, session.storeId).first<{ unit_price_paise: number; gst_rate: number }>();
        if (!product) return c.json({ error: "A selected product is not available in this store." }, 400);
        const base = Math.round(product.unit_price_paise * quantity);
        const lineTotal = base + Math.round(base * product.gst_rate / 100);
        total += lineTotal;
        rows.push({ productId, quantity, unitPrice: product.unit_price_paise, gstRate: product.gst_rate, lineTotal });
      }
      if (entity === "sales") {
        for (const row of rows) {
          const stock = await c.env.DB.prepare(
            "SELECT COALESCE(SUM(quantity), 0) AS quantity FROM stock_movements WHERE business_id = ? AND store_id = ? AND product_id = ?",
          ).bind(session.businessId, session.storeId, row.productId).first<{ quantity: number }>();
          if (!stock || Number(stock.quantity) + 1e-9 < row.quantity) {
            return c.json({ error: "One or more products do not have enough stock." }, 409);
          }
        }
      }
      if (!Number.isSafeInteger(total) || total < 1) return c.json({ error: "Sale total is invalid." }, 400);
      if (entity === "sales" && str("customerId")) {
        const customer = await c.env.DB.prepare(
          "SELECT id FROM customers WHERE id = ? AND business_id = ? AND store_id = ?",
        ).bind(str("customerId"), session.businessId, session.storeId).first();
        if (!customer) return c.json({ error: "Customer is not available in this store." }, 400);
      }
      if (entity === "purchases" && str("supplierId")) {
        const supplier = await c.env.DB.prepare(
          "SELECT id FROM suppliers WHERE id = ? AND business_id = ? AND store_id = ?",
        ).bind(str("supplierId"), session.businessId, session.storeId).first();
        if (!supplier) return c.json({ error: "Supplier is not available in this store." }, 400);
      }
      const reference = idempotencyKey
        ? `IDEMP-${idempotencyKey}`
        : `${entity === "sales" ? "SAL" : "PUR"}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const lineTable = entity === "sales" ? "sale_items" : "purchase_items";
      const idColumn = entity === "sales" ? "sale_id" : "purchase_id";
      const header = entity === "sales"
        ? c.env.DB.prepare("INSERT INTO sales (id, business_id, store_id, customer_id, sale_number, total_paise, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'posted', ?)")
          .bind(id, session.businessId, session.storeId, str("customerId") || null, reference, total, now)
        : c.env.DB.prepare("INSERT INTO purchases (id, business_id, store_id, supplier_id, purchase_number, total_paise, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'posted', ?)")
          .bind(id, session.businessId, session.storeId, str("supplierId") || null, reference, total, now);
      const statements = [header, ...rows.map((row) =>
        c.env.DB.prepare(`INSERT INTO ${lineTable} (id, business_id, store_id, ${idColumn}, product_id, quantity, unit_price_paise, gst_rate, total_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(crypto.randomUUID(), session.businessId, session.storeId, id, row.productId, row.quantity, row.unitPrice, row.gstRate, row.lineTotal),
      )];
      if (entity === "sales") statements.push(
        c.env.DB.prepare("INSERT INTO invoices (id, business_id, store_id, customer_id, invoice_number, status, total_paise, balance_paise, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'issued', ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), session.businessId, session.storeId, str("customerId") || null, reference.replace("SAL", "INV"), total, total, now, now),
      );
      let warehouse = await c.env.DB.prepare("SELECT id FROM warehouses WHERE business_id = ? AND store_id = ? LIMIT 1")
        .bind(session.businessId, session.storeId).first<{ id: string }>();
      if (!warehouse) {
        const warehouseId = crypto.randomUUID();
        await c.env.DB.prepare("INSERT INTO warehouses (id, business_id, store_id, name) VALUES (?, ?, ?, 'Main Warehouse')")
          .bind(warehouseId, session.businessId, session.storeId).run();
        warehouse = { id: warehouseId };
      }
      for (const row of rows) {
        const movementQuantity = entity === "sales" ? -row.quantity : row.quantity;
        statements.push(
          c.env.DB.prepare("INSERT INTO stock_movements (id, business_id, store_id, warehouse_id, product_id, quantity, movement_type, reference_type, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(crypto.randomUUID(), session.businessId, session.storeId, warehouse.id, row.productId, movementQuantity,
              entity === "sales" ? "sale" : "purchase", entity, id, now),
          c.env.DB.prepare("INSERT INTO gst_records (id, business_id, store_id, reference_type, reference_id, taxable_paise, cgst_paise, sgst_paise, igst_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)")
            .bind(crypto.randomUUID(), session.businessId, session.storeId, entity, id,
              Math.round(row.lineTotal / (1 + row.gstRate / 100)),
              Math.round(row.lineTotal * row.gstRate / 200), Math.round(row.lineTotal * row.gstRate / 200), now),
        );
      }
      try {
        await c.env.DB.batch(statements);
      } catch (cause) {
        if (isInsufficientStockError(cause)) return c.json({ error: "One or more products do not have enough stock." }, 409);
        throw cause;
      }
      return c.json({ id, reference, totalPaise: total }, 201);
    }
    return c.json({ error: "This module does not support creating records yet." }, 405);
  });

app.put("/api/products/:id", async (c) => {
  const session = c.get("session");
  if (!canManageProducts(session)) return c.json({ error: "Only a business owner or administrator can manage products." }, 403);
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>();
  const parsed = parseProductBody(body);
  if (!parsed.ok) return c.json({ error: parsed.error }, 400);
  const values = parsed.values;
  const existing = await c.env.DB.prepare(
    "SELECT id FROM products WHERE id = ? AND business_id = ? AND store_id = ?",
  ).bind(id, session.businessId, session.storeId).first();
  if (!existing) return c.json({ error: "Product is unavailable in this store." }, 404);
  if (values.categoryId) {
    const category = await c.env.DB.prepare(
      "SELECT id FROM categories WHERE id = ? AND business_id = ? AND store_id = ?",
    ).bind(values.categoryId, session.businessId, session.storeId).first();
    if (!category) return c.json({ error: "Selected category is not available in this store." }, 400);
  }
  if (values.images.some((key) => !key.startsWith(`products/${session.businessId}/${session.storeId}/`))) {
    return c.json({ error: "One or more product images are not available in this store." }, 400);
  }
  if (await productHasUniqueConflict(c.env.DB, session, values.sku, values.barcode, id)) {
    return c.json({ error: "A product with this SKU or barcode already exists in this store." }, 409);
  }
  try {
    await c.env.DB.prepare(
      "UPDATE products SET category_id = ?, name = ?, description = ?, sku = ?, brand = ?, barcode = ?, unit = ?, " +
      "purchase_price_paise = ?, unit_price_paise = ?, discount_price_paise = ?, images_json = ?, low_stock_threshold = ?, " +
      "gst_rate = ?, active = ?, updated_at = ? WHERE id = ? AND business_id = ? AND store_id = ?",
    ).bind(values.categoryId, values.name, values.description, values.sku, values.brand, values.barcode, values.unit,
      values.purchasePricePaise, values.sellingPricePaise, values.discountPricePaise, JSON.stringify(values.images),
      values.lowStockThreshold, values.gstRate, values.active ? 1 : 0, Date.now(), id,
      session.businessId, session.storeId).run();
  } catch (cause) {
    if (isProductConstraintError(cause)) return c.json({ error: "A product with this SKU or barcode already exists in this store." }, 409);
    throw cause;
  }
  return c.json({ updated: true });
});

app.delete("/api/products/:id", async (c) => {
  const session = c.get("session");
  if (!canManageProducts(session)) return c.json({ error: "Only a business owner or administrator can manage products." }, 403);
  const result = await c.env.DB.prepare(
    "UPDATE products SET active = 0, updated_at = ? WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1",
  ).bind(Date.now(), c.req.param("id"), session.businessId, session.storeId).run();
  if (result.meta.changes !== 1) return c.json({ error: "Product is unavailable or already inactive." }, 404);
  return c.json({ deleted: true });
});

app.post("/api/products/:id/stock-adjustments", async (c) => {
  const session = c.get("session");
  if (!canManageProducts(session)) return c.json({ error: "Only a business owner or administrator can adjust stock." }, 403);
  const id = c.req.param("id");
  const body = await c.req.json<{ direction?: string; quantity?: number; notes?: string }>();
  const quantity = Number(body.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000 ||
      !["add", "remove"].includes(body.direction ?? "") ||
      (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.trim().length > 500))) {
    return c.json({ error: "Choose an adjustment direction and enter a positive quantity." }, 400);
  }
  const product = await c.env.DB.prepare(
    "SELECT id FROM products WHERE id = ? AND business_id = ? AND store_id = ?",
  ).bind(id, session.businessId, session.storeId).first();
  if (!product) return c.json({ error: "Product is unavailable in this store." }, 404);
  const delta = body.direction === "remove" ? -quantity : quantity;
  if (delta < 0) {
    const stock = await c.env.DB.prepare(
      "SELECT COALESCE(SUM(quantity), 0) AS quantity FROM stock_movements WHERE product_id = ? AND business_id = ? AND store_id = ?",
    ).bind(id, session.businessId, session.storeId).first<{ quantity: number }>();
    if (Number(stock?.quantity ?? 0) + delta < -1e-9) {
      return c.json({ error: "Adjustment would make available stock negative." }, 409);
    }
  }
  let warehouse = await c.env.DB.prepare(
    "SELECT id FROM warehouses WHERE business_id = ? AND store_id = ? LIMIT 1",
  ).bind(session.businessId, session.storeId).first<{ id: string }>();
  if (!warehouse) {
    const warehouseId = crypto.randomUUID();
    await c.env.DB.prepare("INSERT INTO warehouses (id, business_id, store_id, name) VALUES (?, ?, ?, 'Main Warehouse')")
      .bind(warehouseId, session.businessId, session.storeId).run();
    warehouse = { id: warehouseId };
  }
  const now = Date.now();
  try {
    await c.env.DB.prepare(
      "INSERT INTO stock_movements (id, business_id, store_id, warehouse_id, product_id, quantity, movement_type, reference_type, reference_id, notes, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, 'adjustment', 'manual_adjustment', ?, ?, ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, warehouse.id, id, delta,
      crypto.randomUUID(), typeof body.notes === "string" ? body.notes.trim() || null : null, now).run();
  } catch (cause) {
    if (isInsufficientStockError(cause)) return c.json({ error: "Adjustment would make available stock negative." }, 409);
    throw cause;
  }
  return c.json({ adjusted: true });
});

app.get("/api/products/:id/stock-history", async (c) => {
  const session = c.get("session");
  const rows = await c.env.DB.prepare(
    "SELECT id, quantity, movement_type, reference_type, reference_id, notes, created_at " +
    "FROM stock_movements WHERE product_id = ? AND business_id = ? AND store_id = ? ORDER BY created_at DESC LIMIT 100",
  ).bind(c.req.param("id"), session.businessId, session.storeId).all<Record<string, unknown>>();
  return c.json({ records: rows.results ?? [] });
});

  app.get("/api/reports/:report", async (c) => {
    const session = c.get("session");
    const report = c.req.param("report");
    const queries: Record<string, string> = {
      "sales-report": "SELECT sale_number AS reference, total_paise, status, created_at FROM sales WHERE business_id = ? AND store_id = ? ORDER BY created_at DESC LIMIT 500",
      "purchase-report": "SELECT purchase_number AS reference, total_paise, status, created_at FROM purchases WHERE business_id = ? AND store_id = ? ORDER BY created_at DESC LIMIT 500",
      "gst-summary": "SELECT SUM(taxable_paise) AS taxable_paise, SUM(cgst_paise) AS cgst_paise, SUM(sgst_paise) AS sgst_paise, SUM(igst_paise) AS igst_paise FROM gst_records WHERE business_id = ? AND store_id = ?",
      "gstr-1": "SELECT invoice_number, total_paise, status, created_at FROM invoices WHERE business_id = ? AND store_id = ? AND status != 'void' ORDER BY created_at DESC LIMIT 500",
      "stock-report": "SELECT p.name, p.sku, COALESCE(SUM(sm.quantity), 0) AS quantity FROM products p LEFT JOIN stock_movements sm ON sm.product_id = p.id AND sm.business_id = p.business_id AND sm.store_id = p.store_id WHERE p.business_id = ? AND p.store_id = ? GROUP BY p.id ORDER BY p.name",
      "profit-loss": "SELECT account_type, SUM(debit_paise) AS debit_paise, SUM(credit_paise) AS credit_paise FROM journal_lines jl JOIN accounts a ON a.id = jl.account_id AND a.business_id = jl.business_id WHERE jl.business_id = ? AND jl.store_id = ? AND a.account_type IN ('income', 'expense') GROUP BY account_type",
    };
    const query = queries[report];
    if (!query) return c.json({ error: "Unknown report." }, 404);
    const result = await c.env.DB.prepare(query).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ report, records: result.results ?? [] });
  });

app.post("/api/payments/orders", async (c) => {
  if (!c.env.RAZORPAY_KEY_ID || !c.env.RAZORPAY_KEY_SECRET) return c.json({ error: "Payment gateway is not configured." }, 503);
  const session = c.get("session");
  const idempotencyKey = c.req.header("Idempotency-Key");
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) return c.json({ error: "A valid Idempotency-Key header is required." }, 400);
  const body = await c.req.json<{ invoiceId?: string }>();
  if (!body.invoiceId) return c.json({ error: "invoiceId is required." }, 400);
  const db = drizzle(c.env.DB);
  const prior = await db.select().from(payments).where(and(
    eq(payments.businessId, session.businessId), eq(payments.idempotencyKey, idempotencyKey),
  )).get();
  if (prior) return c.json({ orderId: prior.razorpayOrderId, paymentId: prior.id, amountPaise: prior.amountPaise, keyId: c.env.RAZORPAY_KEY_ID });
  const invoice = await db.select().from(invoices).where(and(
    eq(invoices.id, body.invoiceId), eq(invoices.businessId, session.businessId), eq(invoices.storeId, session.storeId ?? ""),
  )).get();
  if (!invoice || invoice.balancePaise <= 0 || invoice.status === "void") return c.json({ error: "Invoice is unavailable or has no amount due." }, 404);
  const pendingOrder = await db.select().from(payments).where(and(
    eq(payments.businessId, session.businessId), eq(payments.storeId, session.storeId ?? ""),
    eq(payments.invoiceId, invoice.id), eq(payments.status, "created"),
  )).get();
  if (pendingOrder) return c.json({
    orderId: pendingOrder.razorpayOrderId,
    paymentId: pendingOrder.id,
    amountPaise: pendingOrder.amountPaise,
    keyId: c.env.RAZORPAY_KEY_ID,
  });
  const orderResponse = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${c.env.RAZORPAY_KEY_ID}:${c.env.RAZORPAY_KEY_SECRET}`)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: invoice.balancePaise, currency: "INR", receipt: invoice.invoiceNumber }),
  });
  if (!orderResponse.ok) return c.json({ error: "Payment gateway could not create an order." }, 502);
  const order = await orderResponse.json<{ id: string; amount: number }>();
  if (order.amount !== invoice.balancePaise) return c.json({ error: "Payment gateway returned an unexpected amount." }, 502);
  const paymentId = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO payments (id, business_id, store_id, invoice_id, razorpay_order_id, amount_paise, status, idempotency_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'created', ?, unixepoch() * 1000, unixepoch() * 1000)")
    .bind(paymentId, session.businessId, session.storeId, invoice.id, order.id, order.amount, idempotencyKey).run();
  return c.json({ orderId: order.id, paymentId, amountPaise: order.amount, keyId: c.env.RAZORPAY_KEY_ID });
});

app.post("/api/payments/verify", async (c) => {
  const session = c.get("session");
  const body = await c.req.json<{ razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string }>();
  if (!body.razorpay_order_id || !body.razorpay_payment_id || !body.razorpay_signature) return c.json({ error: "Incomplete payment verification details." }, 400);
  const expected = await hmacHex(c.env.RAZORPAY_KEY_SECRET, `${body.razorpay_order_id}|${body.razorpay_payment_id}`);
  if (!constantTimeEqual(expected, body.razorpay_signature)) return c.json({ error: "Payment signature is invalid." }, 400);
  const db = drizzle(c.env.DB);
  const payment = await db.select().from(payments).where(and(
    eq(payments.razorpayOrderId, body.razorpay_order_id), eq(payments.businessId, session.businessId),
    eq(payments.storeId, session.storeId ?? ""),
  )).get();
  if (!payment) return c.json({ error: "Payment order was not found." }, 404);
  const gatewayResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(body.razorpay_payment_id)}`, {
    headers: { Authorization: `Basic ${btoa(`${c.env.RAZORPAY_KEY_ID}:${c.env.RAZORPAY_KEY_SECRET}`)}` },
  });
  if (!gatewayResponse.ok) return c.json({ error: "Payment status could not be verified with the gateway." }, 502);
  const gatewayPayment = await gatewayResponse.json<{ order_id: string; amount: number; status: string }>();
  if (gatewayPayment.order_id !== payment.razorpayOrderId || gatewayPayment.amount !== payment.amountPaise || gatewayPayment.status !== "captured") {
    return c.json({ error: "Gateway payment is not captured for the expected order and amount." }, 409);
  }
  await recordCapturedPayment(c.env.DB, payment, body.razorpay_payment_id);
  return c.json({ verified: true, paymentId: body.razorpay_payment_id });
});

app.post("/api/payments/webhooks/razorpay", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-razorpay-signature");
  const eventId = c.req.header("x-razorpay-event-id");
  if (!signature || !eventId || !c.env.RAZORPAY_WEBHOOK_SECRET) return c.json({ error: "Missing webhook verification data." }, 400);
  const expected = await hmacHex(c.env.RAZORPAY_WEBHOOK_SECRET, rawBody);
  if (!constantTimeEqual(expected, signature)) return c.json({ error: "Invalid webhook signature." }, 401);
  const db = drizzle(c.env.DB);
  const alreadyProcessed = await db.select({ id: paymentWebhookEvents.id }).from(paymentWebhookEvents).where(eq(paymentWebhookEvents.eventId, eventId)).get();
  if (alreadyProcessed) return c.json({ received: true, duplicate: true });
  const event = JSON.parse(rawBody) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } } } };
  const entity = event.payload?.payment?.entity;
  if (entity?.id && entity.order_id && entity.status === "captured") {
    const payment = await db.select().from(payments).where(and(eq(payments.razorpayOrderId, entity.order_id), eq(payments.amountPaise, entity.amount ?? -1))).get();
    if (payment) await recordCapturedPayment(c.env.DB, payment, entity.id);
  }
  await c.env.DB.prepare("INSERT INTO payment_webhook_events (id, event_id, event_type, payload, received_at) VALUES (?, ?, ?, ?, unixepoch() * 1000) ON CONFLICT(event_id) DO NOTHING")
    .bind(crypto.randomUUID(), eventId, event.event ?? "unknown", rawBody).run();
  return c.json({ received: true });
});

async function recordCapturedPayment(db: D1Database, payment: typeof payments.$inferSelect, razorpayPaymentId: string) {
  const accounts = await db.prepare("SELECT account_code, id FROM accounts WHERE business_id = ? AND account_code IN ('RAZORPAY_CLEARING', 'ACCOUNTS_RECEIVABLE') AND active = 1")
    .bind(payment.businessId).all<{ account_code: string; id: string }>();
  const accountIds = new Map((accounts.results ?? []).map((account) => [account.account_code, account.id]));
  const clearingAccountId = accountIds.get("RAZORPAY_CLEARING");
  const receivableAccountId = accountIds.get("ACCOUNTS_RECEIVABLE");
  if (!clearingAccountId || !receivableAccountId) throw new Error("Required payment ledger accounts are not configured for this business.");
  const entryId = crypto.randomUUID();
  const now = Date.now();
  const statements = [
    db.prepare("INSERT INTO journal_entries (id, business_id, store_id, reference_type, reference_id, posted_at) SELECT ?, business_id, store_id, 'razorpay_payment', id, ? FROM payments WHERE id = ? AND status != 'captured' ON CONFLICT (business_id, reference_type, reference_id) DO NOTHING")
      .bind(entryId, now, payment.id),
    db.prepare("INSERT INTO journal_lines (id, business_id, store_id, journal_entry_id, account_id, debit_paise, credit_paise) SELECT ?, ?, ?, ?, ?, ?, 0 WHERE EXISTS (SELECT 1 FROM payments WHERE id = ? AND status != 'captured') ON CONFLICT (journal_entry_id, account_id) DO NOTHING")
      .bind(crypto.randomUUID(), payment.businessId, payment.storeId, entryId, clearingAccountId, payment.amountPaise, payment.id),
    db.prepare("INSERT INTO journal_lines (id, business_id, store_id, journal_entry_id, account_id, debit_paise, credit_paise) SELECT ?, ?, ?, ?, ?, 0, ? WHERE EXISTS (SELECT 1 FROM payments WHERE id = ? AND status != 'captured') ON CONFLICT (journal_entry_id, account_id) DO NOTHING")
      .bind(crypto.randomUUID(), payment.businessId, payment.storeId, entryId, receivableAccountId, payment.amountPaise, payment.id),
    db.prepare("UPDATE invoices SET paid_paise = MIN(total_paise, paid_paise + ?), balance_paise = MAX(0, balance_paise - ?), status = CASE WHEN balance_paise <= ? THEN 'paid' ELSE 'partial' END, updated_at = ? WHERE id = ? AND business_id = ? AND store_id = ? AND EXISTS (SELECT 1 FROM payments WHERE id = ? AND status != 'captured')")
      .bind(payment.amountPaise, payment.amountPaise, payment.amountPaise, now, payment.invoiceId, payment.businessId, payment.storeId, payment.id),
    db.prepare("UPDATE sales SET paid_paise = (SELECT paid_paise FROM invoices WHERE id = ?), payment_status = (SELECT status FROM invoices WHERE id = ?) WHERE id = (SELECT sale_id FROM invoices WHERE id = ?) AND EXISTS (SELECT 1 FROM payments WHERE id = ? AND status != 'captured')")
      .bind(payment.invoiceId, payment.invoiceId, payment.invoiceId, payment.id),
    db.prepare("UPDATE purchases SET paid_paise = (SELECT paid_paise FROM invoices WHERE id = ?), payment_status = (SELECT status FROM invoices WHERE id = ?) WHERE id = (SELECT purchase_id FROM invoices WHERE id = ?) AND EXISTS (SELECT 1 FROM payments WHERE id = ? AND status != 'captured')")
      .bind(payment.invoiceId, payment.invoiceId, payment.invoiceId, payment.id),
    db.prepare("UPDATE payments SET razorpay_payment_id = ?, status = 'captured', updated_at = ? WHERE id = ? AND status != 'captured'")
      .bind(razorpayPaymentId, now, payment.id),
    db.prepare("INSERT INTO payment_transactions (id, business_id, store_id, payment_id, transaction_type, gateway_reference, amount_paise, status) SELECT ?, ?, ?, ?, 'capture', ?, ?, 'captured' WHERE EXISTS (SELECT 1 FROM payments WHERE id = ? AND status = 'captured' AND razorpay_payment_id = ?) ON CONFLICT DO NOTHING")
      .bind(crypto.randomUUID(), payment.businessId, payment.storeId, payment.id, razorpayPaymentId, payment.amountPaise, payment.id, razorpayPaymentId),
  ];
  await db.batch(statements);
}

type ProductValues = {
  name: string;
  description: string | null;
  sku: string | null;
  categoryId: string | null;
  brand: string | null;
  barcode: string | null;
  unit: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  discountPricePaise: number | null;
  images: string[];
  lowStockThreshold: number;
  gstRate: number;
  openingQuantity: number;
  active: boolean;
};

function parseProductBody(body: Record<string, unknown>):
  | { ok: true; values: ProductValues }
  | { ok: false; error: string } {
  const text = (key: string) => typeof body[key] === "string" ? (body[key] as string).trim() : "";
  const parseRupees = (value: unknown): number | null => {
    if (typeof value !== "string" && typeof value !== "number") return null;
    if (typeof value === "string" && !value.trim()) return null;
    const rupees = Number(value);
    const paise = Math.round(rupees * 100);
    return Number.isFinite(rupees) && rupees >= 0 && Number.isSafeInteger(paise) ? paise : null;
  };
  const name = text("name");
  const description = text("description") || null;
  const sku = text("sku") || null;
  const categoryId = text("categoryId") || null;
  const brand = text("brand") || null;
  const barcode = text("barcode") || null;
  const unit = text("unit") || "Piece";
  const sellingInput = body.sellingPrice ?? body.unitPrice ?? body.unitPricePaise;
  const sellingPricePaise = body.sellingPrice === undefined && body.unitPrice === undefined
    ? Number.isSafeInteger(Number(sellingInput)) && Number(sellingInput) >= 0 ? Number(sellingInput) : null
    : parseRupees(sellingInput);
  const purchasePricePaise = body.purchasePricePaise === undefined
    ? parseRupees(body.purchasePrice ?? 0)
    : Number.isSafeInteger(Number(body.purchasePricePaise)) && Number(body.purchasePricePaise) >= 0
      ? Number(body.purchasePricePaise) : null;
  const discountInput = body.discountPrice;
  const discountPricePaise = body.discountPricePaise !== undefined
    ? Number.isSafeInteger(Number(body.discountPricePaise)) && Number(body.discountPricePaise) >= 0
      ? Number(body.discountPricePaise) : null
    : typeof discountInput === "string" && !discountInput.trim() ? null
      : discountInput === undefined ? null : parseRupees(discountInput);
  const gstRate = Number(body.gstRate ?? 0);
  const lowStockThreshold = Number(body.lowStockThreshold ?? 5);
  const openingQuantity = Number(body.openingQuantity ?? 0);
  const images = body.images === undefined ? [] : body.images;
  const active = body.status === "inactive" ? false
    : body.status === "active" ? true
      : body.active === false || body.active === 0 || body.active === "0" ? false : true;
  if (!name || name.length > 160 || (description?.length ?? 0) > 5000 || (sku?.length ?? 0) > 64 ||
      (categoryId?.length ?? 0) > 80 || (brand?.length ?? 0) > 100 || (barcode?.length ?? 0) > 128 ||
      unit.length > 32 || sellingPricePaise === null || purchasePricePaise === null ||
      (discountInput !== undefined && discountInput !== "" && discountPricePaise === null) ||
      (body.discountPricePaise !== undefined && discountPricePaise === null) ||
      (discountPricePaise !== null && discountPricePaise > sellingPricePaise) ||
      !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100 ||
      !Number.isFinite(lowStockThreshold) || lowStockThreshold < 0 ||
      !Number.isFinite(openingQuantity) || openingQuantity < 0 || openingQuantity > 1_000_000_000 ||
      (body.status !== undefined && body.status !== "active" && body.status !== "inactive") ||
      !Array.isArray(images) || images.length > maxProductImages ||
      !images.every((key) => typeof key === "string" && key.length <= 512)) {
    return { ok: false, error: "Provide a product name, valid prices, images, stock and a GST rate between 0 and 100." };
  }
  return {
    ok: true,
    values: {
      name, description, sku, categoryId, brand, barcode, unit,
      purchasePricePaise, sellingPricePaise, discountPricePaise,
      images: images as string[], lowStockThreshold, gstRate, openingQuantity, active,
    },
  };
}

function canManageProducts(session: Session) {
  return session.role === "owner" || session.role === "admin";
}

async function productHasUniqueConflict(
  db: D1Database,
  session: Session,
  sku: string | null,
  barcode: string | null,
  exceptId: string,
) {
  if (sku) {
    const existing = await db.prepare(
      "SELECT id FROM products WHERE business_id = ? AND store_id = ? AND sku = ? AND id <> ? LIMIT 1",
    ).bind(session.businessId, session.storeId, sku, exceptId).first();
    if (existing) return true;
  }
  if (barcode) {
    const existing = await db.prepare(
      "SELECT id FROM products WHERE business_id = ? AND store_id = ? AND barcode = ? AND id <> ? LIMIT 1",
    ).bind(session.businessId, session.storeId, barcode, exceptId).first();
    if (existing) return true;
  }
  return false;
}

function isProductConstraintError(cause: unknown) {
  return cause instanceof Error && /UNIQUE constraint failed: products\.(business_id|sku|barcode)/i.test(cause.message);
}

function isInsufficientStockError(cause: unknown) {
  return cause instanceof Error && /insufficient_stock/i.test(cause.message);
}

async function createSession(db: D1Database, user: typeof users.$inferSelect, secret: string, rememberMe: boolean) {
  const jti = crypto.randomUUID();
  const maxAge = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  const exp = Math.floor(Date.now() / 1000) + maxAge;
  await db.prepare("INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(jti, user.id, exp * 1000).run();
  const payload = { sub: user.id, businessId: user.businessId, storeId: user.storeId, role: user.role, exp, jti };
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(payload)))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  return { token: `${encoded}.${await hmacHex(secret, encoded)}`, maxAge };
}

function sessionCookie(token: string, maxAge: number) {
  return `__Host-kolte_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearSessionCookie() {
  return "__Host-kolte_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}

function normalizeEmail(email: string | undefined) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function isValidEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function loginRateKey(ip: string, email: string) {
  return `auth:login:${await sha256Hex(`${ip}:${email}`)}`;
}

async function allowAttempt(env: Env, key: string, maximum: number, ttlSeconds: number) {
  const attempts = Number(await env.CACHE.get(key) ?? "0");
  if (attempts >= maximum) return false;
  await env.CACHE.put(key, String(attempts + 1), { expirationTtl: ttlSeconds });
  return true;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createOpaqueToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function createEmailVerification(db: D1Database, userId: string) {
  const token = createOpaqueToken();
  const now = Date.now();
  await db.batch([
    db.prepare("UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL").bind(now, userId),
    db.prepare("INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), userId, await sha256Hex(token), now + 24 * 60 * 60 * 1000, now),
  ]);
  return { token };
}

async function createPasswordReset(db: D1Database, userId: string) {
  const token = createOpaqueToken();
  const now = Date.now();
  await db.batch([
    db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL").bind(now, userId),
    db.prepare("INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), userId, await sha256Hex(token), now + 30 * 60 * 1000, now),
  ]);
  return { token };
}

async function sendEmail(env: Env, to: string, subject: string, html: string) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new Error("Email provider is not configured.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, html }),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

app.onError((error, c) => {
  console.error("API request failed", error);
  return c.json({ error: "Internal server error." }, 500);
});

export default app;
