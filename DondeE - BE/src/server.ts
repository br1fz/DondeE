import "dotenv/config";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { dbManager } from "./database.js";
import type { IMailProvider } from "./interfaces/IMailProvider.js";
import { createAuthMiddleware, type AuthenticatedRequest } from "./middleware/authMiddleware.js";
import { createRateLimiter } from "./middleware/rateLimitMiddleware.js";
import {
  PostgresRepository,
  type TicketingMode,
  type VenueDocumentInput,
} from "./repositories/PostgresRepository.js";
import { AuthService, type PublicUser, type UserRole } from "./services/AuthService.js";
import { QrService } from "./services/QrService.js";
import { ResendMailAdapter } from "./services/ResendMailAdapter.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin) || origin.endsWith(".vercel.app")) {
        callback(null, true);
        return;
      }
      callback(new Error("Origen no permitido por política CORS"));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "256kb" }));
app.use(cookieParser());

// Limitadores de tasa (Rate Limiting)
const publicReadLimiter = createRateLimiter({ windowMs: 60_000, max: 120 });
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 25 });
const writeLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 45,
  keyGenerator: (req) => `u:${(req as AuthenticatedRequest).authUser?.id_usuario ?? req.ip ?? "anon"}`,
});

// Inyección de dependencias (DIP - SOLID)
const relationalRepo = new PostgresRepository();
const authService = new AuthService();
const qrService = new QrService();
const mailProvider: IMailProvider = new ResendMailAdapter(
  process.env.RESEND_API_KEY,
  process.env.RESEND_FROM_EMAIL
);
const { requireAuth, requireRole } = createAuthMiddleware(authService, relationalRepo);

let initPromise: Promise<void> | null = null;
function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = Promise.all([dbManager.init(), relationalRepo.init()]).then(() => undefined);
  }
  return initPromise;
}

app.use(async (_req, _res, next) => {
  await ensureInitialized();
  next();
});

async function dispatchDualAlert(params: {
  targetUserId: number;
  toEmail: string;
  userName: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  subject: string;
  footerNote?: string;
}) {
  const notif = await relationalRepo.createNotification({
    targetUserId: params.targetUserId,
    tipo: params.tipo,
    titulo: params.titulo,
    mensaje: params.mensaje,
  });
  const mail = await mailProvider.sendNotificationEmail({
    toEmail: params.toEmail,
    userName: params.userName,
    subject: params.subject,
    title: params.titulo,
    message: params.mensaje,
    footerNote: params.footerNote,
  });
  return { notif, mail };
}

function validateSha256Hex(hash: string): boolean {
  return /^[a-fA-F0-9]{64}$/.test(hash.trim());
}

function validatePhoneOptional(raw: unknown): string | null {
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const cleaned = String(raw).trim();
  if (!/^\+?[0-9\s-]{8,20}$/.test(cleaned)) {
    throw new Error("INVALID_PHONE");
  }
  return cleaned;
}

// ============================================================================
// 1. ESTADO Y SALUD HÍBRIDA (MONGODB ATLAS + POSTGRESQL)
// ============================================================================
app.get("/api/health", async (_request, response, next) => {
  try {
    const pgHealth = await relationalRepo.healthCheck();
    const health = await dbManager.getHealth(pgHealth);
    response.json(health);
  } catch (error) {
    next(error);
  }
});

