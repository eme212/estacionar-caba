const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Distancia aproximada en metros entre dos coordenadas WGS84 usando proyección equirectangular local
 * (muy precisa y rápida para distancias urbanas menores a 5 km en CABA).
 */
export function distanceMeters(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number
): number {
  const latMid = ((lat1 + lat2) * 0.5) * DEG_TO_RAD;
  const dx = (lng2 - lng1) * DEG_TO_RAD * Math.cos(latMid) * EARTH_RADIUS_M;
  const dy = (lat2 - lat1) * DEG_TO_RAD * EARTH_RADIUS_M;
  return Math.hypot(dx, dy);
}

/**
 * Distancia mínima en metros desde un punto [lng, lat] a una polilínea MultiLineString.
 * Proyecta localmente al plano tangente en CABA para evitar distorsión de grados lat/lng.
 */
export function pointToMultiLineDistanceMeters(
  lng: number,
  lat: number,
  lines: [number, number][][]
): number {
  const cosLat = Math.cos(lat * DEG_TO_RAD);
  const metersPerDegLng = EARTH_RADIUS_M * DEG_TO_RAD * cosLat;
  const metersPerDegLat = EARTH_RADIUS_M * DEG_TO_RAD;

  let minDist = Infinity;

  for (const line of lines) {
    if (line.length === 0) continue;
    if (line.length === 1) {
      const d = distanceMeters(lng, lat, line[0][0], line[0][1]);
      if (d < minDist) minDist = d;
      continue;
    }

    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i];
      const [bx, by] = line[i + 1];

      const vx = (bx - ax) * metersPerDegLng;
      const vy = (by - ay) * metersPerDegLat;
      const wx = (lng - ax) * metersPerDegLng;
      const wy = (lat - ay) * metersPerDegLat;

      const lenSq = vx * vx + vy * vy;
      let t = lenSq === 0 ? 0 : (wx * vx + wy * vy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const px = wx - t * vx;
      const py = wy - t * vy;
      const dist = Math.hypot(px, py);
      if (dist < minDist) minDist = dist;
    }
  }

  return minDist;
}

/**
 * Convierte un radio en metros a un bounding box aproximado [minLng, minLat, maxLng, maxLat].
 */
export function radiusToBBox(
  lng: number,
  lat: number,
  radiusMeters: number
): [number, number, number, number] {
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * Math.cos(lat * DEG_TO_RAD));
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}
