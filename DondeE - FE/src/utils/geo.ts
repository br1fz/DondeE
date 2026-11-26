// Haversine formula to compute great-circle distance between two GPS coordinates in kilometers
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Radio de la Tierra en km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const dist = R * c;
  return Math.round(dist * 10) / 10;
}

export interface UserCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
  label?: string;
}

// Centros de referencia urbanos (HU-02: Valparaíso, Viña del Mar, Santiago)
export const VALPARAISO_CENTER = { lat: -33.044, lng: -71.624, name: "Plaza Aníbal Pinto, Valparaíso" };
export const VINA_DEL_MAR_CENTER = { lat: -33.019, lng: -71.555, name: "Plaza Sucre / 1 Poniente, Viña del Mar" };
export const SANTIAGO_CENTER = { lat: -33.4378, lng: -70.6504, name: "Santiago Centro / Bellavista" };

export function getClosestCity(lat: number, lng: number): "Valparaíso" | "Viña del Mar" | "Santiago" {
  const distToValpo = calculateDistanceKm(lat, lng, VALPARAISO_CENTER.lat, VALPARAISO_CENTER.lng);
  const distToVina = calculateDistanceKm(lat, lng, VINA_DEL_MAR_CENTER.lat, VINA_DEL_MAR_CENTER.lng);
  const distToStgo = calculateDistanceKm(lat, lng, SANTIAGO_CENTER.lat, SANTIAGO_CENTER.lng);

  if (distToStgo <= distToValpo && distToStgo <= distToVina) return "Santiago";
  return distToValpo <= distToVina ? "Valparaíso" : "Viña del Mar";
}
