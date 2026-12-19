import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./session";

describe("password hashing", () => {
  it("uses bcrypt for new passwords and rejects mismatches", async () => {
    const encoded = await hashPassword("correct horse battery staple");
    expect(encoded).toMatch(/^\$2[aby]\$12\$/);
    await expect(verifyPassword("correct horse battery staple", encoded)).resolves.toBe(true);
    await expect(verifyPassword("incorrect password", encoded)).resolves.toBe(false);
  });

  it("rejects passwords that do not meet the minimum length", async () => {
    await expect(hashPassword("short")).rejects.toThrow(RangeError);
  });
});
