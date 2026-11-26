import type { NextFunction, Request, Response } from "express";
import {
  AuthService,
  SESSION_COOKIE_NAME,
  type PublicUser,
  type UserRole,
} from "../services/AuthService.js";
import type { IRelationalRepository } from "../repositories/PostgresRepository.js";

export interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
}

export function createAuthMiddleware(authService: AuthService, relationalRepo: IRelationalRepository) {
  const requireAuth = async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    const token = request.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!token) {
      response.status(401).json({
        error: "Sesión requerida. Inicia sesión para continuar.",
        code: "ERR_AUTH_MISSING",
      });
      return;
    }

    const payload = authService.verifySessionToken(token);
    if (!payload) {
      authService.clearSessionCookie(response);
      response.status(401).json({
        error: "Sesión inválida o expirada. Vuelve a iniciar sesión.",
        code: "ERR_AUTH_TOKEN_INVALID",
      });
      return;
    }

    // Verificación obligatoria contra la Base de Datos Relacional (PostgreSQL)
    const user = await relationalRepo.findUserPublicById(payload.sub);
    if (!user) {
      authService.clearSessionCookie(response);
      response.status(401).json({
        error: "Usuario no encontrado o deshabilitado.",
        code: "ERR_AUTH_TOKEN_INVALID",
      });
      return;
    }

    request.authUser = user;
    next();
  };

  const requireRole = (...allowedRoles: UserRole[]) => {
    return (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
      if (!request.authUser) {
        response.status(401).json({ error: "No autenticado.", code: "ERR_AUTH_MISSING" });
        return;
      }
      if (!allowedRoles.includes(request.authUser.rol)) {
        response.status(403).json({
          error: `Acceso denegado. Se requiere rol: ${allowedRoles.join(" o ")}.`,
          code: "ERR_AUTH_FORBIDDEN",
        });
        return;
      }
      next();
    };
  };

  return { requireAuth, requireRole };
}
