import jwt from "jsonwebtoken";
import { createHmac } from "node:crypto";

export const JWT_SECRET = process.env.JWT_SECRET ?? "dev-secret-change-me";
export const COOKIE_NAME = "anser_token";

export function credentialVersion(passwordHash: string) {
  return createHmac("sha256", JWT_SECRET).update(passwordHash).digest("hex");
}

export function signToken(userId: string, passwordHash: string) {
  return jwt.sign({ sub: userId, credential: credentialVersion(passwordHash) }, JWT_SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): { sub: string; credential: string } | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload !== "object" || typeof payload.sub !== "string" || typeof payload.credential !== "string")
      return null;
    return { sub: payload.sub, credential: payload.credential };
  } catch {
    return null;
  }
}

export const authCookieOptions = {
  httpOnly: true as const,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 7 * 24 * 60 * 60,
};
