import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Lightbulb,
  MapPin,
  ParkingSquare,
  Timer,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AllowedAlternative,
  ParkingCheckResponse,
  ParkingStatus,
  SideEvaluation,
} from '@estacionar-caba/shared';
import type { ParkedRecord } from '../hooks/useParkedVehicle';
import { safeMapsDirectionsUrl } from '../lib/maps';
import {
  formatSimulatedBuenosAiresLabel,
  isHolidayYearUncovered,
} from '../lib/time';
import { STATUS_COLORS } from '../statusColors';
import { ReportButton } from './ReportButton';

interface StatusAppearance {
  color: string;
  Icon: typeof CheckCircle2;
}

const STATUS_STYLES: Record<ParkingStatus, StatusAppearance> = {
  ALLOWED: {
    color: STATUS_COLORS.ALLOWED,
    Icon: CheckCircle2,
  },
  FORBIDDEN: {
    color: STATUS_COLORS.FORBIDDEN,
    Icon: XCircle,
  },
  METERED: {
    color: STATUS_COLORS.METERED,
    Icon: Timer,
  },
  CONDITIONAL: {
    color: STATUS_COLORS.CONDITIONAL,
    Icon: AlertTriangle,
  },
  OUTSIDE_CABA: {
    color: STATUS_COLORS.OUTSIDE_CABA,
    Icon: MapPin,
  },
};

const ESTIMATED_METERED_BADGE = 'Zona medida (estimada)';
const ESTIMATED_METERED_TOOLTIP =
  'Este barrio pasó a estacionamiento medido en 2025; confirmá con el cartel o la app oficial';

function sideStatusLabel(
  status: ParkingStatus,
  isMetered: boolean,
  meteredSource: SideEvaluation['meteredSource'] = null
): { text: string; color: string; cls: string; isEstimatedMetered: boolean } {
  const isEstimatedMetered = meteredSource === 'barrio';

  if (status === 'METERED') {
    return {
      text: 'Parquímetro (con tiempo)',
      color: STATUS_COLORS.METERED,
      cls: 'text-purple-300',
      isEstimatedMetered,
    };
  }
  if (status === 'ALLOWED' && isMetered) {
    return {
      text: 'Parquímetro (gratis ahora)',
      color: STATUS_COLORS.ALLOWED,
      cls: 'text-emerald-300',
      isEstimatedMetered,
    };
  }
  switch (status) {
    case 'ALLOWED':
      return {
        text: 'Permitido',
        color: STATUS_COLORS.ALLOWED,
        cls: 'text-emerald-300',
        isEstimatedMetered,
      };
    case 'FORBIDDEN':
      return {
        text: 'Prohibido',
        color: STATUS_COLORS.FORBIDDEN,
        cls: 'text-rose-300',
        isEstimatedMetered,
      };
    case 'OUTSIDE_CABA':
      return {
        text: 'Sin dato',
        color: STATUS_COLORS.OUTSIDE_CABA,
        cls: 'text-slate-300',
        isEstimatedMetered,
      };
    default:
      return {
        text: 'Verificar',
        color: STATUS_COLORS.CONDITIONAL,
        cls: 'text-amber-300',
        isEstimatedMetered,
      };
  }
}

function EstimatedMeteredBadge({ variant }: { variant: 'floating' | 'hero' }) {
  return (
    <span
      title={ESTIMATED_METERED_TOOLTIP}
      className={
        variant === 'hero'
          ? 'mt-1 inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/30 text-amber-200 border border-amber-300/30'
          : 'mt-1 inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-950/70 text-amber-200 border border-amber-500/40'
      }
    >
      {ESTIMATED_METERED_BADGE}
    </span>
  );
}

function EstimatedMeteredNotice({ variant }: { variant: 'floating' | 'hero' }) {
  return (
    <p
      className={
        variant === 'hero'
          ? 'mt-1.5 text-[11px] leading-snug opacity-95 px-2.5 py-1 rounded-xl bg-black/20'
          : 'mt-1.5 text-[11px] leading-snug text-amber-200/90 px-2.5 py-1.5 rounded-xl bg-amber-950/40 border border-amber-700/40'
      }
    >
      {ESTIMATED_METERED_TOOLTIP}
    </p>
  );
}

/**
 * Formats elapsed time since parking in Rioplatense Spanish.
 */
