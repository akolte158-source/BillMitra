# Kolte Business Hub

Kolte Business Hub is scaffolded as a React/Vite frontend and a Hono API on Cloudflare Workers. Cloudflare D1 is the relational source of truth; Drizzle ORM is used for application queries. D1 migrations are in `backend/migrations/`. R2 is bound for private file storage and KV is reserved for non-financial caching.

## Working modules

- D1 schema and migrations cover business/store records, products, customers/suppliers, sales/purchases, invoices, payments, accounting, GST, subscriptions, audit, and notifications.
- First-run workspace setup, bcrypt password hashes (legacy PBKDF2 hashes upgrade after successful sign-in), expiring D1-backed sessions, HttpOnly cookie authentication, and server-side logout/revocation.
- Public registration, duplicate-email rejection, optional email verification, single-use time-limited password-reset links, and KV-backed login throttling.
- Dashboard, sales, purchases, inventory, customers, suppliers, accounts, users, categories, expenses, invoices, payments, stores, eCommerce orders, notifications, subscriptions, settings, and reports are navigable and backed by scoped API list/create or report endpoints where applicable.
- POS sales and purchases use D1 batches for document lines, stock movements, invoices (sales), and GST records. Sales check stock before posting.
- Product and inventory management supports scoped create/list/edit/deactivate, category/price/stock filters, purchase/selling/discount prices, barcode and unit data, R2 image uploads, stock adjustments/history, low/out-of-stock alerts, and inventory valuation. Product catalog writes are restricted to business owners and administrators; a D1 trigger prevents negative stock movements.
- Razorpay order creation, server-side signature verification, signed webhooks, idempotency keys, gateway amount/order checks, and payment capture journal entries.
- Frontend buttons that require authentication prompt for sign-in; reports can be downloaded as CSV. The dashboard does not invent financial data.

This is a functioning development foundation, not a production-complete accounting ERP. Before live business use, finish and independently test balanced accounting posting for sales/purchases/expenses and gateway settlement fees, refund/reconciliation workflows, PDF/file delivery, edit/archive/role-permission administration, GST return compliance, and concurrency-safe stock reservation. Razorpay checkout UI and end-to-end live Razorpay testing also require valid Razorpay test credentials. Do not treat reports as statutory filings without accountant review.

## Local development

1. Install Node.js 20+ and dependencies with `npm install` in both `backend` and `frontend`.
2. The D1 database/account identifiers are already set in `backend/wrangler.jsonc`. Local Wrangler uses a simulated D1; it does not connect to your remote account.
3. Keep `backend/.dev.vars` local and untracked. Set a random `SESSION_SECRET` (at least 32 characters). Add Resend test credentials (`RESEND_API_KEY`, `EMAIL_FROM`) to enable verification/password reset email delivery. Add Razorpay test credentials only if testing the gateway.
4. Run the backend with `npm run dev`. Startup applies pending migrations to Wrangler's local D1 emulator before listening. `npm run db:migrate:local` remains available to apply migrations manually.
5. From `frontend`, run `npm install` and `npm run dev`. Vite proxies `/api` requests to `http://localhost:8787`.

## Frontend API configuration

The frontend sends all API requests through `VITE_API_BASE_URL` and includes browser credentials for cookie-based sessions. For local development, `frontend/.env.example` uses `/api`; the Vite development server proxies that path to the local Wrangler server on port 8787. The frontend dev-server address is not an API URL.

For the current Render setup, `frontend/.env.production` sets `VITE_API_BASE_URL=/api` and `API_PROXY_TARGET=https://billmitra-1.onrender.com`. Vite preview proxies same-origin `/api` requests to that backend service, while local development continues to proxy `/api` to `http://localhost:8787`. Set or override these variables in the frontend host's production environment when changing service URLs. Do not set the frontend URL as the API proxy target.

The API allows credentialed CORS requests only from the exact `APP_ORIGIN`; the configured Render backend returned a healthy `/api/health` response and allowed the frontend origin in its CORS preflight. The session cookie is `Secure`, `HttpOnly`, and `SameSite=Lax`. The Render frontend and API hostnames are cross-site, so the same-origin `/api` preview proxy is needed for cookie sessions. Keep `APP_ORIGIN` set to the browser-visible frontend origin.

