import fs from "node:fs";
import path from "node:path";
import { MongoClient, type Db } from "mongodb";
import { ALL_EVENTS } from "./eventsData.js";

function readJsonWithoutBom<T>(filePath: string): T {
  const raw = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  return JSON.parse(raw) as T;
}

function resolveNosqlBaseDir(): string | null {
  const currentDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
  const candidates = [
    path.resolve(process.cwd(), "..", "DondeE - BD", "nosql"),
    path.resolve(process.cwd(), "DondeE - BD", "nosql"),
    path.resolve(currentDir, "..", "..", "DondeE - BD", "nosql"),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? null;
}

export interface VenueRow {
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  sector: string;
  ciudad: string;
  tipo: "club" | "pub" | "bar";
  lat: number;
  lng: number;
  patente_municipal: string;
  estado_validacion: string;
  rating: number;
  reviews_count: number;
  aforo_total: number;
  aforo_disponible: number;
  precio_entrada: number;
  modalidad_entradas?: "NATIVO_DONDEE" | "HIBRIDO" | "EXTERNO";
  url_boleteria_externa?: string | null;
  ubicacion?: {
    type: string;
    coordinates: [number, number];
  };
  host?: any;
  resenas?: any[];
}

export interface EventRow {
  id_evento: number;
  titulo: string;
  descripcion: string;
  fecha_hora: string;
  precio_entrada: number;
  categoria_musical: string;
  estado_evento?: "CREANDO" | "APROBADO" | "REALIZADO" | "CANCELADO" | "RECHAZADO";
  stock_cero_confirmado?: boolean;
  aforo_total: number;
  aforo_disponible: number;
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  ciudad: string;
  sector?: string;
  ubicacion?: {
    type: string;
    coordinates: [number, number];
  };
  banner_image?: string;
  productora?: string;
  ticket_provider?: string;
  hot?: boolean;
  artistas?: string[];
}

export interface SectorRow {
  name: string;
  city: string;
  lat: number;
  lng: number;
  venuesCount: number;
}

export interface SearchResult {
  venues: VenueRow[];
  events: EventRow[];
  sectors: SectorRow[];
}

interface MongoConnectionErrorInfo {
  message: string;
  code?: string | number;
  name?: string;
}

const globalForMongo = globalThis as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
  _mongoClientUri?: string;
};

function extractDbNameFromUri(uri: string): string | null {
  try {
    const parsed = new URL(uri);
    const pathname = parsed.pathname.replace(/^\/+/, "").trim();
    if (!pathname) return null;
    return decodeURIComponent(pathname.split("/")[0]);
  } catch {
    return null;
  }
}

function sanitizeMongoError(err: unknown, uri?: string): MongoConnectionErrorInfo {
  const rawMessage = err instanceof Error ? err.message : String(err ?? "Error desconocido en MongoDB");
  let safeMessage = rawMessage
    .replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, "mongodb://<redacted>")
    .replace(/\/\/[^/\s@]+@/g, "//<redacted>@");

  if (uri) {
    try {
      const parsed = new URL(uri);
      if (parsed.password) {
        safeMessage = safeMessage.split(parsed.password).join("<redacted>");
        safeMessage = safeMessage.split(decodeURIComponent(parsed.password)).join("<redacted>");
      }
    } catch {
      // Ignorar si la URI no es parseable como URL
    }
  }

  const errObj = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : {};
  const code =
    typeof errObj.code === "string" || typeof errObj.code === "number"
      ? errObj.code
      : typeof errObj.codeName === "string"
        ? errObj.codeName
        : undefined;
  const name = err instanceof Error ? err.name : typeof errObj.name === "string" ? errObj.name : undefined;

  return {
    message: safeMessage,
    ...(code !== undefined ? { code } : {}),
    ...(name ? { name } : {}),
  };
}

class DatabaseManager {
  private mongoClient: MongoClient | null = null;
  private db: Db | null = null;
  private dbName = "dondee_db";
  private isMongoAvailable = false;
  private isInitialized = false;
  private mongoError: MongoConnectionErrorInfo | null = null;
  private connectInFlight: Promise<void> | null = null;
  private lastConnectAttemptAt = 0;

  private venues: VenueRow[] = [];
  private events: EventRow[] = [];
  private sectors: SectorRow[] = [];
  private users: any[] = [];
  private reservations: any[] = [];

