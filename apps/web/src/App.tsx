import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  Bike,
  Car,
  ChevronDown,
  Crosshair,
  LayoutPanelTop,
  Map as MapIcon,
  Navigation,
} from 'lucide-react';
import type {
  AllowedAlternative,
  GeocodeResult,
  ParkingCheckResponse,
  VehicleType,
} from '@estacionar-caba/shared';
import { AddressSearch } from './components/AddressSearch';
import { LegalDisclaimerModal } from './components/LegalDisclaimerModal';
import type { MapLayerVisibility } from './components/ParkingMap';
import { StatusCard } from './components/StatusCards';
import { UpdateToast } from './components/UpdateToast';
import { useGeolocation } from './hooks/useGeolocation';
import { useParkedVehicle } from './hooks/useParkedVehicle';
import {
  getBuenosAiresPickerBounds,
  parseBuenosAiresDateTimeLocal,
} from './lib/time';

const ParkingMap = lazy(() =>
  import('./components/ParkingMap').then((m) => ({ default: m.ParkingMap }))
);

type LayoutMode = 'floating' | 'hero';
type TimePreset =
  | 'now'
  | 'today_21'
  | 'tomorrow_08'
  | 'weekday_day'
  | 'weekday_night'
  | 'weekend'
  | 'custom';

const STATIC_TIME_PRESET_ISO: Record<
  'weekday_day' | 'weekday_night' | 'weekend',
  string
> = {
  weekday_day: '2026-05-12T15:30:00-03:00',
  weekday_night: '2026-05-12T22:00:00-03:00',
  weekend: '2026-05-16T15:30:00-03:00',
};

const CABA_PRESETS = [
  { label: 'Parquímetro (Alvear)', lat: -34.590907, lng: -58.384079 },
  { label: 'Av. Corrientes', lat: -34.60395, lng: -58.41095 },
  { label: 'Hosp. Gutiérrez', lat: -34.594191, lng: -58.412073 },
  { label: 'Palermo (Gorriti)', lat: -34.58895, lng: -58.43025 },
  { label: 'Microcentro (Motos)', lat: -34.6072, lng: -58.3818 },
];

