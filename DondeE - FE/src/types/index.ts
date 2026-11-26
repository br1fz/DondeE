export type City = "Valparaíso" | "Viña del Mar" | "Gran Valparaíso" | "Santiago";

export type VenueType = "club" | "bar" | "pub";

export type UserRole = "CLIENTE" | "HOST" | "VALIDADOR" | "ADMIN";

export type TicketingMode = "NATIVO_DONDEE" | "HIBRIDO" | "EXTERNO";

export type EventLifecycleStatus =
  | "CREANDO"
  | "APROBADO"
  | "REALIZADO"
  | "CANCELADO"
  | "RECHAZADO";

export type RegistrationType = "DONDEE_VERIFICABLE" | "ASISTIDO_SIN_VERIFICACION";

export type TicketProvider = "Passline" | "Ticketmaster" | "Ticketek" | "Puntoticket" | "Toliv";

export interface AuthUser {
  id_usuario: number;
  nombre: string;
  email: string;
  telefono?: string | null;
  auth_provider?: "LOCAL" | "GOOGLE";
  rol: UserRole;
  id_recinto_asignado?: number | null;
  fecha_registro?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: "success" | "info" | "warning" | "error";
}

export interface BackendNotificationItem {
  id_notificacion: number;
  id_usuario_destino: number;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  fecha_creacion: string;
}

export interface PaymentMethod {
  id_medio_pago: number;
  id_usuario: number;
  tipo: "FISICA" | "VIRTUAL";
  marca: string;
  ultimos_4: string;
  alias: string;
  activa: boolean;
  fecha_registro: string;
}

export interface VenueDocumentMeta {
  tipo_doc: "PATENTE_ALCOHOLES" | "EVENTOS_MASIVOS" | "PLAN_SEGURIDAD" | "OTRO";
  nombre_archivo: string;
  mime_type: string;
  tamano_bytes: number;
  sha256_hash: string;
  ficha_resumen: Record<string, string | number | boolean>;
}

export interface Venue {
  id: string;
  id_recinto: number;
  name: string;
  city: "Valparaíso" | "Viña del Mar" | "Santiago";
  sector: string;
  address: string;
  type: VenueType;
  rating: number;
  reviewsCount: number;
  distance: string;
  distanceKm: number;
  capacity: number;
  available: number;
  price: number;
  genre: string;
  image: string;
  coverImage?: string;
  description: string;
  schedule: string;
  x: number;
  y: number;
  lat: number;
  lng: number;
  hot?: boolean;
  ticketProvider?: TicketProvider;
  modalidadEntradas?: TicketingMode;
  urlBoleteriaExterna?: string | null;
  estadoValidacion?: "PENDIENTE" | "APROBADO" | "RECHAZADO";
  patenteMunicipal?: string;
  reviews: Review[];
}

export interface NightEvent {
  id: string;
  id_evento: number;
  venueId: string;
  venueName: string;
  city: "Valparaíso" | "Viña del Mar" | "Santiago";
  title: string;
  description: string;
  date: string;
  time: string;
  price: number;
  genre: string;
  totalCapacity: number;
  availableCapacity: number;
  estadoEvento?: EventLifecycleStatus;
  stockCeroConfirmado?: boolean;
  djsOrArtists: string[];
  bannerImage: string;
  producer: string;
  ticketProvider: TicketProvider;
  hot?: boolean;
}

export interface Review {
  id: string;
  userId?: number;
  userName: string;
  userEmail: string;
  userAvatar?: string;
  rating: number;
  comment: string;
  timeAgo: string;
  date: string;
}

export interface EntradaQrItem {
  id_entrada_qr: number;
  codigo_qr: string;
  cupos_asociados: number;
  estado_qr: "VIGENTE" | "ASISTIDA";
  fecha_validacion?: string | null;
}

export interface ClientProfile {
  id: string;
  id_usuario: number;
  name: string;
  email: string;
  role: UserRole;
  city: "Valparaíso" | "Viña del Mar" | "Santiago";
  bio: string;
  avatarGradient: string;
  activeTickets: ReservationTicket[];
}

export interface ReservationTicket {
  ticketId: string;
  ticketCodes?: string[];
  entradasQr?: EntradaQrItem[];
  tipoRegistro?: RegistrationType;
  id_reserva?: number;
  venueId: string;
  venueName: string;
  city: "Valparaíso" | "Viña del Mar" | "Santiago";
  address: string;
  eventTitle: string;
  eventDate: string;
  quantity: number;
  unitPrice: number;
  serviceFee: number;
  totalPaid: number;
  purchaseDate: string;
  qrCodeUrl?: string | null;
  provider: TicketProvider;
  status: "PAGADO" | "PENDIENTE" | "CANCELADO";
}
