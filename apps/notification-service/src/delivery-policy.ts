import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function retryAt(
  attempt: number,
  now: Date,
  expiry: Date,
  retryAfterSeconds = 0,
): Date | null {
  if (
    !Number.isInteger(attempt) ||
    attempt < 1 ||
    attempt >= 3 ||
    !Number.isFinite(retryAfterSeconds) ||
    retryAfterSeconds < 0
  )
    return null;
  const delay = Math.max(attempt === 1 ? 60 : 300, retryAfterSeconds) * 1000;
  const at = now.getTime() + delay;
  return Number.isFinite(at) && at < expiry.getTime() ? new Date(at) : null;
}

export function classifyDeliveryFailure(status: number): "RETRY" | "PERMANENT" {
  return status === 429 || (status >= 500 && status <= 599)
    ? "RETRY"
    : "PERMANENT";
}

export function sealSnapshot(payload: Buffer, key: Buffer): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([
    Buffer.from([1]),
    nonce,
    cipher.getAuthTag(),
    encrypted,
  ]);
}

export function openSnapshot(snapshot: Buffer, key: Buffer): Buffer {
  if (snapshot.length < 29 || snapshot[0] !== 1)
    throw new Error("INVALID_SNAPSHOT");
  const cipher = createDecipheriv("aes-256-gcm", key, snapshot.subarray(1, 13));
  cipher.setAuthTag(snapshot.subarray(13, 29));
  return Buffer.concat([cipher.update(snapshot.subarray(29)), cipher.final()]);
}