The Render backend currently starts Wrangler in local development mode, which simulates D1, R2, and KV rather than using durable Cloudflare resources. Do not use that Render API as a production data store; deploy the backend Worker with its configured Cloudflare bindings for production. The Render proxy target can then be changed to a same-origin proxy or replaced with a custom-domain route to that Worker.

On an empty database, the app offers first-run business/store/owner setup. Public registration is at `/register`. Login accepts `{ "email": "...", "password": "...", "rememberMe": true }` at `POST /api/auth/login`; the session is returned only as a `Secure`, `HttpOnly`, `SameSite=Lax` cookie. Remembered sessions expire after 30 days; standard sessions after 12 hours. Reset requests only work for verified email addresses. Configure Resend locally to receive verification and reset links; without mail configuration, account creation/login still work but email verification and password recovery cannot complete. The frontend stores no session token. There is no default credential.

New passwords use bcrypt (12 rounds), with a maximum of 72 UTF-8 bytes. Existing PBKDF2 hashes upgrade to bcrypt after successful sign-in when the password fits that limit. The Worker CPU budget is set to 1,000 ms for password hashing; deploy on a Workers plan that supports that CPU limit.

Run `npm run db:migrate:local` after pulling schema updates. The authentication migrations add email verification and one-use password reset token tables; product migration `0005_product_management.sql` adds catalog fields, image metadata, stock notes, and the negative-stock guard. Apply migrations remotely only when authorized.

## Deploying to Cloudflare

**Do not use the Cloudflare API token previously pasted in chat. Revoke it in Cloudflare and create a replacement token with only the required D1, Workers, R2, KV, and Pages permissions.** Never put that token in source code or commit it. Authenticate Wrangler using `npx wrangler login` or provide the rotated token through a protected environment variable in your terminal/CI.

1. The account ID and D1 database ID provided are configured in `backend/wrangler.jsonc`. Confirm the rotated token can access that account and database.
2. Create the R2 bucket with `npx wrangler r2 bucket create kolte-business-hub-files`. Create a KV namespace with `npx wrangler kv namespace create CACHE` and replace the KV placeholder ID in `wrangler.jsonc` with the returned ID.
3. Set Worker secrets from `backend` using `npx wrangler secret put SESSION_SECRET`, `npx wrangler secret put RESEND_API_KEY`, `npx wrangler secret put RAZORPAY_KEY_SECRET`, and `npx wrangler secret put RAZORPAY_WEBHOOK_SECRET`. Configure `EMAIL_FROM` as a Worker variable using a sender address verified with Resend. Set a Razorpay test/live key ID as a Worker variable; never put secret keys in Vite/Pages variables.
4. Set `APP_ORIGIN` to the exact production Pages/custom-domain origin, apply remote migrations using `npm run db:migrate:remote`, then deploy with `npm run deploy`.
5. In Cloudflare Pages, set `VITE_API_BASE_URL` to the deployed Worker URL ending in `/api`, set the production build command to `npm run build` in `frontend`, and the output directory to `dist`. Build the frontend after setting this variable. For browser cookie sessions, serve the Pages frontend and Worker API on the same site (custom-domain subdomains or a same-origin `/api` proxy); configure `APP_ORIGIN` to the exact frontend origin.
6. Configure Razorpay webhooks to the Worker `/api/payments/webhooks/razorpay` endpoint, with a separate webhook secret. Use test mode first; switch to live credentials only after end-to-end verification.

Deploy this architecture to **Cloudflare**, not Render. Render does not provide the Workers/D1/R2 bindings this backend uses; moving it to Render would require a backend/database rewrite. The current local development servers use a simulated D1 and do not deploy to or modify the remote database.

Razorpay secret keys are accessed only by the Worker. Never accept a frontend success callback as proof of payment, and do not collect or persist card numbers, CVV, UPI PINs, or OTPs.
