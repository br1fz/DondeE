import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Pool, type PoolClient } from "pg";
import { ALL_EVENTS } from "../eventsData.js";
import type { AuthProvider, PublicUser, UserRole } from "../services/AuthService.js";

function readJsonWithoutBom<T>(filePath: string): T {
  const raw = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  return JSON.parse(raw) as T;
}

function resolveNosqlBaseDir(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), "..", "DondeE - BD", "nosql"),
    path.resolve(process.cwd(), "DondeE - BD", "nosql"),
    path.resolve(currentDir, "..", "..", "..", "DondeE - BD", "nosql"),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? null;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 2)}***@${domain}`;
}

export type TicketingMode = "NATIVO_DONDEE" | "HIBRIDO" | "EXTERNO";
export type EventLifecycleStatus = "CREANDO" | "APROBADO" | "REALIZADO" | "CANCELADO" | "RECHAZADO";
export type RegistrationType = "DONDEE_VERIFICABLE" | "ASISTIDO_SIN_VERIFICACION";

export interface AuthUserRecord extends PublicUser {
  password_hash: string;
  google_sub?: string | null;
}

export interface PaymentMethodRecord {
  id_medio_pago: number;
  id_usuario: number;
  tipo: "FISICA" | "VIRTUAL";
  marca: string;
  ultimos_4: string;
  alias: string;
  activa: boolean;
  fecha_registro: string;
}

export interface VenueDocumentInput {
  tipo_doc: "PATENTE_ALCOHOLES" | "EVENTOS_MASIVOS" | "PLAN_SEGURIDAD" | "OTRO";
  nombre_archivo: string;
  mime_type: string;
  tamano_bytes: number;
  sha256_hash: string;
  ficha_resumen: Record<string, string | number | boolean>;
}

export interface RelationalVenueInput {
  nombre_local: string;
  direccion: string;
  sector: string;
  ciudad: string;
  tipo: "club" | "pub" | "bar";
  lat: number;
  lng: number;
  patente_municipal: string;
  modalidad_entradas: TicketingMode;
  url_boleteria_externa?: string | null;
  aforo_total: number;
  precio_entrada: number;
  id_host: number;
  documentos?: VenueDocumentInput[];
}

export interface RelationalEventInput {
  titulo: string;
  descripcion: string;
  fecha_hora: string;
  precio_entrada: number;
  categoria_musical: string;
  aforo_total: number;
  id_recinto: number;
  productora?: string;
  ticket_provider?: string;
}

export interface EntradaQrRecord {
  id_entrada_qr: number;
  codigo_qr: string;
  cupos_asociados: number;
  estado_qr: "VIGENTE" | "ASISTIDA";
  fecha_validacion?: string | null;
}

export interface RelationalReservationRecord {
  id_reserva: number;
  ticket_code: string;
  ticket_codes: string[];
  entradas_qr: EntradaQrRecord[];
  fecha_reserva: string;
  estado_pago: "PENDIENTE" | "PAGADO" | "CANCELADO";
  tipo_registro: RegistrationType;
  cantidad_entradas: number;
  total_pagado: number;
  id_usuario: number;
  id_evento: number;
  titulo_evento: string;
  fecha_evento: string;
  id_recinto: number;
  nombre_local: string;
  direccion_local: string;
  ciudad_local: string;
  aforo_remanente: number;
  estado_evento?: EventLifecycleStatus;
}

export interface NotificationRecord {
  id_notificacion: number;
  id_usuario_destino: number;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  fecha_creacion: string;
}

export interface IRelationalRepository {
  init(): Promise<void>;
  isConnected(): boolean;
  healthCheck(): Promise<{ connected: boolean; mode: string; pgVersion: string }>;
  findUserAuthByEmail(email: string): Promise<AuthUserRecord | null>;
  findUserByGoogleSub(googleSub: string): Promise<AuthUserRecord | null>;
  findUserPublicById(id: number): Promise<PublicUser | null>;
  findUsersByRole(role: UserRole): Promise<PublicUser[]>;
  listUsersPublic(): Promise<PublicUser[]>;
  createUser(input: {
    nombre: string;
    email: string;
    passwordHash: string;
    rol: UserRole;
    telefono?: string | null;
    authProvider?: AuthProvider;
    googleSub?: string | null;
    idRecintoAsignado?: number | null;
  }): Promise<PublicUser>;
  upsertGoogleUser(input: {
    googleSub: string;
    email: string;
    nombre: string;
    rol?: UserRole;
    telefono?: string | null;
  }): Promise<PublicUser>;
  linkUserPhone(userId: number, telefono: string): Promise<PublicUser | null>;
  linkUserGoogle(userId: number, googleSub: string): Promise<PublicUser | null>;
  listPaymentMethods(userId: number): Promise<PaymentMethodRecord[]>;
  createPaymentMethod(input: {
    userId: number;
    tipo: "FISICA" | "VIRTUAL";
    marca: string;
    ultimos_4: string;
    alias: string;
  }): Promise<PaymentMethodRecord>;
  deletePaymentMethod(userId: number, paymentMethodId: number): Promise<boolean>;
  createReservationAtomic(input: {
    userId: number;
    eventId: number;
    quantity: number;
    paymentMethodId?: number | null;
    modalidadQr?: "INDIVIDUAL" | "CONSOLIDADA";
    forceExternalAssist?: boolean;
  }): Promise<RelationalReservationRecord & { hostId?: number }>;
  getReservationsByUser(userId: number): Promise<RelationalReservationRecord[]>;
  getReservationByIdForUser(reservaId: number, userId: number): Promise<RelationalReservationRecord | null>;
  scanQrAtDoor(input: {
    codigoQr: string;
    validatorUserId: number;
    validatorVenueId?: number | null;
    validatorRole: UserRole;
  }): Promise<{
    id_entrada_qr: number;
    codigo_qr: string;
    cupos_validados: number;
    estado_qr: "ASISTIDA";
    evento_titulo: string;
    nombre_local: string;
    titular_nombre: string;
  }>;
  listVenuesByHost(hostId: number): Promise<any[]>;
  listEventsByHost(hostId: number): Promise<any[]>;
  listAllVenuesAdmin(): Promise<any[]>;
  listAllEventsAdmin(): Promise<any[]>;
  createVenue(input: RelationalVenueInput): Promise<any>;
  updateVenueValidation(venueId: number, estado: "APROBADO" | "RECHAZADO", motivo?: string): Promise<any | null>;
  createEvent(input: RelationalEventInput, hostId: number): Promise<any>;
  validateEventAdmin(
    eventId: number,
    estado: "APROBADO" | "RECHAZADO",
    motivo?: string
  ): Promise<any | null>;
  updateEventStatusHost(input: {
    eventId: number;
    hostId: number;
    action: "CONFIRM_ZERO_STOCK" | "REALIZADO" | "CANCELADO";
    motivo?: string;
  }): Promise<{
    event: any;
    attendeesToNotify: Array<{ id_usuario: number; nombre: string; email: string }>;
  }>;
  updateEventStock(eventId: number, newAvailable: number, hostId: number): Promise<any | null>;
  createVerifiedReview(input: { rating: number; comment: string; userId: number; venueId: number }): Promise<any>;
  updateVerifiedReview(input: { reviewId: number; userId: number; rating: number; comment: string }): Promise<any>;
  deleteVerifiedReview(reviewId: number, userId: number): Promise<{ id_recinto: number } | null>;
  createNotification(input: { targetUserId: number; tipo: string; titulo: string; mensaje: string }): Promise<NotificationRecord>;
  listNotifications(userId: number): Promise<NotificationRecord[]>;
  markNotificationRead(userId: number, notificationId: number): Promise<boolean>;
}

export class PostgresRepository implements IRelationalRepository {
  private pool: Pool | null = null;
  private pgConnected = false;

  private memUsers: AuthUserRecord[] = [];
  private memPaymentMethods: (PaymentMethodRecord & { card_token_hash: string })[] = [];
  private memVenues: any[] = [];
  private memVenueDocs: Array<VenueDocumentInput & { id_doc: number; id_recinto: number; fecha_carga: string }> = [];
  private memEvents: any[] = [];
  private memReservations: RelationalReservationRecord[] = [];
  private memReviews: any[] = [];
  private memNotifications: NotificationRecord[] = [];

  async init(): Promise<void> {
    this.loadMemoryMirror();

    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      console.log("[PostgreSQL] DATABASE_URL no configurada aun. Modo relacional en memoria activo.");
      return;
    }

    try {
      this.pool = new Pool({
        connectionString,
        ssl: connectionString.includes("localhost") ? false : { rejectUnauthorized: false },
        connectionTimeoutMillis: 4000,
      });
      await this.pool.query("SELECT 1");
      await this.ensureSchemaAndSeed();
      this.pgConnected = true;
      console.log("[PostgreSQL] Conectado exitosamente (Consultas parametrizadas/enmascaradas activas).");
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[PostgreSQL] No se pudo conectar a DATABASE_URL (${msg}). Operando con espejo en memoria.`);
      this.pgConnected = false;
    }
  }

  private loadMemoryMirror(): void {
    try {
      const baseDir = resolveNosqlBaseDir();
      if (baseDir && fs.existsSync(path.join(baseDir, "usuarios.json"))) {
        const rawUsers = readJsonWithoutBom<any[]>(path.join(baseDir, "usuarios.json"));
        const defaultSeedHash = bcrypt.hashSync(process.env.DEMO_SEED_SECRET || "DondeE#2026!", 8);
        this.memUsers = rawUsers.map((u: any) => ({
          id_usuario: Number(u.id_usuario),
          nombre: String(u.nombre),
          email: String(u.email).toLowerCase(),
          telefono: u.telefono ?? null,
          auth_provider: (u.auth_provider as AuthProvider) || "LOCAL",
          google_sub: u.google_sub ?? null,
          password_hash:
            u.password_hash?.startsWith("$2") && u.password_hash.length === 60
              ? u.password_hash
              : defaultSeedHash,
          rol: u.rol as UserRole,
          id_recinto_asignado: u.id_recinto_asignado ? Number(u.id_recinto_asignado) : null,
          fecha_registro: u.fecha_registro || new Date().toISOString(),
        }));
      }
      if (baseDir && fs.existsSync(path.join(baseDir, "recintos.json"))) {
        const rawVenues = readJsonWithoutBom<any[]>(path.join(baseDir, "recintos.json"));
        this.memVenues = rawVenues.map((v: any) => ({
          id_recinto: Number(v.id_recinto),
          nombre_local: v.nombre_local,
          direccion: v.direccion,
          sector: v.sector,
          ciudad: v.ciudad,
          tipo: v.tipo,
          lat: v.ubicacion?.coordinates ? v.ubicacion.coordinates[1] : v.lat,
          lng: v.ubicacion?.coordinates ? v.ubicacion.coordinates[0] : v.lng,
          patente_municipal: v.patente_municipal,
          estado_validacion: v.estado_validacion || "APROBADO",
          modalidad_entradas: (v.modalidad_entradas as TicketingMode) || "HIBRIDO",
          url_boleteria_externa: v.url_boleteria_externa || "https://www.passline.com",
          aforo_total: Number(v.aforo_total),
          aforo_disponible: Number(v.aforo_disponible),
          precio_entrada: Number(v.precio_entrada),
          id_host: Number(v.host?.id_usuario ?? 10),
        }));
      }
      if (baseDir && fs.existsSync(path.join(baseDir, "eventos.json"))) {
        const rawEvents = readJsonWithoutBom<any[]>(path.join(baseDir, "eventos.json"));
        this.memEvents = rawEvents.map((e: any) => ({
          ...e,
          estado_evento: (e.estado_evento as EventLifecycleStatus) || "APROBADO",
          stock_cero_confirmado: Boolean(e.stock_cero_confirmado),
        }));
      }
      if (baseDir && fs.existsSync(path.join(baseDir, "reservas.json"))) {
        const rawRes = readJsonWithoutBom<any[]>(path.join(baseDir, "reservas.json"));
        this.memReservations = rawRes.map((r: any) => {
          const code = `DE-QR-${r.id_reserva}-1`;
          return {
            id_reserva: Number(r.id_reserva),
            ticket_code: code,
            ticket_codes: [code],
            entradas_qr: [
              {
                id_entrada_qr: Number(r.id_reserva),
                codigo_qr: code,
                cupos_asociados: Number(r.cantidad_entradas),
                estado_qr: "VIGENTE",
                fecha_validacion: null,
              },
            ],
            fecha_reserva: r.fecha_reserva,
            estado_pago: r.estado_pago || "PAGADO",
            tipo_registro: "DONDEE_VERIFICABLE",
            cantidad_entradas: Number(r.cantidad_entradas),
            total_pagado: Number(r.total_pagado),
            id_usuario: Number(r.usuario?.id_usuario ?? 2),
            id_evento: Number(r.evento?.id_evento ?? 1),
            titulo_evento: r.evento?.titulo ?? "Evento DondeE",
            fecha_evento: r.evento?.fecha_hora ?? "Hoy · 23:00",
            id_recinto: 1,
            nombre_local: r.evento?.nombre_local ?? "Recinto DondeE",
            direccion_local: "Valparaíso",
            ciudad_local: "Valparaíso",
            aforo_remanente: 40,
            estado_evento: "APROBADO",
          };
        });
      }
    } catch (err) {
      console.warn("[PostgreSQL] Aviso cargando espejo inicial:", err);
    }

    if (!this.memEvents || this.memEvents.length === 0) {
      this.memEvents = ALL_EVENTS.map((e) => ({
        ...e,
        estado_evento: "APROBADO",
        stock_cero_confirmado: false,
      }));
    }
  }

  private async ensureSchemaAndSeed(): Promise<void> {
    if (!this.pool) return;

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS usuario (
        id_usuario BIGSERIAL PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        email VARCHAR(150) NOT NULL UNIQUE,
        telefono VARCHAR(30) NULL,
        password_hash VARCHAR(255) NOT NULL,
        auth_provider VARCHAR(20) NOT NULL DEFAULT 'LOCAL',
        google_sub VARCHAR(120) UNIQUE NULL,
        rol VARCHAR(20) NOT NULL,
        id_recinto_asignado BIGINT NULL,
        fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE usuario ADD COLUMN IF NOT EXISTS telefono VARCHAR(30) NULL;
      ALTER TABLE usuario ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(20) NOT NULL DEFAULT 'LOCAL';
      ALTER TABLE usuario ADD COLUMN IF NOT EXISTS google_sub VARCHAR(120) NULL;
      ALTER TABLE usuario ADD COLUMN IF NOT EXISTS id_recinto_asignado BIGINT NULL;
      ALTER TABLE usuario DROP CONSTRAINT IF EXISTS usuario_rol_check;
      ALTER TABLE usuario ADD CONSTRAINT usuario_rol_check CHECK (rol IN ('CLIENTE', 'HOST', 'VALIDADOR', 'ADMIN'));

      CREATE TABLE IF NOT EXISTS medio_pago_usuario (
        id_medio_pago BIGSERIAL PRIMARY KEY,
        id_usuario BIGINT NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE ON UPDATE CASCADE,
        tipo VARCHAR(15) NOT NULL CHECK (tipo IN ('FISICA', 'VIRTUAL')),
        marca VARCHAR(30) NOT NULL,
        ultimos_4 CHAR(4) NOT NULL,
        alias VARCHAR(60) NOT NULL,
        card_token_hash VARCHAR(128) NOT NULL,
        activa BOOLEAN NOT NULL DEFAULT TRUE,
        fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS recinto (
        id_recinto BIGSERIAL PRIMARY KEY,
        nombre_local VARCHAR(120) NOT NULL,
        direccion VARCHAR(200) NOT NULL,
        sector VARCHAR(120) DEFAULT 'Centro',
        ciudad VARCHAR(80) DEFAULT 'Valparaíso',
        tipo VARCHAR(20) DEFAULT 'pub',
        lat DOUBLE PRECISION NOT NULL,
        lng DOUBLE PRECISION NOT NULL,
        patente_municipal VARCHAR(50) NOT NULL,
        estado_validacion VARCHAR(20) DEFAULT 'PENDIENTE' CHECK (estado_validacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO')),
        modalidad_entradas VARCHAR(25) DEFAULT 'HIBRIDO' CHECK (modalidad_entradas IN ('NATIVO_DONDEE', 'HIBRIDO', 'EXTERNO')),
        url_boleteria_externa VARCHAR(300) NULL,
        motivo_rechazo TEXT NULL,
        aforo_total INT DEFAULT 150,
        precio_entrada NUMERIC(10, 2) DEFAULT 0,
        id_host BIGINT NOT NULL REFERENCES usuario(id_usuario) ON DELETE RESTRICT ON UPDATE CASCADE
      );
      ALTER TABLE recinto ADD COLUMN IF NOT EXISTS modalidad_entradas VARCHAR(25) DEFAULT 'HIBRIDO';
      ALTER TABLE recinto ADD COLUMN IF NOT EXISTS url_boleteria_externa VARCHAR(300) NULL;
      ALTER TABLE recinto ADD COLUMN IF NOT EXISTS motivo_rechazo TEXT NULL;

      CREATE TABLE IF NOT EXISTS documentacion_recinto (
        id_doc BIGSERIAL PRIMARY KEY,
        id_recinto BIGINT NOT NULL REFERENCES recinto(id_recinto) ON DELETE CASCADE ON UPDATE CASCADE,
        tipo_doc VARCHAR(40) NOT NULL,
        nombre_archivo VARCHAR(180) NOT NULL,
        mime_type VARCHAR(80) NOT NULL,
        tamano_bytes INT NOT NULL,
        sha256_hash CHAR(64) NOT NULL,
        ficha_resumen JSONB NOT NULL DEFAULT '{}'::jsonb,
        fecha_carga TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS evento (
        id_evento BIGSERIAL PRIMARY KEY,
        titulo VARCHAR(150) NOT NULL,
        descripcion TEXT NULL,
        fecha_hora VARCHAR(120) NOT NULL,
        precio_entrada NUMERIC(10, 2) DEFAULT 0.00 CHECK (precio_entrada >= 0),
        categoria_musical VARCHAR(80) NOT NULL,
        estado_evento VARCHAR(20) NOT NULL DEFAULT 'APROBADO' CHECK (estado_evento IN ('CREANDO', 'APROBADO', 'REALIZADO', 'CANCELADO', 'RECHAZADO')),
        stock_cero_confirmado BOOLEAN NOT NULL DEFAULT FALSE,
        motivo_rechazo_cancelacion TEXT NULL,
        aforo_total INT NOT NULL CHECK (aforo_total > 0),
        aforo_disponible INT NOT NULL CHECK (aforo_disponible >= 0),
        productora VARCHAR(120) NULL,
        ticket_provider VARCHAR(60) NULL,
        id_recinto BIGINT NOT NULL REFERENCES recinto(id_recinto) ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT chk_aforo_consistente CHECK (aforo_disponible <= aforo_total)
      );
      ALTER TABLE evento ADD COLUMN IF NOT EXISTS estado_evento VARCHAR(20) NOT NULL DEFAULT 'APROBADO';
      ALTER TABLE evento ADD COLUMN IF NOT EXISTS stock_cero_confirmado BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE evento ADD COLUMN IF NOT EXISTS motivo_rechazo_cancelacion TEXT NULL;
      ALTER TABLE evento ADD COLUMN IF NOT EXISTS productora VARCHAR(120) NULL;
      ALTER TABLE evento ADD COLUMN IF NOT EXISTS ticket_provider VARCHAR(60) NULL;

      CREATE TABLE IF NOT EXISTS reserva (
        id_reserva BIGSERIAL PRIMARY KEY,
        ticket_code VARCHAR(80) UNIQUE,
        fecha_reserva TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        estado_pago VARCHAR(20) NOT NULL CHECK (estado_pago IN ('PENDIENTE', 'PAGADO', 'CANCELADO')),
        tipo_registro VARCHAR(35) NOT NULL DEFAULT 'DONDEE_VERIFICABLE' CHECK (tipo_registro IN ('DONDEE_VERIFICABLE', 'ASISTIDO_SIN_VERIFICACION')),
        cantidad_entradas INT DEFAULT 1 CHECK (cantidad_entradas > 0 AND cantidad_entradas <= 5),
        total_pagado NUMERIC(10, 2) NOT NULL CHECK (total_pagado >= 0),
        id_medio_pago BIGINT NULL,
        id_usuario BIGINT NOT NULL REFERENCES usuario(id_usuario) ON DELETE RESTRICT ON UPDATE CASCADE,
        id_evento BIGINT NOT NULL REFERENCES evento(id_evento) ON DELETE RESTRICT ON UPDATE CASCADE
      );
      ALTER TABLE reserva ADD COLUMN IF NOT EXISTS tipo_registro VARCHAR(35) NOT NULL DEFAULT 'DONDEE_VERIFICABLE';
      ALTER TABLE reserva ADD COLUMN IF NOT EXISTS id_medio_pago BIGINT NULL;

      CREATE TABLE IF NOT EXISTS entrada_qr (
        id_entrada_qr BIGSERIAL PRIMARY KEY,
        id_reserva BIGINT NOT NULL REFERENCES reserva(id_reserva) ON DELETE CASCADE ON UPDATE CASCADE,
        id_evento BIGINT NOT NULL REFERENCES evento(id_evento) ON DELETE CASCADE ON UPDATE CASCADE,
        codigo_qr VARCHAR(80) NOT NULL UNIQUE,
        cupos_asociados INT NOT NULL DEFAULT 1,
        estado_qr VARCHAR(20) NOT NULL DEFAULT 'VIGENTE' CHECK (estado_qr IN ('VIGENTE', 'ASISTIDA')),
        validado_por_id BIGINT NULL REFERENCES usuario(id_usuario),
        fecha_validacion TIMESTAMP NULL
      );

      CREATE TABLE IF NOT EXISTS resena (
        id_resena BIGSERIAL PRIMARY KEY,
        calificacion INT NOT NULL CHECK (calificacion >= 1 AND calificacion <= 5),
        comentario TEXT NULL,
        fecha_publicacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        id_usuario BIGINT NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE ON UPDATE CASCADE,
        id_recinto BIGINT NOT NULL REFERENCES recinto(id_recinto) ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_resena_usuario_recinto ON resena (id_usuario, id_recinto);

      CREATE TABLE IF NOT EXISTS notificacion (
        id_notificacion BIGSERIAL PRIMARY KEY,
        id_usuario_destino BIGINT NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE ON UPDATE CASCADE,
        tipo VARCHAR(50) NOT NULL,
        titulo VARCHAR(160) NOT NULL,
        mensaje TEXT NOT NULL,
        leida BOOLEAN NOT NULL DEFAULT FALSE,
        fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const countRes = await this.pool.query("SELECT COUNT(*)::int AS total FROM usuario");
    if ((countRes.rows[0]?.total ?? 0) === 0) {
      for (const u of this.memUsers) {
        await this.pool.query(
          `INSERT INTO usuario (id_usuario, nombre, email, telefono, password_hash, auth_provider, rol, fecha_registro)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (email) DO NOTHING`,
          [
            u.id_usuario,
            u.nombre,
            u.email,
            u.telefono ?? null,
            u.password_hash,
            u.auth_provider || "LOCAL",
            u.rol,
            u.fecha_registro || new Date().toISOString(),
          ]
        );
      }
      for (const v of this.memVenues) {
        await this.pool.query(
          `INSERT INTO recinto (id_recinto, nombre_local, direccion, sector, ciudad, tipo, lat, lng, patente_municipal, estado_validacion, modalidad_entradas, url_boleteria_externa, aforo_total, precio_entrada, id_host)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) ON CONFLICT (id_recinto) DO NOTHING`,
          [
            v.id_recinto,
            v.nombre_local,
            v.direccion,
            v.sector,
            v.ciudad,
            v.tipo,
            v.lat,
            v.lng,
            v.patente_municipal,
            v.estado_validacion,
            v.modalidad_entradas || "HIBRIDO",
            v.url_boleteria_externa ?? null,
            v.aforo_total,
            v.precio_entrada,
            v.id_host,
          ]
        );
      }
      const seededVenues = await this.pool.query("SELECT id_recinto FROM recinto");
      const venueIds = new Set(seededVenues.rows.map((row) => Number(row.id_recinto)));
      let skippedEvents = 0;
      for (const e of this.memEvents) {
        if (!venueIds.has(Number(e.id_recinto))) {
          skippedEvents += 1;
          continue;
        }
        await this.pool.query(
          `INSERT INTO evento (id_evento, titulo, descripcion, fecha_hora, precio_entrada, categoria_musical, estado_evento, aforo_total, aforo_disponible, productora, ticket_provider, id_recinto)
           VALUES ($1, $2, $3, $4, $5, $6, 'APROBADO', $7, $8, $9, $10, $11) ON CONFLICT (id_evento) DO NOTHING`,
          [
            e.id_evento,
            e.titulo,
            e.descripcion,
            e.fecha_hora,
            e.precio_entrada,
            e.categoria_musical,
            e.aforo_total,
            e.aforo_disponible,
            e.productora ?? null,
            e.ticket_provider ?? "Passline",
            e.id_recinto,
          ]
        );
      }
      if (skippedEvents > 0) {
        console.warn(`[PostgreSQL] Se omitieron ${skippedEvents} eventos semilla porque no tienen un recinto disponible.`);
      }
      await this.pool.query(`
        SELECT setval(pg_get_serial_sequence('usuario', 'id_usuario'), COALESCE((SELECT MAX(id_usuario) FROM usuario), 1));
        SELECT setval(pg_get_serial_sequence('recinto', 'id_recinto'), COALESCE((SELECT MAX(id_recinto) FROM recinto), 1));
        SELECT setval(pg_get_serial_sequence('evento', 'id_evento'), COALESCE((SELECT MAX(id_evento) FROM evento), 1));
        SELECT setval(pg_get_serial_sequence('reserva', 'id_reserva'), COALESCE((SELECT MAX(id_reserva) FROM reserva), 1));
      `);
    }
  }

  private mapPublicUserRow(row: any): PublicUser {
    return {
      id_usuario: Number(row.id_usuario),
      nombre: row.nombre,
      email: row.email,
      telefono: row.telefono ?? null,
      auth_provider: (row.auth_provider as AuthProvider) || "LOCAL",
      rol: row.rol as UserRole,
      id_recinto_asignado: row.id_recinto_asignado ? Number(row.id_recinto_asignado) : null,
      fecha_registro: row.fecha_registro,
    };
  }

  isConnected(): boolean {
    return this.pgConnected;
  }

  async healthCheck(): Promise<{ connected: boolean; mode: string; pgVersion: string }> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query("SELECT version() AS ver");
      return {
        connected: true,
        mode: "PostgreSQL Cloud (Supabase/Neon)",
        pgVersion: String(res.rows[0]?.ver ?? "PostgreSQL 15+").split(",")[0],
      };
    }
    return {
      connected: false,
      mode: "Espejo Relacional en Memoria (Pendiente DATABASE_URL)",
      pgVersion: "PostgreSQL Compatible (Standby)",
    };
  }

  async findUserAuthByEmail(email: string): Promise<AuthUserRecord | null> {
    const cleanEmail = email.trim().toLowerCase();
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT id_usuario, nombre, email, telefono, password_hash, auth_provider, google_sub, rol, id_recinto_asignado, fecha_registro
         FROM usuario WHERE LOWER(email) = $1 LIMIT 1`,
        [cleanEmail]
      );
      if (!res.rows[0]) return null;
      return {
        ...this.mapPublicUserRow(res.rows[0]),
        password_hash: res.rows[0].password_hash,
        google_sub: res.rows[0].google_sub ?? null,
      };
    }
    return this.memUsers.find((u) => u.email.toLowerCase() === cleanEmail) ?? null;
  }

  async findUserByGoogleSub(googleSub: string): Promise<AuthUserRecord | null> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT id_usuario, nombre, email, telefono, password_hash, auth_provider, google_sub, rol, id_recinto_asignado, fecha_registro
         FROM usuario WHERE google_sub = $1 LIMIT 1`,
        [googleSub]
      );
      if (!res.rows[0]) return null;
      return {
        ...this.mapPublicUserRow(res.rows[0]),
        password_hash: res.rows[0].password_hash,
        google_sub: res.rows[0].google_sub ?? null,
      };
    }
    return this.memUsers.find((u) => u.google_sub === googleSub) ?? null;
  }

  async findUserPublicById(id: number): Promise<PublicUser | null> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT id_usuario, nombre, email, telefono, auth_provider, rol, id_recinto_asignado, fecha_registro
         FROM usuario WHERE id_usuario = $1 LIMIT 1`,
        [id]
      );
      return res.rows[0] ? this.mapPublicUserRow(res.rows[0]) : null;
    }
    const found = this.memUsers.find((u) => u.id_usuario === id);
    if (!found) return null;
    const { password_hash: _h, google_sub: _g, ...publicUser } = found;
    return publicUser;
  }

  async findUsersByRole(role: UserRole): Promise<PublicUser[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT id_usuario, nombre, email, telefono, auth_provider, rol, id_recinto_asignado, fecha_registro
         FROM usuario WHERE rol = $1 ORDER BY id_usuario ASC`,
        [role]
      );
      return res.rows.map((r) => this.mapPublicUserRow(r));
    }
    return this.memUsers
      .filter((u) => u.rol === role)
      .map(({ password_hash: _h, google_sub: _g, ...u }) => u);
  }

  async listUsersPublic(): Promise<PublicUser[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT id_usuario, nombre, email, telefono, auth_provider, rol, id_recinto_asignado, fecha_registro
         FROM usuario ORDER BY id_usuario ASC`
      );
      return res.rows.map((u) => ({
        ...this.mapPublicUserRow(u),
        email: maskEmail(u.email),
      }));
    }
    return this.memUsers.map(({ password_hash: _h, google_sub: _g, ...u }) => ({
      ...u,
      email: maskEmail(u.email),
    }));
  }

  async createUser(input: {
    nombre: string;
    email: string;
    passwordHash: string;
    rol: UserRole;
    telefono?: string | null;
    authProvider?: AuthProvider;
    googleSub?: string | null;
    idRecintoAsignado?: number | null;
  }): Promise<PublicUser> {
    const cleanEmail = input.email.trim().toLowerCase();
    const allowedRoles: UserRole[] = ["CLIENTE", "HOST", "VALIDADOR"];
    const safeRole: UserRole = allowedRoles.includes(input.rol) ? input.rol : "CLIENTE";

    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `INSERT INTO usuario (nombre, email, telefono, password_hash, auth_provider, google_sub, rol, id_recinto_asignado)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id_usuario, nombre, email, telefono, auth_provider, rol, id_recinto_asignado, fecha_registro`,
        [
          input.nombre.trim(),
          cleanEmail,
          input.telefono ?? null,
          input.passwordHash,
          input.authProvider ?? "LOCAL",
          input.googleSub ?? null,
          safeRole,
          input.idRecintoAsignado ?? null,
        ]
      );
      return this.mapPublicUserRow(res.rows[0]);
    }

    if (this.memUsers.some((u) => u.email === cleanEmail)) {
      throw new Error("EMAIL_EXISTS");
    }
    const nextId = this.memUsers.reduce((m, u) => Math.max(m, u.id_usuario), 0) + 1;
    const created: AuthUserRecord = {
      id_usuario: nextId,
      nombre: input.nombre.trim(),
      email: cleanEmail,
      telefono: input.telefono ?? null,
      auth_provider: input.authProvider ?? "LOCAL",
      google_sub: input.googleSub ?? null,
      password_hash: input.passwordHash,
      rol: safeRole,
      id_recinto_asignado: input.idRecintoAsignado ?? null,
      fecha_registro: new Date().toISOString(),
    };
    this.memUsers.push(created);
    const { password_hash: _h, google_sub: _g, ...publicUser } = created;
    return publicUser;
  }

  async upsertGoogleUser(input: {
    googleSub: string;
    email: string;
    nombre: string;
    rol?: UserRole;
    telefono?: string | null;
  }): Promise<PublicUser> {
    const bySub = await this.findUserByGoogleSub(input.googleSub);
    if (bySub) {
      const { password_hash: _h, google_sub: _g, ...pub } = bySub;
      return pub;
    }

    const byEmail = await this.findUserAuthByEmail(input.email);
    if (byEmail) {
      const linked = await this.linkUserGoogle(byEmail.id_usuario, input.googleSub);
      if (linked) return linked;
    }

    return this.createUser({
      nombre: input.nombre,
      email: input.email,
      passwordHash: "OAUTH_ONLY",
      rol: input.rol === "HOST" ? "HOST" : "CLIENTE",
      telefono: input.telefono ?? null,
      authProvider: "GOOGLE",
      googleSub: input.googleSub,
    });
  }

  async linkUserPhone(userId: number, telefono: string): Promise<PublicUser | null> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `UPDATE usuario SET telefono = $1 WHERE id_usuario = $2
         RETURNING id_usuario, nombre, email, telefono, auth_provider, rol, id_recinto_asignado, fecha_registro`,
        [telefono.trim(), userId]
      );
      return res.rows[0] ? this.mapPublicUserRow(res.rows[0]) : null;
    }
    const found = this.memUsers.find((u) => u.id_usuario === userId);
    if (!found) return null;
    found.telefono = telefono.trim();
    const { password_hash: _h, google_sub: _g, ...pub } = found;
    return pub;
  }

  async linkUserGoogle(userId: number, googleSub: string): Promise<PublicUser | null> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `UPDATE usuario SET google_sub = $1 WHERE id_usuario = $2
         RETURNING id_usuario, nombre, email, telefono, auth_provider, rol, id_recinto_asignado, fecha_registro`,
        [googleSub, userId]
      );
      return res.rows[0] ? this.mapPublicUserRow(res.rows[0]) : null;
    }
    const found = this.memUsers.find((u) => u.id_usuario === userId);
    if (!found) return null;
    found.google_sub = googleSub;
    const { password_hash: _h, google_sub: _g, ...pub } = found;
    return pub;
  }

  async listPaymentMethods(userId: number): Promise<PaymentMethodRecord[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT id_medio_pago, id_usuario, tipo, marca, ultimos_4, alias, activa, fecha_registro
         FROM medio_pago_usuario
         WHERE id_usuario = $1 AND activa = TRUE
         ORDER BY id_medio_pago DESC`,
        [userId]
      );
      return res.rows.map((r) => ({
        ...r,
        id_medio_pago: Number(r.id_medio_pago),
        id_usuario: Number(r.id_usuario),
      }));
    }
    return this.memPaymentMethods
      .filter((m) => m.id_usuario === userId && m.activa)
      .map(({ card_token_hash: _tok, ...pub }) => pub);
  }

  async createPaymentMethod(input: {
    userId: number;
    tipo: "FISICA" | "VIRTUAL";
    marca: string;
    ultimos_4: string;
    alias: string;
  }): Promise<PaymentMethodRecord> {
    const existing = await this.listPaymentMethods(input.userId);
    if (existing.length >= 5) {
      throw new Error("MAX_PAYMENT_METHODS_REACHED");
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(`${input.userId}:${input.ultimos_4}:${crypto.randomUUID()}`)
      .digest("hex");

    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `INSERT INTO medio_pago_usuario (id_usuario, tipo, marca, ultimos_4, alias, card_token_hash)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id_medio_pago, id_usuario, tipo, marca, ultimos_4, alias, activa, fecha_registro`,
        [input.userId, input.tipo, input.marca, input.ultimos_4, input.alias, tokenHash]
      );
      const row = res.rows[0];
      return { ...row, id_medio_pago: Number(row.id_medio_pago), id_usuario: Number(row.id_usuario) };
    }

    const nextId = this.memPaymentMethods.reduce((m, c) => Math.max(m, c.id_medio_pago), 0) + 1;
    const record = {
      id_medio_pago: nextId,
      id_usuario: input.userId,
      tipo: input.tipo,
      marca: input.marca,
      ultimos_4: input.ultimos_4,
      alias: input.alias,
      card_token_hash: tokenHash,
      activa: true,
      fecha_registro: new Date().toISOString(),
    };
    this.memPaymentMethods.unshift(record);
    const { card_token_hash: _tok, ...pub } = record;
    return pub;
  }

  async deletePaymentMethod(userId: number, paymentMethodId: number): Promise<boolean> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `UPDATE medio_pago_usuario SET activa = FALSE WHERE id_medio_pago = $1 AND id_usuario = $2 RETURNING id_medio_pago`,
        [paymentMethodId, userId]
      );
      return res.rows.length > 0;
    }
    const found = this.memPaymentMethods.find(
      (m) => m.id_medio_pago === paymentMethodId && m.id_usuario === userId && m.activa
    );
    if (!found) return false;
    found.activa = false;
    return true;
  }

  async createReservationAtomic(input: {
    userId: number;
    eventId: number;
    quantity: number;
    paymentMethodId?: number | null;
    modalidadQr?: "INDIVIDUAL" | "CONSOLIDADA";
    forceExternalAssist?: boolean;
  }): Promise<RelationalReservationRecord & { hostId?: number }> {
    if (input.quantity < 1 || input.quantity > 5) {
      throw new Error("INVALID_QUANTITY");
    }

    const modeQr = input.modalidadQr === "CONSOLIDADA" ? "CONSOLIDADA" : "INDIVIDUAL";

    if (this.pool && this.pgConnected) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");

        const evRes = await client.query(
          `SELECT e.id_evento, e.titulo, e.fecha_hora, e.precio_entrada, e.aforo_disponible, e.estado_evento,
                  e.stock_cero_confirmado, r.id_recinto, r.nombre_local, r.direccion, r.ciudad, r.id_host, r.modalidad_entradas
           FROM evento e
           JOIN recinto r ON e.id_recinto = r.id_recinto
           WHERE e.id_evento = $1 FOR UPDATE OF e`,
          [input.eventId]
        );
        const ev = evRes.rows[0];
        if (!ev) throw new Error("EVENT_NOT_FOUND");
        if (ev.estado_evento !== "APROBADO" || ev.stock_cero_confirmado) {
          throw new Error("EVENT_NOT_AVAILABLE");
        }

        const isExternal = Boolean(input.forceExternalAssist || ev.modalidad_entradas === "EXTERNO");
        const regType: RegistrationType = isExternal
          ? "ASISTIDO_SIN_VERIFICACION"
          : "DONDEE_VERIFICABLE";

        let remainingStock = Number(ev.aforo_disponible);
        if (!isExternal) {
          if (remainingStock < input.quantity) {
            throw new Error("INSUFFICIENT_CAPACITY");
          }
          const upd = await client.query(
            `UPDATE evento SET aforo_disponible = aforo_disponible - $1 WHERE id_evento = $2 RETURNING aforo_disponible`,
            [input.quantity, input.eventId]
          );
          remainingStock = Number(upd.rows[0].aforo_disponible);
        }

        if (input.paymentMethodId && !isExternal) {
          const cardCheck = await client.query(
            `SELECT id_medio_pago FROM medio_pago_usuario WHERE id_medio_pago = $1 AND id_usuario = $2 AND activa = TRUE`,
            [input.paymentMethodId, input.userId]
          );
          if (cardCheck.rows.length === 0) throw new Error("INVALID_PAYMENT_METHOD");
        }

        const unitPrice = Number(ev.precio_entrada);
        const serviceFee = isExternal ? 0 : Math.round(unitPrice * input.quantity * 0.05);
        const totalPaid = isExternal ? 0 : unitPrice * input.quantity + serviceFee;
        const masterCode = isExternal
          ? `EXT-${input.eventId}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
          : `DE-QR-${input.eventId}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

        const resInsert = await client.query(
          `INSERT INTO reserva (ticket_code, estado_pago, tipo_registro, cantidad_entradas, total_pagado, id_medio_pago, id_usuario, id_evento)
           VALUES ($1, 'PAGADO', $2, $3, $4, $5, $6, $7)
           RETURNING id_reserva, ticket_code, fecha_reserva, estado_pago, tipo_registro, cantidad_entradas, total_pagado`,
          [masterCode, regType, input.quantity, totalPaid, input.paymentMethodId ?? null, input.userId, input.eventId]
        );
        const row = resInsert.rows[0];
        const reservaId = Number(row.id_reserva);

        const qrRows: EntradaQrRecord[] = [];
        if (!isExternal) {
          const qrCount = modeQr === "CONSOLIDADA" ? 1 : input.quantity;
          for (let idx = 0; idx < qrCount; idx++) {
            const code =
              qrCount === 1
                ? masterCode
                : `DE-QR-${reservaId}-${idx + 1}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
            const cuposAssoc = modeQr === "CONSOLIDADA" ? input.quantity : 1;
            const qrIns = await client.query(
              `INSERT INTO entrada_qr (id_reserva, id_evento, codigo_qr, cupos_asociados, estado_qr)
               VALUES ($1, $2, $3, $4, 'VIGENTE')
               RETURNING id_entrada_qr, codigo_qr, cupos_asociados, estado_qr, fecha_validacion`,
              [reservaId, input.eventId, code, cuposAssoc]
            );
            qrRows.push({
              ...qrIns.rows[0],
              id_entrada_qr: Number(qrIns.rows[0].id_entrada_qr),
              cupos_asociados: Number(qrIns.rows[0].cupos_asociados),
            });
          }

          if (remainingStock === 0) {
            await this.insertNotificationPg(client, {
              targetUserId: Number(ev.id_host),
              tipo: "STOCK_CERO_CONFIRMACION",
              titulo: "Aforo completo (0 cupos)",
              mensaje: `Tu evento "${ev.titulo}" llegó a 0 cupos disponibles. Confirma el cierre en tu panel para ocultar la burbuja del mapa.`,
            });
          }
        }

        await client.query("COMMIT");

        return {
          id_reserva: reservaId,
          ticket_code: qrRows[0]?.codigo_qr ?? masterCode,
          ticket_codes: qrRows.map((q) => q.codigo_qr),
          entradas_qr: qrRows,
          fecha_reserva: row.fecha_reserva,
          estado_pago: row.estado_pago,
          tipo_registro: regType,
          cantidad_entradas: Number(row.cantidad_entradas),
          total_pagado: Number(row.total_pagado),
          id_usuario: input.userId,
          id_evento: input.eventId,
          titulo_evento: ev.titulo,
          fecha_evento: ev.fecha_hora,
          id_recinto: Number(ev.id_recinto),
          nombre_local: ev.nombre_local,
          direccion_local: ev.direccion,
          ciudad_local: ev.ciudad,
          aforo_remanente: remainingStock,
          estado_evento: ev.estado_evento,
          hostId: Number(ev.id_host),
        };
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }

    // Fallback en memoria
    const ev = this.memEvents.find((e) => Number(e.id_evento) === input.eventId);
    if (!ev) throw new Error("EVENT_NOT_FOUND");
    if ((ev.estado_evento || "APROBADO") !== "APROBADO" || ev.stock_cero_confirmado) {
      throw new Error("EVENT_NOT_AVAILABLE");
    }
    const venue = this.memVenues.find((v) => Number(v.id_recinto) === Number(ev.id_recinto));
    const isExternal = Boolean(input.forceExternalAssist || venue?.modalidad_entradas === "EXTERNO");
    const regType: RegistrationType = isExternal
      ? "ASISTIDO_SIN_VERIFICACION"
      : "DONDEE_VERIFICABLE";

    if (!isExternal) {
      if (Number(ev.aforo_disponible) < input.quantity) throw new Error("INSUFFICIENT_CAPACITY");
      ev.aforo_disponible = Number(ev.aforo_disponible) - input.quantity;
    }

    const nextId = this.memReservations.reduce((m, r) => Math.max(m, r.id_reserva), 100) + 1;
    const masterCode = isExternal
      ? `EXT-${nextId}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`
      : `DE-QR-${nextId}-1-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const qrRows: EntradaQrRecord[] = isExternal
      ? []
      : Array.from({ length: modeQr === "CONSOLIDADA" ? 1 : input.quantity }, (_, idx) => ({
          id_entrada_qr: nextId * 10 + idx + 1,
          codigo_qr:
            modeQr === "CONSOLIDADA"
              ? masterCode
              : `DE-QR-${nextId}-${idx + 1}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
          cupos_asociados: modeQr === "CONSOLIDADA" ? input.quantity : 1,
          estado_qr: "VIGENTE" as const,
          fecha_validacion: null,
        }));

    if (!isExternal && Number(ev.aforo_disponible) === 0 && venue?.id_host) {
      await this.createNotification({
        targetUserId: Number(venue.id_host),
        tipo: "STOCK_CERO_CONFIRMACION",
        titulo: "Aforo completo (0 cupos)",
        mensaje: `Tu evento "${ev.titulo}" llegó a 0 cupos disponibles. Confirma el cierre para ocultarlo del mapa.`,
      });
    }

    const unitPrice = Number(ev.precio_entrada);
    const totalPaid = isExternal ? 0 : unitPrice * input.quantity + Math.round(unitPrice * input.quantity * 0.05);
    const record: RelationalReservationRecord = {
      id_reserva: nextId,
      ticket_code: qrRows[0]?.codigo_qr ?? masterCode,
      ticket_codes: qrRows.map((q) => q.codigo_qr),
      entradas_qr: qrRows,
      fecha_reserva: new Date().toISOString(),
      estado_pago: "PAGADO",
      tipo_registro: regType,
      cantidad_entradas: input.quantity,
      total_pagado: totalPaid,
      id_usuario: input.userId,
      id_evento: input.eventId,
      titulo_evento: ev.titulo,
      fecha_evento: ev.fecha_hora,
      id_recinto: Number(ev.id_recinto),
      nombre_local: venue?.nombre_local ?? ev.nombre_local,
      direccion_local: venue?.direccion ?? ev.direccion,
      ciudad_local: venue?.ciudad ?? ev.ciudad ?? "Valparaíso",
      aforo_remanente: Number(ev.aforo_disponible),
      estado_evento: ev.estado_evento || "APROBADO",
    };
    this.memReservations.unshift(record);
    return { ...record, hostId: venue ? Number(venue.id_host) : undefined };
  }

  async getReservationsByUser(userId: number): Promise<RelationalReservationRecord[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT r.id_reserva, r.ticket_code, r.fecha_reserva, r.estado_pago, r.tipo_registro, r.cantidad_entradas, r.total_pagado,
                r.id_usuario, r.id_evento, e.titulo AS titulo_evento, e.fecha_hora AS fecha_evento, e.estado_evento,
                e.aforo_disponible AS aforo_remanente, rec.id_recinto, rec.nombre_local, rec.direccion AS direccion_local, rec.ciudad AS ciudad_local
         FROM reserva r
         JOIN evento e ON r.id_evento = e.id_evento
         JOIN recinto rec ON e.id_recinto = rec.id_recinto
         WHERE r.id_usuario = $1
         ORDER BY r.fecha_reserva DESC`,
        [userId]
      );

      const results: RelationalReservationRecord[] = [];
      for (const row of res.rows) {
        const qrRes = await this.pool.query(
          `SELECT id_entrada_qr, codigo_qr, cupos_asociados, estado_qr, fecha_validacion
           FROM entrada_qr WHERE id_reserva = $1 ORDER BY id_entrada_qr ASC`,
          [row.id_reserva]
        );
        const entradasQr: EntradaQrRecord[] = qrRes.rows.map((q) => ({
          id_entrada_qr: Number(q.id_entrada_qr),
          codigo_qr: q.codigo_qr,
          cupos_asociados: Number(q.cupos_asociados),
          estado_qr: q.estado_qr,
          fecha_validacion: q.fecha_validacion,
        }));
        results.push({
          ...row,
          id_reserva: Number(row.id_reserva),
          ticket_codes: entradasQr.map((q) => q.codigo_qr),
          entradas_qr: entradasQr,
          cantidad_entradas: Number(row.cantidad_entradas),
          total_pagado: Number(row.total_pagado),
          id_usuario: Number(row.id_usuario),
          id_evento: Number(row.id_evento),
          id_recinto: Number(row.id_recinto),
          aforo_remanente: Number(row.aforo_remanente),
        });
      }
      return results;
    }
    return this.memReservations.filter((r) => r.id_usuario === userId);
  }

  async getReservationByIdForUser(reservaId: number, userId: number): Promise<RelationalReservationRecord | null> {
    const all = await this.getReservationsByUser(userId);
    return all.find((r) => r.id_reserva === reservaId) ?? null;
  }

  async scanQrAtDoor(input: {
    codigoQr: string;
    validatorUserId: number;
    validatorVenueId?: number | null;
    validatorRole: UserRole;
  }): Promise<{
    id_entrada_qr: number;
    codigo_qr: string;
    cupos_validados: number;
    estado_qr: "ASISTIDA";
    evento_titulo: string;
    nombre_local: string;
    titular_nombre: string;
  }> {
    const cleanCode = input.codigoQr.trim().toUpperCase();

    if (this.pool && this.pgConnected) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        const found = await client.query(
          `SELECT q.id_entrada_qr, q.codigo_qr, q.cupos_asociados, q.estado_qr,
                  e.titulo AS evento_titulo, e.estado_evento, rec.id_recinto, rec.nombre_local, rec.id_host,
                  u.nombre AS titular_nombre
           FROM entrada_qr q
           JOIN reserva res ON q.id_reserva = res.id_reserva
           JOIN evento e ON q.id_evento = e.id_evento
           JOIN recinto rec ON e.id_recinto = rec.id_recinto
           JOIN usuario u ON res.id_usuario = u.id_usuario
           WHERE UPPER(q.codigo_qr) = $1 FOR UPDATE OF q`,
          [cleanCode]
        );
        const row = found.rows[0];
        if (!row) throw new Error("QR_NOT_FOUND");
        if (
          input.validatorRole === "VALIDADOR" &&
          input.validatorVenueId &&
          Number(row.id_recinto) !== input.validatorVenueId
        ) {
          throw new Error("FORBIDDEN_VENUE_QR");
        }
        if (input.validatorRole === "HOST" && Number(row.id_host) !== input.validatorUserId) {
          throw new Error("FORBIDDEN_VENUE_QR");
        }
        if (row.estado_evento === "CANCELADO") {
          throw new Error("EVENT_CANCELLED");
        }
        if (row.estado_qr === "ASISTIDA") {
          throw new Error("QR_ALREADY_USED");
        }

        await client.query(
          `UPDATE entrada_qr SET estado_qr = 'ASISTIDA', validado_por_id = $1, fecha_validacion = CURRENT_TIMESTAMP
           WHERE id_entrada_qr = $2`,
          [input.validatorUserId, row.id_entrada_qr]
        );
        await client.query("COMMIT");

        return {
          id_entrada_qr: Number(row.id_entrada_qr),
          codigo_qr: row.codigo_qr,
          cupos_validados: Number(row.cupos_asociados),
          estado_qr: "ASISTIDA",
          evento_titulo: row.evento_titulo,
          nombre_local: row.nombre_local,
          titular_nombre: row.titular_nombre,
        };
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }

    for (const r of this.memReservations) {
      const qr = r.entradas_qr.find((q) => q.codigo_qr.toUpperCase() === cleanCode);
      if (qr) {
        const venue = this.memVenues.find((v) => Number(v.id_recinto) === r.id_recinto);
        if (input.validatorRole === "VALIDADOR" && input.validatorVenueId && r.id_recinto !== input.validatorVenueId) {
          throw new Error("FORBIDDEN_VENUE_QR");
        }
        if (input.validatorRole === "HOST" && Number(venue?.id_host) !== input.validatorUserId) {
          throw new Error("FORBIDDEN_VENUE_QR");
        }
        if (qr.estado_qr === "ASISTIDA") throw new Error("QR_ALREADY_USED");
        qr.estado_qr = "ASISTIDA";
        qr.fecha_validacion = new Date().toISOString();
        const holder = this.memUsers.find((u) => u.id_usuario === r.id_usuario);
        return {
          id_entrada_qr: qr.id_entrada_qr,
          codigo_qr: qr.codigo_qr,
          cupos_validados: qr.cupos_asociados,
          estado_qr: "ASISTIDA",
          evento_titulo: r.titulo_evento,
          nombre_local: r.nombre_local,
          titular_nombre: holder?.nombre || "Asistente",
        };
      }
    }
    throw new Error("QR_NOT_FOUND");
  }

  async listVenuesByHost(hostId: number): Promise<any[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT r.*, COALESCE(json_agg(d.*) FILTER (WHERE d.id_doc IS NOT NULL), '[]') AS documentos
         FROM recinto r
         LEFT JOIN documentacion_recinto d ON r.id_recinto = d.id_recinto
         WHERE r.id_host = $1
         GROUP BY r.id_recinto
         ORDER BY r.id_recinto DESC`,
        [hostId]
      );
      return res.rows;
    }
    return this.memVenues
      .filter((v) => Number(v.id_host) === hostId)
      .map((v) => ({
        ...v,
        documentos: this.memVenueDocs.filter((d) => d.id_recinto === Number(v.id_recinto)),
      }));
  }

  async listEventsByHost(hostId: number): Promise<any[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT e.*, r.nombre_local, r.ciudad, r.aforo_total AS aforo_maximo_local
         FROM evento e
         JOIN recinto r ON e.id_recinto = r.id_recinto
         WHERE r.id_host = $1
         ORDER BY e.id_evento DESC`,
        [hostId]
      );
      return res.rows;
    }
    const hostVenueIds = new Set(this.memVenues.filter((v) => Number(v.id_host) === hostId).map((v) => Number(v.id_recinto)));
    return this.memEvents.filter((e) => hostVenueIds.has(Number(e.id_recinto)));
  }

  async listAllVenuesAdmin(): Promise<any[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT r.*, u.nombre AS host_nombre, u.email AS host_email,
                COALESCE(json_agg(d.*) FILTER (WHERE d.id_doc IS NOT NULL), '[]') AS documentos
         FROM recinto r
         JOIN usuario u ON r.id_host = u.id_usuario
         LEFT JOIN documentacion_recinto d ON r.id_recinto = d.id_recinto
         GROUP BY r.id_recinto, u.nombre, u.email
         ORDER BY CASE WHEN r.estado_validacion = 'PENDIENTE' THEN 0 ELSE 1 END, r.id_recinto DESC`
      );
      return res.rows.map((r) => ({ ...r, host_email: maskEmail(r.host_email) }));
    }
    return this.memVenues
      .map((v) => {
        const host = this.memUsers.find((u) => u.id_usuario === Number(v.id_host));
        return {
          ...v,
          host_nombre: host?.nombre ?? "Admin de Local",
          host_email: maskEmail(host?.email ?? "host@dondee.cl"),
          documentos: this.memVenueDocs.filter((d) => d.id_recinto === Number(v.id_recinto)),
        };
      })
      .sort((a, b) => (a.estado_validacion === "PENDIENTE" ? -1 : b.estado_validacion === "PENDIENTE" ? 1 : b.id_recinto - a.id_recinto));
  }

  async listAllEventsAdmin(): Promise<any[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT e.*, r.nombre_local, r.ciudad, r.aforo_total AS aforo_maximo_local, u.nombre AS host_nombre
         FROM evento e
         JOIN recinto r ON e.id_recinto = r.id_recinto
         JOIN usuario u ON r.id_host = u.id_usuario
         ORDER BY CASE WHEN e.estado_evento = 'CREANDO' THEN 0 ELSE 1 END, e.id_evento DESC`
      );
      return res.rows;
    }
    return this.memEvents
      .map((e) => {
        const v = this.memVenues.find((x) => Number(x.id_recinto) === Number(e.id_recinto));
        return {
          ...e,
          aforo_maximo_local: Number(v?.aforo_total ?? 150),
        };
      })
      .sort((a, b) => (a.estado_evento === "CREANDO" ? -1 : b.estado_evento === "CREANDO" ? 1 : b.id_evento - a.id_evento));
  }

  async createVenue(input: RelationalVenueInput): Promise<any> {
    if (this.pool && this.pgConnected) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        const res = await client.query(
          `INSERT INTO recinto (nombre_local, direccion, sector, ciudad, tipo, lat, lng, patente_municipal, estado_validacion, modalidad_entradas, url_boleteria_externa, aforo_total, precio_entrada, id_host)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDIENTE', $9, $10, $11, $12, $13)
           RETURNING *`,
          [
            input.nombre_local,
            input.direccion,
            input.sector,
            input.ciudad,
            input.tipo,
            input.lat,
            input.lng,
            input.patente_municipal,
            input.modalidad_entradas,
            input.url_boleteria_externa ?? null,
            input.aforo_total,
            input.precio_entrada,
            input.id_host,
          ]
        );
        const venueRow = res.rows[0];

        const docs: any[] = [];
        for (const doc of input.documentos ?? []) {
          const docRes = await client.query(
            `INSERT INTO documentacion_recinto (id_recinto, tipo_doc, nombre_archivo, mime_type, tamano_bytes, sha256_hash, ficha_resumen)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [
              venueRow.id_recinto,
              doc.tipo_doc,
              doc.nombre_archivo,
              doc.mime_type,
              doc.tamano_bytes,
              doc.sha256_hash,
              JSON.stringify(doc.ficha_resumen),
            ]
          );
          docs.push(docRes.rows[0]);
        }

        await client.query("COMMIT");
        return { ...venueRow, documentos: docs };
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }

    const nextId = this.memVenues.reduce((m, v) => Math.max(m, Number(v.id_recinto)), 0) + 1;
    const created = {
      id_recinto: nextId,
      ...input,
      estado_validacion: "PENDIENTE",
      aforo_disponible: input.aforo_total,
    };
    this.memVenues.unshift(created);
    const createdDocs = (input.documentos ?? []).map((d, idx) => ({
      id_doc: Date.now() + idx,
      id_recinto: nextId,
      ...d,
      fecha_carga: new Date().toISOString(),
    }));
    this.memVenueDocs.push(...createdDocs);
    return { ...created, documentos: createdDocs };
  }

  async updateVenueValidation(venueId: number, estado: "APROBADO" | "RECHAZADO", motivo?: string): Promise<any | null> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `UPDATE recinto SET estado_validacion = $1, motivo_rechazo = $2 WHERE id_recinto = $3 RETURNING *`,
        [estado, motivo ?? null, venueId]
      );
      if (!res.rows[0]) return null;
      const hostRes = await this.pool.query(
        `SELECT id_usuario, nombre, email FROM usuario WHERE id_usuario = $1`,
        [res.rows[0].id_host]
      );
      return { ...res.rows[0], host: hostRes.rows[0] ?? null };
    }
    const found = this.memVenues.find((v) => Number(v.id_recinto) === venueId);
    if (!found) return null;
    found.estado_validacion = estado;
    found.motivo_rechazo = motivo ?? null;
    const host = this.memUsers.find((u) => u.id_usuario === Number(found.id_host));
    return { ...found, host: host ? { id_usuario: host.id_usuario, nombre: host.nombre, email: host.email } : null };
  }

  async createEvent(input: RelationalEventInput, hostId: number): Promise<any> {
    if (this.pool && this.pgConnected) {
      const venueCheck = await this.pool.query(
        `SELECT id_recinto, nombre_local, direccion, ciudad, sector, lat, lng, estado_validacion, aforo_total, id_host
         FROM recinto WHERE id_recinto = $1 LIMIT 1`,
        [input.id_recinto]
      );
      const venue = venueCheck.rows[0];
      if (!venue) throw new Error("VENUE_NOT_FOUND");
      if (Number(venue.id_host) !== hostId) throw new Error("FORBIDDEN_VENUE");
      if (venue.estado_validacion !== "APROBADO") throw new Error("VENUE_NOT_APPROVED");
      if (input.aforo_total > Number(venue.aforo_total)) throw new Error("EVENT_CAPACITY_EXCEEDS_VENUE");

      const res = await this.pool.query(
        `INSERT INTO evento (titulo, descripcion, fecha_hora, precio_entrada, categoria_musical, estado_evento, aforo_total, aforo_disponible, productora, ticket_provider, id_recinto)
         VALUES ($1, $2, $3, $4, $5, 'CREANDO', $6, $6, $7, $8, $9)
         RETURNING *`,
        [
          input.titulo,
          input.descripcion,
          input.fecha_hora,
          input.precio_entrada,
          input.categoria_musical,
          input.aforo_total,
          input.productora ?? venue.nombre_local,
          input.ticket_provider ?? "Passline",
          input.id_recinto,
        ]
      );
      return { ...res.rows[0], venue };
    }

    const venue = this.memVenues.find((v) => Number(v.id_recinto) === input.id_recinto);
    if (!venue) throw new Error("VENUE_NOT_FOUND");
    if (Number(venue.id_host) !== hostId) throw new Error("FORBIDDEN_VENUE");
    if (venue.estado_validacion !== "APROBADO") throw new Error("VENUE_NOT_APPROVED");
    if (input.aforo_total > Number(venue.aforo_total)) throw new Error("EVENT_CAPACITY_EXCEEDS_VENUE");

    const nextId = this.memEvents.reduce((m, e) => Math.max(m, Number(e.id_evento)), 0) + 1;
    const created = {
      id_evento: nextId,
      titulo: input.titulo,
      descripcion: input.descripcion,
      fecha_hora: input.fecha_hora,
      precio_entrada: input.precio_entrada,
      categoria_musical: input.categoria_musical,
      estado_evento: "CREANDO" as EventLifecycleStatus,
      stock_cero_confirmado: false,
      aforo_total: input.aforo_total,
      aforo_disponible: input.aforo_total,
      id_recinto: input.id_recinto,
      nombre_local: venue.nombre_local,
      direccion: venue.direccion,
      ciudad: venue.ciudad,
      sector: venue.sector,
      productora: input.productora || venue.nombre_local,
      ticket_provider: input.ticket_provider || "Passline",
      venue,
    };
    this.memEvents.unshift(created);
    return created;
  }

  async validateEventAdmin(
    eventId: number,
    estado: "APROBADO" | "RECHAZADO",
    motivo?: string
  ): Promise<any | null> {
    if (this.pool && this.pgConnected) {
      const check = await this.pool.query(
        `SELECT e.*, r.aforo_total AS recinto_aforo, r.nombre_local, r.id_host, u.nombre AS host_nombre, u.email AS host_email
         FROM evento e
         JOIN recinto r ON e.id_recinto = r.id_recinto
         JOIN usuario u ON r.id_host = u.id_usuario
         WHERE e.id_evento = $1 LIMIT 1`,
        [eventId]
      );
      const ev = check.rows[0];
      if (!ev) return null;
      if (estado === "APROBADO" && Number(ev.aforo_total) > Number(ev.recinto_aforo)) {
        throw new Error("EVENT_CAPACITY_EXCEEDS_VENUE");
      }

      const upd = await this.pool.query(
        `UPDATE evento SET estado_evento = $1, motivo_rechazo_cancelacion = $2 WHERE id_evento = $3 RETURNING *`,
        [estado, motivo ?? null, eventId]
      );
      return {
        ...upd.rows[0],
        nombre_local: ev.nombre_local,
        host: { id_usuario: Number(ev.id_host), nombre: ev.host_nombre, email: ev.host_email },
      };
    }

    const ev = this.memEvents.find((e) => Number(e.id_evento) === eventId);
    if (!ev) return null;
    const venue = this.memVenues.find((v) => Number(v.id_recinto) === Number(ev.id_recinto));
    if (estado === "APROBADO" && venue && Number(ev.aforo_total) > Number(venue.aforo_total)) {
      throw new Error("EVENT_CAPACITY_EXCEEDS_VENUE");
    }
    ev.estado_evento = estado;
    ev.motivo_rechazo_cancelacion = motivo ?? null;
    const host = this.memUsers.find((u) => u.id_usuario === Number(venue?.id_host));
    return {
      ...ev,
      host: host ? { id_usuario: host.id_usuario, nombre: host.nombre, email: host.email } : null,
    };
  }

  async updateEventStatusHost(input: {
    eventId: number;
    hostId: number;
    action: "CONFIRM_ZERO_STOCK" | "REALIZADO" | "CANCELADO";
    motivo?: string;
  }): Promise<{
    event: any;
    attendeesToNotify: Array<{ id_usuario: number; nombre: string; email: string }>;
  }> {
    if (this.pool && this.pgConnected) {
      const check = await this.pool.query(
        `SELECT e.*, r.id_host, r.nombre_local
         FROM evento e JOIN recinto r ON e.id_recinto = r.id_recinto
         WHERE e.id_evento = $1 LIMIT 1`,
        [input.eventId]
      );
      const ev = check.rows[0];
      if (!ev) throw new Error("EVENT_NOT_FOUND");
      if (Number(ev.id_host) !== input.hostId) throw new Error("FORBIDDEN_EVENT");

      if (input.action === "CONFIRM_ZERO_STOCK") {
        if (Number(ev.aforo_disponible) > 0) throw new Error("STOCK_NOT_ZERO");
        const upd = await this.pool.query(
          `UPDATE evento SET stock_cero_confirmado = TRUE WHERE id_evento = $1 RETURNING *`,
          [input.eventId]
        );
        return { event: { ...upd.rows[0], nombre_local: ev.nombre_local }, attendeesToNotify: [] };
      }

      const upd = await this.pool.query(
        `UPDATE evento SET estado_evento = $1, motivo_rechazo_cancelacion = $2 WHERE id_evento = $3 RETURNING *`,
        [input.action, input.motivo ?? null, input.eventId]
      );

      let buyers: Array<{ id_usuario: number; nombre: string; email: string }> = [];
      if (input.action === "CANCELADO") {
        const buyerRes = await this.pool.query(
          `SELECT DISTINCT u.id_usuario, u.nombre, u.email
           FROM reserva res JOIN usuario u ON res.id_usuario = u.id_usuario
           WHERE res.id_evento = $1 AND res.estado_pago = 'PAGADO'`,
          [input.eventId]
        );
        buyers = buyerRes.rows.map((b) => ({
          id_usuario: Number(b.id_usuario),
          nombre: b.nombre,
          email: b.email,
        }));
      }
      return { event: { ...upd.rows[0], nombre_local: ev.nombre_local }, attendeesToNotify: buyers };
    }

    const ev = this.memEvents.find((e) => Number(e.id_evento) === input.eventId);
    if (!ev) throw new Error("EVENT_NOT_FOUND");
    const venue = this.memVenues.find((v) => Number(v.id_recinto) === Number(ev.id_recinto));
    if (!venue || Number(venue.id_host) !== input.hostId) throw new Error("FORBIDDEN_EVENT");

    if (input.action === "CONFIRM_ZERO_STOCK") {
      if (Number(ev.aforo_disponible) > 0) throw new Error("STOCK_NOT_ZERO");
      ev.stock_cero_confirmado = true;
      return { event: ev, attendeesToNotify: [] };
    }

    ev.estado_evento = input.action;
    ev.motivo_rechazo_cancelacion = input.motivo ?? null;

    const buyersMap = new Map<number, { id_usuario: number; nombre: string; email: string }>();
    if (input.action === "CANCELADO") {
      for (const r of this.memReservations) {
        if (r.id_evento === input.eventId) {
          const u = this.memUsers.find((usr) => usr.id_usuario === r.id_usuario);
          if (u) buyersMap.set(u.id_usuario, { id_usuario: u.id_usuario, nombre: u.nombre, email: u.email });
        }
      }
    }
    return { event: ev, attendeesToNotify: Array.from(buyersMap.values()) };
  }

  async updateEventStock(eventId: number, newAvailable: number, hostId: number): Promise<any | null> {
    if (this.pool && this.pgConnected) {
      const check = await this.pool.query(
        `SELECT e.id_evento, e.aforo_total, r.id_host
         FROM evento e JOIN recinto r ON e.id_recinto = r.id_recinto
         WHERE e.id_evento = $1 LIMIT 1`,
        [eventId]
      );
      if (!check.rows[0]) return null;
      if (Number(check.rows[0].id_host) !== hostId) throw new Error("FORBIDDEN_EVENT");
      const bounded = Math.max(0, Math.min(newAvailable, Number(check.rows[0].aforo_total)));
      const updated = await this.pool.query(
        `UPDATE evento SET aforo_disponible = $1, stock_cero_confirmado = CASE WHEN $1 > 0 THEN FALSE ELSE stock_cero_confirmado END WHERE id_evento = $2 RETURNING *`,
        [bounded, eventId]
      );
      return updated.rows[0];
    }

    const ev = this.memEvents.find((e) => Number(e.id_evento) === eventId);
    if (!ev) return null;
    const venue = this.memVenues.find((v) => Number(v.id_recinto) === Number(ev.id_recinto));
    if (!venue || Number(venue.id_host) !== hostId) throw new Error("FORBIDDEN_EVENT");
    ev.aforo_disponible = Math.max(0, Math.min(newAvailable, Number(ev.aforo_total)));
    if (ev.aforo_disponible > 0) ev.stock_cero_confirmado = false;
    return ev;
  }

  async createVerifiedReview(input: { rating: number; comment: string; userId: number; venueId: number }): Promise<any> {
    if (countWords(input.comment) > 150) {
      throw new Error("REVIEW_TOO_LONG");
    }

    if (this.pool && this.pgConnected) {
      const venueCheck = await this.pool.query(
        `SELECT id_recinto, id_host FROM recinto WHERE id_recinto = $1 LIMIT 1`,
        [input.venueId]
      );
      if (!venueCheck.rows[0]) throw new Error("VENUE_NOT_FOUND");
      if (Number(venueCheck.rows[0].id_host) === input.userId) {
        throw new Error("OWNER_CANNOT_REVIEW");
      }

      const attendanceCheck = await this.pool.query(
        `SELECT 1
         FROM entrada_qr q
         JOIN reserva res ON q.id_reserva = res.id_reserva
         JOIN evento e ON q.id_evento = e.id_evento
         WHERE res.id_usuario = $1
           AND e.id_recinto = $2
           AND q.estado_qr = 'ASISTIDA'
           AND e.estado_evento = 'REALIZADO'
         LIMIT 1`,
        [input.userId, input.venueId]
      );
      if (attendanceCheck.rows.length === 0) {
        throw new Error("REVIEW_REQUIRES_ATTENDANCE");
      }

      try {
        const res = await this.pool.query(
          `INSERT INTO resena (calificacion, comentario, id_usuario, id_recinto)
           VALUES ($1, $2, $3, $4)
           RETURNING id_resena, calificacion, comentario, fecha_publicacion, id_usuario, id_recinto`,
          [input.rating, input.comment, input.userId, input.venueId]
        );
        return { ...res.rows[0], id_resena: Number(res.rows[0].id_resena) };
      } catch (err: any) {
        if (err?.code === "23505") throw new Error("REVIEW_ALREADY_EXISTS");
        throw err;
      }
    }

    const venue = this.memVenues.find((v) => Number(v.id_recinto) === input.venueId);
    if (!venue) throw new Error("VENUE_NOT_FOUND");
    if (Number(venue.id_host) === input.userId) throw new Error("OWNER_CANNOT_REVIEW");

    const hasVerifiedAttendance = this.memReservations.some((r) => {
      if (r.id_usuario !== input.userId || r.id_recinto !== input.venueId) return false;
      const ev = this.memEvents.find((e) => Number(e.id_evento) === r.id_evento);
      return ev?.estado_evento === "REALIZADO" && r.entradas_qr.some((q) => q.estado_qr === "ASISTIDA");
    });
    if (!hasVerifiedAttendance) {
      throw new Error("REVIEW_REQUIRES_ATTENDANCE");
    }
    if (this.memReviews.some((rv) => rv.id_usuario === input.userId && rv.id_recinto === input.venueId)) {
      throw new Error("REVIEW_ALREADY_EXISTS");
    }

    const created = {
      id_resena: Date.now(),
      calificacion: input.rating,
      comentario: input.comment,
      fecha_publicacion: new Date().toISOString(),
      id_usuario: input.userId,
      id_recinto: input.venueId,
    };
    this.memReviews.unshift(created);
    return created;
  }

  async updateVerifiedReview(input: { reviewId: number; userId: number; rating: number; comment: string }): Promise<any> {
    if (countWords(input.comment) > 150) {
      throw new Error("REVIEW_TOO_LONG");
    }
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `UPDATE resena SET calificacion = $1, comentario = $2, fecha_publicacion = CURRENT_TIMESTAMP
         WHERE id_resena = $3 AND id_usuario = $4
         RETURNING id_resena, calificacion, comentario, fecha_publicacion, id_usuario, id_recinto`,
        [input.rating, input.comment, input.reviewId, input.userId]
      );
      if (!res.rows[0]) throw new Error("REVIEW_NOT_FOUND");
      return { ...res.rows[0], id_resena: Number(res.rows[0].id_resena), id_recinto: Number(res.rows[0].id_recinto) };
    }
    const found = this.memReviews.find((r) => r.id_resena === input.reviewId && r.id_usuario === input.userId);
    if (!found) throw new Error("REVIEW_NOT_FOUND");
    found.calificacion = input.rating;
    found.comentario = input.comment;
    found.fecha_publicacion = new Date().toISOString();
    return found;
  }

  async deleteVerifiedReview(reviewId: number, userId: number): Promise<{ id_recinto: number } | null> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `DELETE FROM resena WHERE id_resena = $1 AND id_usuario = $2 RETURNING id_recinto`,
        [reviewId, userId]
      );
      return res.rows[0] ? { id_recinto: Number(res.rows[0].id_recinto) } : null;
    }
    const idx = this.memReviews.findIndex((r) => r.id_resena === reviewId && r.id_usuario === userId);
    if (idx === -1) return null;
    const [removed] = this.memReviews.splice(idx, 1);
    return { id_recinto: Number(removed.id_recinto) };
  }

  private async insertNotificationPg(
    client: PoolClient,
    input: { targetUserId: number; tipo: string; titulo: string; mensaje: string }
  ): Promise<NotificationRecord> {
    const res = await client.query(
      `INSERT INTO notificacion (id_usuario_destino, tipo, titulo, mensaje)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [input.targetUserId, input.tipo, input.titulo, input.mensaje]
    );
    const row = res.rows[0];
    return {
      ...row,
      id_notificacion: Number(row.id_notificacion),
      id_usuario_destino: Number(row.id_usuario_destino),
    };
  }

  async createNotification(input: {
    targetUserId: number;
    tipo: string;
    titulo: string;
    mensaje: string;
  }): Promise<NotificationRecord> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `INSERT INTO notificacion (id_usuario_destino, tipo, titulo, mensaje)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [input.targetUserId, input.tipo, input.titulo, input.mensaje]
      );
      const row = res.rows[0];
      return {
        ...row,
        id_notificacion: Number(row.id_notificacion),
        id_usuario_destino: Number(row.id_usuario_destino),
      };
    }

    const created: NotificationRecord = {
      id_notificacion: Date.now() + Math.floor(Math.random() * 1000),
      id_usuario_destino: input.targetUserId,
      tipo: input.tipo,
      titulo: input.titulo,
      mensaje: input.mensaje,
      leida: false,
      fecha_creacion: new Date().toISOString(),
    };
    this.memNotifications.unshift(created);
    return created;
  }

  async listNotifications(userId: number): Promise<NotificationRecord[]> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `SELECT * FROM notificacion WHERE id_usuario_destino = $1 ORDER BY fecha_creacion DESC LIMIT 50`,
        [userId]
      );
      return res.rows.map((r) => ({
        ...r,
        id_notificacion: Number(r.id_notificacion),
        id_usuario_destino: Number(r.id_usuario_destino),
      }));
    }
    return this.memNotifications.filter((n) => n.id_usuario_destino === userId);
  }

  async markNotificationRead(userId: number, notificationId: number): Promise<boolean> {
    if (this.pool && this.pgConnected) {
      const res = await this.pool.query(
        `UPDATE notificacion SET leida = TRUE WHERE id_notificacion = $1 AND id_usuario_destino = $2 RETURNING id_notificacion`,
        [notificationId, userId]
      );
      return res.rows.length > 0;
    }
    const found = this.memNotifications.find(
      (n) => n.id_notificacion === notificationId && n.id_usuario_destino === userId
    );
    if (!found) return false;
    found.leida = true;
    return true;
  }
}
