import type { NightEvent, Venue } from "./types";

export interface BackendHealth {
  ok: boolean;
  database: string;
  engine?: string;
  now: string;
  postgis_version: string;
  venues_count?: number;
  events_count?: number;
}

export interface DbVenueItem {
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  sector?: string;
  ciudad?: string;
  tipo?: string;
  lat: number;
  lng: number;
  rating?: number;
  price?: number;
  aforo_disponible?: number;
}

export interface DbEventItem {
  id_evento: number;
  titulo: string;
  descripcion: string;
  fecha_hora: string;
  precio_entrada: number;
  categoria_musical: string;
  aforo_disponible: number;
  id_recinto: number;
  nombre_local: string;
  direccion: string;
  ciudad?: string;
  banner_image?: string;
  productora?: string;
  ticket_provider?: string;
  hot?: boolean;
  artistas?: string[];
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

const LOCAL_SECTORS: DbSectorItem[] = [
  { name: "Barrio Puerto", city: "Valparaíso", lat: -33.0375, lng: -71.631, venuesCount: 4 },
  { name: "Cerro Alegre", city: "Valparaíso", lat: -33.0412, lng: -71.6288, venuesCount: 3 },
  { name: "Cerro Concepción", city: "Valparaíso", lat: -33.0425, lng: -71.6265, venuesCount: 3 },
  { name: "Plaza Sotomayor", city: "Valparaíso", lat: -33.039, lng: -71.628, venuesCount: 2 },
  { name: "Plaza Aníbal Pinto", city: "Valparaíso", lat: -33.0442, lng: -71.6247, venuesCount: 3 },
  { name: "Subida Ecuador", city: "Valparaíso", lat: -33.0448, lng: -71.6272, venuesCount: 3 },
  { name: "Bellavista / Av. Errázuriz", city: "Valparaíso", lat: -33.0418, lng: -71.6212, venuesCount: 3 },
  { name: "Playa Ancha", city: "Valparaíso", lat: -33.0315, lng: -71.6395, venuesCount: 1 },
  { name: "Plaza Victoria / Condell", city: "Valparaíso", lat: -33.0465, lng: -71.6225, venuesCount: 2 },
  { name: "Reñaca", city: "Viña del Mar", lat: -32.972, lng: -71.545, venuesCount: 4 },
  { name: "Casino Enjoy / San Martín", city: "Viña del Mar", lat: -33.0185, lng: -71.5582, venuesCount: 5 },
  { name: "Casco Gastronómico (1-3 Poniente)", city: "Viña del Mar", lat: -33.0195, lng: -71.5545, venuesCount: 4 },
  { name: "1 Poniente", city: "Viña del Mar", lat: -33.0205, lng: -71.5552, venuesCount: 2 },
  { name: "3 Poniente", city: "Viña del Mar", lat: -33.0188, lng: -71.5538, venuesCount: 2 },
  { name: "Población Vergara (4-8 Norte)", city: "Viña del Mar", lat: -33.014, lng: -71.551, venuesCount: 5 },
  { name: "Playa Acapulco", city: "Viña del Mar", lat: -33.016, lng: -71.556, venuesCount: 2 },
  { name: "Sporting / 1 Norte", city: "Viña del Mar", lat: -33.028, lng: -71.5385, venuesCount: 1 },
  { name: "Valparaíso", city: "Valparaíso", lat: -33.044, lng: -71.624, venuesCount: 21 },
  { name: "Viña del Mar", city: "Viña del Mar", lat: -33.019, lng: -71.555, venuesCount: 21 },
  { name: "Concón", city: "Gran Valparaíso", lat: -32.923, lng: -71.516, venuesCount: 0 },
  { name: "Quilpué", city: "Gran Valparaíso", lat: -33.049, lng: -71.442, venuesCount: 0 },
  { name: "Villa Alemana", city: "Gran Valparaíso", lat: -33.042, lng: -71.373, venuesCount: 0 },
  { name: "Santiago", city: "Región Metropolitana", lat: -33.4489, lng: -70.6693, venuesCount: 0 },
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
        matches(
          event.title,
          event.description,
          event.genre,
          event.venueName,
          event.city,
          ...event.djsOrArtists
        )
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

export async function getBackendHealth(): Promise<BackendHealth> {
  const response = await fetch("/api/health");
  if (!response.ok) {
    throw new Error(`Backend respondió con HTTP ${response.status}`);
  }
  return response.json() as Promise<BackendHealth>;
}

export async function searchDatabase(query: string): Promise<DbSearchResult> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!response.ok) {
    throw new Error(`Error en búsqueda BD HTTP ${response.status}`);
  }
  return response.json() as Promise<DbSearchResult>;
}