// ============================================================================
// 2. AUTENTICACIÓN COOKIE HTTPONLY + TELÉFONO + GOOGLE OAUTH 2.0 (HU-01, HU-02)
// ============================================================================
app.post("/api/auth/register", authLimiter, async (request, response, next) => {
  try {
    const { nombre, email, password, rol, telefono } = request.body ?? {};
    const cleanName = String(nombre ?? "").trim();
    const cleanEmail = String(email ?? "").trim().toLowerCase();
    const rawPassword = String(password ?? "");

    if (cleanName.length < 2 || !cleanEmail.includes("@")) {
      response.status(400).json({ error: "Ingresa un nombre válido y un correo electrónico real." });
      return;
    }
    if (rawPassword.length < 8 || !/\d/.test(rawPassword)) {
      response.status(400).json({ error: "La contraseña debe tener al menos 8 caracteres y un número." });
      return;
    }

    const cleanPhone = validatePhoneOptional(telefono);
    const existing = await relationalRepo.findUserAuthByEmail(cleanEmail);
    if (existing) {
      response.status(409).json({ error: "Ya existe una cuenta registrada con ese correo electrónico.", code: "ERR_AUTH_EMAIL_EXISTS" });
      return;
    }

    const requestedRole: UserRole = rol === "HOST" ? "HOST" : "CLIENTE";
    const passwordHash = await authService.hashPassword(rawPassword);
    const createdUser = await relationalRepo.createUser({
      nombre: cleanName,
      email: cleanEmail,
      passwordHash,
      rol: requestedRole,
      telefono: cleanPhone,
      authProvider: "LOCAL",
    });

    const token = authService.signSessionToken(createdUser);
    authService.attachSessionCookie(response, token);

    response.status(201).json({ user: createdUser });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "INVALID_PHONE") {
      response.status(400).json({ error: "Formato de teléfono inválido. Usa formato ej: +56912345678." });
      return;
    }
    if (error instanceof Error && error.message === "EMAIL_EXISTS") {
      response.status(409).json({ error: "Ya existe una cuenta registrada con ese correo electrónico.", code: "ERR_AUTH_EMAIL_EXISTS" });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/login", authLimiter, async (request, response, next) => {
  try {
    const { email, password } = request.body ?? {};
    const cleanEmail = String(email ?? "").trim().toLowerCase();
    const rawPassword = String(password ?? "");

    if (!cleanEmail || !rawPassword) {
      response.status(400).json({ error: "Debes ingresar correo y contraseña.", code: "ERR_AUTH_CREDENTIALS" });
      return;
    }

    const userRecord = await relationalRepo.findUserAuthByEmail(cleanEmail);
    if (!userRecord || !(await authService.verifyPassword(rawPassword, userRecord.password_hash))) {
      response.status(401).json({ error: "Credenciales inválidas.", code: "ERR_AUTH_CREDENTIALS" });
      return;
    }

    const publicUser: PublicUser = {
      id_usuario: userRecord.id_usuario,
      nombre: userRecord.nombre,
      email: userRecord.email,
      telefono: userRecord.telefono ?? null,
      auth_provider: userRecord.auth_provider ?? "LOCAL",
      rol: userRecord.rol,
      id_recinto_asignado: userRecord.id_recinto_asignado ?? null,
      fecha_registro: userRecord.fecha_registro,
    };

    const token = authService.signSessionToken(publicUser);
    authService.attachSessionCookie(response, token);

    response.json({ ok: true, user: publicUser });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/google", authLimiter, async (request, response, next) => {
  try {
    const { idToken, rol, telefono } = request.body ?? {};
    if (!idToken || typeof idToken !== "string") {
      response.status(400).json({ error: "Falta el token de autenticación de Google." });
      return;
    }

    const googleInfo = await authService.verifyGoogleIdToken(idToken);
    const cleanPhone = validatePhoneOptional(telefono);
    const user = await relationalRepo.upsertGoogleUser({
      googleSub: googleInfo.sub,
      email: googleInfo.email,
      nombre: googleInfo.name,
      rol: rol === "HOST" ? "HOST" : "CLIENTE",
      telefono: cleanPhone,
    });

    const token = authService.signSessionToken(user);
    authService.attachSessionCookie(response, token);
    response.json({ ok: true, user });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "GOOGLE_OAUTH_NOT_CONFIGURED") {
        response.status(503).json({ error: "Google OAuth no está configurado aún en las variables del servidor (GOOGLE_CLIENT_ID)." });
        return;
      }
      if (error.message === "INVALID_GOOGLE_TOKEN") {
        response.status(401).json({ error: "Token de Google inválido o expirado." });
        return;
      }
      if (error.message === "INVALID_PHONE") {
        response.status(400).json({ error: "Formato de teléfono inválido." });
        return;
      }
    }
    next(error);
  }
});

app.patch("/api/auth/link-phone", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const cleanPhone = validatePhoneOptional(request.body?.telefono);
    if (!cleanPhone) {
      response.status(400).json({ error: "Debes ingresar un número de teléfono válido." });
      return;
    }
    const updated = await relationalRepo.linkUserPhone(request.authUser!.id_usuario, cleanPhone);
    response.json({ ok: true, user: updated });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "INVALID_PHONE") {
      response.status(400).json({ error: "Formato de teléfono inválido." });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/link-google", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const { idToken } = request.body ?? {};
    if (!idToken || typeof idToken !== "string") {
      response.status(400).json({ error: "Falta idToken de Google para vincular." });
      return;
    }
    const googleInfo = await authService.verifyGoogleIdToken(idToken);
    const updated = await relationalRepo.linkUserGoogle(request.authUser!.id_usuario, googleInfo.sub);
    response.json({ ok: true, user: updated });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "GOOGLE_OAUTH_NOT_CONFIGURED") {
      response.status(503).json({ error: "GOOGLE_CLIENT_ID no configurado en servidor." });
      return;
    }
    if (error instanceof Error && error.message === "INVALID_GOOGLE_TOKEN") {
      response.status(401).json({ error: "Token de Google inválido." });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/logout", (_request, response) => {
  authService.clearSessionCookie(response);
  response.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (request: AuthenticatedRequest, response) => {
  response.json({ user: request.authUser });
});

// ============================================================================
// 3. EXPLORACIÓN PÚBLICA NOSQL (MONGODB ATLAS + GEOJSON)
// ============================================================================
app.get("/api/search", publicReadLimiter, async (request, response, next) => {
  try {
    const query = String(request.query.q ?? "");
    const results = await dbManager.search(query);
    response.json(results);
  } catch (error) {
    next(error);
  }
});

app.get("/api/venues", publicReadLimiter, async (_request, response, next) => {
  try {
    const venues = await dbManager.getAllVenues(false);
    response.json(venues);
  } catch (error) {
    next(error);
  }
});

app.get("/api/venues/near", publicReadLimiter, async (request, response, next) => {
  try {
    const lng = Number(request.query.lng ?? -71.6245);
    const lat = Number(request.query.lat ?? -33.0425);
    const maxDistance = Number(request.query.maxDistance ?? 3000);
    const venues = await dbManager.getVenuesNear(lng, lat, maxDistance);
    response.json(venues);
  } catch (error) {
    next(error);
  }
});

app.get("/api/events", publicReadLimiter, async (_request, response, next) => {
  try {
    const events = await dbManager.getAllEvents();
    response.json(events);
  } catch (error) {
    next(error);
  }
});

