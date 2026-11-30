import "dotenv/config";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { MongoClient, type Document } from "mongodb";
import { Pool } from "pg";

interface GeoPoint {
  type: "Point";
  coordinates: [number, number];
}

interface DemoVenue {
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  sector: string;
  ciudad: string;
  tipo: string;
  patente_municipal: string;
  estado_validacion: string;
  aforo_total: number;
  aforo_disponible: number;
  precio_entrada: number;
  rating: number;
  reviews_count: number;
  ubicacion: GeoPoint;
}

interface DemoEvent {
  id_evento: number;
  titulo: string;
  descripcion: string;
  fecha_hora: string;
  precio_entrada: number;
  categoria_musical: string;
  aforo_total: number;
  aforo_disponible: number;
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  ciudad: string;
  sector: string;
  ubicacion: GeoPoint;
  banner_image?: string;
  productora?: string;
  ticket_provider?: string;
  hot?: boolean;
  artistas?: string[];
}

function readDataset<T>(fileName: string): T[] {
  const filePath = path.resolve(process.cwd(), "..", "DondeE - BD", "nosql", fileName);
  const raw = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`El dataset ${fileName} no contiene una lista.`);
  }
  return parsed as T[];
}

function validateDatasets(venues: DemoVenue[], events: DemoEvent[]): DemoEvent[] {
  if (venues.length === 0 || events.length === 0) {
    throw new Error("Los datasets de recintos y eventos deben contener datos.");
  }

  const venueById = new Map<number, DemoVenue>();
  for (const venue of venues) {
    if (!Number.isInteger(venue.id_recinto) || venue.id_recinto <= 0 || venueById.has(venue.id_recinto)) {
      throw new Error("El dataset de recintos contiene identificadores inválidos o duplicados.");
    }
    if (venue.estado_validacion !== "APROBADO") {
      throw new Error(`El recinto ${venue.id_recinto} no está aprobado en el dataset.`);
    }
    if (!Number.isFinite(venue.aforo_total) || venue.aforo_total <= 0) {
      throw new Error(`El recinto ${venue.id_recinto} tiene aforo inválido.`);
    }
    if (
      !venue.ubicacion ||
      venue.ubicacion.type !== "Point" ||
      venue.ubicacion.coordinates.length !== 2 ||
      !venue.ubicacion.coordinates.every(Number.isFinite)
    ) {
      throw new Error(`El recinto ${venue.id_recinto} no tiene una ubicación GeoJSON válida.`);
    }
    venueById.set(venue.id_recinto, venue);
  }

  const eventIds = new Set<number>();
  return events.map((event) => {
    const venue = venueById.get(event.id_recinto);
    if (!venue || !Number.isInteger(event.id_evento) || event.id_evento <= 0 || eventIds.has(event.id_evento)) {
      throw new Error("El dataset de eventos contiene identificadores inválidos o referencias duplicadas.");
    }
    if (
      !Number.isFinite(event.aforo_total) ||
      !Number.isFinite(event.aforo_disponible) ||
      event.aforo_total <= 0 ||
      event.aforo_disponible < 0
    ) {
      throw new Error(`El evento ${event.id_evento} tiene aforo inválido.`);
    }
    eventIds.add(event.id_evento);

    const capacity = Math.min(event.aforo_total, venue.aforo_total);
    return {
      ...event,
      aforo_total: capacity,
      aforo_disponible: Math.min(event.aforo_disponible, capacity),
    };
  });
}

function toMongoVenue(venue: DemoVenue): Document {
  return {
    id_recinto: venue.id_recinto,
    nombre_local: venue.nombre_local,
    direccion: venue.direccion,
    sector: venue.sector,
    ciudad: venue.ciudad,
    tipo: venue.tipo,
    patente_municipal: venue.patente_municipal,
    estado_validacion: "APROBADO",
    modalidad_entradas: "NATIVO_DONDEE",
    url_boleteria_externa: null,
    aforo_total: venue.aforo_total,
    aforo_disponible: venue.aforo_disponible,
    precio_entrada: venue.precio_entrada,
    rating: 0,
    reviews_count: 0,
    resenas: [],
    ubicacion: venue.ubicacion,
  };
}

function toMongoEvent(event: DemoEvent): Document {
  return {
    ...event,
    estado_evento: "APROBADO",
    stock_cero_confirmado: false,
  };
}

function checkMongoConflicts(
  existing: Document[],
  expected: Array<{ id: number; name: string }>,
  idField: "id_recinto" | "id_evento",
  nameField: "nombre_local" | "titulo"
): void {
  const seen = new Set<number>();
  for (const row of existing) {
    const id = Number(row[idField]);
    if (seen.has(id)) {
      throw new Error(`MongoDB contiene IDs duplicados en ${idField}; se detuvo la carga.`);
    }
    seen.add(id);
    const expectedRow = expected.find((item) => item.id === id);
    if (
      expectedRow &&
      (row[nameField] !== expectedRow.name ||
        (idField === "id_recinto" && row.estado_validacion !== "APROBADO") ||
        (idField === "id_evento" && row.estado_evento && row.estado_evento !== "APROBADO"))
    ) {
      throw new Error(`MongoDB ya contiene un registro distinto con el ID ${id}; se detuvo la carga.`);
    }
  }
}

