import { describe, expect, it } from "vitest";
import app, { type Env } from "./index";

const secret = "test-product-session-secret-that-is-long-enough";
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

function productEnvironment() {
  const statements: Array<{ query: string; params: unknown[] }> = [];
  let stockQuantity = 2;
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
          if (/FROM warehouses/i.test(query)) return { id: "warehouse-1" };
          if (/SELECT COALESCE\(SUM\(quantity\)/i.test(query)) return { quantity: stockQuantity };
          if (/AS unit_price_paise, gst_rate FROM products/i.test(query)) return { unit_price_paise: 1800, gst_rate: 0 };
          if (/FROM products WHERE id = \?/i.test(query)) return { id: params[0] };
          return null;
        },
        async all() {
          statements.push({ query, params });
          if (/FROM products p LEFT JOIN categories/i.test(query)) {
            return { results: [{ id: "product-1", business_id: "business-1", store_id: "store-1", stock_quantity: 3 }] };
          }
          return { results: [] };
        },
        async run() {
          statements.push({ query, params });
          if (/INSERT INTO stock_movements/i.test(query)) stockQuantity += Number(params[5]);
          return { meta: { changes: 1 }, success: true };
        },
      };
      return statement;
    },
    async batch(batchStatements: Array<{ run: () => Promise<unknown> }>) {
      for (const statement of batchStatements) await statement.run();
      return [];
    },
  } as unknown as D1Database;
  const files = {
    put: async (key: string) => { statements.push({ query: "R2 PUT", params: [key] }); },
    get: async () => null,
    delete: async (key: string) => { statements.push({ query: "R2 DELETE", params: [key] }); },
  } as unknown as R2Bucket;
  return {
    env: { DB: db, FILES: files, SESSION_SECRET: secret, APP_ORIGIN: "https://billmitra-lm54.onrender.com" } as Env,
    statements,
  };
}

describe("product and inventory routes", () => {
  it("requires an authenticated session and scopes product lists to the session store", async () => {
    const { env, statements } = productEnvironment();
    const denied = await app.request("/api/products", {}, env);
    expect(denied.status).toBe(401);

    const response = await app.request("/api/products", { headers: { Cookie: await cookie() } }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      records: [{ id: "product-1", business_id: "business-1", store_id: "store-1", stock_quantity: 3 }],
    });
    const productQuery = statements.find((statement) => /FROM products p LEFT JOIN categories/.test(statement.query));
    expect(productQuery?.query).toContain("WHERE p.business_id = ? AND p.store_id = ?");
    expect(productQuery?.params).toEqual(["business-1", "store-1"]);
  });

  it("creates a scoped product and records its opening stock", async () => {
    const { env, statements } = productEnvironment();
    const response = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: await cookie(), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Coffee",
        sku: "COFFEE-01",
        purchasePrice: "12.50",
        sellingPrice: "20",
        discountPrice: "18",
        openingQuantity: 4,
        unit: "Box",
        brand: "Kolte",
        barcode: "123456789",
        status: "active",
        images: [],
      }),
    }, env);
    expect(response.status).toBe(201);
    const productInsert = statements.find((statement) => /INSERT INTO products/.test(statement.query));
    const stockInsert = statements.find((statement) => /INSERT INTO stock_movements/.test(statement.query));
    expect(productInsert?.params.slice(1, 3)).toEqual(["business-1", "store-1"]);
    expect(productInsert?.params).toContain(1250);
    expect(productInsert?.params).toContain(2000);
    expect(productInsert?.params).toContain(1800);
    expect(stockInsert?.params).toContain(4);
  });

  it("restricts product creation to business owners and administrators", async () => {
    const { env, statements } = productEnvironment();
    const response = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: await cookie("staff"), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Restricted", sellingPrice: 10 }),
    }, env);
    expect(response.status).toBe(403);
    expect(statements.some((statement) => /INSERT INTO products/.test(statement.query))).toBe(false);
  });

  it("updates products and deactivates them without deleting stock history", async () => {
    const { env, statements } = productEnvironment();
    const update = await app.request("/api/products/product-1", {
      method: "PUT",
      headers: { Cookie: await cookie(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Updated coffee", sellingPrice: 21, purchasePrice: 13, images: [] }),
    }, env);
    expect(update.status).toBe(200);
    const updateStatement = statements.find((statement) => /UPDATE products SET category_id/.test(statement.query));
    expect(updateStatement?.query).toContain("business_id = ? AND store_id = ?");
    expect(updateStatement?.params.slice(-3)).toEqual(["product-1", "business-1", "store-1"]);

    const remove = await app.request("/api/products/product-1", {
      method: "DELETE",
      headers: { Cookie: await cookie() },
    }, env);
    expect(remove.status).toBe(200);
    const deactivateStatement = statements.find((statement) => /UPDATE products SET active = 0/.test(statement.query));
    expect(deactivateStatement?.query).toContain("business_id = ? AND store_id = ?");
  });

  it("rejects manual stock removal that would make inventory negative", async () => {
    const { env, statements } = productEnvironment();
    const response = await app.request("/api/products/product-1/stock-adjustments", {
      method: "POST",
      headers: { Cookie: await cookie(), "Content-Type": "application/json" },
      body: JSON.stringify({ direction: "remove", quantity: 3, notes: "damaged" }),
    }, env);
    expect(response.status).toBe(409);
    expect(statements.some((statement) => /INSERT INTO stock_movements/.test(statement.query))).toBe(false);
  });

  it("decreases inventory through the existing sale workflow", async () => {
    const { env, statements } = productEnvironment();
    const response = await app.request("/api/sales", {
      method: "POST",
      headers: { Cookie: await cookie(), "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ productId: "product-1", quantity: 1 }] }),
    }, env);
    expect(response.status).toBe(201);
    const saleMovement = statements.find((statement) =>
      /INSERT INTO stock_movements/.test(statement.query) && statement.params[6] === "sale",
    );
    expect(saleMovement?.params[5]).toBe(-1);
  });

  it("stores supported product images under the authenticated business and store", async () => {
    const { env, statements } = productEnvironment();
    const form = new FormData();
    form.append("images", new Blob(["image-data"], { type: "image/png" }), "product.png");
    const response = await app.request("/api/products/images", {
      method: "POST",
      headers: { Cookie: await cookie() },
      body: form,
    }, env);
    expect(response.status).toBe(201);
    const result = await response.json() as { keys: string[] };
    expect(result.keys[0]).toMatch(/^products\/business-1\/store-1\//);
    expect(statements.some((statement) => statement.query === "R2 PUT")).toBe(true);
  });
});
