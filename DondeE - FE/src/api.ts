import type {
  AuthUser,
  BackendNotificationItem,
  EntradaQrItem,
  EventLifecycleStatus,
  NightEvent,
  PaymentMethod,
  RegistrationType,
  TicketProvider,
  TicketingMode,
  UserRole,
  Venue,
  VenueDocumentMeta,
} from "./types";

export interface BackendHealth {
  ok: boolean;
  database: string;
  nosql_connected?: boolean;
  engine?: string;
  relational_database?: {
    connected: boolean;
    mode: string;
    pgVersion: string;
  };
  now: string;
  venues_count?: number;
  events_count?: number;
}

export interface DbVenueItem {
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  sector?: string;
  ciudad?: string;
  tipo?: "club" | "pub" | "bar";
  lat: number;
  lng: number;
  rating?: number;
  reviews_count?: number;
  price?: number;
  precio_entrada?: number;
  aforo_total?: number;
  aforo_disponible?: number;
  patente_municipal?: string;
  modalidad_entradas?: TicketingMode;
  url_boleteria_externa?: string | null;
  estado_validacion?: "PENDIENTE" | "APROBADO" | "RECHAZADO";
  documentos?: VenueDocumentMeta[];
  resenas?: Array<{
    id_resena?: number;
    calificacion: number;
    comentario: string;
    fecha?: string;
    usuario?: { id_usuario?: number; nombre?: string };
  }>;
}

export interface DbEventItem {
  id_evento: number;
  titulo: string;
  descripcion: string;
  fecha_hora: string;
  precio_entrada: number;
  categoria_musical: string;
  estado_evento?: EventLifecycleStatus;
  stock_cero_confirmado?: boolean;
  aforo_total?: number;
  aforo_disponible: number;
  aforo_maximo_local?: number;
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  ciudad?: string;
  banner_image?: string;
  productora?: string;
  ticket_provider?: TicketProvider;
  hot?: boolean;
  artistas?: string[];
  host_nombre?: string;
}

export interface DbSectorItem {
  name: string;
  city: string;
  lat: number;
  lng: number;
  venuesCount: number;
}

export interface DbSearchResult {
  venues: DbVenueItem[];
  events: DbEventItem[];
  sectors: DbSectorItem[];
}

export interface ApiReservationResponse {
  id_reserva: number;
  ticket_code: string;
  ticket_codes?: string[];
  entradas_qr?: EntradaQrItem[];
  tipo_registro?: RegistrationType;
  fecha_reserva: string;
  estado_pago: "PAGADO" | "PENDIENTE" | "CANCELADO";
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
  qrDataUrl?: string | null;
}

export interface MailDeliveryStatus {
  success: boolean;
  messageId: string;
  simulated?: boolean;
  error?: string;
}

const LOCAL_SECTORS: DbSectorItem[] = [
  { name: "Barrio Puerto", city: "Valparaíso", lat: -33.0375, lng: -71.631, venuesCount: 4 },
  { name: "Cerro Alegre", city: "Valparaíso", lat: -33.0412, lng: -71.6288, venuesCount: 3 },
  { name: "Cerro Concepción", city: "Valparaíso", lat: -33.0425, lng: -71.6265, venuesCount: 3 },
  { name: "Plaza Sotomayor", city: "Valparaíso", lat: -33.039, lng: -71.628, venuesCount: 2 },
  { name: "Plaza Aníbal Pinto", city: "Valparaíso", lat: -33.0442, lng: -71.6247, venuesCount: 3 },
  { name: "Subida Ecuador", city: "Valparaíso", lat: -33.0448, lng: -71.6272, venuesCount: 3 },
  { name: "Bellavista / Av. Errázuriz", city: "Valparaíso", lat: -33.0418, lng: -71.6212, venuesCount: 3 },
  { name: "Reñaca", city: "Viña del Mar", lat: -32.972, lng: -71.545, venuesCount: 4 },
  { name: "Casino Enjoy / San Martín", city: "Viña del Mar", lat: -33.0185, lng: -71.5582, venuesCount: 5 },
  { name: "1 Poniente", city: "Viña del Mar", lat: -33.0205, lng: -71.5552, venuesCount: 2 },
  { name: "Valparaíso", city: "Valparaíso", lat: -33.044, lng: -71.624, venuesCount: 21 },
  { name: "Viña del Mar", city: "Viña del Mar", lat: -33.019, lng: -71.555, venuesCount: 21 },
  { name: "Santiago", city: "Santiago", lat: -33.4378, lng: -70.6504, venuesCount: 0 },
];

