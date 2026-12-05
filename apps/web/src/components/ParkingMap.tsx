import { useCallback, useEffect, useRef } from 'react';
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
import { STATUS_COLORS } from '../statusColors';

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
  hasSidePanel?: boolean;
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

// Estilos disponibles: positron (claro), liberty (colorido), bright, dark, fiord
const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

function makePointBadge(
  badgeText: string,
  title: string,
  badgeClassName: string
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'cursor-pointer';
  wrapper.title = title;

  const badge = document.createElement('span');
  badge.className = badgeClassName;
  badge.textContent = badgeText;
  wrapper.appendChild(badge);
  return wrapper;
}

function createPopupContent(
  title: string,
  lines: string[],
  detail?: string | null
): HTMLElement {
  const container = document.createElement('div');
  container.className = 'parking-popup-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'parking-popup-title';
  titleEl.textContent = title;
  container.appendChild(titleEl);

  for (const line of lines) {
    if (!line) continue;
    const lineEl = document.createElement('div');
    lineEl.className = 'parking-popup-line';
    lineEl.textContent = line;
    container.appendChild(lineEl);
  }

  if (detail) {
    const detailEl = document.createElement('div');
    detailEl.className = 'parking-popup-detail';
    detailEl.textContent = detail;
    container.appendChild(detailEl);
  }

  return container;
}

function getSegmentMidpoint(coords: [number, number][][]): [number, number] | null {
  const firstLine = coords[0];
  if (!firstLine || firstLine.length === 0) return null;
  return firstLine[Math.floor(firstLine.length / 2)];
}

function getMapPadding(hasSidePanel: boolean): maplibregl.PaddingOptions {
  return {
    left: hasSidePanel && window.innerWidth >= 768 ? 380 : 0,
    right: 0,
    top: 0,
    bottom: 0,
  };
}

function getAttributionPosition(hasSidePanel: boolean): 'bottom-left' | 'bottom-right' {
  return hasSidePanel && window.innerWidth >= 768 ? 'bottom-right' : 'bottom-left';
}

function collapseMobileAttribution(container: HTMLElement | null) {
  if (window.innerWidth >= 768) return;
  requestAnimationFrame(() => {
    const attribEl = container?.querySelector('.maplibregl-ctrl-attrib');
    if (attribEl) {
      attribEl.classList.add('maplibregl-compact');
      attribEl.classList.remove('maplibregl-compact-show');
      attribEl.removeAttribute('open');
    }
  });
}