export function App() {
  const { mode, position, error, setSimulatedPosition, requestGps } =
    useGeolocation();
  const { parked, markParkedHere, clearParked } = useParkedVehicle();
  const [vehicle, setVehicle] = useState<VehicleType>('car');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('floating');
  const [timePreset, setTimePreset] = useState<TimePreset>('now');
  const [customDateTime, setCustomDateTime] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [layers, setLayers] = useState<MapLayerVisibility>({
    busStops: true,
    ramps: true,
    hospitals: true,
    taxis: true,
  });
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [cardExpanded, setCardExpanded] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );
  const [presetsOpen, setPresetsOpen] = useState(false);
  const presetsRef = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<ParkingCheckResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--card-h',
      cardExpanded ? '72dvh' : '18dvh'
    );
  }, [cardExpanded]);

  useEffect(() => {
    if (!presetsOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (presetsRef.current && !presetsRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresetsOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [presetsOpen]);

  useEffect(() => {
    const refreshNow = () => setNowMs(Date.now());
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
  }, []);

  const baBounds = useMemo(
    () => getBuenosAiresPickerBounds(new Date(nowMs)),
    [nowMs]
  );

  useEffect(() => {
    if (timePreset === 'today_21' && !baBounds.canSelectToday21) {
      setTimePreset('now');
    }
  }, [timePreset, baBounds.canSelectToday21]);

  const simulatedAtIso = useMemo(() => {
    switch (timePreset) {
      case 'now':
        return null;
      case 'today_21':
        return `${baBounds.todayDateKey}T21:00:00-03:00`;
      case 'tomorrow_08':
        return `${baBounds.tomorrowDateKey}T08:00:00-03:00`;
      case 'weekday_day':
      case 'weekday_night':
      case 'weekend':
        return STATIC_TIME_PRESET_ISO[timePreset];
      case 'custom':
        return parseBuenosAiresDateTimeLocal(customDateTime);
    }
  }, [timePreset, baBounds.todayDateKey, baBounds.tomorrowDateKey, customDateTime]);

  const handleTimePresetChange = (next: TimePreset) => {
    setTimePreset(next);
    if (next === 'custom') {
      const parsed = parseBuenosAiresDateTimeLocal(customDateTime);
      if (
        !parsed ||
        customDateTime < baBounds.min ||
        customDateTime > baBounds.max
      ) {
        setCustomDateTime(baBounds.min);
      }
    }
  };

  const fetchParking = useCallback(async () => {
    if (timePreset === 'custom' && !simulatedAtIso) return;

    setLoading(true);
    setApiError(null);
    try {
      const qs = new URLSearchParams({
        lat: position.lat.toFixed(4),
        lng: position.lng.toFixed(4),
        vehicle,
        radius: '150',
      });
      if (simulatedAtIso) {
        const atDate = new Date(simulatedAtIso);
        if (!Number.isNaN(atDate.getTime())) {
          atDate.setSeconds(0, 0);
          qs.set('at', atDate.toISOString());
        } else {
          qs.set('at', simulatedAtIso);
        }
      }

      const res = await fetch(`/api/parking/check?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: ParkingCheckResponse = await res.json();
      setData(json);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Error consultando el servidor'
      );
    } finally {
      setLoading(false);
    }
  }, [position.lat, position.lng, vehicle, timePreset, simulatedAtIso]);

  useEffect(() => {
    fetchParking();
  }, [fetchParking]);

  const toggleLayer = (key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectAddress = (result: GeocodeResult) => {
    setSimulatedPosition(result.lat, result.lng);
  };

  const handleSelectAlternative = (alt: AllowedAlternative) => {
    setSimulatedPosition(alt.coords[1], alt.coords[0]);
  };

  const stopClickAndPointer = {
    onClick: (e: ReactMouseEvent) => e.stopPropagation(),
    onPointerDown: (e: ReactPointerEvent) => e.stopPropagation(),
  };

  const stopAllPointer = {
    ...stopClickAndPointer,
    onMouseDown: (e: ReactMouseEvent) => e.stopPropagation(),
  };

  const streetHeader = data?.primarySide
    ? `${data.primarySide.streetName} ${data.primarySide.addressRange}`
    : 'Buscando cuadra...';

  return (
    <div className="h-full w-full flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Top Bar / Hero Mode */}
      {layoutMode === 'hero' && (
        <div className="shrink-0 z-20">
          <div className="px-3 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setVehicle('car')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  vehicle === 'car'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                <Car className="w-3.5 h-3.5" /> Auto / Trafic
              </button>
              <button
                onClick={() => setVehicle('moto')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  vehicle === 'moto'
                    ? 'bg-cyan-400 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                <Bike className="w-3.5 h-3.5" /> Moto
              </button>
            </div>

            <button
              onClick={() => setLayoutMode('floating')}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-1 cursor-pointer"
              title="Cambiar a Mapa Fullscreen"
            >
              <MapIcon className="w-3.5 h-3.5" /> Mapa Full
            </button>
          </div>
          <StatusCard
            data={data}
            loading={loading}
            accuracy={mode === 'gps' ? position.accuracy : null}
            variant="hero"
            parkedVehicle={parked}
            simulatedAtIso={simulatedAtIso}
            onJumpToCaba={() => setSimulatedPosition(-34.590907, -58.384079)}
            onSelectAlternative={handleSelectAlternative}
          />
        </div>
      )}

      {/* Map Container */}
      <div
        className={`relative flex-1 min-h-0 ${
          layoutMode === 'floating'
            ? `layout-floating ${cardExpanded ? 'card-expanded' : ''}`
            : 'layout-hero'
        }`}
      >
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-400 text-sm">
              Cargando mapa…
            </div>
          }
        >
          <ParkingMap
            position={position}
            mode={mode}
            vehicle={vehicle}
            hasSidePanel={layoutMode === 'floating'}
            layers={layers}
            nearbySegments={data?.nearbySegments ?? null}
            nearestAllowedAlternative={data?.nearestAllowedAlternative ?? null}
            parkedVehicle={parked}
            nearbyMotoBays={data?.nearbyMotoBays ?? []}
            nearbyBusStops={data?.nearbyBusStops ?? []}
            nearbyTaxiStops={data?.nearbyTaxiStops ?? []}
            nearbyRamps={data?.nearbyRamps ?? []}
            nearbyHospitals={data?.nearbyHospitals ?? []}
            recenterSignal={recenterSignal}
            onMapPick={setSimulatedPosition}
          />
        </Suspense>

        {/* Floating Left Column (Desktop md+) / Top Controls + Bottom Card (Mobile < md) */}
        {layoutMode === 'floating' && (
          <div className="floating-left-col absolute inset-3 z-10 pointer-events-none flex flex-col justify-between gap-2 md:right-auto md:w-[380px]">
            {/* Top Block */}
            <div className="relative z-20 shrink-0 flex flex-col gap-2 pointer-events-none">
              <div
                {...stopClickAndPointer}
                className="pointer-events-auto bg-zinc-900/92 backdrop-blur-md border border-zinc-700/80 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-zinc-100 truncate">
                    {streetHeader}
                  </div>
                  <div className="text-xs text-zinc-400 flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        mode === 'gps' ? 'bg-emerald-400' : 'bg-sky-400'
                      }`}
                    />
                    <span className="truncate">
                      {mode === 'gps'
                        ? `GPS en vivo ${position.accuracy ? `(±${Math.round(position.accuracy)} m)` : ''}`
                        : 'Modo simular (tocá el mapa)'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setVehicle(vehicle === 'car' ? 'moto' : 'car')}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-800 border border-zinc-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-zinc-700"
                  >
                    {vehicle === 'car' ? (
                      <>
                        <Car className="w-3.5 h-3.5 text-emerald-400" /> Auto/Trafic
                      </>
                    ) : (
                      <>
                        <Bike className="w-3.5 h-3.5 text-cyan-400" /> Moto
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => setLayoutMode('hero')}
                    className="p-1.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer hover:bg-zinc-700"
                    title="Cambiar a Vista Semáforo"
                  >
                    <LayoutPanelTop className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Buscador de dirección USIG CABA */}
              <AddressSearch onSelect={handleSelectAddress} />

              {/* Mode, Time & Layer Toggles */}
              <div
                {...stopClickAndPointer}
                className="pointer-events-auto flex max-md:flex-nowrap md:flex-wrap overflow-x-auto no-scrollbar snap-x snap-mandatory max-md:pb-1 items-center gap-1.5"
              >
                <button
                  onClick={() =>
                    mode === 'gps'
                      ? setSimulatedPosition(position.lat, position.lng)
                      : requestGps()
                  }
                  className={`snap-start shrink-0 whitespace-nowrap text-xs font-semibold px-2.5 py-1 rounded-full border cursor-pointer flex items-center gap-1 ${
                    mode === 'gps'
                      ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-300'
                      : 'bg-sky-950/90 border-sky-500/60 text-sky-300'
                  }`}
                >
                  <Navigation className="w-3 h-3" />
                  {mode === 'gps' ? 'GPS Activo (Simular)' : 'Volver a GPS Real'}
                </button>

                <select
                  value={timePreset}
                  onChange={(e) =>
                    handleTimePresetChange(e.target.value as TimePreset)
                  }
                  className="snap-start shrink-0 text-xs font-medium px-2.5 py-1 rounded-full bg-zinc-900/90 border border-zinc-700 text-zinc-200 cursor-pointer"
                  aria-label="Horario de consulta"
                >
                  <option value="now">Hora actual</option>
                  {baBounds.canSelectToday21 && (
                    <option value="today_21">Hoy 21:00</option>
                  )}
                  <option value="tomorrow_08">Mañana 08:00</option>
                  <option value="weekday_day">Simular: Mar 15:30 hs</option>
                  <option value="weekday_night">Simular: Mar 22:00 hs</option>
                  <option value="weekend">Simular: Sáb 15:30 hs</option>
                  <option value="custom">Elegir día y hora</option>
                </select>

                <button
                  onClick={() => toggleLayer('busStops')}
                  className={`snap-start shrink-0 whitespace-nowrap text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                    layers.busStops
                      ? 'bg-sky-950/90 border-sky-500/70 text-sky-200'
                      : 'bg-zinc-900/80 border-zinc-700 text-zinc-400'
                  }`}
                >
                  🚌 Colectivos
                </button>
                <button
                  onClick={() => toggleLayer('ramps')}
                  className={`snap-start shrink-0 whitespace-nowrap text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                    layers.ramps
                      ? 'bg-blue-950/90 border-blue-500/70 text-blue-200'
                      : 'bg-zinc-900/80 border-zinc-700 text-zinc-400'
                  }`}
                >
                  ♿ Rampas
                </button>
                <button
                  onClick={() => toggleLayer('hospitals')}
                  className={`snap-start shrink-0 whitespace-nowrap text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                    layers.hospitals
                      ? 'bg-red-950/90 border-red-500/70 text-red-200'
                      : 'bg-zinc-900/80 border-zinc-700 text-zinc-400'
                  }`}
                >
                  🚑 Hospitales
                </button>
                <button
                  onClick={() => toggleLayer('taxis')}
                  className={`snap-start shrink-0 whitespace-nowrap text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                    layers.taxis
                      ? 'bg-yellow-950/90 border-yellow-500/70 text-yellow-200'
                      : 'bg-zinc-900/80 border-zinc-700 text-zinc-400'
                  }`}
                >
                  🚕 Taxis
                </button>
              </div>

              {timePreset === 'custom' && (
                <div
                  {...stopClickAndPointer}
                  className="pointer-events-auto flex items-center gap-2 bg-zinc-900/92 backdrop-blur-md border border-zinc-700/80 rounded-2xl px-3 py-1.5 shadow-lg w-fit max-w-full"
                >
                  <label
                    htmlFor="custom-datetime-input"
                    className="text-xs font-medium text-zinc-300 shrink-0 whitespace-nowrap"
                  >
                    Día y hora (Bs. As.):
                  </label>
                  <input
                    id="custom-datetime-input"
                    type="datetime-local"
                    value={customDateTime}
                    min={baBounds.min}
                    max={baBounds.max}
                    onChange={(e) => setCustomDateTime(e.target.value)}
                    className="min-w-0 flex-1 bg-zinc-800 border border-zinc-700 rounded-xl px-2.5 py-1 text-xs text-zinc-100 focus:outline-none focus:border-sky-500 [color-scheme:dark]"
                  />
                </div>
              )}

              {/* CABA Quick Presets */}
              {(mode === 'sim' || data?.overallStatus === 'OUTSIDE_CABA') && (
                <div
                  ref={presetsRef}
                  {...stopClickAndPointer}
                  className="pointer-events-auto relative w-fit"
                >
                  <button
                    type="button"
                    onClick={() => setPresetsOpen((prev) => !prev)}
                    aria-expanded={presetsOpen}
                    aria-haspopup="menu"
                    className="snap-start shrink-0 whitespace-nowrap text-xs font-semibold px-2.5 py-1 rounded-full bg-zinc-900/90 border border-zinc-700 text-zinc-200 hover:bg-zinc-800 cursor-pointer flex items-center gap-1"
                  >
                    📍 Pruebas CABA
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        presetsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {presetsOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 mt-1.5 w-56 rounded-2xl bg-zinc-900/95 backdrop-blur-md border border-zinc-700 shadow-2xl p-1.5 z-30 flex flex-col gap-0.5"
                    >
                      {CABA_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setSimulatedPosition(p.lat, p.lng);
                            setPresetsOpen(false);
                          }}
                          className="w-full text-left text-xs px-2.5 py-2 rounded-xl text-zinc-200 hover:bg-zinc-800 cursor-pointer flex items-center gap-1.5"
                        >
                          <span>📍</span>
                          <span>{p.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Color Legend (non-interactive pills, never passes clicks through to map) */}
              <div
                {...stopAllPointer}
                className="pointer-events-auto select-none cursor-default w-fit max-w-full flex max-md:flex-nowrap md:flex-wrap overflow-x-auto no-scrollbar snap-x snap-mandatory max-md:pb-1 items-center gap-1.5"
              >
                <span className="snap-start shrink-0 whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-zinc-950/85 border border-zinc-700 text-emerald-400 font-semibold">
                  ● Permitido
                </span>
                <span className="snap-start shrink-0 whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-zinc-950/85 border border-purple-500/60 text-purple-300 font-semibold">
                  ● Parquímetro (tiempo)
                </span>
                <span className="snap-start shrink-0 whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-zinc-950/85 border border-zinc-700 text-rose-400 font-semibold">
                  ● Prohibido
                </span>
              </div>
            </div>

            {/* Bottom Card pinned to bottom of 380px column on desktop / bottom sheet on mobile */}
            <div className="relative z-10 min-h-0 flex flex-col justify-end pointer-events-none">
              <div
                {...stopAllPointer}
                className={`pointer-events-auto w-full max-w-md mx-auto md:max-w-none md:mx-0 max-h-full overflow-y-auto rounded-3xl md:rounded-2xl ${
                  cardExpanded ? 'max-md:max-h-[72dvh]' : 'max-md:max-h-[18dvh]'
                }`}
              >
                <StatusCard
                  data={data}
                  loading={loading}
                  accuracy={mode === 'gps' ? position.accuracy : null}
                  variant="floating"
                  parkedVehicle={parked}
                  simulatedAtIso={simulatedAtIso}
                  expanded={cardExpanded}
                  onToggle={() => setCardExpanded((prev) => !prev)}
                  onJumpToCaba={() => setSimulatedPosition(-34.590907, -58.384079)}
                  onSelectAlternative={handleSelectAlternative}
                  onParkHere={() => markParkedHere(position.lat, position.lng, data)}
                  onGoToParked={() =>
                    parked && setSimulatedPosition(parked.lat, parked.lng)
                  }
                  onClearParked={clearParked}
                />
              </div>
            </div>
          </div>
        )}

        {/* Recenter Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setRecenterSignal((s) => s + 1);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className={`absolute z-10 w-10 h-10 rounded-full bg-zinc-900/90 border border-zinc-700 text-zinc-100 flex items-center justify-center shadow-lg cursor-pointer hover:bg-zinc-800 ${
            layoutMode === 'floating'
              ? `right-14 bottom-[calc(var(--card-h)+1.5rem)] md:bottom-3 md:right-3 ${
                  cardExpanded ? 'max-md:hidden' : ''
                }`
              : 'right-3 bottom-24'
          }`}
          title="Centrar mapa"
        >
          <Crosshair className="w-5 h-5" />
        </button>

        {/* Error Toast */}
        {(error || apiError) && (
          <div
            {...stopAllPointer}
            className={`pointer-events-auto absolute left-3 right-16 bottom-[calc(var(--card-h)+5.25rem)] z-10 bg-amber-950/90 border border-amber-700 text-amber-200 text-xs px-3 py-2 rounded-xl shadow-lg ${
              layoutMode === 'floating'
                ? 'md:left-[404px] md:right-auto md:max-w-sm md:bottom-3'
                : 'md:bottom-24'
            }`}
          >
            {error || apiError}
          </div>
        )}
      </div>
      <UpdateToast />
      <LegalDisclaimerModal />
    </div>
  );
}

export default App;