app.get("/api/reviews", publicReadLimiter, async (request, response, next) => {
  try {
    const venueId = request.query.venueId ? Number(request.query.venueId) : undefined;
    const reviews = await dbManager.getReviews(venueId);
    response.json(reviews);
  } catch (error) {
    next(error);
  }
});

// ============================================================================
// 4. MEDIOS DE PAGO SANDBOX TOKENIZADOS (HU-04 - MÁX. 5, SIN PAN NI CVV)
// ============================================================================
app.get("/api/payment-methods", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const cards = await relationalRepo.listPaymentMethods(request.authUser!.id_usuario);
    response.json(cards);
  } catch (error) {
    next(error);
  }
});

app.post("/api/payment-methods", requireAuth, writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const body = request.body ?? {};
    if (body.pan || body.cardNumber || body.cvv || body.cvc) {
      response.status(400).json({ error: "No envíes ni almacenes números PAN completos ni códigos CVV." });
      return;
    }

    const tipo = body.tipo === "VIRTUAL" ? "VIRTUAL" : "FISICA";
    const marca = String(body.marca ?? "Visa").trim().slice(0, 30);
    const ultimos4 = String(body.ultimos_4 ?? "").trim();
    const alias = String(body.alias ?? `${marca} ${ultimos4}`).trim().slice(0, 60);

    if (!/^\d{4}$/.test(ultimos4)) {
      response.status(400).json({ error: "Debes indicar exactamente los últimos 4 dígitos de la tarjeta tokenizada." });
      return;
    }

    const created = await relationalRepo.createPaymentMethod({
      userId: request.authUser!.id_usuario,
      tipo,
      marca,
      ultimos_4: ultimos4,
      alias,
    });
    response.status(201).json(created);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "MAX_PAYMENT_METHODS_REACHED") {
      response.status(409).json({ error: "Límite alcanzado: puedes registrar máximo 5 tarjetas activas por cuenta." });
      return;
    }
    next(error);
  }
});

app.delete("/api/payment-methods/:id", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const cardId = Number(request.params.id);
    if (!cardId) {
      response.status(400).json({ error: "Identificador de tarjeta inválido." });
      return;
    }
    const deleted = await relationalRepo.deletePaymentMethod(request.authUser!.id_usuario, cardId);
    if (!deleted) {
      response.status(404).json({ error: "Medio de pago no encontrado." });
      return;
    }
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// ============================================================================
// 5. RESERVAS TRANSACCIONALES, QR ÚNICO, ASISTIDO SIN VERIFICACIÓN Y RESEND (HU-03, HU-06)
// ============================================================================
async function enrichReservationsWithQr(
  rows: Awaited<ReturnType<PostgresRepository["getReservationsByUser"]>>,
  holderName: string
) {
  return Promise.all(
    rows.map(async (r) => {
      if (r.tipo_registro === "ASISTIDO_SIN_VERIFICACION") {
        return { ...r, qrDataUrl: null };
      }
      const qr = await qrService.generateTicketQr({
        ticketCode: r.ticket_code,
        reservationId: r.id_reserva,
        venueName: r.nombre_local,
        eventTitle: r.titulo_evento,
        holderName,
        quantity: r.cantidad_entradas,
      });
      return { ...r, qrDataUrl: qr.dataUrl };
    })
  );
}

app.get("/api/reservations", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const rows = await relationalRepo.getReservationsByUser(request.authUser!.id_usuario);
    response.json(await enrichReservationsWithQr(rows, request.authUser!.nombre));
  } catch (error) {
    next(error);
  }
});

app.get("/api/reservations/my", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const rows = await relationalRepo.getReservationsByUser(request.authUser!.id_usuario);
    response.json(await enrichReservationsWithQr(rows, request.authUser!.nombre));
  } catch (error) {
    next(error);
  }
});