async function checkPostgresConflicts(pool: Pool, venues: DemoVenue[], events: DemoEvent[]): Promise<void> {
  const tables = await pool.query(`
    SELECT to_regclass('public.usuario') AS usuario,
           to_regclass('public.recinto') AS recinto,
           to_regclass('public.evento') AS evento
  `);
  if (Object.values(tables.rows[0] as Record<string, unknown>).some((value) => !value)) {
    throw new Error("Faltan tablas del backend en PostgreSQL. Abre /api/health primero y vuelve a intentar.");
  }

  const existingVenues = await pool.query(
    `SELECT id_recinto, nombre_local, estado_validacion
     FROM recinto WHERE id_recinto = ANY($1::bigint[])`,
    [venues.map((venue) => venue.id_recinto)]
  );
  for (const row of existingVenues.rows) {
    const expected = venues.find((venue) => venue.id_recinto === Number(row.id_recinto));
    if (!expected || row.nombre_local !== expected.nombre_local || row.estado_validacion !== "APROBADO") {
      throw new Error(`PostgreSQL ya contiene un recinto distinto con el ID ${row.id_recinto}; se detuvo la carga.`);
    }
  }

  const existingEvents = await pool.query(
    `SELECT id_evento, titulo, id_recinto, estado_evento
     FROM evento WHERE id_evento = ANY($1::bigint[])`,
    [events.map((event) => event.id_evento)]
  );
  for (const row of existingEvents.rows) {
    const expected = events.find((event) => event.id_evento === Number(row.id_evento));
    if (
      !expected ||
      row.titulo !== expected.titulo ||
      Number(row.id_recinto) !== expected.id_recinto ||
      row.estado_evento !== "APROBADO"
    ) {
      throw new Error(`PostgreSQL ya contiene un evento distinto con el ID ${row.id_evento}; se detuvo la carga.`);
    }
  }

  const host = await pool.query(
    "SELECT rol FROM usuario WHERE email = $1",
    ["demo-host@dondee.invalid"]
  );
  if (host.rows[0] && host.rows[0].rol !== "HOST") {
    throw new Error("El correo reservado para el anfitrión demo ya pertenece a otro rol; se detuvo la carga.");
  }
}

