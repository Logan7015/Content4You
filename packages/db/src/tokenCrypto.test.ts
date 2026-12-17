import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken, parseTokenKey } from "./tokenCrypto";

const key = randomBytes(32);

describe("token encryption", () => {
  it("round-trips and never stores plaintext", () => {
    const enc = encryptToken("ya29.secret-token", key);
    expect(enc).not.toContain("secret");
    expect(decryptToken(enc, key)).toBe("ya29.secret-token");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptToken("same", key)).not.toBe(encryptToken("same", key));
  });

  it("rejects tampered values and wrong keys", () => {
    const enc = encryptToken("token", key);
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptToken(parts.join("."), key)).toThrow();
    expect(() => decryptToken(enc, randomBytes(32))).toThrow();
  });

  it("validates key length", () => {
    expect(() => parseTokenKey(undefined)).toThrow(/not set/);
    expect(() => parseTokenKey(Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
    expect(parseTokenKey(key.toString("base64")).equals(key)).toBe(true);
  });
});
