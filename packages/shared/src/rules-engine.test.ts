import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateSegment, buildParkingResponse } from './rules-engine.js';
import type { RawParkingSegment } from './types.js';

function makeSegment(overrides: Partial<RawParkingSegment>): RawParkingSegment {
  return {
    id: 1,
    idEje: '100',
    calle: 'GORRITI',
    tipoCalle: 'CALLE',
    altura: '4801 - 4899',
    lado: 'derecho',
    paridad: 'IMPAR',
    reglaGeneral: 'PERMITIDO ESTACIONAR',
    horarioReglaGeneral: '24 HORAS',
    normativa: '',
    horarioNormativa: '',
    tarifa: '',
    bbox: [-58.43, -34.59, -58.42, -34.58],
    lines: [[[-58.43, -34.59], [-58.42, -34.58]]],
    ...overrides,
  };
}

test('Calle común 24 hs permite estacionar en horario laboral', () => {
  const seg = makeSegment({});
  // Martes 2026-05-12 15:30 AR (-03:00)
  const date = new Date('2026-05-12T15:30:00-03:00');
  const res = evaluateSegment(seg, 4.2, 'car', date);
  assert.equal(res.status, 'ALLOWED');
  assert.equal(res.ruleText, 'Permitido estacionar');
});

test('Normativa específica sobreescribe regla_general', () => {
  const seg = makeSegment({
    calle: 'CORRIENTES AV.',
    tipoCalle: 'AVENIDA',
    reglaGeneral: 'PERMITIDO ESTACIONAR',
    horarioReglaGeneral: '24 HORAS',
    normativa: 'PROHIBIDO ESTACIONAR',
    horarioNormativa: 'DIAS HABILES DE 7 A 21 HORAS',
  });

  // Martes 15:30 -> Prohibido, se habilita a las 21:00
  const tuesdayDay = new Date('2026-05-12T15:30:00-03:00');
  const r1 = evaluateSegment(seg, 5, 'car', tuesdayDay);
  assert.equal(r1.status, 'FORBIDDEN');
  assert.match(r1.nextChangeText ?? '', /21:00/);

  // Martes 21:30 -> Permitido
  const tuesdayNight = new Date('2026-05-12T21:30:00-03:00');
  const r2 = evaluateSegment(seg, 5, 'car', tuesdayNight);
  assert.equal(r2.status, 'ALLOWED');

  // Sábado 15:30 -> Permitido
  const saturday = new Date('2026-05-16T15:30:00-03:00');
  const r3 = evaluateSegment(seg, 5, 'car', saturday);
  assert.equal(r3.status, 'ALLOWED');

  // Feriado (25 de mayo 2026 lunes 15:30) -> Permitido
  const holiday = new Date('2026-05-25T15:30:00-03:00');
  const r4 = evaluateSegment(seg, 5, 'car', holiday);
  assert.equal(r4.status, 'ALLOWED');
  assert.match(r4.nextChangeText ?? '', /Feriado/);
});

test('Tramo TARIFADO devuelve METERED con tiempo restante para utilitario en horario hábil y ALLOWED de noche', () => {
  const seg = makeSegment({
    calle: 'VIAMONTE',
    altura: '1501 - 1599',
    tarifa: 'TARIFADO',
  });

  const day = new Date('2026-05-12T11:00:00-03:00');
  const rDay = evaluateSegment(seg, 3, 'car', day);
  assert.equal(rDay.status, 'METERED');
  assert.equal(rDay.isMetered, true);
  assert.match(rDay.nextChangeText ?? '', /9h/);

  const night = new Date('2026-05-12T21:00:00-03:00');
  const rNight = evaluateSegment(seg, 3, 'car', night);
  assert.equal(rNight.status, 'ALLOWED');
  assert.equal(rNight.isMetered, true);
});

