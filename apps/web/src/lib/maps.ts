/**
 * Validates that latitude and longitude are finite numbers within WGS84 bounds.
 */
export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Builds a Google Maps walking directions URL for the given coordinates.
 */
export function mapsDirectionsUrl(lat: number, lng: number): string {
  if (!isValidLatLng(lat, lng)) {
    throw new RangeError(`Coordenadas inválidas para Google Maps: (${lat}, ${lng})`);
  }
  const normalizedLat = Object.is(lat, -0) ? 0 : lat;
  const normalizedLng = Object.is(lng, -0) ? 0 : lng;
  return `https://www.google.com/maps/dir/?api=1&destination=${normalizedLat},${normalizedLng}&travelmode=walking`;
}

/**
 * Returns a Google Maps walking directions URL, or null if coordinates are invalid.
 */
export function safeMapsDirectionsUrl(lat: number, lng: number): string | null {
  return isValidLatLng(lat, lng) ? mapsDirectionsUrl(lat, lng) : null;
}