  private async connectMongo(): Promise<void> {
    if (this.connectInFlight) {
      return this.connectInFlight;
    }

    this.connectInFlight = (async () => {
      this.lastConnectAttemptAt = Date.now();
      const uri = process.env.MONGODB_URI?.trim();

      if (!uri) {
        this.isMongoAvailable = false;
        this.db = null;
        this.mongoClient = null;
        this.mongoError = {
          message: "MONGODB_URI no está definida o está vacía en el entorno.",
          code: "MISSING_MONGODB_URI",
        };
        console.error("[MongoDB Atlas] MONGODB_URI no definida. Motor NoSQL local JSON activo.");
        return;
      }

      const resolvedDbName =
        process.env.MONGODB_DBNAME?.trim() || extractDbNameFromUri(uri) || "dondee_db";
      this.dbName = resolvedDbName;

      let createdClient: MongoClient | null = null;
      try {
        if (!globalForMongo._mongoClientPromise || globalForMongo._mongoClientUri !== uri) {
          createdClient = new MongoClient(uri, {
            serverSelectionTimeoutMS: 8000,
            connectTimeoutMS: 10000,
            socketTimeoutMS: 45000,
            maxPoolSize: 10,
          });
          globalForMongo._mongoClientUri = uri;
          globalForMongo._mongoClientPromise = createdClient.connect();
        }

        this.mongoClient = await globalForMongo._mongoClientPromise;
        const database = this.mongoClient.db(resolvedDbName);
        await database.command({ ping: 1 });

        this.db = database;
        this.isMongoAvailable = true;
        this.mongoError = null;
        console.log(`[MongoDB Atlas] Conectado al Cluster NoSQL (${resolvedDbName}).`);
      } catch (err: unknown) {
        const clientToClose = createdClient ?? this.mongoClient;
        globalForMongo._mongoClientPromise = undefined;
        globalForMongo._mongoClientUri = undefined;
        this.mongoClient = null;
        this.db = null;
        this.isMongoAvailable = false;
        this.mongoError = sanitizeMongoError(err, uri);
        console.error("[MongoDB Atlas] Error al conectar (usando fallback local):", {
          name: this.mongoError.name,
          code: this.mongoError.code,
          message: this.mongoError.message,
        });
        if (clientToClose) {
          void clientToClose.close().catch(() => {});
        }
      }
    })().finally(() => {
      this.connectInFlight = null;
    });

    return this.connectInFlight;
  }

  async init(): Promise<void> {
    if (!this.isInitialized) {
      this.loadLocalDatasets();
      this.isInitialized = true;
    }

    if (!this.isMongoAvailable) {
      await this.connectMongo();
    }
  }