export function formatParkedElapsed(parkedAtIso: string, nowMs: number): string | null {
  const parkedMs = Date.parse(parkedAtIso);
  if (!Number.isFinite(parkedMs)) return null;

  const diffMs = Math.max(0, nowMs - parkedMs);
  const totalMinutes = Math.floor(diffMs / 60_000);

  if (totalMinutes < 1) {
    return 'Estacionaste hace menos de 1 min';
  }
  if (totalMinutes < 60) {
    return `Estacionaste hace ${totalMinutes} min`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remainingMinutes === 0
      ? `Estacionaste hace ${totalHours} h`
      : `Estacionaste hace ${totalHours} h ${remainingMinutes} min`;
  }

  const totalDays = Math.floor(totalHours / 24);
  if (totalDays === 1) {
    return 'Estacionaste ayer';
  }
  return `Estacionaste hace ${totalDays} días`;
}

function DirectionsLink({
  lat,
  lng,
  className,
}: {
  lat: number;
  lng: number;
  className: string;
}) {
  const href = safeMapsDirectionsUrl(lat, lng);
  if (!href) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Cómo llegar en Google Maps"
      className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 ${className}`}
    >
      <ExternalLink className="w-3 h-3 shrink-0" />
      <span>Cómo llegar</span>
    </a>
  );
}

interface StatusCardProps {
  data: ParkingCheckResponse | null;
  loading: boolean;
  accuracy: number | null;
  variant: 'floating' | 'hero';
  parkedVehicle: ParkedRecord | null;
  simulatedAtIso?: string | null;
  expanded?: boolean;
  onToggle?: () => void;
  onJumpToCaba?: () => void;
  onSelectAlternative?: (alt: AllowedAlternative) => void;
  onParkHere?: () => void;
  onGoToParked?: () => void;
  onClearParked?: () => void;
}

export function StatusCard({
  data,
  loading,
  accuracy,
  variant,
  parkedVehicle,
  simulatedAtIso = null,
  expanded = false,
  onToggle,
  onJumpToCaba,
  onSelectAlternative,
  onParkHere,
  onGoToParked,
  onClearParked,
}: StatusCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!parkedVehicle) return;
    if (variant === 'floating' && !expanded) return;

    const refreshNow = () => setNowMs(Date.now());
    refreshNow();

    const intervalId = window.setInterval(refreshNow, 60_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [parkedVehicle, parkedVehicle?.parkedAtIso, variant, expanded]);

  if (!data) {
    return (
      <div className="bg-zinc-900/95 backdrop-blur border border-zinc-700/80 rounded-3xl p-4 text-sm text-zinc-300 shadow-2xl">
        Consultando normativa de esta cuadra en CABA...
      </div>
    );
  }

  const style = STATUS_STYLES[data.overallStatus];
  const Icon = style.Icon;
  const streetLabel = data.primarySide
    ? `${data.primarySide.streetName} ${data.primarySide.addressRange}`
    : 'Fuera de CABA';

  const vehicleBadge =
    data.query.vehicle === 'moto' ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-black/25">
        <Bike className="w-3.5 h-3.5" /> Moto
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-black/25">
        <Car className="w-3.5 h-3.5" /> Auto / Trafic
      </span>
    );

  const displayedSides = data.sides.slice(0, 2);
  const hasEstimatedMeteredSide = displayedSides.some(
    (side) => side.meteredSource === 'barrio'
  );
  const closeMotoBay =
    data.query.vehicle === 'moto' &&
    data.nearbyMotoBays[0] &&
    data.nearbyMotoBays[0].distanceMeters <= 250
      ? data.nearbyMotoBays[0]
      : null;
  const parkedAgoText = parkedVehicle
    ? formatParkedElapsed(parkedVehicle.parkedAtIso, nowMs)
    : null;
  const simulatedLabel = simulatedAtIso
    ? formatSimulatedBuenosAiresLabel(simulatedAtIso)
    : null;
  const holidayYearUncovered = isHolidayYearUncovered(
    simulatedAtIso ?? data.query.evaluatedAtIso
  );

  if (variant === 'hero') {
    return (
      <div className="text-white px-4 py-3 transition-colors duration-200 shadow-lg" style={{ backgroundColor: style.color }}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{streetLabel}</p>
            <p className="text-xs opacity-90">
              {data.primarySide?.streetType || 'CABA'} ·{' '}
              {accuracy ? `GPS ±${Math.round(accuracy)} m` : 'Simulado'}
              {data.query.isHoliday ? ` · Feriado (${data.query.holidayName})` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {vehicleBadge}
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-black/25">
              {data.query.buenosAiresTime} hs
            </span>
          </div>
        </div>

        {(simulatedLabel || holidayYearUncovered) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {simulatedLabel && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-black/30 text-white">
                <Clock className="w-3 h-3 shrink-0" />
                <span>{simulatedLabel}</span>
              </span>
            )}
            {holidayYearUncovered && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-300/40 text-amber-100">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>No tenemos feriados cargados para ese año</span>
              </span>
            )}
          </div>
        )}

        <div className="mt-2 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-black/20 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-extrabold leading-tight tracking-tight">
              {loading ? 'ACTUALIZANDO...' : data.headline}
            </div>
            <p className="text-xs opacity-95 font-medium line-clamp-2">
              {data.subheadline}
            </p>
          </div>
        </div>

        {closeMotoBay && (
          <div className="mt-2 flex items-center justify-between gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-500 text-zinc-950 min-w-0">
            <span className="min-w-0 truncate">
              🏍️ Cajón de motos a {Math.round(closeMotoBay.distanceMeters)} m:{' '}
              {closeMotoBay.street}
            </span>
            <DirectionsLink
              lat={closeMotoBay.coords[1]}
              lng={closeMotoBay.coords[0]}
              className="px-2 py-0.5 rounded-lg bg-zinc-950/15 hover:bg-zinc-950/25 border border-zinc-950/20 text-zinc-950 font-bold text-[11px]"
            />
          </div>
        )}

        {data.nextChangeText && (
          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl bg-black/20">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{data.nextChangeText}</span>
          </div>
        )}

        {data.nearestAllowedAlternative && (
          <div className="mt-2 w-full py-1.5 px-2.5 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs flex items-center justify-between gap-2 min-w-0">
            {onSelectAlternative ? (
              <button
                type="button"
                onClick={() => onSelectAlternative(data.nearestAllowedAlternative!)}
                className="min-w-0 flex-1 flex items-center justify-between gap-1.5 text-left cursor-pointer hover:opacity-85"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Alternativa a {Math.round(data.nearestAllowedAlternative.distanceMeters)} m:{' '}
                    {data.nearestAllowedAlternative.streetName}{' '}
                    {data.nearestAllowedAlternative.addressRange}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap">Ver →</span>
              </button>
            ) : (
              <span className="flex items-center gap-1.5 min-w-0 flex-1">
                <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Alternativa a {Math.round(data.nearestAllowedAlternative.distanceMeters)} m:{' '}
                  {data.nearestAllowedAlternative.streetName}{' '}
                  {data.nearestAllowedAlternative.addressRange}
                </span>
              </span>
            )}
            <DirectionsLink
              lat={data.nearestAllowedAlternative.coords[1]}
              lng={data.nearestAllowedAlternative.coords[0]}
              className="px-2 py-0.5 rounded-lg bg-zinc-950/15 hover:bg-zinc-950/25 border border-zinc-950/20 text-zinc-950 font-bold text-[11px]"
            />
          </div>
        )}

        {parkedVehicle && (
          <div className="mt-2 flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-xl bg-black/25 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="font-semibold truncate">
                🅿️ Guardado: {parkedVehicle.streetLabel}
              </div>
              {parkedAgoText && (
                <div className="text-[11px] opacity-90 truncate">{parkedAgoText}</div>
              )}
            </div>
            <DirectionsLink
              lat={parkedVehicle.lat}
              lng={parkedVehicle.lng}
              className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-white font-bold text-[11px]"
            />
          </div>
        )}

        {data.restrictionAlerts.length > 0 && (
          <div className="mt-2 space-y-1">
            {data.restrictionAlerts.map((alert, idx) => (
              <div
                key={idx}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-black/30 flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-200" />
                <span>{alert}</span>
              </div>
            ))}
          </div>
        )}

        {data.overallStatus === 'OUTSIDE_CABA' && onJumpToCaba && (
          <button
            onClick={onJumpToCaba}
            className="mt-2.5 w-full py-2 px-3 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-emerald-400"
          >
            <MapPin className="w-4 h-4" /> Ir a CABA (Modo Simular)
          </button>
        )}

        {displayedSides.length > 0 && (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              {displayedSides.map((side) => {
                const lbl = sideStatusLabel(
                  side.status,
                  side.isMetered,
                  side.meteredSource
                );
                return (
                  <div
                    key={side.segmentId}
                    className="rounded-xl bg-black/20 px-2.5 py-1.5"
                  >
                    <div className="opacity-85 capitalize">
                      Mano {side.side} ({side.parity})
                    </div>
                    <div className="font-bold mt-0.5">
                      {lbl.text} · {side.distanceMeters} m
                    </div>
                    {lbl.isEstimatedMetered && <EstimatedMeteredBadge variant="hero" />}
                  </div>
                );
              })}
            </div>
            {hasEstimatedMeteredSide && <EstimatedMeteredNotice variant="hero" />}
          </>
        )}

        <div className="mt-2 flex justify-end">
          <ReportButton
            data={data}
            className="inline-block text-[11px] text-white/80 hover:text-white underline underline-offset-2 transition-colors"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-zinc-900/95 backdrop-blur-md border border-zinc-700/80 rounded-3xl md:rounded-2xl p-4 shadow-2xl text-zinc-100 pointer-events-auto">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-label={expanded ? 'Contraer tarjeta' : 'Expandir tarjeta'}
        className="w-full flex justify-center pb-2 cursor-pointer md:hidden focus:outline-none"
      >
        <span className="w-10 h-1.5 rounded-full bg-zinc-700" />
      </button>

      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-4 h-4 rounded-full shrink-0 shadow-sm"
              style={{ backgroundColor: style.color }}
            />
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold leading-tight truncate">
                {loading ? 'ACTUALIZANDO...' : data.headline}
              </div>
              <div
                className={`text-xs text-zinc-300 mt-0.5 ${
                  expanded ? 'line-clamp-2' : 'line-clamp-1'
                }`}
              >
                {data.subheadline}
              </div>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {!expanded && (
            <ReportButton
              data={data}
              className="text-[10px] text-white/70 underline underline-offset-2 whitespace-nowrap"
            />
          )}
          <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-200">
            {data.query.buenosAiresTime} hs
          </span>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={expanded ? 'Contraer tarjeta' : 'Expandir tarjeta'}
            className="hidden md:inline-flex p-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 cursor-pointer"
            title={expanded ? 'Contraer tarjeta' : 'Expandir tarjeta'}
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {(simulatedLabel || holidayYearUncovered) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {simulatedLabel && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-sky-950/80 border border-sky-500/50 text-sky-200">
              <Clock className="w-3 h-3 shrink-0" />
              <span>{simulatedLabel}</span>
            </span>
          )}
          {holidayYearUncovered && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-600/50 text-amber-200">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>No tenemos feriados cargados para ese año</span>
            </span>
          )}
        </div>
      )}

      <div className={expanded ? 'block' : 'hidden'}>
        {displayedSides.length > 0 && (
          <>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              {displayedSides.map((side) => {
                const lbl = sideStatusLabel(
                  side.status,
                  side.isMetered,
                  side.meteredSource
                );
                return (
                  <div
                    key={side.segmentId}
                    className="rounded-xl bg-zinc-800/90 px-2.5 py-2 border border-zinc-700/70"
                  >
                    <div className="text-zinc-400 capitalize">
                      Mano {side.side} ({side.parity})
                    </div>
                    <div className={`font-bold mt-0.5 flex items-center gap-1.5 ${lbl.cls}`}>
                      <span
                        className="inline-block w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: lbl.color }}
                      />
                      <span>{lbl.text} · {side.distanceMeters} m</span>
                    </div>
                    {lbl.isEstimatedMetered && (
                      <EstimatedMeteredBadge variant="floating" />
                    )}
                  </div>
                );
              })}
            </div>
            {hasEstimatedMeteredSide && <EstimatedMeteredNotice variant="floating" />}
          </>
        )}

        <div className="mt-2.5 flex flex-col gap-1.5 text-xs">
          {data.overallStatus === 'OUTSIDE_CABA' && onJumpToCaba && (
            <button
              onClick={onJumpToCaba}
              className="mb-1 w-full py-2.5 px-3 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-emerald-400 shadow-md"
            >
              <MapPin className="w-4 h-4" /> Estás fuera de CABA · Simular en Buenos Aires
            </button>
          )}

          {data.nearestAllowedAlternative && (
            <div className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 font-semibold text-xs flex items-center justify-between gap-2 min-w-0">
              {onSelectAlternative ? (
                <button
                  type="button"
                  onClick={() => onSelectAlternative(data.nearestAllowedAlternative!)}
                  className="min-w-0 flex-1 flex items-center justify-between gap-1.5 text-left cursor-pointer hover:text-white"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Lightbulb className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      Permitido a {Math.round(data.nearestAllowedAlternative.distanceMeters)} m:{' '}
                      {data.nearestAllowedAlternative.streetName}{' '}
                      {data.nearestAllowedAlternative.addressRange}
                    </span>
                  </span>
                  <span className="text-emerald-400 font-bold shrink-0 whitespace-nowrap">
                    Ir →
                  </span>
                </button>
              ) : (
                <span className="flex items-center gap-1.5 min-w-0 flex-1">
                  <Lightbulb className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Permitido a {Math.round(data.nearestAllowedAlternative.distanceMeters)} m:{' '}
                    {data.nearestAllowedAlternative.streetName}{' '}
                    {data.nearestAllowedAlternative.addressRange}
                  </span>
                </span>
              )}
              <DirectionsLink
                lat={data.nearestAllowedAlternative.coords[1]}
                lng={data.nearestAllowedAlternative.coords[0]}
                className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold text-[11px]"
              />
            </div>
          )}

          {closeMotoBay && (
            <div className="flex items-center justify-between gap-2 bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 px-2.5 py-1.5 rounded-xl font-semibold min-w-0">
              <span className="min-w-0 truncate">
                🏍️ Cajón de motos a {Math.round(closeMotoBay.distanceMeters)} m:{' '}
                {closeMotoBay.street}
              </span>
              <DirectionsLink
                lat={closeMotoBay.coords[1]}
                lng={closeMotoBay.coords[0]}
                className="px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold text-[11px]"
              />
            </div>
          )}

          {data.nextChangeText && (
            <div
              className={`flex items-center gap-1.5 font-medium px-2.5 py-1.5 rounded-xl ${
                data.isMeteredZone
                  ? 'bg-purple-950/70 border border-purple-700/60 text-purple-200'
                  : 'text-zinc-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{data.nextChangeText}</span>
            </div>
          )}

          {data.restrictionAlerts.map((alert, idx) => (
            <div
              key={idx}
              className="flex items-center gap-1.5 bg-amber-950/70 border border-amber-700/60 text-amber-200 px-2.5 py-1.5 rounded-xl font-medium"
            >
              <Bus className="w-3.5 h-3.5 shrink-0" />
              <span>{alert}</span>
            </div>
          ))}

          {data.nearCornerWarning && (
            <div className="flex items-center gap-1.5 text-amber-300 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Cerca de esquina: verificá ochava, senda peatonal y rampas.</span>
            </div>
          )}

          {!closeMotoBay && data.query.vehicle === 'moto' && data.nearestMotoBay && (
            <div className="flex items-center justify-between gap-2 text-cyan-300 font-medium min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Bike className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Estacionamiento motos a {Math.round(data.nearestMotoBay.distanceMeters)} m:{' '}
                  {data.nearestMotoBay.street} ({data.nearestMotoBay.address})
                </span>
              </div>
              <DirectionsLink
                lat={data.nearestMotoBay.coords[1]}
                lng={data.nearestMotoBay.coords[0]}
                className="px-2 py-0.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-200 font-bold text-[11px]"
              />
            </div>
          )}

          {/* Estacioné acá / Vehículo guardado */}
          {data.overallStatus !== 'OUTSIDE_CABA' && (
            <div className="pt-1.5 border-t border-zinc-800 flex items-center justify-between gap-2">
              {parkedVehicle ? (
                <div className="flex flex-col gap-1.5 w-full min-w-0">
                  <button
                    type="button"
                    onClick={onGoToParked}
                    className="w-full text-left text-xs font-semibold text-indigo-300 hover:text-indigo-200 flex items-start gap-1.5 min-w-0 cursor-pointer"
                  >
                    <ParkingSquare className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        Guardado: {parkedVehicle.streetLabel}
                      </span>
                      {parkedAgoText && (
                        <span className="block text-[11px] font-normal text-indigo-200/80 truncate">
                          {parkedAgoText}
                        </span>
                      )}
                    </span>
                  </button>
                  <div className="flex items-center justify-end gap-1.5 flex-wrap">
                    <DirectionsLink
                      lat={parkedVehicle.lat}
                      lng={parkedVehicle.lng}
                      className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white font-semibold text-[11px]"
                    />
                    {onParkHere && (
                      <button
                        type="button"
                        onClick={onParkHere}
                        className="px-2 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold text-[11px] cursor-pointer hover:bg-zinc-700"
                      >
                        Actualizar
                      </button>
                    )}
                    {onClearParked && (
                      <button
                        type="button"
                        onClick={onClearParked}
                        className="p-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-rose-300 cursor-pointer"
                        title="Ya salí"
                        aria-label="Ya salí"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                onParkHere && (
                  <button
                    type="button"
                    onClick={onParkHere}
                    className="w-full py-1.5 px-3 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ParkingSquare className="w-4 h-4" /> Estacioné acá (guardar ubicación)
                  </button>
                )
              )}
            </div>
          )}

          <p className="text-xs text-zinc-400">
            ⚠️ Tocá los íconos del mapa (🚌, ♿, 🚕, 🚑, ⏱️ P$) para ver detalles. La cartelería física siempre manda.
          </p>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-zinc-500">v{__BUILD_ID__}</span>
            <ReportButton data={data} />
          </div>
        </div>
      </div>
    </div>
  );
}