async function handleCreateReservation(request: AuthenticatedRequest, response: Response, next: NextFunction) {
  try {
    const { eventId, quantity, id_medio_pago, modalidadQr, forceExternalAssist } = request.body ?? {};
    const parsedEventId = Number(eventId);
    const parsedQty = Number(quantity);

    if (!parsedEventId || !parsedQty || parsedQty < 1 || parsedQty > 5) {
      response.status(400).json({ error: "Parámetros inválidos: eventId y quantity (1 a 5) son obligatorios." });
      return;
    }

    const user = request.authUser!;
    const reservation = await relationalRepo.createReservationAtomic({
      userId: user.id_usuario,
      eventId: parsedEventId,
      quantity: parsedQty,
      paymentMethodId: id_medio_pago ? Number(id_medio_pago) : null,
      modalidadQr: modalidadQr === "CONSOLIDADA" ? "CONSOLIDADA" : "INDIVIDUAL",
      forceExternalAssist: Boolean(forceExternalAssist),
    });

    await dbManager.syncReservationStockAndInsert({
      ...reservation,
      userName: user.nombre,
    });

    if (reservation.tipo_registro === "ASISTIDO_SIN_VERIFICACION") {
      response.status(201).json({
        ok: true,
        reservation: { ...reservation, qrDataUrl: null },
        mailStatus: { success: true, simulated: true, messageId: "external-assist" },
        aforo_remanente: reservation.aforo_remanente,
      });
      return;
    }

    const qr = await qrService.generateTicketQr({
      ticketCode: reservation.ticket_code,
      reservationId: reservation.id_reserva,
      venueName: reservation.nombre_local,
      eventTitle: reservation.titulo_evento,
      holderName: user.nombre,
      quantity: reservation.cantidad_entradas,
    });

    const mailStatus = await mailProvider.sendReservationConfirmation({
      toEmail: user.email,
      userName: user.nombre,
      venueName: reservation.nombre_local,
      eventTitle: reservation.titulo_evento,
      reservationId: String(reservation.id_reserva),
      ticketCode: reservation.ticket_code,
      ticketCodes: reservation.ticket_codes,
      quantity: reservation.cantidad_entradas,
      totalPaid: reservation.total_pagado,
      date: reservation.fecha_evento,
      qrCodeBuffer: qr.buffer,
    });

    response.status(201).json({
      ok: true,
      reservation: { ...reservation, qrDataUrl: qr.dataUrl },
      mailStatus,
      aforo_remanente: reservation.aforo_remanente,
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "EVENT_NOT_FOUND") {
        response.status(404).json({ error: "Evento no encontrado." });
        return;
      }
      if (error.message === "EVENT_NOT_AVAILABLE") {
        response.status(409).json({ error: "Este evento no se encuentra disponible para reservas actualmente." });
        return;
      }
      if (error.message === "INVALID_PAYMENT_METHOD") {
        response.status(400).json({ error: "El medio de pago seleccionado no es válido." });
        return;
      }
      if (error.message === "INSUFFICIENT_CAPACITY") {
        response.status(409).json({
          error: "Cupos insuficientes para el evento seleccionado.",
          code: "CAPACITY_EXCEEDED",
        });
        return;
      }
    }
    next(error);
  }
}

app.post("/api/reservations", requireAuth, writeLimiter, handleCreateReservation);
app.post("/api/reservas", requireAuth, writeLimiter, handleCreateReservation);

async function handleResendQr(request: AuthenticatedRequest, response: Response, next: NextFunction) {
  try {
    const reservaId = Number(request.params.id);
    if (!reservaId) {
      response.status(400).json({ error: "Identificador de reserva inválido." });
      return;
    }

    const user = request.authUser!;
    const reservation = await relationalRepo.getReservationByIdForUser(reservaId, user.id_usuario);
    if (!reservation) {
      response.status(404).json({ error: "Reserva no encontrada para tu cuenta." });
      return;
    }
    if (reservation.tipo_registro === "ASISTIDO_SIN_VERIFICACION") {
      response.status(400).json({ error: "Las entradas compradas en boletería externa se gestionan directamente con esa plataforma." });
      return;
    }

    const qr = await qrService.generateTicketQr({
      ticketCode: reservation.ticket_code,
      reservationId: reservation.id_reserva,
      venueName: reservation.nombre_local,
      eventTitle: reservation.titulo_evento,
      holderName: user.nombre,
      quantity: reservation.cantidad_entradas,
    });

    const mailStatus = await mailProvider.sendReservationConfirmation({
      toEmail: user.email,
      userName: user.nombre,
      venueName: reservation.nombre_local,
      eventTitle: reservation.titulo_evento,
      reservationId: String(reservation.id_reserva),
      ticketCode: reservation.ticket_code,
      ticketCodes: reservation.ticket_codes,
      quantity: reservation.cantidad_entradas,
      totalPaid: reservation.total_pagado,
      date: reservation.fecha_evento,
      qrCodeBuffer: qr.buffer,
    });

    response.json({ ok: true, mailStatus, qrDataUrl: qr.dataUrl });
  } catch (error) {
    next(error);
  }
}

app.get("/api/reservations/:id/resend-qr", authLimiter, requireAuth, handleResendQr);
app.get("/api/reservas/:id/resend-qr", authLimiter, requireAuth, handleResendQr);

// ============================================================================
// 6. RESEÑAS VERIFICADAS (HU-05 - ASISTIDA + REALIZADO + <= 150 PALABRAS + EDIT/DELETE)
// ============================================================================
app.post("/api/reviews", requireAuth, writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const { rating, comment, venueId } = request.body ?? {};
    const parsedRating = Number(rating);
    const parsedVenueId = Number(venueId);
    const cleanComment = String(comment ?? "").trim();

    if (!parsedVenueId || parsedRating < 1 || parsedRating > 5 || !cleanComment) {
      response.status(400).json({ error: "Campos obligatorios: venueId, rating (1-5) y comment." });
      return;
    }

    const user = request.authUser!;
    const relReview = await relationalRepo.createVerifiedReview({
      rating: parsedRating,
      comment: cleanComment,
      userId: user.id_usuario,
      venueId: parsedVenueId,
    });

    const created = await dbManager.createReview({
      id_resena: Number(relReview.id_resena),
      rating: parsedRating,
      comment: cleanComment,
      userId: user.id_usuario,
      venueId: parsedVenueId,
      userName: user.nombre,
    });

    response.status(201).json(created);
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "REVIEW_TOO_LONG") {
        response.status(400).json({ error: "La reseña no puede superar las 150 palabras." });
        return;
      }
      if (error.message === "OWNER_CANNOT_REVIEW") {
        response.status(403).json({ error: "El dueño del local no puede publicar reseñas sobre su propio recinto." });
        return;
      }
      if (error.message === "REVIEW_REQUIRES_ATTENDANCE") {
        response.status(403).json({
          error: "Solo asistentes verificados (entrada QR validada en puerta en evento REALIZADO) pueden dejar reseña.",
          code: "ERR_REVIEW_NOT_VERIFIED",
        });
        return;
      }
      if (error.message === "REVIEW_ALREADY_EXISTS") {
        response.status(409).json({ error: "Ya publicaste una reseña para este recinto. Puedes editarla o eliminarla." });
        return;
      }
      if (error.message === "VENUE_NOT_FOUND") {
        response.status(404).json({ error: "Recinto no encontrado." });
        return;
      }
    }
    next(error);
  }
});

