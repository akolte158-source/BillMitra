import { afterEach, describe, expect, it, vi } from "vitest";
import app, { type Env } from "./index";

function environment(databaseResult: { connected: number } | null | Error) {
  const queries: string[] = [];
  const db = {
    prepare(query: string) {
      queries.push(query);
      return {
        async first() {
          if (databaseResult instanceof Error) throw databaseResult;
          return databaseResult;
        },
      };
    },
  } as unknown as D1Database;
  const env = {
    DB: db,
    FILES: {} as R2Bucket,
    CACHE: {} as KVNamespace,
    APP_ORIGIN: "https://billmitra.example",
    SESSION_SECRET: "health-test-session-secret-with-sufficient-length",
    RAZORPAY_KEY_ID: "",
    RAZORPAY_KEY_SECRET: "",
    RAZORPAY_WEBHOOK_SECRET: "",
  } as Env;
  return { env, queries };
}

afterEach(() => vi.restoreAllMocks());

describe("API health check", () => {
  it("verifies the database before reporting both health routes as connected", async () => {
    const { env, queries } = environment({ connected: 1 });

    for (const path of ["/api/health", "/api/v1/health"]) {
      const response = await app.request(path, {}, env);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        status: "ok",
        database: { status: "connected" },
      });
    }

    expect(queries).toEqual(["SELECT 1 AS connected", "SELECT 1 AS connected"]);
  });

  it("reports database outages without exposing internal errors", async () => {
    const error = new Error("database connection details");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { env } = environment(error);
    const response = await app.request("/api/v1/health", {}, env);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "degraded",
      database: { status: "unavailable" },
    });
    expect(log).toHaveBeenCalledWith("D1 health check failed.", error);
  });

  it("does not claim connectivity when the database check returns no confirmation", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { env } = environment(null);
    const response = await app.request("/api/v1/health", {}, env);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "degraded",
      database: { status: "unavailable" },
    });
    expect(log).toHaveBeenCalledWith("D1 health check did not return the expected result.");
  });
});