function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function searchLocalData(query: string, venues: Venue[], events: NightEvent[]): DbSearchResult {
  const normalizedQuery = normalizeSearchText(query.trim());
  if (!normalizedQuery) {
    return { venues: [], events: [], sectors: [] };
  }

  const matches = (...values: Array<string | undefined>) =>
    values.some((value) => value && normalizeSearchText(value).includes(normalizedQuery));

  const matchedVenues = venues.filter((venue) =>
    matches(venue.name, venue.address, venue.sector, venue.city, venue.type, venue.genre)
  );
  const venuesById = new Map(venues.map((venue) => [venue.id, venue]));

  return {
    venues: matchedVenues.map((venue) => ({
      id_recinto: venue.id_recinto,
      nombre_local: venue.name,
      direccion: venue.address,
      sector: venue.sector,
      ciudad: venue.city,
      tipo: venue.type,
      lat: venue.lat,
      lng: venue.lng,
      rating: venue.rating,
      price: venue.price,
      aforo_disponible: venue.available,
    })),
    events: events
      .filter((event) =>
        matches(event.title, event.description, event.genre, event.venueName, event.city, ...event.djsOrArtists)
      )
      .map((event) => {
        const venue = venuesById.get(event.venueId);
        return {
          id_evento: event.id_evento,
          titulo: event.title,
          descripcion: event.description,
          fecha_hora: `${event.date} · ${event.time}`,
          precio_entrada: event.price,
          categoria_musical: event.genre,
          aforo_disponible: event.availableCapacity,
          id_recinto: venue?.id_recinto ?? 0,
          nombre_local: event.venueName,
          direccion: venue?.address ?? event.city,
          ciudad: event.city,
          banner_image: event.bannerImage,
          productora: event.producer,
          ticket_provider: event.ticketProvider,
          hot: event.hot,
          artistas: event.djsOrArtists,
        };
      }),
    sectors: LOCAL_SECTORS.filter((sector) => matches(sector.name, sector.city)),
  };
}

/**
 * Calcula huella SHA-256 local en navegador para documentos legales ultraligeros (HU-06) sin subir binarios a Vercel.
 */
export async function computeSha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error || `Error HTTP ${response.status}`);
  }
  return data as T;
}

// ── Salud & Catálogo ──
export function getBackendHealth(): Promise<BackendHealth> {
  return apiFetch<BackendHealth>("/api/health");
}

export function searchDatabase(query: string): Promise<DbSearchResult> {
  return apiFetch<DbSearchResult>(`/api/search?q=${encodeURIComponent(query)}`);
}

export function fetchVenuesApi(): Promise<DbVenueItem[]> {
  return apiFetch<DbVenueItem[]>("/api/venues");
}

export function fetchEventsApi(): Promise<DbEventItem[]> {
  return apiFetch<DbEventItem[]>("/api/events");
}

// ── Autenticación Cookie HttpOnly + Google OAuth + Teléfono (HU-01, HU-02) ──
export function fetchSessionUserApi(): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>("/api/auth/me");
}

export function loginUserApi(email: string, password: string): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function registerUserApi(input: {
  nombre: string;
  email: string;
  password: string;
  rol: UserRole;
  telefono?: string;
}): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function googleAuthApi(payload: {
  idToken: string;
  rol?: UserRole;
  telefono?: string;
}): Promise<{ ok: boolean; user: AuthUser }> {
  return apiFetch<{ ok: boolean; user: AuthUser }>("/api/auth/google", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function linkPhoneApi(telefono: string): Promise<{ ok: boolean; user: AuthUser }> {
  return apiFetch("/api/auth/link-phone", {
    method: "PATCH",
    body: JSON.stringify({ telefono }),
  });
}

export function linkGoogleApi(idToken: string): Promise<{ ok: boolean; user: AuthUser }> {
  return apiFetch("/api/auth/link-google", {
    method: "POST",
    body: JSON.stringify({ idToken }),
  });
}

export function logoutUserApi(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>("/api/auth/logout", {
    method: "POST",
  });
}

// ── Medios de Pago Sandbox Tokenizados (HU-04) ──
export function fetchPaymentMethodsApi(): Promise<PaymentMethod[]> {
  return apiFetch<PaymentMethod[]>("/api/payment-methods");
}

export function createPaymentMethodApi(payload: {
  tipo: "FISICA" | "VIRTUAL";
  marca: string;
  ultimos_4: string;
  alias: string;
}): Promise<PaymentMethod> {
  return apiFetch<PaymentMethod>("/api/payment-methods", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deletePaymentMethodApi(id: number): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/api/payment-methods/${id}`, {
    method: "DELETE",
  });
}

// ── Reservas, QR único, Asistido sin verificación y Reenvío (HU-03, HU-06) ──
export function fetchMyReservationsApi(): Promise<ApiReservationResponse[]> {
  return apiFetch<ApiReservationResponse[]>("/api/reservations/my");
}

export function createReservationApi(
  eventId: number,
  quantity: number,
  options?: {
    id_medio_pago?: number | null;
    modalidadQr?: "INDIVIDUAL" | "CONSOLIDADA";
    forceExternalAssist?: boolean;
  }
): Promise<{
  ok: boolean;
  reservation: ApiReservationResponse;
  mailStatus: MailDeliveryStatus;
  aforo_remanente: number;
}> {
  return apiFetch("/api/reservations", {
    method: "POST",
    body: JSON.stringify({ eventId, quantity, ...(options ?? {}) }),
  });
}

export function resendReservationQrApi(reservationId: number): Promise<{
  ok: boolean;
  mailStatus: MailDeliveryStatus;
  qrDataUrl: string;
}> {
  return apiFetch(`/api/reservations/${reservationId}/resend-qr`);
}

// ── Reseñas Verificadas (HU-05) ──
export function createReviewApi(venueId: number, rating: number, comment: string): Promise<any> {
  return apiFetch("/api/reviews", {
    method: "POST",
    body: JSON.stringify({ venueId, rating, comment }),
  });
}

export function updateReviewApi(reviewId: number, rating: number, comment: string): Promise<any> {
  return apiFetch(`/api/reviews/${reviewId}`, {
    method: "PUT",
    body: JSON.stringify({ rating, comment }),
  });
}

export function deleteReviewApi(reviewId: number): Promise<{ ok: boolean }> {
  return apiFetch(`/api/reviews/${reviewId}`, {
    method: "DELETE",
  });
}

// ── Administrador de Local (HOST - HU-06, HU-07) ──
export function fetchHostVenuesApi(): Promise<DbVenueItem[]> {
  return apiFetch<DbVenueItem[]>("/api/host/venues");
}

export function fetchHostEventsApi(): Promise<DbEventItem[]> {
  return apiFetch<DbEventItem[]>("/api/host/events");
}

export function createHostVenueApi(payload: {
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
  documentos?: VenueDocumentMeta[];
}): Promise<DbVenueItem> {
  return apiFetch<DbVenueItem>("/api/host/venues", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createHostEventApi(payload: {
  titulo: string;
  descripcion: string;
  fecha_hora: string;
  precio_entrada: number;
  categoria_musical: string;
  aforo_total: number;
  id_recinto: number;
}): Promise<DbEventItem> {
  return apiFetch<DbEventItem>("/api/host/events", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateHostEventStatusApi(
  eventId: number,
  action: "CONFIRM_ZERO_STOCK" | "REALIZADO" | "CANCELADO",
  motivo?: string
): Promise<{ ok: boolean; event: DbEventItem; notified_attendees: number }> {
  return apiFetch(`/api/host/events/${eventId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ action, motivo }),
  });
}