app.put("/api/reviews/:id", requireAuth, writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const reviewId = Number(request.params.id);
    const parsedRating = Number(request.body?.rating);
    const cleanComment = String(request.body?.comment ?? "").trim();

    if (!reviewId || parsedRating < 1 || parsedRating > 5 || !cleanComment) {
      response.status(400).json({ error: "Campos obligatorios: rating (1-5) y comment." });
      return;
    }

    const updated = await relationalRepo.updateVerifiedReview({
      reviewId,
      userId: request.authUser!.id_usuario,
      rating: parsedRating,
      comment: cleanComment,
    });
    await dbManager.updateReviewInMongo({
      reviewId,
      venueId: Number(updated.id_recinto),
      rating: parsedRating,
      comment: cleanComment,
    });
    response.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "REVIEW_TOO_LONG") {
      response.status(400).json({ error: "La reseña no puede superar las 150 palabras." });
      return;
    }
    if (error instanceof Error && error.message === "REVIEW_NOT_FOUND") {
      response.status(404).json({ error: "Reseña no encontrada o no pertenece a tu cuenta." });
      return;
    }
    next(error);
  }
});

app.delete("/api/reviews/:id", requireAuth, writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const reviewId = Number(request.params.id);
    if (!reviewId) {
      response.status(400).json({ error: "Identificador de reseña inválido." });
      return;
    }
    const deleted = await relationalRepo.deleteVerifiedReview(reviewId, request.authUser!.id_usuario);
    if (!deleted) {
      response.status(404).json({ error: "Reseña no encontrada o no pertenece a tu cuenta." });
      return;
    }
    await dbManager.deleteReviewInMongo(reviewId, deleted.id_recinto);
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// ============================================================================
// 7. PANEL ADMINISTRADOR DE LOCAL (HOST - HU-06, HU-07)
// ============================================================================
app.get("/api/host/venues", requireAuth, requireRole("HOST", "ADMIN"), async (request: AuthenticatedRequest, response, next) => {
  try {
    const venues = await relationalRepo.listVenuesByHost(request.authUser!.id_usuario);
    response.json(venues);
  } catch (error) {
    next(error);
  }
});

app.get("/api/host/events", requireAuth, requireRole("HOST", "ADMIN"), async (request: AuthenticatedRequest, response, next) => {
  try {
    const events = await relationalRepo.listEventsByHost(request.authUser!.id_usuario);
    response.json(events);
  } catch (error) {
    next(error);
  }
});

app.post("/api/host/venues", requireAuth, requireRole("HOST", "ADMIN"), writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const {
      nombre_local,
      direccion,
      sector,
      ciudad,
      tipo,
      lat,
      lng,
      patente_municipal,
      modalidad_entradas,
      url_boleteria_externa,
      aforo_total,
      precio_entrada,
      documentos,
    } = request.body ?? {};

    if (!nombre_local || !direccion || !patente_municipal) {
      response.status(400).json({ error: "Nombre del local, dirección y patente municipal son obligatorios." });
      return;
    }

    const mode: TicketingMode =
      modalidad_entradas === "NATIVO_DONDEE" || modalidad_entradas === "EXTERNO"
        ? modalidad_entradas
        : "HIBRIDO";

    if ((mode === "HIBRIDO" || mode === "EXTERNO") && (!url_boleteria_externa || !String(url_boleteria_externa).startsWith("http"))) {
      response.status(400).json({ error: "Debes indicar la URL HTTPS de la boletería externa para modalidad HÍBRIDO o EXTERNO." });
      return;
    }

    const sanitizedDocs: VenueDocumentInput[] = [];
    if (Array.isArray(documentos)) {
      for (const doc of documentos) {
        const sha = String(doc?.sha256_hash ?? "");
        const summary = doc?.ficha_resumen && typeof doc.ficha_resumen === "object" ? doc.ficha_resumen : {};
        if (!validateSha256Hex(sha)) {
          response.status(400).json({ error: "Cada documento debe incluir una huella criptográfica SHA-256 válida (64 hex)." });
          return;
        }
        if (Buffer.byteLength(JSON.stringify(summary), "utf8") > 2048) {
          response.status(400).json({ error: "La ficha técnica resumida del documento no debe superar 2 KB (diseño ultraligero Vercel)." });
          return;
        }
        sanitizedDocs.push({
          tipo_doc: doc.tipo_doc || "PATENTE_ALCOHOLES",
          nombre_archivo: String(doc.nombre_archivo || "documento.pdf").slice(0, 180),
          mime_type: String(doc.mime_type || "application/pdf").slice(0, 80),
          tamano_bytes: Math.max(1, Number(doc.tamano_bytes || 1024)),
          sha256_hash: sha.toLowerCase(),
          ficha_resumen: summary,
        });
      }
    }

    const created = await relationalRepo.createVenue({
      nombre_local: String(nombre_local).trim(),
      direccion: String(direccion).trim(),
      sector: String(sector || "Centro").trim(),
      ciudad: String(ciudad || "Valparaíso").trim(),
      tipo: tipo === "club" || tipo === "bar" ? tipo : "pub",
      lat: Number(lat ?? -33.044),
      lng: Number(lng ?? -71.624),
      patente_municipal: String(patente_municipal).trim().toUpperCase(),
      modalidad_entradas: mode,
      url_boleteria_externa: url_boleteria_externa ? String(url_boleteria_externa).trim() : null,
      aforo_total: Math.max(20, Number(aforo_total ?? 150)),
      precio_entrada: Math.max(0, Number(precio_entrada ?? 5000)),
      id_host: request.authUser!.id_usuario,
      documentos: sanitizedDocs,
    });

    await dbManager.syncVenueCreated(created);

    const admins = await relationalRepo.findUsersByRole("ADMIN");
    for (const adm of admins) {
      await relationalRepo.createNotification({
        targetUserId: adm.id_usuario,
        tipo: "NUEVO_RECINTO_PENDIENTE",
        titulo: "Nuevo local pendiente de revisión",
        mensaje: `El Administrador de Local registró "${created.nombre_local}" (${created.ciudad}) con patente ${created.patente_municipal}.`,
      });
    }

    response.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

app.post("/api/host/validators", requireAuth, requireRole("HOST", "ADMIN"), writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const { nombre, email, password, id_recinto } = request.body ?? {};
    const venueId = Number(id_recinto);
    if (!nombre || !email || !password || !venueId) {
      response.status(400).json({ error: "Nombre, email, contraseña e id_recinto son obligatorios para crear un Validador." });
      return;
    }

    const hostVenues = await relationalRepo.listVenuesByHost(request.authUser!.id_usuario);
    if (request.authUser!.rol !== "ADMIN" && !hostVenues.some((v) => Number(v.id_recinto) === venueId)) {
      response.status(403).json({ error: "Solo puedes asignar validadores a tus propios locales." });
      return;
    }

    const hash = await authService.hashPassword(String(password));
    const created = await relationalRepo.createUser({
      nombre: String(nombre).trim(),
      email: String(email).trim().toLowerCase(),
      passwordHash: hash,
      rol: "VALIDADOR",
      idRecintoAsignado: venueId,
    });
    response.status(201).json(created);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "EMAIL_EXISTS") {
      response.status(409).json({ error: "Ya existe un usuario con ese correo." });
      return;
    }
    next(error);
  }
});

