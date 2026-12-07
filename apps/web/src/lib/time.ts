import {
  getBuenosAiresDateParts,
  getHolidayYearsCovered,
} from '@estacionar-caba/shared';

export const BA_TIMEZONE = 'America/Argentina/Buenos_Aires';
export const BA_UTC_OFFSET = '-03:00';

const CUSTOM_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const simulatedLabelFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: BA_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const baYearFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BA_TIMEZONE,
  year: 'numeric',
});

function addCalendarDays(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addTwelveMonths(dateKey: string): string {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const nextYear = Number(yearStr) + 1;
  const month = Number(monthStr);
  const maxDayInMonth = new Date(Date.UTC(nextYear, month, 0)).getUTCDate();
  const clampedDay = Math.min(Number(dayStr), maxDayInMonth);
  return `${nextYear}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export interface BuenosAiresPickerBounds {
  min: string;
  max: string;
  todayDateKey: string;
  tomorrowDateKey: string;
  canSelectToday21: boolean;
}

/**
 * Computes current Buenos Aires date boundaries (`min` = now, `max` = +12 months)
 * and preset availability independent of the device timezone.
 */
export function getBuenosAiresPickerBounds(
  now: Date = new Date()
): BuenosAiresPickerBounds {
  const parts = getBuenosAiresDateParts(now);
  return {
    min: `${parts.dateKey}T${parts.formattedTime}`,
    max: `${addTwelveMonths(parts.dateKey)}T${parts.formattedTime}`,
    todayDateKey: parts.dateKey,
    tomorrowDateKey: addCalendarDays(parts.dateKey, 1),
    canSelectToday21: parts.minutesOfDay < 21 * 60,
  };
}

/**
 * Converts a `datetime-local` string (`YYYY-MM-DDTHH:mm`) to an explicit `-03:00`
 * Buenos Aires ISO timestamp rounded to minutes, or returns null if invalid.
 */
export function parseBuenosAiresDateTimeLocal(value: string): string | null {
  if (!CUSTOM_DATETIME_RE.test(value)) return null;
  const iso = `${value}:00${BA_UTC_OFFSET}`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;

  const roundTrip = getBuenosAiresDateParts(parsed);
  if (`${roundTrip.dateKey}T${roundTrip.formattedTime}` !== value) {
    return null;
  }
  return iso;
}

/**
 * Formats an ISO timestamp in Buenos Aires time as `"Simulando: <día> <n> <mes> <HH:MM>"`.
 */
export function formatSimulatedBuenosAiresLabel(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const parts = simulatedLabelFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const weekday = get('weekday').replace(/\.$/, '').toLowerCase();
  const day = get('day');
  const month = get('month').replace(/\.$/, '').toLowerCase();
  const hour = get('hour');
  const minute = get('minute');

  if (!weekday || !day || !month || !hour || !minute) return null;
  return `Simulando: ${weekday} ${day} ${month} ${hour}:${minute}`;
}

/**
 * Returns true if the Buenos Aires year of the given ISO timestamp is not covered
 * by `getHolidayYearsCovered()`.
 */
export function isHolidayYearUncovered(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;

  const baYear = Number(baYearFormatter.format(date));
  if (!Number.isFinite(baYear)) return false;
  return !getHolidayYearsCovered().includes(baYear);
}