export function ParkingMap({
  position,
  mode,
  vehicle,
  hasSidePanel = true,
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
  const attribControlRef = useRef<maplibregl.AttributionControl | null>(null);
  const attribPosRef = useRef<'bottom-left' | 'bottom-right' | null>(null);
  const overlayMarkersRef = useRef<maplibregl.Marker[]>([]);
  const meteredMarkersRef = useRef<maplibregl.Marker[]>([]);
  const meteredSegmentsRef = useRef<ParkingMapProps['nearbySegments']>(null);
  const loadedRef = useRef(false);
  const latestSegmentsRef = useRef(nearbySegments);
  latestSegmentsRef.current = nearbySegments;
  const onMapPickRef = useRef(onMapPick);
  onMapPickRef.current = onMapPick;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const hasSidePanelRef = useRef(hasSidePanel);
  hasSidePanelRef.current = hasSidePanel;

  const syncAttributionPosition = useCallback((sidePanel: boolean) => {
    const map = mapRef.current;
    const attribControl = attribControlRef.current;
    if (!map || !attribControl) return;
    const desired = getAttributionPosition(sidePanel);
    if (attribPosRef.current !== desired) {
      map.removeControl(attribControl);
      map.addControl(attribControl, desired);
      attribPosRef.current = desired;
      collapseMobileAttribution(containerRef.current);
    }
  }, []);

  const redrawMetered = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    if (map.getZoom() < 17) {
      meteredMarkersRef.current.forEach((m) => m.remove());
      meteredMarkersRef.current = [];
      meteredSegmentsRef.current = null;
      return;
    }

    const segments = latestSegmentsRef.current;
    if (meteredMarkersRef.current.length > 0 && meteredSegmentsRef.current === segments) {
      return;
    }

    meteredMarkersRef.current.forEach((m) => m.remove());
    meteredMarkersRef.current = [];
    meteredSegmentsRef.current = segments;

    const meteredKeys = new Set<string>();
    for (const f of segments?.features ?? []) {
      if (!f.properties.isMetered) continue;
      const key = `${f.properties.streetName}|${f.properties.addressRange}`;
      if (meteredKeys.has(key)) continue;
      meteredKeys.add(key);

      const mid = getSegmentMidpoint(f.geometry.coordinates);
      if (!mid) continue;

      const isActiveNow = f.properties.status === 'METERED';
      const el = makePointBadge(
        '⏱️ P$',
        `Parquímetro: ${f.properties.streetName} ${f.properties.addressRange}`,
        `inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-extrabold shadow-md border ${
          isActiveNow
            ? 'bg-purple-600 text-white border-purple-200'
            : 'bg-emerald-700 text-white border-purple-300'
        }`
      );
      const isEstimatedBarrio = f.properties.meteredSource === 'barrio';
      const popupLines = [`${f.properties.streetName} ${f.properties.addressRange}`];
      if (isEstimatedBarrio) {
        popupLines.push('Zona medida (estimada)');
      }
      const popupDetail = isEstimatedBarrio
        ? 'Lun–Vie 08–20 hs · Sáb 08–13 hs · Este barrio pasó a estacionamiento medido en 2025; confirmá con el cartel o la app oficial'
        : 'Lun–Vie 08–20 hs · Sáb 08–13 hs';

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat(mid)
        .setPopup(
          new maplibregl.Popup({
            offset: 14,
            closeButton: false,
            className: 'parking-popup',
          }).setDOMContent(
            createPopupContent(
              'Parquímetro (con tiempo)',
              popupLines,
              popupDetail
            )
          )
        )
        .addTo(map);
      meteredMarkersRef.current.push(marker);
    }
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: [position.lng, position.lat],
      zoom: 17.2,
      pitch: 0,
      attributionControl: false,
    });
    map.jumpTo({
      center: [position.lng, position.lat],
      zoom: 17.2,
      padding: getMapPadding(hasSidePanelRef.current),
    });

    const attribControl = new maplibregl.AttributionControl({ compact: true });
    const initialAttribPos = getAttributionPosition(hasSidePanelRef.current);
    attribControlRef.current = attribControl;
    attribPosRef.current = initialAttribPos;

    map.addControl(attribControl, initialAttribPos);
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'bottom-right'
    );

    const el = document.createElement('div');
    el.className = 'relative w-6 h-6';
    const pulseRing = document.createElement('span');
    pulseRing.className =
      'gps-pulse-ring absolute left-1/2 top-1/2 w-10 h-10 rounded-full bg-blue-500/35 border border-blue-400/50 pointer-events-none';
    const centerDot = document.createElement('span');
    centerDot.className =
      'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-lg';
    el.append(pulseRing, centerDot);

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([position.lng, position.lat])
      .addTo(map);

    map.on('load', () => {
      loadedRef.current = true;
      collapseMobileAttribution(containerRef.current);

      map.addSource('parking-segments', {
        type: 'geojson',
        data: (latestSegmentsRef.current ?? {
          type: 'FeatureCollection',
          features: [],
        }) as GeoJSON.GeoJSON,
      });

      const firstSymbolId = map
        .getStyle()
        .layers?.find((l) => l.type === 'symbol')?.id;

      const statusColorMatch: maplibregl.ExpressionSpecification = [
        'match',
        ['get', 'status'],
        'ALLOWED',
        STATUS_COLORS.ALLOWED,
        'METERED',
        STATUS_COLORS.METERED,
        'CONDITIONAL',
        STATUS_COLORS.CONDITIONAL,
        'FORBIDDEN',
        STATUS_COLORS.FORBIDDEN,
        STATUS_COLORS.OUTSIDE_CABA,
      ];

      // Halo de fondo para resaltar la calle debajo de las etiquetas del mapa vectorial
      map.addLayer(
        {
          id: 'parking-segments-glow',
          type: 'line',
          source: 'parking-segments',
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              5,
              16,
              9,
              18,
              16,
            ],
            'line-opacity': 0.32,
            'line-color': statusColorMatch,
          },
        },
        firstSymbolId
      );

      // Línea principal por estado
      map.addLayer(
        {
          id: 'parking-segments-line',
          type: 'line',
          source: 'parking-segments',
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              2,
              16,
              4,
              18,
              8,
            ],
            'line-opacity': 0.96,
            'line-color': statusColorMatch,
          },
        },
        firstSymbolId
      );

      // Línea punteada blanca sobre parquímetros (parking con tiempo) para distinguirlos al instante
      map.addLayer(
        {
          id: 'parking-segments-metered-dash',
          type: 'line',
          source: 'parking-segments',
          filter: ['==', ['get', 'isMetered'], true],
          layout: {
            'line-cap': 'butt',
            'line-join': 'round',
          },
          paint: {
            'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1, 18, 3],
            'line-dasharray': [2, 2],
            'line-color': '#f5d0fe',
            'line-opacity': 0.95,
          },
        },
        firstSymbolId
      );
    });

    map.on('click', (e) => {
      const target = e.originalEvent?.target as HTMLElement | null;
      if (!target || target !== map.getCanvas()) return;
      if (target.closest('.maplibregl-marker, .maplibregl-popup, .maplibregl-ctrl')) return;
      if (modeRef.current === 'sim') {
        onMapPickRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    map.on('zoomend', redrawMetered);
    map.on('moveend', redrawMetered);

    const handleResize = () => {
      map.setPadding(getMapPadding(hasSidePanelRef.current));
      syncAttributionPosition(hasSidePanelRef.current);
    };
    window.addEventListener('resize', handleResize);

    mapRef.current = map;
    userMarkerRef.current = marker;

    return () => {
      window.removeEventListener('resize', handleResize);
      map.off('zoomend', redrawMetered);
      map.off('moveend', redrawMetered);
      overlayMarkersRef.current.forEach((m) => m.remove());
      overlayMarkersRef.current = [];
      meteredMarkersRef.current.forEach((m) => m.remove());
      meteredMarkersRef.current = [];
      meteredSegmentsRef.current = null;
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      attribControlRef.current = null;
      attribPosRef.current = null;
      loadedRef.current = false;
    };
  }, [redrawMetered, syncAttributionPosition]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = userMarkerRef.current;
    if (!map || !marker) return;

    syncAttributionPosition(hasSidePanel);

    marker.setLngLat([position.lng, position.lat]);
    map.easeTo({
      center: [position.lng, position.lat],
      padding: getMapPadding(hasSidePanel),
      duration: 450,
    });
  }, [position.lat, position.lng, recenterSignal, hasSidePanel, syncAttributionPosition]);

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
      popupEl?: HTMLElement
    ) => {
      const m = new maplibregl.Marker({ element: el }).setLngLat(coords);
      if (popupEl) {
        m.setPopup(
          new maplibregl.Popup({
            offset: 14,
            closeButton: false,
            className: 'parking-popup',
          }).setDOMContent(popupEl)
        );
      }
      m.addTo(map);
      overlayMarkersRef.current.push(m);
    };

    // 1. Badges de Parquímetro / Parking con tiempo (visibles solo con zoom >= 17)
    redrawMetered();

    // 2. Paradas de colectivos
    if (layers.busStops) {
      for (const b of nearbyBusStops) {
        const linesLabel = b.lines.slice(0, 3).join('·');
        const el = makePointBadge(
          linesLabel ? `🚌 ${linesLabel}` : '🚌',
          `Parada colectivo: ${b.address}`,
          'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-sky-600 text-white border-2 border-white text-[11px] font-bold shadow-md'
        );
        addMarker(
          b.coords,
          el,
          createPopupContent(
            '🚌 Parada de Colectivo',
            [b.address, `Líneas: ${b.lines.join(', ') || 'S/D'}`],
            `Prohibido estacionar (${b.distanceMeters} m)`
          )
        );
      }
    }

    // 3. Paradas de taxis
    if (layers.taxis) {
      for (const t of nearbyTaxiStops) {
        const el = makePointBadge(
          '🚕',
          `Parada de taxis: ${t.address}`,
          'inline-flex items-center justify-center w-6 h-6 rounded-full bg-yellow-400 text-zinc-950 border-2 border-zinc-900 text-xs font-extrabold shadow-md'
        );
        addMarker(
          t.coords,
          el,
          createPopupContent(
            '🚕 Parada de Taxis',
            [t.address],
            `Espacio reservado (${t.distanceMeters} m)`
          )
        );
      }
    }

    // 4. Rampas de accesibilidad / vados
    if (layers.ramps) {
      for (const r of nearbyRamps) {
        const el = makePointBadge(
          '♿',
          `Rampa accesible / vado (${r.distanceMeters} m)`,
          'inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white border border-white text-[11px] font-bold shadow'
        );
        addMarker(
          r.coords,
          el,
          createPopupContent(
            '♿ Rampa / Vado Accesible',
            [],
            `Prohibido obstruir (${r.distanceMeters} m)`
          )
        );
      }
    }

    // 5. Hospitales / espacios de ambulancias
    if (layers.hospitals) {
      for (const h of nearbyHospitals) {
        const el = makePointBadge(
          '🚑 Hosp.',
          `${h.name} (${h.address})`,
          'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-600 text-white border-2 border-white text-xs font-extrabold shadow-lg'
        );
        addMarker(
          h.coords,
          el,
          createPopupContent(
            `🚑 ${h.name}`,
            [h.address],
            `Zona hospital / ambulancias (${h.distanceMeters} m)`
          )
        );
      }
    }

    // 6. Estacionamientos de motos
    if (vehicle === 'moto') {
      for (const mb of nearbyMotoBays) {
        const el = makePointBadge(
          '🏍️ M',
          `Estacionamiento motos: ${mb.street}`,
          'inline-flex items-center gap-1 bg-cyan-400 text-zinc-950 border-2 border-white text-xs font-extrabold shadow-lg px-2.5 py-1 rounded-xl ring-2 ring-cyan-200 ring-offset-1 ring-offset-zinc-900'
        );
        addMarker(
          mb.coords,
          el,
          createPopupContent(
            '🏍️ Estacionamiento Motos',
            [mb.street, mb.address],
            `${mb.notes} (${mb.distanceMeters} m)`
          )
        );
      }
    }

    // 7. Alternativa permitida más cercana
    if (nearestAllowedAlternative) {
      const alt = nearestAllowedAlternative;
      const el = makePointBadge(
        `💡 ${Math.round(alt.distanceMeters)} m`,
        `Alternativa cercana: ${alt.streetName} ${alt.addressRange}`,
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-zinc-950 border-2 border-white text-xs font-extrabold shadow-lg'
      );
      addMarker(
        alt.coords,
        el,
        createPopupContent(
          '💡 Alternativa cercana',
          [`${alt.streetName} ${alt.addressRange}`],
          `Mano ${alt.side} (${alt.parity}) · ${Math.round(alt.distanceMeters)} m`
        )
      );
    }

    // 8. Vehículo estacionado guardado
    if (parkedVehicle) {
      const el = makePointBadge(
        `🅿️ Mi ${parkedVehicle.vehicle === 'moto' ? 'moto' : 'vehículo'}`,
        `Estacionado en ${parkedVehicle.streetLabel}`,
        'inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-indigo-600 text-white border-2 border-white text-xs font-extrabold shadow-xl'
      );
      addMarker(
        [parkedVehicle.lng, parkedVehicle.lat],
        el,
        createPopupContent(
          '🅿️ Tu vehículo está acá',
          [parkedVehicle.streetLabel],
          parkedVehicle.note
        )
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
    redrawMetered,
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
