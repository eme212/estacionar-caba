import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type {
  AllowedAlternative,
  BusStopNearby,
  HospitalNearby,
  MotoBayNearby,
  NearbyGeoFeature,
  RampNearby,
  TaxiStopNearby,
  VehicleType,
} from '@estacionar-caba/shared';
import type { GeoPosition, LocationMode } from '../hooks/useGeolocation';
import type { ParkedRecord } from '../hooks/useParkedVehicle';

export interface MapLayerVisibility {
  busStops: boolean;
  ramps: boolean;
  hospitals: boolean;
  taxis: boolean;
}

interface ParkingMapProps {
  position: GeoPosition;
  mode: LocationMode;
  vehicle: VehicleType;
  layers: MapLayerVisibility;
  nearbySegments: {
    type: 'FeatureCollection';
    features: NearbyGeoFeature[];
  } | null;
  nearestAllowedAlternative: AllowedAlternative | null;
  parkedVehicle: ParkedRecord | null;
  nearbyMotoBays: MotoBayNearby[];
  nearbyBusStops: BusStopNearby[];
  nearbyTaxiStops: TaxiStopNearby[];
  nearbyRamps: RampNearby[];
  nearbyHospitals: HospitalNearby[];
  recenterSignal: number;
  onMapPick: (lat: number, lng: number) => void;
}

const OSM_RASTER_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-layer',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
      paint: {
        'raster-saturation': -0.35,
        'raster-brightness-max': 0.86,
        'raster-contrast': 0.12,
      },
    },
  ],
};

function makePointBadge(
  html: string,
  title: string,
  className: string
): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  el.title = title;
  return el;
}

function getSegmentMidpoint(coords: [number, number][][]): [number, number] | null {
  const firstLine = coords[0];
  if (!firstLine || firstLine.length === 0) return null;
  return firstLine[Math.floor(firstLine.length / 2)];
}