test('Manos distintas en misma cuadra marcan CONDITIONAL y sidesDiffer=true', () => {
  const rightSeg = makeSegment({ id: 1, lado: 'derecho', paridad: 'IMPAR' });
  const leftSeg = makeSegment({
    id: 2,
    lado: 'izquierdo',
    paridad: 'PAR',
    normativa: 'PROHIBIDO ESTACIONAR',
    horarioNormativa: '24 HORAS',
  });
  const date = new Date('2026-05-12T15:00:00-03:00');
  const resp = buildParkingResponse({
    lat: -34.585,
    lng: -58.425,
    vehicle: 'car',
    date,
    evaluatedSegments: [
      { segment: rightSeg, evaluation: evaluateSegment(rightSeg, 4, 'car', date) },
      { segment: leftSeg, evaluation: evaluateSegment(leftSeg, 9, 'car', date) },
    ],
    nearbyMotoBays: [],
  });

  assert.equal(resp.sidesDiffer, true);
  assert.equal(resp.overallStatus, 'CONDITIONAL');
  assert.equal(resp.sides.length, 2);
});

test('PERMITIDO en días hábiles 7 a 21: fuera de horario queda para verificar, no prohibido', () => {
  const seg = makeSegment({
    reglaGeneral: 'PERMITIDO ESTACIONAR',
    horarioReglaGeneral: 'DIAS HABILES DE 7 A 21 HORAS',
  });
  const inWindow = evaluateSegment(seg, 3, 'car', new Date('2026-05-12T11:00:00-03:00'));
  assert.equal(inWindow.status, 'ALLOWED');

  const sunday = evaluateSegment(seg, 3, 'car', new Date('2026-05-17T11:00:00-03:00'));
  assert.equal(sunday.status, 'CONDITIONAL');

  const night = evaluateSegment(seg, 3, 'car', new Date('2026-05-12T23:00:00-03:00'));
  assert.equal(night.status, 'CONDITIONAL');
});

test('Tramo en barrio medido (sin TARIFADO en dataset) se trata como parquímetro inferido', () => {
  const seg = makeSegment({ barrio: 'Recoleta', zonaMedidaBarrio: true });
  const day = evaluateSegment(seg, 3, 'car', new Date('2026-05-12T11:00:00-03:00'));
  assert.equal(day.status, 'METERED');
  assert.equal(day.meteredSource, 'barrio');
  assert.match(day.meteredScheduleText ?? '', /Recoleta/);

  const sunday = evaluateSegment(seg, 3, 'car', new Date('2026-05-17T11:00:00-03:00'));
  assert.equal(sunday.status, 'ALLOWED');

  const plain = evaluateSegment(makeSegment({}), 3, 'car', new Date('2026-05-12T11:00:00-03:00'));
  assert.equal(plain.meteredSource, null);
  assert.equal(plain.isMetered, false);

  const resp = buildParkingResponse({
    lat: -34.59,
    lng: -58.39,
    vehicle: 'car',
    date: new Date('2026-05-12T11:00:00-03:00'),
    evaluatedSegments: [{ segment: seg, evaluation: day }],
    nearbyMotoBays: [],
  });
  assert.equal(resp.nearbySegments.features[0]?.properties.meteredSource, 'barrio');
});

test('Moto en zona tarifada activa: el texto aclara que también pagan tarifa propia', () => {
  const seg = makeSegment({ calle: 'VIAMONTE', tarifa: 'TARIFADO' });
  const day = evaluateSegment(seg, 3, 'moto', new Date('2026-05-12T11:00:00-03:00'));
  assert.equal(day.isMetered, true);
  assert.notEqual(day.status, 'METERED');
  assert.match(day.nextChangeText ?? '', /motos pagan tarifa propia/i);
  assert.doesNotMatch(day.nextChangeText ?? '', /para autos/i);
});

test('Prohibición de días hábiles: sábado no muestra "Prohibido" a secas', () => {
  const seg = makeSegment({
    calle: 'CORRIENTES AV.',
    tipoCalle: 'AVENIDA',
    normativa: 'PROHIBIDO ESTACIONAR',
    horarioNormativa: 'DIAS HABILES DE 7 A 21 HORAS',
  });
  // Sábado 2026-12-05 19:09 AR
  const res = evaluateSegment(seg, 5, 'car', new Date('2026-12-05T19:09:00-03:00'));
  assert.equal(res.status, 'ALLOWED');
  assert.match(res.ruleText, /^Permitido ahora/);
  assert.match(res.ruleText, /prohibido estacionar días hábiles/);
});
