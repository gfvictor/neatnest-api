import { hashPassword, verifyPassword } from "./password";

describe("password", () => {
  it("accepts only the original password", async () => {
    const hash = await hashPassword("senha segura");
    expect(await verifyPassword("senha segura", hash)).toBe(true);
    expect(await verifyPassword("senha segurA", hash)).toBe(false);
  });

  it("salts each hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("treats composed and decomposed accents as the same password", async () => {
    const hash = await hashPassword("coração".normalize("NFC"));
    expect(await verifyPassword("coração".normalize("NFD"), hash)).toBe(true);
  });

  it("rejects malformed hashes", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "bcrypt$1$2$3$4$5")).toBe(false);
  });
});