export function ParkingMap({
  position,
  mode,
  vehicle,
  layers,
  nearbySegments,
  nearestAllowedAlternative,
  parkedVehicle,
  nearbyMotoBays,
  nearbyBusStops,
  nearbyTaxiStops,
  nearbyRamps,
  nearbyHospitals,
  recenterSignal,
  onMapPick,
}: ParkingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const overlayMarkersRef = useRef<maplibregl.Marker[]>([]);
  const loadedRef = useRef(false);
  const onMapPickRef = useRef(onMapPick);
  onMapPickRef.current = onMapPick;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_RASTER_STYLE,
      center: [position.lng, position.lat],
      zoom: 17.2,
      pitch: 0,
      attributionControl: false,
    });

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');

    const el = document.createElement('div');
    el.className = 'relative w-6 h-6';
    el.innerHTML = `
      <span class="gps-pulse-ring absolute left-1/2 top-1/2 w-10 h-10 rounded-full bg-blue-500/35 border border-blue-400/50 pointer-events-none"></span>
      <span class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-lg"></span>
    `;

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([position.lng, position.lat])
      .addTo(map);

    map.on('load', () => {
      loadedRef.current = true;

      map.addSource('parking-segments', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      // Halo de fondo para resaltar la calle sobre OpenStreetMap
      map.addLayer({
        id: 'parking-segments-glow',
        type: 'line',
        source: 'parking-segments',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-width': 11,
          'line-opacity': 0.32,
          'line-color': [
            'match',
            ['get', 'status'],
            'ALLOWED',
            '#10b981',
            'METERED',
            '#a855f7',
            'CONDITIONAL',
            '#f59e0b',
            'FORBIDDEN',
            '#ef4444',
            '#94a3b8',
          ],
        },
      });

      // Línea principal por estado
      map.addLayer({
        id: 'parking-segments-line',
        type: 'line',
        source: 'parking-segments',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-width': 5.5,
          'line-opacity': 0.96,
          'line-color': [
            'match',
            ['get', 'status'],
            'ALLOWED',
            '#059669',
            'METERED',
            '#9333ea',
            'CONDITIONAL',
            '#d97706',
            'FORBIDDEN',
            '#dc2626',
            '#64748b',
          ],
        },
      });

      // Línea punteada blanca sobre parquímetros (parking con tiempo) para distinguirlos al instante
      map.addLayer({
        id: 'parking-segments-metered-dash',
        type: 'line',
        source: 'parking-segments',
        filter: ['==', ['get', 'isMetered'], true],
        layout: {
          'line-cap': 'butt',
          'line-join': 'round',
        },
        paint: {
          'line-width': 2.5,
          'line-dasharray': [2, 2],
          'line-color': '#f5d0fe',
          'line-opacity': 0.95,
        },
      });
    });

    map.on('click', (e) => {
      if (modeRef.current === 'sim') {
        onMapPickRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    mapRef.current = map;
    userMarkerRef.current = marker;

    return () => {
      overlayMarkersRef.current.forEach((m) => m.remove());
      overlayMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      loadedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = userMarkerRef.current;
    if (!map || !marker) return;

    marker.setLngLat([position.lng, position.lat]);
    map.easeTo({
      center: [position.lng, position.lat],
      duration: 450,
    });
  }, [position.lat, position.lng, recenterSignal]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (loadedRef.current) {
      const segSource = map.getSource('parking-segments') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (segSource) {
        segSource.setData(
          (nearbySegments ?? {
            type: 'FeatureCollection',
            features: [],
          }) as GeoJSON.GeoJSON
        );
      }
    }

    // Limpiar marcadores previos
    overlayMarkersRef.current.forEach((m) => m.remove());
    overlayMarkersRef.current = [];

    const addMarker = (
      coords: [number, number],
      el: HTMLElement,
      popupHtml?: string
    ) => {
      const m = new maplibregl.Marker({ element: el }).setLngLat(coords);
      if (popupHtml) {
        m.setPopup(
          new maplibregl.Popup({ offset: 14, closeButton: false }).setHTML(
            popupHtml
          )
        );
      }
      m.addTo(map);
      overlayMarkersRef.current.push(m);
    };

    // 1. Badges de Parquímetro / Parking con tiempo sobre tramos tarifados cercanos
    const meteredKeys = new Set<string>();
    for (const f of nearbySegments?.features ?? []) {
      if (!f.properties.isMetered) continue;
      const key = `${f.properties.streetName}|${f.properties.addressRange}`;
      if (meteredKeys.has(key)) continue;
      meteredKeys.add(key);

      const mid = getSegmentMidpoint(f.geometry.coordinates);
      if (!mid) continue;

      const isActiveNow = f.properties.status === 'METERED';
      const el = makePointBadge(
        `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-extrabold shadow-md border ${
          isActiveNow
            ? 'bg-purple-600 text-white border-purple-200'
            : 'bg-emerald-700 text-white border-purple-300'
        }">⏱️ P$</span>`,
        `Parquímetro: ${f.properties.streetName} ${f.properties.addressRange}`,
        'cursor-pointer'
      );
      addMarker(
        mid,
        el,
        `<div style="color:#111;font-size:12px;"><strong>Parquímetro (con tiempo)</strong><br/>${f.properties.streetName} ${f.properties.addressRange}<br/>Lun–Vie 08–20 hs · Sáb 08–13 hs</div>`
      );
    }

    // 2. Paradas de colectivos
    if (layers.busStops) {
      for (const b of nearbyBusStops) {
        const linesLabel = b.lines.slice(0, 3).join('·');
        const el = makePointBadge(
          `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-sky-600 text-white border-2 border-white text-[11px] font-bold shadow-md">🚌${linesLabel ? ` <span>${linesLabel}</span>` : ''}</span>`,
          `Parada colectivo: ${b.address}`,
          'cursor-pointer'
        );
        addMarker(
          b.coords,
          el,
          `<div style="color:#111;font-size:12px;"><strong>🚌 Parada de Colectivo</strong><br/>${b.address}<br/>Líneas: ${b.lines.join(', ') || 'S/D'}<br/><em>Prohibido estacionar (${b.distanceMeters} m)</em></div>`
        );
      }
    }

    // 3. Paradas de taxis
    if (layers.taxis) {
      for (const t of nearbyTaxiStops) {
        const el = makePointBadge(
          `<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-yellow-400 text-zinc-950 border-2 border-zinc-900 text-xs font-extrabold shadow-md">🚕</span>`,
          `Parada de taxis: ${t.address}`,
          'cursor-pointer'
        );
        addMarker(
          t.coords,
          el,
          `<div style="color:#111;font-size:12px;"><strong>🚕 Parada de Taxis</strong><br/>${t.address}<br/><em>Espacio reservado (${t.distanceMeters} m)</em></div>`
        );
      }
    }

    // 4. Rampas de accesibilidad / vados
    if (layers.ramps) {
      for (const r of nearbyRamps) {
        const el = makePointBadge(
          `<span class="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white border border-white text-[11px] font-bold shadow">♿</span>`,
          `Rampa accesible / vado (${r.distanceMeters} m)`,
          'cursor-pointer'
        );
        addMarker(
          r.coords,
          el,
          `<div style="color:#111;font-size:12px;"><strong>♿ Rampa / Vado Accesible</strong><br/>Prohibido obstruir (${r.distanceMeters} m)</div>`
        );
      }
    }

    // 5. Hospitales / espacios de ambulancias
    if (layers.hospitals) {
      for (const h of nearbyHospitals) {
        const el = makePointBadge(
          `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-600 text-white border-2 border-white text-xs font-extrabold shadow-lg">🚑 Hosp.</span>`,
          `${h.name} (${h.address})`,
          'cursor-pointer'
        );
        addMarker(
          h.coords,
          el,
          `<div style="color:#111;font-size:12px;"><strong>🚑 ${h.name}</strong><br/>${h.address}<br/><em>Zona hospital / ambulancias (${h.distanceMeters} m)</em></div>`
        );
      }
    }

    // 6. Estacionamientos de motos
    if (vehicle === 'moto') {
      for (const mb of nearbyMotoBays) {
        const el = makePointBadge(
          `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-cyan-500 text-zinc-950 border-2 border-white text-xs font-extrabold shadow-md">🏍️ M</span>`,
          `Estacionamiento motos: ${mb.street}`,
          'cursor-pointer'
        );
        addMarker(
          mb.coords,
          el,
          `<div style="color:#111;font-size:12px;"><strong>🏍️ Estacionamiento Motos</strong><br/>${mb.street}<br/>${mb.address}<br/><em>${mb.notes} (${mb.distanceMeters} m)</em></div>`
        );
      }
    }

    // 7. Alternativa permitida más cercana
    if (nearestAllowedAlternative) {
      const alt = nearestAllowedAlternative;
      const el = makePointBadge(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-zinc-950 border-2 border-white text-xs font-extrabold shadow-lg">💡 ${Math.round(alt.distanceMeters)} m</span>`,
        `Alternativa cercana: ${alt.streetName} ${alt.addressRange}`,
        'cursor-pointer'
      );
      addMarker(
        alt.coords,
        el,
        `<div style="color:#111;font-size:12px;"><strong>💡 Alternativa cercana</strong><br/>${alt.streetName} ${alt.addressRange}<br/>Mano ${alt.side} (${alt.parity}) · ${Math.round(alt.distanceMeters)} m</div>`
      );
    }

    // 8. Vehículo estacionado guardado
    if (parkedVehicle) {
      const el = makePointBadge(
        `<span class="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-indigo-600 text-white border-2 border-white text-xs font-extrabold shadow-xl">🅿️ Mi ${parkedVehicle.vehicle === 'moto' ? 'moto' : 'vehículo'}</span>`,
        `Estacionado en ${parkedVehicle.streetLabel}`,
        'cursor-pointer'
      );
      addMarker(
        [parkedVehicle.lng, parkedVehicle.lat],
        el,
        `<div style="color:#111;font-size:12px;"><strong>🅿️ Tu vehículo está acá</strong><br/>${parkedVehicle.streetLabel}${parkedVehicle.note ? `<br/><em>${parkedVehicle.note}</em>` : ''}</div>`
      );
    }
  }, [
    nearbySegments,
    nearestAllowedAlternative,
    parkedVehicle,
    nearbyMotoBays,
    nearbyBusStops,
    nearbyTaxiStops,
    nearbyRamps,
    nearbyHospitals,
    vehicle,
    layers,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const id = setTimeout(() => map.resize(), 120);
    return () => clearTimeout(id);
  });

  return (
    <div
      ref={containerRef}
      className={`w-full h-full ${mode === 'sim' ? 'cursor-crosshair' : ''}`}
    />
  );
}
