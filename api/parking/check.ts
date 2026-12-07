import type { VehicleType } from '@estacionar-caba/shared';
import { getSpatialIndex } from '../_shared.js';

export default function handler(req: any, res: any) {
  const q = req.query ?? {};
  const lat = Number.parseFloat(String(q.lat ?? ''));
  const lng = Number.parseFloat(String(q.lng ?? ''));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(400).json({
      error: 'Parámetros "lat" y "lng" inválidos o faltantes.',
    });
    return;
  }

  const vehicle: VehicleType = q.vehicle === 'moto' ? 'moto' : 'car';

  let date = new Date();
  if (q.at) {
    const parsed = new Date(String(q.at));
    if (Number.isNaN(parsed.getTime())) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({
        error: 'Parámetro "at" debe ser una fecha ISO válida.',
      });
      return;
    }
    date = parsed;
  }

  const rawRadius = Number.parseFloat(String(q.radius ?? '150'));
  const radiusMeters =
    Number.isFinite(rawRadius) && rawRadius >= 30 && rawRadius <= 300
      ? rawRadius
      : 150;

  const index = getSpatialIndex();
  const payload = index.query({ lat, lng, vehicle, date, radiusMeters });
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=30');
  res.status(200).json(payload);
}