app.post("/api/host/events", requireAuth, requireRole("HOST", "ADMIN"), writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const { titulo, descripcion, fecha_hora, precio_entrada, categoria_musical, aforo_total, id_recinto, ticket_provider } = request.body ?? {};
    const parsedAforo = Number(aforo_total);
    if (!titulo || !fecha_hora || !id_recinto || !Number.isFinite(parsedAforo) || parsedAforo < 1) {
      response.status(400).json({ error: "Título, fecha, recinto y aforo total (>= 1) son obligatorios." });
      return;
    }

    const created = await relationalRepo.createEvent(
      {
        titulo: String(titulo).trim(),
        descripcion: String(descripcion ?? "").trim(),
        fecha_hora: String(fecha_hora).trim(),
        precio_entrada: Math.max(0, Number(precio_entrada ?? 0)),
        categoria_musical: String(categoria_musical ?? "Música en Vivo").trim(),
        aforo_total: Math.floor(parsedAforo),
        id_recinto: Number(id_recinto),
        ticket_provider: String(ticket_provider ?? "Passline"),
      },
      request.authUser!.id_usuario
    );

    await dbManager.syncEventCreated(created);

    const admins = await relationalRepo.findUsersByRole("ADMIN");
    for (const adm of admins) {
      await relationalRepo.createNotification({
        targetUserId: adm.id_usuario,
        tipo: "EVENTO_POR_APROBAR",
        titulo: "Nuevo evento en estado CREANDO",
        mensaje: `El evento "${created.titulo}" (${created.aforo_total} cupos) espera revisión de parámetros y aforo.`,
      });
    }

    response.status(201).json(created);
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "VENUE_NOT_FOUND") {
        response.status(404).json({ error: "El recinto seleccionado no existe." });
        return;
      }
      if (error.message === "FORBIDDEN_VENUE") {
        response.status(403).json({ error: "No eres propietario de ese recinto." });
        return;
      }
      if (error.message === "VENUE_NOT_APPROVED") {
        response.status(409).json({ error: "El recinto aún está PENDIENTE de validación por un Administrador Global." });
        return;
      }
      if (error.message === "EVENT_CAPACITY_EXCEEDS_VENUE") {
        response.status(409).json({ error: "El aforo del evento supera el aforo máximo autorizado del local." });
        return;
      }
    }
    next(error);
  }
});