  private loadLocalDatasets(): void {
    try {
      const baseDir = resolveNosqlBaseDir();
      if (baseDir && fs.existsSync(path.join(baseDir, "recintos.json"))) {
        const rawVenues = readJsonWithoutBom<any[]>(path.join(baseDir, "recintos.json"));
        this.venues = rawVenues.map((v: any) => ({
          ...v,
          lat: v.ubicacion?.coordinates ? v.ubicacion.coordinates[1] : v.lat,
          lng: v.ubicacion?.coordinates ? v.ubicacion.coordinates[0] : v.lng,
        }));
      }
      if (baseDir && fs.existsSync(path.join(baseDir, "eventos.json"))) {
        this.events = readJsonWithoutBom<EventRow[]>(path.join(baseDir, "eventos.json"));
      }
      if (baseDir && fs.existsSync(path.join(baseDir, "usuarios.json"))) {
        this.users = readJsonWithoutBom<any[]>(path.join(baseDir, "usuarios.json"));
      }
      if (baseDir && fs.existsSync(path.join(baseDir, "reservas.json"))) {
        this.reservations = readJsonWithoutBom<any[]>(path.join(baseDir, "reservas.json"));
      }
    } catch {
      console.warn("Aviso: No se pudieron cargar archivos de DondeE - BD/nosql, usando fallback in-memory.");
    }

    if (!this.events || this.events.length === 0) {
      this.events = ALL_EVENTS;
    }

    this.sectors = [
      { name: "Barrio Puerto", city: "Valparaíso", lat: -33.0375, lng: -71.6310, venuesCount: 4 },
      { name: "Cerro Alegre", city: "Valparaíso", lat: -33.0412, lng: -71.6288, venuesCount: 3 },
      { name: "Cerro Concepción", city: "Valparaíso", lat: -33.0425, lng: -71.6265, venuesCount: 3 },
      { name: "Plaza Sotomayor", city: "Valparaíso", lat: -33.0390, lng: -71.6280, venuesCount: 2 },
      { name: "Plaza Aníbal Pinto", city: "Valparaíso", lat: -33.0442, lng: -71.6247, venuesCount: 3 },
      { name: "Subida Ecuador", city: "Valparaíso", lat: -33.0448, lng: -71.6272, venuesCount: 3 },
      { name: "Bellavista / Av. Errázuriz", city: "Valparaíso", lat: -33.0418, lng: -71.6212, venuesCount: 3 },
      { name: "Playa Ancha", city: "Valparaíso", lat: -33.0315, lng: -71.6395, venuesCount: 1 },
      { name: "Plaza Victoria / Condell", city: "Valparaíso", lat: -33.0465, lng: -71.6225, venuesCount: 2 },
      { name: "Reñaca", city: "Viña del Mar", lat: -32.9720, lng: -71.5450, venuesCount: 4 },
      { name: "Casino Enjoy / San Martín", city: "Viña del Mar", lat: -33.0185, lng: -71.5582, venuesCount: 5 },
      { name: "Casco Gastronómico (1-3 Poniente)", city: "Viña del Mar", lat: -33.0195, lng: -71.5545, venuesCount: 4 },
      { name: "1 Poniente", city: "Viña del Mar", lat: -33.0205, lng: -71.5552, venuesCount: 2 },
      { name: "3 Poniente", city: "Viña del Mar", lat: -33.0188, lng: -71.5538, venuesCount: 2 },
      { name: "Población Vergara (4-8 Norte)", city: "Viña del Mar", lat: -33.0140, lng: -71.5510, venuesCount: 5 },
      { name: "Playa Acapulco", city: "Viña del Mar", lat: -33.0160, lng: -71.5560, venuesCount: 2 },
      { name: "Sporting / 1 Norte", city: "Viña del Mar", lat: -33.0280, lng: -71.5385, venuesCount: 1 },
      { name: "Valparaíso", city: "Valparaíso", lat: -33.044, lng: -71.624, venuesCount: 21 },
      { name: "Viña del Mar", city: "Viña del Mar", lat: -33.019, lng: -71.555, venuesCount: 21 },
      { name: "Concón", city: "Gran Valparaíso", lat: -32.923, lng: -71.516, venuesCount: 0 },
      { name: "Quilpué", city: "Gran Valparaíso", lat: -33.049, lng: -71.442, venuesCount: 0 },
      { name: "Villa Alemana", city: "Gran Valparaíso", lat: -33.042, lng: -71.373, venuesCount: 0 },
      { name: "Santiago", city: "Región Metropolitana", lat: -33.4489, lng: -70.6693, venuesCount: 0 },
    ];
  }

  private escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  async search(query: string): Promise<SearchResult> {
    const q = query.trim().toLowerCase();
    if (!q) {
      return { venues: [], events: [], sectors: [] };
    }

    if (this.isMongoAvailable && this.db) {
      try {
        const regex = new RegExp(this.escapeRegex(q), "i");
        const vDocs = await this.db
          .collection("recintos")
          .find({
            estado_validacion: "APROBADO",
            $or: [
              { nombre_local: regex },
              { direccion: regex },
              { sector: regex },
              { ciudad: regex },
            ],
          })
          .limit(15)
          .toArray();

        const eDocs = await this.db
          .collection("eventos")
          .find({
            stock_cero_confirmado: { $ne: true },
            $and: [
              { $or: [{ estado_evento: "APROBADO" }, { estado_evento: { $exists: false } }] },
              {
                $or: [
                  { titulo: regex },
                  { descripcion: regex },
                  { categoria_musical: regex },
                  { nombre_local: regex },
                  { artistas: regex },
                  { productora: regex },
                ],
              },
            ],
          })
          .limit(15)
          .toArray();

        const matchedVenues: VenueRow[] = vDocs.map((v: any) => ({
          id_recinto: v.id_recinto,
          nombre_local: v.nombre_local,
          direccion: v.direccion,
          sector: v.sector,
          ciudad: v.ciudad,
          tipo: v.tipo,
          lat: v.ubicacion?.coordinates ? v.ubicacion.coordinates[1] : -33.04,
          lng: v.ubicacion?.coordinates ? v.ubicacion.coordinates[0] : -71.62,
          patente_municipal: v.patente_municipal,
          estado_validacion: v.estado_validacion,
          rating: v.rating,
          reviews_count: v.reviews_count,
          aforo_total: v.aforo_total,
          aforo_disponible: v.aforo_disponible,
          precio_entrada: v.precio_entrada,
        }));

        const matchedEvents: EventRow[] = eDocs.map((e: any) => ({
          id_evento: e.id_evento,
          titulo: e.titulo,
          descripcion: e.descripcion,
          fecha_hora: e.fecha_hora,
          precio_entrada: e.precio_entrada,
          categoria_musical: e.categoria_musical,
          aforo_total: e.aforo_total,
          aforo_disponible: e.aforo_disponible,
          id_recinto: e.id_recinto,
          nombre_local: e.nombre_local,
          direccion: e.direccion,
          ciudad: e.ciudad,
          sector: e.sector,
          banner_image: e.banner_image,
          productora: e.productora,
          ticket_provider: e.ticket_provider,
          hot: e.hot,
          artistas: e.artistas,
        }));

        const matchedSectors = this.sectors.filter(
          (s) => s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q)
        );

        return { venues: matchedVenues, events: matchedEvents, sectors: matchedSectors };
      } catch (err) {
        console.error("Error al consultar MongoDB Atlas en search:", err);
      }
    }

