import { getBuenosAiresDateParts, type BuenosAiresDateParts } from './holidays.js';
import type {
  AllowedAlternative,
  BusStopNearby,
  HospitalNearby,
  MotoBayNearby,
  ParkingCheckResponse,
  ParkingStatus,
  RampNearby,
  RawParkingSegment,
  SideEvaluation,
  TaxiStopNearby,
  VehicleType,
} from './types.js';

// El texto ya llega corregido desde la ingesta (ver fixMojibake en
// scripts/ingest-caba-data.mjs). Acá solo se normalizan espacios.
function cleanText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function formatRemaining(minutesLeft: number): string {
  const h = Math.floor(minutesLeft / 60);
  const m = minutesLeft % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m} min`;
}

function isMeteredActive(ba: BuenosAiresDateParts): {
  active: boolean;
  nextFreeText: string | null;
  scheduleSummary: string;
} {
  const scheduleSummary = 'Parquímetro · Lun–Vie 08:00–20:00 hs · Sáb 08:00–13:00 hs';
  if (ba.isHoliday || ba.weekday === 0) {
    return {
      active: false,
      nextFreeText: 'Parquímetro sin cargo hoy (domingo/feriado)',
      scheduleSummary,
    };
  }
  if (ba.weekday >= 1 && ba.weekday <= 5) {
    if (ba.minutesOfDay >= 8 * 60 && ba.minutesOfDay < 20 * 60) {
      const left = 20 * 60 - ba.minutesOfDay;
      return {
        active: true,
        nextFreeText: `Con tiempo: quedan ${formatRemaining(left)} de tarifa hoy (gratis desde 20:00 hs)`,
        scheduleSummary,
      };
    }
    return {
      active: false,
      nextFreeText:
        ba.minutesOfDay < 8 * 60
          ? 'Parquímetro gratis hasta las 08:00 hs'
          : 'Parquímetro sin cargo hasta el próximo día hábil 08:00 hs',
      scheduleSummary,
    };
  }
  if (ba.weekday === 6) {
    if (ba.minutesOfDay >= 8 * 60 && ba.minutesOfDay < 13 * 60) {
      const left = 13 * 60 - ba.minutesOfDay;
      return {
        active: true,
        nextFreeText: `Con tiempo: quedan ${formatRemaining(left)} de tarifa hoy (gratis desde 13:00 hs)`,
        scheduleSummary,
      };
    }
    return {
      active: false,
      nextFreeText:
        ba.minutesOfDay < 8 * 60
          ? 'Parquímetro gratis hasta las 08:00 hs'
          : 'Parquímetro sin cargo hasta el lunes 08:00 hs',
      scheduleSummary,
    };
  }
  return { active: false, nextFreeText: null, scheduleSummary };
}

function formatRuleLabel(rule: string, vehicle: VehicleType): string {
  const upper = rule.toUpperCase();
  if (upper.includes('PROHIBIDO ESTACIONAR Y DETENERSE')) {
    return 'Prohibido estacionar y detenerse';
  }
  if (upper.includes('PROHIBIDO ESTACIONAR')) {
    return 'Prohibido estacionar';
  }
  if (upper.includes('45°')) {
    return vehicle === 'car'
      ? 'Permitido estacionar a 45° (verificá largo si manejás utilitario)'
      : 'Permitido estacionar a 45°';
  }
  if (upper.includes('90°')) {
    return vehicle === 'car'
      ? 'Permitido estacionar a 90° (verificá largo si manejás utilitario)'
      : 'Permitido estacionar a 90°';
  }
  if (upper.includes('CICLOVIA')) {
    return 'Permitido estacionar paralelo a ciclovía';
  }
  if (upper.includes('PERMITIDO ESTACIONAR')) {
    return 'Permitido estacionar';
  }
  return rule || 'Consultar señalización';
}

function getMidpoint(lines: [number, number][][]): [number, number] {
  const line = lines[0];
  if (!line || line.length === 0) return [0, 0];
  return line[Math.floor(line.length / 2)];
}

export function evaluateSegment(
  segment: RawParkingSegment,
  distanceMeters: number,
  vehicle: VehicleType,
  date: Date = new Date()
): SideEvaluation {
  const ba = getBuenosAiresDateParts(date);

  const hasSpecificNorm = segment.normativa.length > 0;
  const effectiveRule = cleanText(
    hasSpecificNorm ? segment.normativa : segment.reglaGeneral
  );
  const effectiveSchedule = cleanText(
    hasSpecificNorm
      ? segment.horarioNormativa || segment.horarioReglaGeneral
      : segment.horarioReglaGeneral
  );

  const ruleUpper = effectiveRule.toUpperCase();
  const schedUpper = effectiveSchedule.toUpperCase();

  let status: ParkingStatus = 'CONDITIONAL';
  let nextChangeText: string | null = null;
  let scheduleDisplay = effectiveSchedule || '24 horas';
  let ruleTextOverride: string | null = null;

  const isForbiddenRule = ruleUpper.includes('PROHIBIDO');
  const isAllowedRule = ruleUpper.includes('PERMITIDO');

  if (schedUpper.includes('DIAS HABILES DE 7 A 21')) {
    const isWorkingDay = !ba.isWeekend && !ba.isHoliday;
    const inRestrictedWindow = ba.minutesOfDay >= 7 * 60 && ba.minutesOfDay < 21 * 60;

    if (isForbiddenRule) {
      if (isWorkingDay && inRestrictedWindow) {
        status = 'FORBIDDEN';
        nextChangeText = 'Se habilita hoy a las 21:00 hs';
      } else {
        status = 'ALLOWED';
        // La prohibición solo rige días hábiles 07 a 21: fuera de esa ventana
        // el texto no puede decir "Prohibido" a secas (contradice el título).
        ruleTextOverride = `Permitido ahora (${formatRuleLabel(effectiveRule, vehicle).toLowerCase()} días hábiles de 07 a 21 hs)`;
        if (isWorkingDay && ba.minutesOfDay < 7 * 60) {
          nextChangeText = 'Permitido hasta las 07:00 hs';
        } else if (ba.isHoliday) {
          nextChangeText = `Feriado (${ba.holidayName}): permitido las 24 hs`;
        } else if (ba.isWeekend) {
          nextChangeText = 'Fin de semana: permitido hasta el lunes 07:00 hs';
        } else {
          nextChangeText = 'Permitido hasta el próximo día hábil 07:00 hs';
        }
      }
    } else if (isAllowedRule) {
      // "PERMITIDO ... DIAS HABILES DE 7 A 21" no aparece en el dataset actual
      // (verificado 2026-12-05). Si aparece, no afirmamos que fuera de ese
      // horario esté prohibido: lo marcamos para verificar en la cartelería.
      if (isWorkingDay && inRestrictedWindow) {
        status = 'ALLOWED';
        nextChangeText = 'Permitido hasta las 21:00 hs';
      } else {
        status = 'CONDITIONAL';
        nextChangeText =
          'Permiso informado solo para días hábiles 07 a 21 hs: verificá el cartel';
      }
    }
    scheduleDisplay = 'Días hábiles 07:00 a 21:00 hs (resto permitido)';
  } else {
    if (isForbiddenRule) {
      status = 'FORBIDDEN';
      nextChangeText = 'Restricción permanente (24 hs)';
    } else if (isAllowedRule) {
      status = 'ALLOWED';
      nextChangeText = 'Sin restricción horaria';
    }
    scheduleDisplay = 'Las 24 horas';
  }

  const isTarifadoDataset = segment.tarifa.toUpperCase() === 'TARIFADO';
  const isTarifadoBarrio = !isTarifadoDataset && segment.zonaMedidaBarrio === true;
  const isTarifado = isTarifadoDataset || isTarifadoBarrio;
  const meteredSource: SideEvaluation['meteredSource'] = isTarifadoDataset
    ? 'dataset'
    : isTarifadoBarrio
      ? 'barrio'
      : null;
  let meteredScheduleText: string | null = null;

  if (isTarifado && status !== 'FORBIDDEN') {
    const metered = isMeteredActive(ba);
    meteredScheduleText = isTarifadoBarrio
      ? `${metered.scheduleSummary} · Zona medida de ${segment.barrio ?? 'este barrio'} (confirmá con el cartel)`
      : metered.scheduleSummary;
    if (vehicle === 'car') {
      if (metered.active) {
        status = 'METERED';
      }
      nextChangeText = metered.nextFreeText;
    } else {
      // Las motos también pagan en zona tarifada (tarifa propia). Los cajones
      // exclusivos de motos siguen siendo gratis; se muestran aparte.
      nextChangeText = metered.active
        ? 'Zona tarifada: las motos pagan tarifa propia (confirmá en la app oficial o en el cartel). Mirá cajones exclusivos cercanos.'
        : metered.nextFreeText;
    }
  }

  return {
    segmentId: segment.id,
    idEje: segment.idEje,
    streetName: cleanText(segment.calle),
    streetType: cleanText(segment.tipoCalle),
    addressRange: segment.altura || 'S/N',
    side: segment.lado || 'no especificado',
    parity: segment.paridad || 'S/N',
    status,
    isMetered: isTarifado,
    meteredSource,
    barrio: segment.barrio || null,
    meteredScheduleText,
    ruleText: ruleTextOverride ?? formatRuleLabel(effectiveRule, vehicle),
    scheduleText: scheduleDisplay,
    tarifa: segment.tarifa,
    nextChangeText,
    distanceMeters: Math.round(distanceMeters * 10) / 10,
  };
}

export function buildParkingResponse(params: {
  lat: number;
  lng: number;
  vehicle: VehicleType;
  date: Date;
  evaluatedSegments: Array<{ segment: RawParkingSegment; evaluation: SideEvaluation }>;
  alternativePool?: Array<{ segment: RawParkingSegment; evaluation: SideEvaluation }>;
  nearbyMotoBays: MotoBayNearby[];
  nearbyBusStops?: BusStopNearby[];
  nearbyTaxiStops?: TaxiStopNearby[];
  nearbyRamps?: RampNearby[];
  nearbyHospitals?: HospitalNearby[];
}): ParkingCheckResponse {
  const {
    lat,
    lng,
    vehicle,
    date,
    evaluatedSegments,
    alternativePool = evaluatedSegments,
    nearbyMotoBays,
    nearbyBusStops = [],
    nearbyTaxiStops = [],
    nearbyRamps = [],
    nearbyHospitals = [],
  } = params;
  const ba = getBuenosAiresDateParts(date);

  if (evaluatedSegments.length === 0) {
    return {
      query: {
        lat,
        lng,
        vehicle,
        evaluatedAtIso: date.toISOString(),
        buenosAiresTime: ba.formattedTime,
        isHoliday: ba.isHoliday,
        holidayName: ba.holidayName,
      },
      overallStatus: 'OUTSIDE_CABA',
      isMeteredZone: false,
      meteredScheduleText: null,
      headline: 'FUERA DE COBERTURA CABA',
      subheadline:
        'No encontramos tramos viales de CABA a menos de 80 m de esta ubicación.',
      nextChangeText: null,
      nearCornerWarning: false,
      sidesDiffer: false,
      primarySide: null,
      sides: [],
      nearestAllowedAlternative: null,
      nearestMotoBay: nearbyMotoBays[0] ?? null,
      nearbyMotoBays,
      nearbyBusStops,
      nearbyTaxiStops,
      nearbyRamps,
      nearbyHospitals,
      restrictionAlerts: [],
      nearbySegments: { type: 'FeatureCollection', features: [] },
    };
  }

  const closest = evaluatedSegments[0].evaluation;
  const sameBlockSides = evaluatedSegments
    .filter(
      (item) =>
        (closest.idEje && item.evaluation.idEje === closest.idEje) ||
        (item.evaluation.streetName === closest.streetName &&
          item.evaluation.addressRange === closest.addressRange)
    )
    .map((item) => item.evaluation);

  const bySide = new Map<string, SideEvaluation>();
  for (const s of sameBlockSides) {
    const key = s.side || String(s.segmentId);
    if (!bySide.has(key)) bySide.set(key, s);
  }
  const sides = [...bySide.values()];
  const statuses = new Set(sides.map((s) => s.status));
  const sidesDiffer = statuses.size > 1;

  const otherStreetClose = evaluatedSegments.find(
    (item) =>
      item.evaluation.streetName !== closest.streetName &&
      item.evaluation.distanceMeters <= 18
  );
  const nearCornerWarning = Boolean(otherStreetClose);

  const isMeteredZone = sides.some((s) => s.isMetered);
  const meteredScheduleText =
    sides.find((s) => s.meteredScheduleText)?.meteredScheduleText ?? null;

  let overallStatus: ParkingStatus = closest.status;
  let headline = '';
  let subheadline = '';
  let nextChangeText = closest.nextChangeText;

  if (sidesDiffer) {
    overallStatus = 'CONDITIONAL';
    headline = 'SEGÚN MANO DE LA CALLE';
    subheadline = isMeteredZone
      ? 'Hay parquímetro o restricción distinta según el cordón.'
      : 'Ambas manos tienen reglas distintas y el GPS puede variar algunos metros.';
    nextChangeText =
      meteredScheduleText || 'Confirmá si estacionás en mano izquierda o derecha';
  } else if (overallStatus === 'ALLOWED') {
    headline =
      vehicle === 'moto' ? 'PERMITIDO PARA MOTOS' : 'PERMITIDO ESTACIONAR';
    subheadline = closest.isMetered
      ? `${closest.ruleText} · Zona parquímetro fuera de horario tarifado`
      : closest.ruleText;
  } else if (overallStatus === 'METERED') {
    headline = 'PARQUÍMETRO (CON TIEMPO)';
    subheadline =
      meteredScheduleText || 'Estacionamiento medido vigente en esta cuadra';
  } else if (overallStatus === 'FORBIDDEN') {
    headline = 'PROHIBIDO ESTACIONAR';
    subheadline = `${closest.ruleText} · ${closest.scheduleText}`;
  } else {
    headline = 'VERIFICAR SEÑALIZACIÓN';
    subheadline = closest.ruleText;
  }

  // Buscar alternativa permitida cercana cuando la cuadra actual está prohibida o condicional
  let nearestAllowedAlternative: AllowedAlternative | null = null;
  if (overallStatus === 'FORBIDDEN' || overallStatus === 'CONDITIONAL') {
    const freeAlt =
      alternativePool.find((item) => item.evaluation.status === 'ALLOWED') ??
      alternativePool.find((item) => item.evaluation.status === 'METERED');
    if (freeAlt) {
      nearestAllowedAlternative = {
        segmentId: freeAlt.evaluation.segmentId,
        streetName: freeAlt.evaluation.streetName,
        addressRange: freeAlt.evaluation.addressRange,
        side: freeAlt.evaluation.side,
        parity: freeAlt.evaluation.parity,
        status:
          freeAlt.evaluation.status === 'METERED' ? 'METERED' : 'ALLOWED',
        distanceMeters: freeAlt.evaluation.distanceMeters,
        coords: getMidpoint(freeAlt.segment.lines),
      };
    }
  }

  if (vehicle === 'moto' && nearbyMotoBays[0] && nearbyMotoBays[0].distanceMeters <= 250) {
    const bay = nearbyMotoBays[0];
    if (overallStatus === 'FORBIDDEN') {
      nextChangeText = `Estacionamiento de motos cercano a ${Math.round(bay.distanceMeters)} m (${bay.street})`;
    }
  }

  const restrictionAlerts: string[] = [];
  const busClose = nearbyBusStops[0];
  if (busClose && busClose.distanceMeters <= 28) {
    const linesStr =
      busClose.lines.length > 0 ? ` (Líneas ${busClose.lines.join(', ')})` : '';
    restrictionAlerts.push(
      `Parada de colectivo a ${Math.round(busClose.distanceMeters)} m${linesStr}: prohibido estacionar en el área de parada.`
    );
  }
  const taxiClose = nearbyTaxiStops[0];
  if (taxiClose && taxiClose.distanceMeters <= 22) {
    restrictionAlerts.push(
      `Parada de taxis a ${Math.round(taxiClose.distanceMeters)} m: espacio reservado.`
    );
  }
  const rampClose = nearbyRamps[0];
  if (rampClose && rampClose.distanceMeters <= 12) {
    restrictionAlerts.push(
      `Rampa de accesibilidad / vado a ${Math.round(rampClose.distanceMeters)} m: prohibido obstruir.`
    );
  }
  const hospitalClose = nearbyHospitals[0];
  if (hospitalClose && hospitalClose.distanceMeters <= 70) {
    restrictionAlerts.push(
      `${hospitalClose.name} a ${Math.round(hospitalClose.distanceMeters)} m: respetá ingresos de ambulancias y reservas.`
    );
  }

  const features = evaluatedSegments.map(({ segment, evaluation }) => ({
    type: 'Feature' as const,
    properties: {
      segmentId: evaluation.segmentId,
      streetName: evaluation.streetName,
      streetType: evaluation.streetType,
      addressRange: evaluation.addressRange,
      side: evaluation.side,
      parity: evaluation.parity,
      status: evaluation.status,
      isMetered: evaluation.isMetered,
      meteredSource: evaluation.meteredSource,
      ruleText: evaluation.ruleText,
      scheduleText: evaluation.scheduleText,
      tarifa: evaluation.tarifa,
    },
    geometry: {
      type: 'MultiLineString' as const,
      coordinates: segment.lines,
    },
  }));

  return {
    query: {
      lat,
      lng,
      vehicle,
      evaluatedAtIso: date.toISOString(),
      buenosAiresTime: ba.formattedTime,
      isHoliday: ba.isHoliday,
      holidayName: ba.holidayName,
    },
    overallStatus,
    isMeteredZone,
    meteredScheduleText,
    headline,
    subheadline,
    nextChangeText,
    nearCornerWarning,
    sidesDiffer,
    primarySide: closest,
    sides,
    nearestAllowedAlternative,
    nearestMotoBay: nearbyMotoBays[0] ?? null,
    nearbyMotoBays,
    nearbyBusStops,
    nearbyTaxiStops,
    nearbyRamps,
    nearbyHospitals,
    restrictionAlerts,
    nearbySegments: {
      type: 'FeatureCollection',
      features,
    },
  };
}
