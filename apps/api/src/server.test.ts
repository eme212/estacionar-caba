import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from './server.js';
import { ParkingSpatialIndex } from './spatial-index.js';

const index = new ParkingSpatialIndex();
const app = await buildServer(index);

test('GET /api/health informa todas las capas de CABA indexadas', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.ok, true);
  assert.ok(body.segmentsIndexed > 40000);
  assert.ok(body.motoBaysIndexed > 0);
  assert.ok(body.busStopsIndexed > 5000);
  assert.ok(body.taxiStopsIndexed > 200);
  assert.ok(body.rampsIndexed > 50000);
  assert.ok(body.hospitalsIndexed > 20);
});

test('Av. Corrientes 3200 en horario hábil diurno da PROHIBIDO, incluye paradas/rampas, y de noche PERMITIDO', async () => {
  const lat = -34.60395;
  const lng = -58.41095;

  const dayRes = await app.inject({
    method: 'GET',
    url: `/api/parking/check?lat=${lat}&lng=${lng}&vehicle=car&at=2026-05-12T15:30:00-03:00`,
  });
  assert.equal(dayRes.statusCode, 200);
  const dayBody = dayRes.json();
  assert.equal(dayBody.overallStatus, 'FORBIDDEN');
  assert.ok(dayBody.nearbySegments.features.length > 0);
  assert.ok(dayBody.nearbyBusStops.length > 0);
  assert.ok(dayBody.nearbyRamps.length > 0);
  assert.ok(dayBody.nearestAllowedAlternative !== null);

  const nightRes = await app.inject({
    method: 'GET',
    url: `/api/parking/check?lat=${lat}&lng=${lng}&vehicle=car&at=2026-05-12T22:00:00-03:00`,
  });
  assert.equal(nightRes.statusCode, 200);
  const nightBody = nightRes.json();
  assert.equal(nightBody.overallStatus, 'ALLOWED');
});

test('Zona tarifada (Av. Alvear 1300) devuelve METERED con horario y tiempo restante', async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/api/parking/check?lat=-34.590907&lng=-58.384079&vehicle=car&at=2026-05-12T15:30:00-03:00',
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.isMeteredZone, true);
  assert.ok(body.meteredScheduleText);
});

test('Cercanía a Hospital R. Gutiérrez devuelve hospital cercano en nearbyHospitals', async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/api/parking/check?lat=-34.594191&lng=-58.412073&vehicle=car&radius=200',
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.nearbyHospitals.length > 0);
});

test('Ubicación fuera de CABA devuelve OUTSIDE_CABA', async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/api/parking/check?lat=-34.9214&lng=-57.9544&vehicle=car',
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.overallStatus, 'OUTSIDE_CABA');
});

test('GET /api/geocode valida consulta mínima de 3 caracteres', async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/api/geocode?q=ab',
  });
  assert.equal(res.statusCode, 400);
});

test('Consulta de moto en Microcentro devuelve estacionamiento de motos cercano', async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/api/parking/check?lat=-34.6072&lng=-58.3818&vehicle=moto&at=2026-05-12T15:30:00-03:00',
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.nearestMotoBay !== null);
  assert.ok(body.nearestMotoBay.distanceMeters < 150);
});