export function updateHostEventStockApi(eventId: number, aforo_disponible: number): Promise<DbEventItem> {
  return apiFetch<DbEventItem>(`/api/host/events/${eventId}/stock`, {
    method: "PATCH",
    body: JSON.stringify({ aforo_disponible }),
  });
}

export function createHostValidatorApi(payload: {
  nombre: string;
  email: string;
  password: string;
  id_recinto: number;
}): Promise<AuthUser> {
  return apiFetch<AuthUser>("/api/host/validators", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ── Validador de Puerta (VALIDADOR - HU-07) ──
export function scanValidatorQrApi(codigo_qr: string): Promise<{
  ok: boolean;
  id_entrada_qr: number;
  codigo_qr: string;
  cupos_validados: number;
  estado_qr: "ASISTIDA";
  evento_titulo: string;
  nombre_local: string;
  titular_nombre: string;
}> {
  return apiFetch("/api/validator/scan", {
    method: "POST",
    body: JSON.stringify({ codigo_qr }),
  });
}

// ── Administrador Global DondeE (ADMIN - HU-08) ──
export function fetchAdminVenuesApi(): Promise<Array<DbVenueItem & { host_nombre?: string; host_email?: string }>> {
  return apiFetch("/api/admin/venues");
}

export function validateAdminVenueApi(
  venueId: number,
  estado_validacion: "APROBADO" | "RECHAZADO",
  motivo?: string
): Promise<DbVenueItem> {
  return apiFetch<DbVenueItem>(`/api/admin/venues/${venueId}/validate`, {
    method: "PATCH",
    body: JSON.stringify({ estado_validacion, motivo }),
  });
}

export function fetchAdminEventsApi(): Promise<DbEventItem[]> {
  return apiFetch("/api/admin/events");
}

export function validateAdminEventApi(
  eventId: number,
  estado_evento: "APROBADO" | "RECHAZADO",
  motivo?: string
): Promise<DbEventItem> {
  return apiFetch<DbEventItem>(`/api/admin/events/${eventId}/validate`, {
    method: "PATCH",
    body: JSON.stringify({ estado_evento, motivo }),
  });
}

export function fetchAdminAlmostSoldOutApi(): Promise<
  Array<{ id_evento: number; titulo: string; nombre_local: string; aforo_disponible: number; aforo_total: number; porcentaje_disponible: number }>
> {
  return apiFetch("/api/events/almost-sold-out");
}

export function fetchAdminInactiveUsersApi(): Promise<Array<{ id_usuario: number; nombre: string; rol: string }>> {
  return apiFetch("/api/users/inactive");
}

// ── Notificaciones In-App ──
export function fetchNotificationsApi(): Promise<BackendNotificationItem[]> {
  return apiFetch<BackendNotificationItem[]>("/api/notifications");
}

export function markNotificationReadApi(id: number): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/api/notifications/${id}/read`, {
    method: "PATCH",
  });
}