app.patch("/api/host/events/:id/status", requireAuth, requireRole("HOST", "ADMIN"), writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const eventId = Number(request.params.id);
    const { action, motivo } = request.body ?? {};
    if (!eventId || (action !== "CONFIRM_ZERO_STOCK" && action !== "REALIZADO" && action !== "CANCELADO")) {
      response.status(400).json({ error: "Acción inválida: usa 'CONFIRM_ZERO_STOCK', 'REALIZADO' o 'CANCELADO'." });
      return;
    }

    const result = await relationalRepo.updateEventStatusHost({
      eventId,
      hostId: request.authUser!.id_usuario,
      action,
      motivo: motivo ? String(motivo).trim() : undefined,
    });

    if (action === "CONFIRM_ZERO_STOCK") {
      await dbManager.syncEventStatus(eventId, "APROBADO", true);
    } else {
      await dbManager.syncEventStatus(eventId, action);
    }

    if (action === "CANCELADO") {
      const motivoTxt = motivo ? ` Motivo informado: ${String(motivo).trim()}.` : "";
      for (const buyer of result.attendeesToNotify) {
        await dispatchDualAlert({
          targetUserId: buyer.id_usuario,
          toEmail: buyer.email,
          userName: buyer.nombre,
          tipo: "EVENTO_CANCELADO_REEMBOLSO",
          titulo: `Evento Cancelado: ${result.event.titulo}`,
          subject: `Cancelación y reembolso externo — ${result.event.titulo}`,
          mensaje: `El evento "${result.event.titulo}" ha sido cancelado.${motivoTxt} Para gestionar tu devolución, sigue el procedimiento oficial de reembolso de la boletería o canal externo utilizado (DondeE no procesa reembolsos dentro de la app).`,
          footerNote: "Mensaje emitido desde cuenta administrativa DondeE.",
        });
      }

      const admins = await relationalRepo.findUsersByRole("ADMIN");
      for (const adm of admins) {
        await dispatchDualAlert({
          targetUserId: adm.id_usuario,
          toEmail: adm.email,
          userName: adm.nombre,
          tipo: "ADMIN_EVENTO_CANCELADO",
          titulo: "Evento Cancelado",
          subject: `[Alerta Admin] Evento Cancelado: ${result.event.titulo}`,
          mensaje: `El Administrador de Local canceló el evento "${result.event.titulo}" (ID ${eventId}).${motivoTxt} Se notificó a ${result.attendeesToNotify.length} asistente(s) sobre reembolso externo.`,
        });
      }
    }

    response.json({ ok: true, event: result.event, notified_attendees: result.attendeesToNotify.length });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "EVENT_NOT_FOUND") {
        response.status(404).json({ error: "Evento no encontrado." });
        return;
      }
      if (error.message === "FORBIDDEN_EVENT") {
        response.status(403).json({ error: "No tienes permisos sobre este evento." });
        return;
      }
      if (error.message === "STOCK_NOT_ZERO") {
        response.status(409).json({ error: "Solo puedes confirmar cierre por agotamiento cuando el aforo disponible es 0." });
        return;
      }
    }
    next(error);
  }
});

app.patch("/api/host/events/:id/stock", requireAuth, requireRole("HOST", "ADMIN"), writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const eventId = Number(request.params.id);
    const available = Number(request.body?.aforo_disponible);
    if (!eventId || Number.isNaN(available) || available < 0) {
      response.status(400).json({ error: "Valor de aforo disponible inválido." });
      return;
    }

    const updated = await relationalRepo.updateEventStock(eventId, available, request.authUser!.id_usuario);
    if (!updated) {
      response.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    await dbManager.syncEventStock(eventId, Number(updated.aforo_disponible));
    response.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "FORBIDDEN_EVENT") {
      response.status(403).json({ error: "No tienes permisos sobre el stock de este evento." });
      return;
    }
    next(error);
  }
});

// ============================================================================
// 8. VALIDADOR DE PUERTA (VALIDADOR / HOST - HU-07)
// ============================================================================
app.post("/api/validator/scan", requireAuth, requireRole("VALIDADOR", "HOST", "ADMIN"), writeLimiter, async (request: AuthenticatedRequest, response, next) => {
  try {
    const codigoQr = String(request.body?.codigo_qr ?? "").trim();
    if (!codigoQr) {
      response.status(400).json({ error: "Debes ingresar o escanear un código QR." });
      return;
    }

    const user = request.authUser!;
    const result = await relationalRepo.scanQrAtDoor({
      codigoQr,
      validatorUserId: user.id_usuario,
      validatorVenueId: user.id_recinto_asignado ?? null,
      validatorRole: user.rol,
    });

    response.json({ ok: true, ...result });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === "QR_NOT_FOUND") {
        response.status(404).json({ error: "Código QR no encontrado o no emitido por DondeE." });
        return;
      }
      if (error.message === "FORBIDDEN_VENUE_QR") {
        response.status(403).json({ error: "Este código QR pertenece a otro recinto diferente al asignado." });
        return;
      }
      if (error.message === "EVENT_CANCELLED") {
        response.status(409).json({ error: "El evento asociado a este QR fue CANCELADO." });
        return;
      }
      if (error.message === "QR_ALREADY_USED") {
        response.status(409).json({ error: "Este código QR ya fue validado previamente (ASISTIDA).", code: "ERR_QR_ALREADY_USED" });
        return;
      }
    }
    next(error);
  }
});

