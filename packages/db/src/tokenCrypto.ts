/**
 * Encrypts social OAuth tokens before they are written to social_account,
 * and decrypts them when the API or worker needs them. AES-256-GCM with a
 * random 12-byte IV per value. Stored format: "v1.<iv>.<tag>.<ciphertext>" (base64url).
 *
 * The key is TOKEN_ENCRYPTION_KEY: 32 random bytes, base64 (openssl rand -base64 32).
 * Lives in @c4y/db because both apps/api (OAuth connect) and apps/worker
 * (token refresh, publishing) read and write these columns.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

export function parseTokenKey(base64Key: string | undefined): Buffer {
  if (!base64Key) throw new Error("TOKEN_ENCRYPTION_KEY is not set");
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32)");
  }
  return key;
}

export function encryptToken(plaintext: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), enc.toString("base64url")].join(".");
}

export function decryptToken(stored: string, key: Buffer): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error("Unrecognised encrypted token format");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
