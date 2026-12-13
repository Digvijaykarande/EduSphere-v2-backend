import crypto from "crypto";
import env from "../config/env.js";

/**
 * Reversible encryption for the "show password to the principal" feature.
 *
 * The login hash (bcrypt) is still what authenticates users. This vault holds
 * a SECOND, encrypted copy so an authorised principal / assigned faculty can
 * read a password back and hand it to someone who forgot it. AES-256-GCM
 * (authenticated), random 12-byte IV per value, key from env.
 *
 * Stored format: v1:<iv b64>:<tag b64>:<ciphertext b64>
 */
function getKey() {
  const material =
    env.CREDENTIAL_ENCRYPTION_KEY ||
    `dev-only:${env.JWT_ACCESS_SECRET}`;
  return crypto.createHash("sha256").update(material).digest();
}

export function encryptCredential(plain) {
  if (plain === undefined || plain === null || plain === "") return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

export function decryptCredential(payload) {
  if (!payload || typeof payload !== "string") return null;
  try {
    const [v, ivB64, tagB64, dataB64] = payload.split(":");
    if (v !== "v1") return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getKey(),
      Buffer.from(ivB64, "base64")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return dec.toString("utf8");
  } catch {
    // Wrong key / tampered value - treat as unavailable rather than crashing.
    return null;
  }
}
