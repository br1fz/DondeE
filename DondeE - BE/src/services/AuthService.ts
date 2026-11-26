import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Response } from "express";

export type UserRole = "CLIENTE" | "HOST" | "VALIDADOR" | "ADMIN";
export type AuthProvider = "LOCAL" | "GOOGLE";

export interface PublicUser {
  id_usuario: number;
  nombre: string;
  email: string;
  telefono?: string | null;
  auth_provider?: AuthProvider;
  rol: UserRole;
  id_recinto_asignado?: number | null;
  fecha_registro?: string;
}

export interface JwtSessionPayload {
  sub: number;
  rol: UserRole;
  iat?: number;
  exp?: number;
}

export interface GoogleTokenInfo {
  sub: string;
  email: string;
  name: string;
}

export const SESSION_COOKIE_NAME = "dondee_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString("hex");

function resolveJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_DEV_SECRET;
}

export class AuthService {
  private readonly saltRounds = 10;

  async hashPassword(plainPassword: string): Promise<string> {
    return bcrypt.hash(plainPassword, this.saltRounds);
  }

  async verifyPassword(plainPassword: string, storedHash: string): Promise<boolean> {
    if (!storedHash || storedHash === "OAUTH_ONLY") return false;
    return bcrypt.compare(plainPassword, storedHash);
  }

  /**
   * Valida un ID Token emitido por Google Identity Services contra el endpoint oficial tokeninfo.
   */
  async verifyGoogleIdToken(idToken: string): Promise<GoogleTokenInfo> {
    const expectedClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!expectedClientId) {
      throw new Error("GOOGLE_OAUTH_NOT_CONFIGURED");
    }

    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );
    if (!res.ok) {
      throw new Error("INVALID_GOOGLE_TOKEN");
    }

    const data = (await res.json()) as Record<string, string | undefined>;
    if (
      data.aud !== expectedClientId ||
      data.email_verified !== "true" ||
      !data.sub ||
      !data.email
    ) {
      throw new Error("INVALID_GOOGLE_TOKEN");
    }

    return {
      sub: data.sub,
      email: data.email.toLowerCase(),
      name: (data.name || data.email.split("@")[0] || "Usuario Google").trim(),
    };
  }

  signSessionToken(user: Pick<PublicUser, "id_usuario" | "rol">): string {
    const payload: JwtSessionPayload = {
      sub: user.id_usuario,
      rol: user.rol,
    };
    return jwt.sign(payload, resolveJwtSecret(), { expiresIn: "8h" });
  }

  verifySessionToken(token: string): JwtSessionPayload | null {
    try {
      const decoded = jwt.verify(token, resolveJwtSecret());
      if (typeof decoded === "object" && decoded !== null && "sub" in decoded && "rol" in decoded) {
        return {
          sub: Number(decoded.sub),
          rol: decoded.rol as UserRole,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  attachSessionCookie(response: Response, token: string): void {
    const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
    response.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      path: "/",
      maxAge: SESSION_TTL_MS,
    });
  }

  clearSessionCookie(response: Response): void {
    const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
    response.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      path: "/",
    });
  }
}
