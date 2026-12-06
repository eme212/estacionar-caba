import assert from 'node:assert/strict';
import test from 'node:test';
import { getBuenosAiresDateParts, getHolidayYearsCovered } from './holidays.js';

// Falla a propósito cuando falta cargar los feriados del año siguiente:
// sin ellos, los feriados se tratan como días hábiles y la app marca
// prohibido en avenidas que ese día están libres.
test('Hay feriados cargados para el año actual y el siguiente', () => {
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric' }).format(new Date())
  );
  const covered = getHolidayYearsCovered();
  assert.ok(covered.includes(year), `Faltan feriados de ${year} en holidays.ts`);
  assert.ok(covered.includes(year + 1), `Faltan feriados de ${year + 1} en holidays.ts`);
});

test('Un día no laborable turístico se trata como feriado (2026-12-07)', () => {
  const parts = getBuenosAiresDateParts(new Date('2026-12-07T11:00:00-03:00'));
  assert.equal(parts.isHoliday, true);
  assert.match(parts.holidayName ?? '', /no laborable/i);
});