    const matchedVenues = this.venues.filter(
      (v) =>
        v.estado_validacion === "APROBADO" &&
        (v.nombre_local.toLowerCase().includes(q) ||
          v.direccion.toLowerCase().includes(q) ||
          v.sector.toLowerCase().includes(q) ||
          v.ciudad.toLowerCase().includes(q) ||
          v.tipo.toLowerCase().includes(q))
    );

    const matchedEvents = this.events.filter(
      (e) =>
        (!e.estado_evento || e.estado_evento === "APROBADO") &&
        !e.stock_cero_confirmado &&
        (e.titulo.toLowerCase().includes(q) ||
          e.descripcion.toLowerCase().includes(q) ||
          e.categoria_musical.toLowerCase().includes(q) ||
          e.nombre_local.toLowerCase().includes(q) ||
          (e.artistas && e.artistas.some((art) => art.toLowerCase().includes(q))) ||
          (e.productora && e.productora.toLowerCase().includes(q)))
    );

    const matchedSectors = this.sectors.filter(
      (s) => s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q)
    );

    return {
      venues: matchedVenues,
      events: matchedEvents,
      sectors: matchedSectors,
    };
  }

  async getHealth(relationalStatus?: { connected: boolean; mode: string; pgVersion: string }) {
    if (!this.isMongoAvailable && Date.now() - this.lastConnectAttemptAt > 5000) {
      await this.connectMongo();
    }

    let venuesCount = this.venues.length;
    let eventsCount = this.events.length;
    if (this.isMongoAvailable && this.db) {
      try {
        const [vCount, eCount] = await Promise.all([
          this.db.collection("recintos").countDocuments(),
          this.db.collection("eventos").countDocuments(),
        ]);
        venuesCount = vCount;
        eventsCount = eCount;
      } catch {
        // Mantener conteo local si falla countDocuments
      }
    }

    return {
      ok: true,
      database: "connected",
      nosql_connected: this.isMongoAvailable,
      ...(!this.isMongoAvailable
        ? {
            nosql_error: this.mongoError ?? {
              message: "Conexión a MongoDB Atlas no inicializada",
              code: "NOT_INITIALIZED",
            },
          }
        : {}),
      engine: this.isMongoAvailable
        ? `MongoDB Atlas 7.0+ (NoSQL Cluster ${this.dbName} / GeoJSON 2dsphere)`
        : "Motor Documental NoSQL DondeE (Local GeoJSON/JSON Engine)",
      relational_database: relationalStatus ?? {
        connected: false,
        mode: "No inicializada",
        pgVersion: "N/A",
      },
      now: new Date().toISOString(),
      driver: "mongodb native driver + pg parameterized pool",
      venues_count: venuesCount,
      events_count: eventsCount,
      collections: ["recintos", "eventos", "usuarios", "reservas"],
    };
  }

  async getAllVenues(includeUnapproved: boolean = false): Promise<VenueRow[]> {
    const filter = includeUnapproved ? {} : { estado_validacion: "APROBADO" };
    if (this.isMongoAvailable && this.db) {
      try {
        const docs = await this.db.collection("recintos").find(filter).toArray();
        return docs.map((v: any) => ({
          ...v,
          lat: v.ubicacion?.coordinates ? v.ubicacion.coordinates[1] : v.lat,
          lng: v.ubicacion?.coordinates ? v.ubicacion.coordinates[0] : v.lng,
        }));
      } catch {
        // Fallback to local
      }
    }
    return includeUnapproved ? this.venues : this.venues.filter((v) => v.estado_validacion === "APROBADO");
  }

  async getAllEvents(): Promise<EventRow[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        return (await this.db
          .collection("eventos")
          .find({
            stock_cero_confirmado: { $ne: true },
            $or: [{ estado_evento: "APROBADO" }, { estado_evento: { $exists: false } }],
          })
          .toArray()) as any;
      } catch {
        // Fallback to local
      }
    }
    return this.events.filter(
      (e) => (!e.estado_evento || e.estado_evento === "APROBADO") && !e.stock_cero_confirmado
    );
  }

  async getReviews(venueId?: number): Promise<any[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        if (venueId) {
          const v = await this.db.collection("recintos").findOne({ id_recinto: venueId });
          return v?.resenas || [];
        }
        const venues = await this.db.collection("recintos").find({ "resenas.0": { $exists: true } }).toArray();
        return venues.flatMap((v: any) => v.resenas.map((r: any) => ({ ...r, id_recinto: v.id_recinto, nombre_local: v.nombre_local })));
      } catch {
        // Fallback
      }
    }

    if (venueId) {
      const v = this.venues.find((x) => x.id_recinto === venueId);
      return v?.resenas || [];
    }
    return this.venues.flatMap((v) => (v.resenas || []).map((r) => ({ ...r, id_recinto: v.id_recinto, nombre_local: v.nombre_local })));
  }

  private recalculateVenueRating(v: VenueRow): void {
    const list = v.resenas || [];
    v.reviews_count = list.length;
    if (list.length > 0) {
      const sum = list.reduce((acc, r) => acc + Number(r.calificacion || 0), 0);
      v.rating = Math.round((sum / list.length) * 10) / 10;
    }
  }

  async createReview(data: {
    id_resena?: number;
    rating: number;
    comment: string;
    userId: number;
    venueId: number;
    userName?: string;
  }): Promise<any> {
    const newReview = {
      id_resena: data.id_resena || Date.now(),
      calificacion: data.rating,
      comentario: data.comment,
      verificada_asistencia: true,
      fecha: new Date().toISOString(),
      usuario: {
        id_usuario: data.userId,
        nombre: data.userName || "Usuario DondeE",
      },
    };

    const v = this.venues.find((x) => x.id_recinto === data.venueId);
    if (v) {
      if (!v.resenas) v.resenas = [];
      v.resenas.unshift(newReview);
      this.recalculateVenueRating(v);
    }

    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("recintos").updateOne(
          { id_recinto: data.venueId },
          {
            $push: { resenas: newReview } as any,
            ...(v ? { $set: { rating: v.rating, reviews_count: v.reviews_count } } : {}),
          }
        );
      } catch (e) {
        console.error("Error al persistir reseña en MongoDB:", e);
      }
    }

    return newReview;
  }

  async updateReviewInMongo(data: { reviewId: number; venueId: number; rating: number; comment: string }): Promise<void> {
    const v = this.venues.find((x) => x.id_recinto === data.venueId);
    if (v && v.resenas) {
      const idx = v.resenas.findIndex((r: any) => Number(r.id_resena) === data.reviewId);
      if (idx !== -1) {
        v.resenas[idx].calificacion = data.rating;
        v.resenas[idx].comentario = data.comment;
        v.resenas[idx].fecha = new Date().toISOString();
        this.recalculateVenueRating(v);
      }
    }
    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("recintos").updateOne(
          { id_recinto: data.venueId, "resenas.id_resena": data.reviewId },
          {
            $set: {
              "resenas.$.calificacion": data.rating,
              "resenas.$.comentario": data.comment,
              "resenas.$.fecha": new Date().toISOString(),
              ...(v ? { rating: v.rating, reviews_count: v.reviews_count } : {}),
            },
          }
        );
      } catch (e) {
        console.error("Error actualizando reseña en MongoDB:", e);
      }
    }
  }

  async deleteReviewInMongo(reviewId: number, venueId: number): Promise<void> {
    const v = this.venues.find((x) => x.id_recinto === venueId);
    if (v && v.resenas) {
      v.resenas = v.resenas.filter((r: any) => Number(r.id_resena) !== reviewId);
      this.recalculateVenueRating(v);
    }
    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("recintos").updateOne(
          { id_recinto: venueId },
          {
            $pull: { resenas: { id_resena: reviewId } } as any,
            ...(v ? { $set: { rating: v.rating, reviews_count: v.reviews_count } } : {}),
          }
        );
      } catch (e) {
        console.error("Error eliminando reseña en MongoDB:", e);
      }
    }
  }

  async syncReservationStockAndInsert(resRecord: {
    id_reserva: number;
    ticket_code: string;
    fecha_reserva: string;
    estado_pago: string;
    tipo_registro?: string;
    cantidad_entradas: number;
    total_pagado: number;
    id_usuario: number;
    userName: string;
    id_evento: number;
    titulo_evento: string;
    nombre_local: string;
    id_recinto: number;
    aforo_remanente: number;
  }): Promise<void> {
    const mongoDoc = {
      id_reserva: resRecord.id_reserva,
      codigo_qr: resRecord.ticket_code,
      fecha_reserva: resRecord.fecha_reserva,
      estado_pago: resRecord.estado_pago,
      tipo_registro: resRecord.tipo_registro || "DONDEE_VERIFICABLE",
      cantidad_entradas: resRecord.cantidad_entradas,
      total_pagado: resRecord.total_pagado,
      id_usuario: resRecord.id_usuario,
      usuario: {
        id_usuario: resRecord.id_usuario,
        nombre: resRecord.userName,
      },
      evento: {
        id_evento: resRecord.id_evento,
        titulo: resRecord.titulo_evento,
        nombre_local: resRecord.nombre_local,
      },
    };

    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("reservas").insertOne(mongoDoc);
        await this.db.collection("eventos").updateOne(
          { id_evento: resRecord.id_evento },
          { $set: { aforo_disponible: resRecord.aforo_remanente } }
        );
      } catch (e) {
        console.error("Error sincronizando reserva en MongoDB:", e);
      }
    }

    const ev = this.events.find((e) => Number(e.id_evento) === resRecord.id_evento);
    if (ev) {
      ev.aforo_disponible = resRecord.aforo_remanente;
    }
    this.reservations.unshift(mongoDoc);
  }

  async syncVenueCreated(v: any): Promise<void> {
    const doc: VenueRow = {
      id_recinto: Number(v.id_recinto),
      nombre_local: v.nombre_local,
      direccion: v.direccion,
      sector: v.sector || "Centro",
      ciudad: v.ciudad || "Valparaíso",
      tipo: v.tipo || "pub",
      lat: Number(v.lat),
      lng: Number(v.lng),
      patente_municipal: v.patente_municipal,
      estado_validacion: v.estado_validacion || "PENDIENTE",
      modalidad_entradas: v.modalidad_entradas || "HIBRIDO",
      url_boleteria_externa: v.url_boleteria_externa ?? null,
      rating: 4.5,
      reviews_count: 0,
      aforo_total: Number(v.aforo_total || 150),
      aforo_disponible: Number(v.aforo_total || 150),
      precio_entrada: Number(v.precio_entrada || 0),
      ubicacion: { type: "Point", coordinates: [Number(v.lng), Number(v.lat)] },
      host: { id_usuario: Number(v.id_host) },
      resenas: [],
    };

    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("recintos").insertOne(doc);
      } catch (e) {
        console.error("Error sincronizando nuevo recinto en MongoDB:", e);
      }
    }
    this.venues.unshift(doc);
  }

  async syncVenueValidation(venueId: number, estado: "APROBADO" | "RECHAZADO"): Promise<void> {
    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("recintos").updateOne(
          { id_recinto: venueId },
          { $set: { estado_validacion: estado } }
        );
      } catch (e) {
        console.error("Error sincronizando validacion en MongoDB:", e);
      }
    }
    const found = this.venues.find((v) => Number(v.id_recinto) === venueId);
    if (found) found.estado_validacion = estado;
  }

  async syncEventCreated(e: any): Promise<void> {
    const doc: EventRow = {
      id_evento: Number(e.id_evento),
      titulo: e.titulo,
      descripcion: e.descripcion || "",
      fecha_hora: e.fecha_hora,
      precio_entrada: Number(e.precio_entrada),
      categoria_musical: e.categoria_musical,
      estado_evento: e.estado_evento || "CREANDO",
      stock_cero_confirmado: false,
      aforo_total: Number(e.aforo_total),
      aforo_disponible: Number(e.aforo_disponible),
      id_recinto: Number(e.id_recinto),
      nombre_local: e.venue?.nombre_local ?? e.nombre_local,
      direccion: e.venue?.direccion ?? e.direccion,
      ciudad: e.venue?.ciudad ?? e.ciudad ?? "Valparaíso",
      sector: e.venue?.sector ?? e.sector ?? "Centro",
      ubicacion: {
        type: "Point",
        coordinates: [Number(e.venue?.lng ?? -71.6245), Number(e.venue?.lat ?? -33.0425)],
      },
      banner_image: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&h=600&fit=crop&auto=format",
      productora: e.productora || e.venue?.nombre_local || "DondeE Live",
      ticket_provider: e.ticket_provider || "Passline",
      hot: true,
      artistas: [],
    };

    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("eventos").insertOne(doc);
      } catch (err) {
        console.error("Error sincronizando evento en MongoDB:", err);
      }
    }
    this.events.unshift(doc);
  }

  async syncEventStatus(
    eventId: number,
    estadoEvento: "CREANDO" | "APROBADO" | "REALIZADO" | "CANCELADO" | "RECHAZADO",
    stockCeroConfirmado?: boolean
  ): Promise<void> {
    const patch: Record<string, any> = { estado_evento: estadoEvento };
    if (typeof stockCeroConfirmado === "boolean") {
      patch.stock_cero_confirmado = stockCeroConfirmado;
    }
    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("eventos").updateOne({ id_evento: eventId }, { $set: patch });
      } catch (err) {
        console.error("Error sincronizando estado de evento en MongoDB:", err);
      }
    }
    const ev = this.events.find((e) => Number(e.id_evento) === eventId);
    if (ev) {
      ev.estado_evento = estadoEvento;
      if (typeof stockCeroConfirmado === "boolean") ev.stock_cero_confirmado = stockCeroConfirmado;
    }
  }

  async syncEventStock(eventId: number, newAvailable: number): Promise<void> {
    const patch: Record<string, any> = { aforo_disponible: newAvailable };
    if (newAvailable > 0) patch.stock_cero_confirmado = false;
    if (this.isMongoAvailable && this.db) {
      try {
        await this.db.collection("eventos").updateOne({ id_evento: eventId }, { $set: patch });
      } catch (err) {
        console.error("Error sincronizando aforo en MongoDB:", err);
      }
    }
    const ev = this.events.find((e) => Number(e.id_evento) === eventId);
    if (ev) {
      ev.aforo_disponible = newAvailable;
      if (newAvailable > 0) ev.stock_cero_confirmado = false;
    }
  }

  async getVenuesSummary(): Promise<any[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        return await this.db.collection("eventos").aggregate([
          {
            $group: {
              _id: "$id_recinto",
              nombre_local: { $first: "$nombre_local" },
              total_eventos: { $sum: 1 },
              capacidad_total_eventos: { $sum: "$aforo_total" },
              precio_promedio: { $avg: "$precio_entrada" },
            },
          },
          {
            $project: {
              id_recinto: "$_id",
              nombre_local: 1,
              total_eventos: 1,
              capacidad_total_eventos: 1,
              precio_promedio: { $round: ["$precio_promedio", 2] },
            },
          },
          { $sort: { total_eventos: -1 } },
        ]).toArray();
      } catch (e) {
        console.error("Error en aggregate venues-summary:", e);
      }
    }

    const summaryMap = new Map<number, { id_recinto: number; nombre_local: string; count: number; cap: number; sumPrice: number }>();
    for (const e of this.events) {
      const existing = summaryMap.get(e.id_recinto) || {
        id_recinto: e.id_recinto,
        nombre_local: e.nombre_local,
        count: 0,
        cap: 0,
        sumPrice: 0,
      };
      existing.count++;
      existing.cap += e.aforo_total;
      existing.sumPrice += e.precio_entrada;
      summaryMap.set(e.id_recinto, existing);
    }

    return Array.from(summaryMap.values())
      .map((s) => ({
        id_recinto: s.id_recinto,
        nombre_local: s.nombre_local,
        total_eventos: s.count,
        capacidad_total_eventos: s.cap,
        precio_promedio: Math.round((s.sumPrice / s.count) * 100) / 100,
      }))
      .sort((a, b) => b.total_eventos - a.total_eventos);
  }

  async getTopRatedVenues(): Promise<any[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        return await this.db.collection("recintos").aggregate([
          { $match: { "resenas.0": { $exists: true } } },
          {
            $project: {
              id_recinto: 1,
              nombre_local: 1,
              cantidad_resenas: { $size: "$resenas" },
              promedio_real: { $round: [{ $avg: "$resenas.calificacion" }, 1] },
            },
          },
          { $sort: { promedio_real: -1, cantidad_resenas: -1 } },
          { $limit: 5 },
        ]).toArray();
      } catch (e) {
        console.error("Error en aggregate top-rated:", e);
      }
    }

    return this.venues
      .filter((v) => v.resenas && v.resenas.length >= 1)
      .map((v) => {
        const sum = v.resenas!.reduce((acc, r) => acc + (r.calificacion || 0), 0);
        const avg = sum / v.resenas!.length;
        return {
          id_recinto: v.id_recinto,
          nombre_local: v.nombre_local,
          cantidad_resenas: v.resenas!.length,
          promedio_real: Math.round(avg * 10) / 10,
        };
      })
      .sort((a, b) => b.promedio_real - a.promedio_real || b.cantidad_resenas - a.cantidad_resenas)
      .slice(0, 5);
  }

  async getAlmostSoldOutEvents(): Promise<any[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        return await this.db
          .collection("eventos")
          .find({
            stock_cero_confirmado: { $ne: true },
            $or: [{ estado_evento: "APROBADO" }, { estado_evento: { $exists: false } }],
            aforo_disponible: { $gt: 0 },
            $expr: {
              $lte: [{ $divide: ["$aforo_disponible", "$aforo_total"] }, 0.20],
            },
          })
          .sort({ aforo_disponible: 1 })
          .toArray();
      } catch (e) {
        console.error("Error en find almost-sold-out:", e);
      }
    }

    return this.events
      .filter(
        (e) =>
          (!e.estado_evento || e.estado_evento === "APROBADO") &&
          !e.stock_cero_confirmado &&
          e.aforo_disponible > 0 &&
          e.aforo_disponible / e.aforo_total <= 0.20
      )
      .map((e) => ({
        id_evento: e.id_evento,
        titulo: e.titulo,
        nombre_local: e.nombre_local,
        aforo_disponible: e.aforo_disponible,
        aforo_total: e.aforo_total,
        porcentaje_disponible: Math.round((e.aforo_disponible / e.aforo_total) * 1000) / 10,
      }))
      .sort((a, b) => a.porcentaje_disponible - b.porcentaje_disponible);
  }

  async getInactiveUsers(): Promise<any[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        return await this.db.collection("usuarios").aggregate([
          {
            $lookup: {
              from: "reservas",
              localField: "id_usuario",
              foreignField: "usuario.id_usuario",
              as: "compras",
            },
          },
          { $match: { compras: { $size: 0 } } },
          { $project: { _id: 0, id_usuario: 1, nombre: 1, rol: 1 } },
        ]).toArray();
      } catch (e) {
        console.error("Error en aggregate inactive users:", e);
      }
    }

    const buyerIds = new Set(this.reservations.map((r) => r.usuario?.id_usuario ?? r.id_usuario));
    return this.users
      .filter((u) => !buyerIds.has(u.id_usuario))
      .map(({ id_usuario, nombre, rol }) => ({ id_usuario, nombre, rol }));
  }

  async getVenuesNear(lng: number, lat: number, maxDistanceMeters: number = 3000): Promise<any[]> {
    if (this.isMongoAvailable && this.db) {
      try {
        return await this.db.collection("recintos").find({
          estado_validacion: "APROBADO",
          ubicacion: {
            $near: {
              $geometry: { type: "Point", coordinates: [lng, lat] },
              $maxDistance: maxDistanceMeters,
            },
          },
        }).toArray();
      } catch (e) {
        console.error("Error en $near query:", e);
      }
    }

    const toRad = (x: number) => (x * Math.PI) / 180;
    const R = 6371000;
    return this.venues
      .filter((v) => v.estado_validacion === "APROBADO")
      .map((v) => {
        const dLat = toRad(v.lat - lat);
        const dLng = toRad(v.lng - lng);
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat)) * Math.cos(toRad(v.lat)) *
          Math.sin(dLng / 2) * Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const dist = Math.round(R * c);
        return { ...v, distancia_metros: dist };
      })
      .filter((v) => v.distancia_metros <= maxDistanceMeters)
      .sort((a, b) => a.distancia_metros - b.distancia_metros);
  }

  async getCollectionsStats(): Promise<any> {
    if (this.isMongoAvailable && this.db) {
      try {
        const [recintos, eventos, usuarios, reservas] = await Promise.all([
          this.db.collection("recintos").countDocuments(),
          this.db.collection("eventos").countDocuments(),
          this.db.collection("usuarios").countDocuments(),
          this.db.collection("reservas").countDocuments(),
        ]);
        return {
          recintos,
          eventos,
          usuarios,
          reservas,
          isMongoAvailable: this.isMongoAvailable,
        };
      } catch {
        // Fallback to local counts
      }
    }

    return {
      recintos: this.venues.length,
      eventos: this.events.length,
      usuarios: this.users.length,
      reservas: this.reservations.length,
      isMongoAvailable: this.isMongoAvailable,
    };
  }
}

export const dbManager = new DatabaseManager();
