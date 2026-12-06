const AR_TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * Los días "no laborables con fines turísticos" se tratan igual que los feriados.
 * Verificado 2026-12-06: el Código de Tránsito (art. 7.1.2 y 7.4.7) habla de "días hábiles"
 * y "domingos y feriados: sin tarifar"; no menciona los no laborables. En la práctica, los
 * cronogramas de servicios del GCBA (citados por La Nación para el 23/3, 10/7 y 7/12 de 2026)
 * informan que esos días no rige el estacionamiento medido y se puede estacionar en avenidas
 * (con excepciones señalizadas). No encontramos la norma primaria que lo diga explícitamente,
 * por eso la app avisa siempre que la señalización local manda.
 */
/**
 * Feriados nacionales en Argentina (2025-2027) en formato YYYY-MM-DD.
 * Incluye inamovibles, trasladables y turísticos relevantes para estacionamiento en avenidas CABA.
 */
const ARGENTINA_HOLIDAYS: Record<string, string> = {
  // 2025
  '2025-01-01': 'Año Nuevo',
  '2025-03-03': 'Carnaval',
  '2025-03-04': 'Carnaval',
  '2025-03-24': 'Día Nacional de la Memoria por la Verdad y la Justicia',
  '2025-04-02': 'Día del Veterano y de los Caídos en la Guerra de Malvinas',
  '2025-04-17': 'Jueves Santo (día no laborable)',
  '2025-04-18': 'Viernes Santo',
  '2025-05-01': 'Día del Trabajador',
  '2025-05-02': 'Día no laborable con fines turísticos',
  '2025-05-25': 'Día de la Revolución de Mayo',
  '2025-06-16': 'Paso a la Inmortalidad del Gral. Güemes',
  '2025-06-20': 'Paso a la Inmortalidad del Gral. Belgrano',
  '2025-07-09': 'Día de la Independencia',
  '2025-08-15': 'Día no laborable con fines turísticos',
  '2025-08-17': 'Paso a la Inmortalidad del Gral. San Martín',
  '2025-10-12': 'Día del Respeto a la Diversidad Cultural',
  '2025-11-21': 'Día no laborable con fines turísticos',
  '2025-11-24': 'Día de la Soberanía Nacional',
  '2025-12-08': 'Inmaculada Concepción de María',
  '2025-12-25': 'Navidad',
  // 2026
  '2026-01-01': 'Año Nuevo',
  '2026-02-16': 'Carnaval',
  '2026-02-17': 'Carnaval',
  '2026-03-23': 'Día no laborable con fines turísticos',
  '2026-03-24': 'Día Nacional de la Memoria por la Verdad y la Justicia',
  '2026-04-02': 'Día del Veterano y de los Caídos en la Guerra de Malvinas / Jueves Santo',
  '2026-04-03': 'Viernes Santo',
  '2026-05-01': 'Día del Trabajador',
  '2026-05-25': 'Día de la Revolución de Mayo',
  '2026-06-15': 'Paso a la Inmortalidad del Gral. Güemes',
  '2026-06-20': 'Paso a la Inmortalidad del Gral. Belgrano',
  '2026-07-09': 'Día de la Independencia',
  '2026-07-10': 'Día no laborable con fines turísticos',
  '2026-08-17': 'Paso a la Inmortalidad del Gral. San Martín',
  '2026-10-12': 'Día del Respeto a la Diversidad Cultural',
  '2026-11-23': 'Día de la Soberanía Nacional',
  '2026-12-07': 'Día no laborable con fines turísticos',
  '2026-12-08': 'Inmaculada Concepción de María',
  '2026-12-25': 'Navidad',
  // 2027
  '2027-01-01': 'Año Nuevo',
  '2027-02-08': 'Carnaval',
  '2027-02-09': 'Carnaval',
  '2027-03-24': 'Día Nacional de la Memoria por la Verdad y la Justicia',
  '2027-03-26': 'Viernes Santo',
  '2027-04-02': 'Día del Veterano y de los Caídos en la Guerra de Malvinas',
  '2027-05-01': 'Día del Trabajador',
  '2027-05-25': 'Día de la Revolución de Mayo',
  '2027-06-20': 'Paso a la Inmortalidad del Gral. Belgrano',
  '2027-06-21': 'Paso a la Inmortalidad del Gral. Güemes',
  '2027-07-09': 'Día de la Independencia',
  '2027-08-16': 'Paso a la Inmortalidad del Gral. San Martín',
  '2027-10-11': 'Día del Respeto a la Diversidad Cultural',
  '2027-11-22': 'Día de la Soberanía Nacional',
  '2027-12-08': 'Inmaculada Concepción de María',
  '2027-12-25': 'Navidad',
};

/** Años que tienen feriados cargados en ARGENTINA_HOLIDAYS. */
export function getHolidayYearsCovered(): number[] {
  const years = new Set(Object.keys(ARGENTINA_HOLIDAYS).map((k) => Number(k.slice(0, 4))));
  return [...years].sort((a, b) => a - b);
}

export interface BuenosAiresDateParts {
  dateKey: string;
  weekday: number; // 0 = Sunday, 6 = Saturday
  hour: number;
  minute: number;
  minutesOfDay: number;
  formattedTime: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
}

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: AR_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getBuenosAiresDateParts(date: Date = new Date()): BuenosAiresDateParts {
  const parts = partsFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = Number(get('hour'));
  const minute = Number(get('minute'));
  const weekday = WEEKDAY_MAP[get('weekday')] ?? 1;
  const dateKey = `${year}-${month}-${day}`;
  const holidayName = ARGENTINA_HOLIDAYS[dateKey] ?? null;

  return {
    dateKey,
    weekday,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    formattedTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    isWeekend: weekday === 0 || weekday === 6,
    isHoliday: holidayName !== null,
    holidayName,
  };
}
