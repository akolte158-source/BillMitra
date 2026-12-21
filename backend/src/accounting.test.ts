import { describe, expect, it } from "vitest";
import app, { type Env } from "./index";

const secret = "accounting-test-session-secret-with-sufficient-length";
const session = {
  sub: "user-1",
  businessId: "business-1",
  storeId: "store-1",
  role: "owner",
  exp: Math.floor(Date.now() / 1000) + 3600,
  jti: "session-1",
};

async function sessionCookie() {
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(session))))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded)));
  const hex = Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `__Host-kolte_session=${encoded}.${hex}`;
}

function accountingEnvironment() {
  const queries: Array<{ query: string; params: unknown[] }> = [];
  const rows = [
    {
      account_id: "cash", account_code: "1000", name: "Cash", account_type: "asset", active: 1,
      opening_balance_paise: 50, debit_paise: 1200, credit_paise: 300,
    },
    {
      account_id: "sales", account_code: "4000", name: "Sales", account_type: "income", active: 1,
      opening_balance_paise: 50, debit_paise: 300, credit_paise: 1200,
    },
  ];
  const db = {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async first() {
          if (/FROM auth_sessions/i.test(query)) return { active: 1 };
          return null;
        },
        async all() {
          queries.push({ query, params });
          return { results: rows };
        },
      };
      return statement;
    },
  } as unknown as D1Database;
  const env = {
    DB: db,
    FILES: {} as R2Bucket,
    CACHE: {} as KVNamespace,
    SESSION_SECRET: secret,
    APP_ORIGIN: "https://billmitra-lm54.onrender.com",
  } as Env;
  return { env, queries };
}

describe("accounting reports", () => {
  it("returns a tenant- and store-scoped report without interpreting opening-balance signs", async () => {
    const { env, queries } = accountingEnvironment();
    const response = await app.request("/api/accounting/trial-balance", {
      headers: { Cookie: await sessionCookie() },
    }, env);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      records: [
        {
          accountId: "cash", accountCode: "1000", name: "Cash", accountType: "asset", active: true,
          openingBalancePaise: 50, debitPaise: 1200, creditPaise: 300,
          debitBalancePaise: 900, creditBalancePaise: 0,
        },
        {
          accountId: "sales", accountCode: "4000", name: "Sales", accountType: "income", active: true,
          openingBalancePaise: 50, debitPaise: 300, creditPaise: 1200,
          debitBalancePaise: 0, creditBalancePaise: 900,
        },
      ],
      totals: { debitBalancePaise: 900, creditBalancePaise: 900 },
      balanced: true,
      basis: "journal_movements",
      openingBalancesIncluded: false,
    });
    expect(queries[0].params).toEqual([
      "business-1", "store-1", "business-1", "store-1", "business-1",
    ]);
  });

  it("requires a valid authenticated session", async () => {
    const { env } = accountingEnvironment();
    const response = await app.request("/api/accounting/trial-balance", {}, env);

    expect(response.status).toBe(401);
  });
});