// ============================================================================
// 9. PANEL ADMINISTRADOR GLOBAL (ADMIN - HU-08) Y NOTIFICACIONES
// ============================================================================
app.get("/api/admin/venues", requireAuth, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const venues = await relationalRepo.listAllVenuesAdmin();
    response.json(venues);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/venues/:id/validate", requireAuth, requireRole("ADMIN"), writeLimiter, async (request, response, next) => {
  try {
    const venueId = Number(request.params.id);
    const { estado_validacion, motivo } = request.body ?? {};
    if (!venueId || (estado_validacion !== "APROBADO" && estado_validacion !== "RECHAZADO")) {
      response.status(400).json({ error: "Debes indicar estado_validacion: 'APROBADO' o 'RECHAZADO'." });
      return;
    }

    const updated = await relationalRepo.updateVenueValidation(venueId, estado_validacion, motivo ? String(motivo) : undefined);
    if (!updated) {
      response.status(404).json({ error: "Recinto no encontrado." });
      return;
    }

    await dbManager.syncVenueValidation(venueId, estado_validacion);

    if (updated.host) {
      await dispatchDualAlert({
        targetUserId: Number(updated.host.id_usuario),
        toEmail: updated.host.email,
        userName: updated.host.nombre,
        tipo: `RECINTO_${estado_validacion}`,
        titulo: `Local ${estado_validacion}: ${updated.nombre_local}`,
        subject: `Resolución DondeE sobre tu local: ${updated.nombre_local}`,
        mensaje:
          estado_validacion === "APROBADO"
            ? `Tu recinto "${updated.nombre_local}" fue APROBADO y ya es visible en el mapa de DondeE.`
            : `Tu recinto "${updated.nombre_local}" fue RECHAZADO.${motivo ? ` Observación: ${motivo}` : ""}`,
      });
    }

    response.json(updated);
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/events", requireAuth, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const events = await relationalRepo.listAllEventsAdmin();
    response.json(events);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/events/:id/validate", requireAuth, requireRole("ADMIN"), writeLimiter, async (request, response, next) => {
  try {
    const eventId = Number(request.params.id);
    const { estado_evento, motivo } = request.body ?? {};
    if (!eventId || (estado_evento !== "APROBADO" && estado_evento !== "RECHAZADO")) {
      response.status(400).json({ error: "Debes indicar estado_evento: 'APROBADO' o 'RECHAZADO'." });
      return;
    }

    const updated = await relationalRepo.validateEventAdmin(eventId, estado_evento, motivo ? String(motivo) : undefined);
    if (!updated) {
      response.status(404).json({ error: "Evento no encontrado." });
      return;
    }

    await dbManager.syncEventStatus(eventId, estado_evento);

    if (updated.host) {
      await dispatchDualAlert({
        targetUserId: Number(updated.host.id_usuario),
        toEmail: updated.host.email,
        userName: updated.host.nombre,
        tipo: `EVENTO_${estado_evento}`,
        titulo: `Evento ${estado_evento}: ${updated.titulo}`,
        subject: `Resolución DondeE sobre evento: ${updated.titulo}`,
        mensaje:
          estado_evento === "APROBADO"
            ? `Tu evento "${updated.titulo}" pasó la verificación de aforo (${updated.aforo_total} cupos) y ya está visible en el mapa.`
            : `Tu evento "${updated.titulo}" fue RECHAZADO.${motivo ? ` Motivo: ${motivo}` : ""}`,
      });
    }

    response.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "EVENT_CAPACITY_EXCEEDS_VENUE") {
      response.status(409).json({ error: "No se puede aprobar: el aforo del evento supera el aforo máximo del local." });
      return;
    }
    next(error);
  }
});

app.get("/api/notifications", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const list = await relationalRepo.listNotifications(request.authUser!.id_usuario);
    response.json(list);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/notifications/:id/read", requireAuth, async (request: AuthenticatedRequest, response, next) => {
  try {
    const notifId = Number(request.params.id);
    if (!notifId) {
      response.status(400).json({ error: "Identificador inválido." });
      return;
    }
    const ok = await relationalRepo.markNotificationRead(request.authUser!.id_usuario, notifId);
    response.json({ ok });
  } catch (error) {
    next(error);
  }
});

app.get("/api/users", requireAuth, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const users = await relationalRepo.listUsersPublic();
    response.json(users);
  } catch (error) {
    next(error);
  }
});

// ============================================================================
// 10. ANALÍTICA NOSQL (MQL Y AGGREGATION PIPELINES)
// ============================================================================
app.get("/api/analytics/venues-summary", publicReadLimiter, async (_request, response, next) => {
  try {
    const rows = await dbManager.getVenuesSummary();
    response.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/api/venues/top-rated", publicReadLimiter, async (_request, response, next) => {
  try {
    const rows = await dbManager.getTopRatedVenues();
    response.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/api/events/almost-sold-out", publicReadLimiter, async (_request, response, next) => {
  try {
    const rows = await dbManager.getAlmostSoldOutEvents();
    response.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/api/users/inactive", requireAuth, requireRole("ADMIN"), async (_request, response, next) => {
  try {
    const rows = await dbManager.getInactiveUsers();
    response.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/api/nosql/collections", publicReadLimiter, async (_request, response, next) => {
  try {
    const stats = await dbManager.getCollectionsStats();
    response.json(stats);
  } catch (error) {
    next(error);
  }
});

app.use((_request, response) => {
  response.status(404).json({ error: "Ruta no encontrada" });
});

app.use((error: Error, _request: Request, response: Response, _next: NextFunction) => {
  console.error("[Server Error]", error.message);
  response.status(500).json({ error: "Error interno del servidor" });
});

export default app;

if (process.env.VERCEL !== "1") {
  ensureInitialized().then(() => {
    app.listen(port, () => {
      console.log(`DondeE API Hibrida escuchando en http://localhost:${port}`);
    });
  });
}
