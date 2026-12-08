import { createHash, randomBytes } from "node:crypto";

export function createRegistrationSummaryToken() {
  return randomBytes(32).toString("base64url");
}

export function isRegistrationSummaryToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function hashRegistrationSummaryToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
