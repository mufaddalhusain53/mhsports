import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "mh_admin_session";
export type AdminRole = "super" | "viewer";

function getSecretKey() {
  const secret = process.env.ADMIN_SESSION_SECRET;

  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET is not configured.");
  }

  return new TextEncoder().encode(secret);
}

export function verifyAdminPin(pin: string) {
  const expectedPin = process.env.ADMIN_PIN;
  if (!expectedPin) {
    throw new Error("ADMIN_PIN is not configured.");
  }
  const provided = Buffer.from(pin);
  const expected = Buffer.from(expectedPin);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export function verifyViewerPin(pin: string) {
  const expectedPin = process.env.ADMIN_VIEWER_PIN;
  const superPin = process.env.ADMIN_PIN;
  if (!expectedPin || !superPin) {
    throw new Error("Admin PINs are not configured.");
  }
  const viewer = Buffer.from(expectedPin);
  const superAdmin = Buffer.from(superPin);
  if (viewer.length === superAdmin.length && timingSafeEqual(viewer, superAdmin)) {
    throw new Error("The view-only PIN must differ from the super admin PIN.");
  }
  const provided = Buffer.from(pin);
  return provided.length === viewer.length && timingSafeEqual(provided, viewer);
}

export async function createAdminSession(role: AdminRole = "super", expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 8) {
  const maxAge = Math.floor(expiresAt - Date.now() / 1000);
  if (maxAge <= 0 || maxAge > 60 * 60 * 8) throw new Error("Invalid admin session expiry.");
  const token = await new SignJWT({
    admin: true,
    role,
  })
    .setProtectedHeader({
      alg: "HS256",
    })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getSecretKey());

  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function getAdminSession(): Promise<{ role: AdminRole; expiresAt: number } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(
      token,
      getSecretKey()
    );

    if (payload.admin !== true || typeof payload.exp !== "number") return null;
    const role = payload.role === undefined || payload.role === "super" ? "super" : payload.role === "viewer" ? "viewer" : null;
    return role ? { role, expiresAt: payload.exp } : null;
  } catch {
    return null;
  }
}

export async function getAdminRole(): Promise<AdminRole | null> {
  return (await getAdminSession())?.role ?? null;
}

export async function createAuctionHandoff(challenge: string, next: string, expiresAt: number) {
  const now = Math.floor(Date.now() / 1000);
  if (expiresAt <= now) throw new Error("Admin session has expired.");
  return new SignJWT({ challenge, next, sessionExp: expiresAt })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("mh-sports-admin")
    .setAudience("beyond-auctions-admin")
    .setIssuedAt(now)
    .setExpirationTime(Math.min(now + 60, expiresAt))
    .sign(getSecretKey());
}

export async function verifyAuctionHandoff(token: string, challenge: string) {
  const { payload } = await jwtVerify(token, getSecretKey(), {
    algorithms: ["HS256"],
    issuer: "mh-sports-admin",
    audience: "beyond-auctions-admin",
  });
  if (payload.challenge !== challenge || typeof payload.next !== "string" ||
      typeof payload.sessionExp !== "number" || payload.sessionExp <= Date.now() / 1000) {
    throw new Error("Invalid admin handoff.");
  }
  return { next: payload.next, expiresAt: payload.sessionExp };
}

export async function isAdminAuthenticated() {
  return (await getAdminRole()) === "super";
}

export async function destroyAdminSession() {
  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}