import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for small secrets kept in the database (two-factor secrets). The key is derived from
 * SECRETS_KEY with SHA-256, so the owner can make SECRETS_KEY with a password manager (any random
 * text of at least 32 characters) instead of a command line.
 * Stored format: v1.<iv base64>.<ciphertext base64>.<tag base64>
 */
function keyFrom(secretsKey: string): Buffer {
  if (secretsKey.length < 32) throw new Error("SECRETS_KEY must have at least 32 characters");
  return createHash("sha256").update(`mc-secret-box-v1:${secretsKey}`).digest();
}

export function seal(plaintext: string, secretsKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secretsKey), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64")}.${ct.toString("base64")}.${cipher.getAuthTag().toString("base64")}`;
}

/** Throws if the value was changed or sealed with another key. */
export function open(sealed: string, secretsKey: string): string {
  const [version, iv, ct, tag] = sealed.split(".");
  if (version !== "v1" || !iv || !ct || !tag) throw new Error("sealed value is malformed");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secretsKey), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}