async function seedPostgres(pool: Pool, venues: DemoVenue[], events: DemoEvent[]): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    await client.query(
      `INSERT INTO usuario (nombre, email, password_hash, rol)
       VALUES ('Anfitrión de demostración', 'demo-host@dondee.invalid', $1, 'HOST')
       ON CONFLICT (email) DO NOTHING`,
      [passwordHash]
    );
    const hostResult = await client.query(
      "SELECT id_usuario FROM usuario WHERE email = $1 AND rol = 'HOST'",
      ["demo-host@dondee.invalid"]
    );
    if (!hostResult.rows[0]) {
      throw new Error("No se pudo preparar el anfitrión de demostración en PostgreSQL.");
    }
    const hostId = Number(hostResult.rows[0].id_usuario);

    for (const venue of venues) {
      await client.query(
        `INSERT INTO recinto (
           id_recinto, nombre_local, direccion, sector, ciudad, tipo, lat, lng,
           patente_municipal, estado_validacion, modalidad_entradas,
           aforo_total, precio_entrada, id_host
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'APROBADO', 'NATIVO_DONDEE', $10, $11, $12)
         ON CONFLICT (id_recinto) DO NOTHING`,
        [
          venue.id_recinto,
          venue.nombre_local,
          venue.direccion,
          venue.sector,
          venue.ciudad,
          venue.tipo,
          venue.ubicacion.coordinates[1],
          venue.ubicacion.coordinates[0],
          venue.patente_municipal,
          venue.aforo_total,
          venue.precio_entrada,
          hostId,
        ]
      );
    }

    for (const event of events) {
      await client.query(
        `INSERT INTO evento (
           id_evento, titulo, descripcion, fecha_hora, precio_entrada,
           categoria_musical, estado_evento, aforo_total, aforo_disponible,
           productora, ticket_provider, id_recinto
         ) VALUES ($1, $2, $3, $4, $5, $6, 'APROBADO', $7, $8, $9, $10, $11)
         ON CONFLICT (id_evento) DO NOTHING`,
        [
          event.id_evento,
          event.titulo,
          event.descripcion,
          event.fecha_hora,
          event.precio_entrada,
          event.categoria_musical,
          event.aforo_total,
          event.aforo_disponible,
          event.productora ?? "Producción de demostración",
          event.ticket_provider ?? "DondeE Demo",
          event.id_recinto,
        ]
      );
    }

    await client.query(`
      SELECT setval(
        pg_get_serial_sequence('public.usuario', 'id_usuario'),
        GREATEST(
          COALESCE((SELECT MAX(id_usuario) FROM public.usuario), 1),
          COALESCE((SELECT last_value FROM pg_sequences WHERE schemaname = 'public' AND sequencename = 'usuario_id_usuario_seq'), 1)
        ),
        true
      );
      SELECT setval(
        pg_get_serial_sequence('public.recinto', 'id_recinto'),
        GREATEST(
          COALESCE((SELECT MAX(id_recinto) FROM public.recinto), 1),
          COALESCE((SELECT last_value FROM pg_sequences WHERE schemaname = 'public' AND sequencename = 'recinto_id_recinto_seq'), 1)
        ),
        true
      );
      SELECT setval(
        pg_get_serial_sequence('public.evento', 'id_evento'),
        GREATEST(
          COALESCE((SELECT MAX(id_evento) FROM public.evento), 1),
          COALESCE((SELECT last_value FROM pg_sequences WHERE schemaname = 'public' AND sequencename = 'evento_id_evento_seq'), 1)
        ),
        true
      );
    `);

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function run(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!mongoUri || !connectionString) {
    throw new Error("Configura MONGODB_URI y DATABASE_URL en el .env local; no pegues sus valores en el chat.");
  }

  const venues = readDataset<DemoVenue>("recintos.json");
  const events = validateDatasets(
    venues,
    readDataset<DemoEvent>("eventos.json")
  );
  const apply = process.argv.includes("--apply");
  const mongoClient = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10000 });
  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes("localhost") ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
    max: 2,
  });

  try {
    await Promise.all([mongoClient.connect(), pool.query("SELECT 1")]);
    const db = mongoClient.db(process.env.MONGODB_DBNAME?.trim() || "dondee_db");
    const recintos = db.collection<Document>("recintos");
    const eventos = db.collection<Document>("eventos");
    const venueIds = venues.map((venue) => venue.id_recinto);
    const eventIds = events.map((event) => event.id_evento);

    const [existingMongoVenues, existingMongoEvents] = await Promise.all([
      recintos.find({ id_recinto: { $in: venueIds } }).toArray(),
      eventos.find({ id_evento: { $in: eventIds } }).toArray(),
    ]);
    checkMongoConflicts(
      existingMongoVenues,
      venues.map((venue) => ({ id: venue.id_recinto, name: venue.nombre_local })),
      "id_recinto",
      "nombre_local"
    );
    checkMongoConflicts(
      existingMongoEvents,
      events.map((event) => ({ id: event.id_evento, name: event.titulo })),
      "id_evento",
      "titulo"
    );
    await checkPostgresConflicts(pool, venues, events);

    if (!apply) {
      console.log(
        `Preflight correcto. Se pueden cargar ${venues.length} recintos y ${events.length} eventos demo sin borrar datos.`
      );
      console.log("No se modificó ninguna base. Ejecuta de nuevo con --apply para confirmar la carga.");
      return;
    }

    await recintos.createIndex({ id_recinto: 1 }, { unique: true });
    await recintos.createIndex({ ubicacion: "2dsphere" });
    await eventos.createIndex({ id_evento: 1 }, { unique: true });
    await eventos.createIndex({ id_recinto: 1 });

    await seedPostgres(pool, venues, events);

    const venueResult = await recintos.bulkWrite(
      venues.map((venue) => ({
        updateOne: {
          filter: { id_recinto: venue.id_recinto },
          update: { $setOnInsert: toMongoVenue(venue) },
          upsert: true,
        },
      }))
    );
    const eventResult = await eventos.bulkWrite(
      events.map((event) => ({
        updateOne: {
          filter: { id_evento: event.id_evento },
          update: { $setOnInsert: toMongoEvent(event) },
          upsert: true,
        },
      }))
    );

    const [mongoVenueCount, mongoEventCount, postgresCounts] = await Promise.all([
      recintos.countDocuments({ id_recinto: { $in: venueIds } }),
      eventos.countDocuments({ id_evento: { $in: eventIds } }),
      pool.query(
        `SELECT
           (SELECT count(*)::int FROM recinto WHERE id_recinto = ANY($1::bigint[])) AS recintos,
           (SELECT count(*)::int FROM evento WHERE id_evento = ANY($2::bigint[])) AS eventos`,
        [venueIds, eventIds]
      ),
    ]);
    if (
      mongoVenueCount !== venues.length ||
      mongoEventCount !== events.length ||
      postgresCounts.rows[0].recintos !== venues.length ||
      postgresCounts.rows[0].eventos !== events.length
    ) {
      throw new Error("La verificación final no encontró todos los locales y eventos en ambas bases.");
    }

    console.log(
      `Demo verificada en ambas bases: ${mongoVenueCount} recintos y ${mongoEventCount} eventos. ` +
        `MongoDB agregó ${venueResult.upsertedCount} recintos y ${eventResult.upsertedCount} eventos nuevos; ` +
        "PostgreSQL conserva los IDs de las reservas."
    );
  } finally {
    await Promise.all([mongoClient.close(), pool.end()]);
  }
}

run().catch((error: unknown) => {
  const raw = error instanceof Error ? error.message : String(error);
  const safe = raw
    .replace(/mongodb(?:\+srv)?:\/\/\S+/gi, "[URI MongoDB oculta]")
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[URI PostgreSQL oculta]");
  console.error(`Carga de demo detenida: ${safe}`);
  process.exitCode = 1;
});
