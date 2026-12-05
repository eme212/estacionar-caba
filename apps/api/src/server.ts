import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import type { VehicleType } from '@estacionar-caba/shared';
import { searchCabaAddresses } from './geocode.js';
import { ParkingSpatialIndex } from './spatial-index.js';

export async function buildServer(
  index: ParkingSpatialIndex = new ParkingSpatialIndex()
): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });

  app.get('/api/health', async () => ({
    ok: true,
    segmentsIndexed: index.segmentCount,
    motoBaysIndexed: index.motoBayCount,
    busStopsIndexed: index.busStopCount,
    taxiStopsIndexed: index.taxiStopCount,
    rampsIndexed: index.rampCount,
    hospitalsIndexed: index.hospitalCount,
  }));

  app.get<{
    Querystring: {
      q?: string;
    };
  }>('/api/geocode', async (request, reply) => {
    const q = (request.query.q ?? '').trim();
    if (q.length < 3) {
      return reply.code(400).send({
        error: 'Ingresá al menos 3 caracteres para buscar una dirección en CABA.',
      });
    }
    try {
      const results = await searchCabaAddresses(q);
      return { results };
    } catch (err) {
      return reply.code(502).send({
        error:
          err instanceof Error ? err.message : 'Error consultando geocodificador USIG',
      });
    }
  });

  app.get<{
    Querystring: {
      lat?: string;
      lng?: string;
      vehicle?: string;
      at?: string;
      radius?: string;
    };
  }>('/api/parking/check', async (request, reply) => {
    const lat = Number.parseFloat(request.query.lat ?? '');
    const lng = Number.parseFloat(request.query.lng ?? '');

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return reply.code(400).send({
        error: 'Parámetros "lat" y "lng" inválidos o faltantes.',
      });
    }

    const vehicle: VehicleType =
      request.query.vehicle === 'moto' ? 'moto' : 'car';

    let date = new Date();
    if (request.query.at) {
      const parsed = new Date(request.query.at);
      if (Number.isNaN(parsed.getTime())) {
        return reply.code(400).send({
          error: 'Parámetro "at" debe ser una fecha ISO válida.',
        });
      }
      date = parsed;
    }

    const rawRadius = Number.parseFloat(request.query.radius ?? '150');
    const radiusMeters =
      Number.isFinite(rawRadius) && rawRadius >= 30 && rawRadius <= 300
        ? rawRadius
        : 150;

    return index.query({ lat, lng, vehicle, date, radiusMeters });
  });

  return app;
}

const isMain =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMain) {
  const port = Number.parseInt(process.env.PORT ?? '3001', 10);
  const index = new ParkingSpatialIndex();
  const app = await buildServer(index);
  await app.listen({ port, host: '0.0.0.0' });
  console.log(
    `[api] Escuchando en http://localhost:${port} (${index.segmentCount} tramos, ${index.motoBayCount} estacionamientos de motos)`
  );
}
