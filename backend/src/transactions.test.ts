import { describe, expect, it } from "vitest";
import app, { type Env } from "./index";

const secret = "transaction-test-session-secret-with-sufficient-length";
const session = {
  sub: "user-1",
  businessId: "business-1",
  storeId: "store-1",
  role: "owner",
  exp: Math.floor(Date.now() / 1000) + 3600,
  jti: "session-1",
};

async function cookie(role = session.role) {
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ ...session, role }))))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded)));
  const hex = Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `__Host-kolte_session=${encoded}.${hex}`;
}

function transactionEnvironment(options: { insufficientStock?: boolean } = {}) {
  const statements: Array<{ query: string; params: unknown[] }> = [];
  const accountCodes = [
    "ACCOUNTS_RECEIVABLE", "ACCOUNTS_PAYABLE", "SALES_REVENUE", "PURCHASES",
    "GST_OUTPUT", "GST_INPUT", "CASH", "BANK",
  ];
  const db = {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement = {
        query,
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async first() {
          if (/FROM auth_sessions/i.test(query)) return { active: 1 };
          if (/FROM customers WHERE id = \?/i.test(query)) return {
            id: "customer-1", name: "Customer One", phone: "9999999999", address: "Main Road",
          };
          if (/FROM suppliers WHERE id = \?/i.test(query)) return {
            id: "supplier-1", name: "Supplier One", phone: "8888888888", address: "Market Road",
          };
          if (/FROM products WHERE id = \?/i.test(query)) return {
            id: "product-1", name: "Notebook", sku: "NB-1", unit: "Piece",
            unit_price_paise: 10000, purchase_price_paise: 7000,
            discount_price_paise: null, gst_rate: 18,
          };
          if (/UPDATE invoice_sequences SET next_number/i.test(query)) return { allocated: 1 };
          if (/FROM warehouses WHERE business_id/i.test(query)) return { id: "warehouse-1" };
          if (/FROM sales WHERE business_id/i.test(query) && /idempotency_key/i.test(query)) return null;
          if (/FROM purchases WHERE business_id/i.test(query) && /idempotency_key/i.test(query)) return null;
          if (/FROM invoices WHERE business_id/i.test(query) && /invoice_number/i.test(query)) return null;
          return null;
        },
        async all() {
          statements.push({ query, params });
          if (/SELECT account_code, id FROM accounts/i.test(query)) {
            return { results: accountCodes.map((account_code) => ({ account_code, id: `account-${account_code}` })) };
          }
          return { results: [] };
        },
        async run() {
          statements.push({ query, params });
          return { meta: { changes: 1 }, success: true };
        },
      };
      return statement;
    },
    async batch(batchStatements: Array<{ run: () => Promise<unknown>; query?: string }>) {
      for (const statement of batchStatements) {
        if (options.insufficientStock && /INSERT INTO stock_movements/i.test(statement.query ?? "")) {
          throw new Error("insufficient_stock");
        }
        await statement.run();
      }
      return batchStatements.map(() => ({ meta: { changes: 1 }, success: true }));
    },
  } as unknown as D1Database;
  const env = {
    DB: db,
    FILES: {} as R2Bucket,
    CACHE: {} as KVNamespace,
    SESSION_SECRET: secret,
    APP_ORIGIN: "https://billmitra-lm54.onrender.com",
  } as Env;
  return { env, statements };
}

describe("business transaction routes", () => {
  it("creates an isolated sales invoice, adjusts stock, and posts balanced journal lines", async () => {
    const { env, statements } = transactionEnvironment();
    const response = await app.request("/api/transactions/sales", {
      method: "POST",
      headers: {
        Cookie: await cookie(),
        "Content-Type": "application/json",
        "Idempotency-Key": "sale-workflow-0001",
      },
      body: JSON.stringify({
        contactId: "customer-1",
        date: "2025-01-15",
        paidAmount: "10.00",
        items: [{
          productId: "product-1",
          quantity: 2,
          unitPrice: "100.00",
          discount: "1.00",
          gstRate: 18,
        }],
      }),
    }, env);

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      totalPaise: 23482,
      paidPaise: 1000,
      balancePaise: 22482,
      paymentStatus: "partial",
    });
    const saleInsert = statements.find((statement) => /INSERT INTO sales \(/i.test(statement.query));
    expect(saleInsert?.params.slice(1, 3)).toEqual(["business-1", "store-1"]);
    const stockMovement = statements.find((statement) =>
      /INSERT INTO stock_movements/i.test(statement.query) && statement.params[5] === -2,
    );
    expect(stockMovement).toBeDefined();
    const journalLines = statements.filter((statement) => /INSERT INTO journal_lines/i.test(statement.query));
    const totals = journalLines.reduce((sum, line) => {
      if (/debit_paise, credit_paise\) SELECT .*?, 0 WHERE/i.test(line.query)) sum.debit += Number(line.params[5] ?? 0);
      else if (/debit_paise, credit_paise\) SELECT .*?, 0, \?/i.test(line.query)) sum.credit += Number(line.params[5] ?? 0);
      else {
        sum.debit += Number(line.params[5] ?? 0);
        sum.credit += Number(line.params[6] ?? 0);
      }
      return sum;
    }, { debit: 0, credit: 0 });
    const { debit, credit } = totals;
    expect(debit).toBe(credit);
    expect(debit).toBe(24482);
  });

  it("rejects staff transaction writes before touching financial tables", async () => {
    const { env, statements } = transactionEnvironment();
    const response = await app.request("/api/transactions/sales", {
      method: "POST",
      headers: {
        Cookie: await cookie("staff"),
        "Content-Type": "application/json",
        "Idempotency-Key": "sale-staff-0001",
      },
      body: JSON.stringify({}),
    }, env);
    expect(response.status).toBe(403);
    expect(statements.some((statement) => /INSERT INTO sales|INSERT INTO invoices/i.test(statement.query))).toBe(false);
  });

  it("translates the D1 negative-stock guard into a conflict response", async () => {
    const { env } = transactionEnvironment({ insufficientStock: true });
    const response = await app.request("/api/transactions/sales", {
      method: "POST",
      headers: {
        Cookie: await cookie(),
        "Content-Type": "application/json",
        "Idempotency-Key": "sale-stock-0001",
      },
      body: JSON.stringify({
        contactId: "customer-1",
        date: "2025-01-15",
        items: [{ productId: "product-1", quantity: 2, unitPrice: "100.00", gstRate: 0 }],
      }),
    }, env);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "Transaction would make available stock negative." });
  });

  it("keeps contact reads scoped to the current business and store", async () => {
    const { env, statements } = transactionEnvironment();
    const response = await app.request("/api/contacts/customers", {
      headers: { Cookie: await cookie() },
    }, env);
    expect(response.status).toBe(200);
    const contactQuery = statements.find((statement) => /FROM customers c LEFT JOIN/i.test(statement.query));
    expect(contactQuery?.query).toContain("c.business_id = ? AND c.store_id = ?");
    expect(contactQuery?.params).toEqual(["business-1", "store-1"]);
  });
});
