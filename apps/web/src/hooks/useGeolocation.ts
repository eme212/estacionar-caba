import { useCallback, useEffect, useRef, useState } from 'react';

export interface GeoPosition {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  updatedAt: number;
}

export type LocationMode = 'gps' | 'sim';

// Default: Av. Corrientes y Callao, CABA
const DEFAULT_CABA_POS: GeoPosition = {
  lat: -34.6043,
  lng: -58.3923,
  accuracy: 8,
  heading: null,
  updatedAt: Date.now(),
};

function approxDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dx = (lng2 - lng1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
  const dy = (lat2 - lat1) * 111320;
  return Math.hypot(dx, dy);
}

export function useGeolocation() {
  const [mode, setMode] = useState<LocationMode>('gps');
  const [position, setPosition] = useState<GeoPosition>(DEFAULT_CABA_POS);
  const [hasFix, setHasFix] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastAcceptedRef = useRef<GeoPosition | null>(null);

  useEffect(() => {
    if (mode !== 'gps') {
      setError(null);
      return;
    }

    if (!('geolocation' in navigator)) {
      setError('Tu navegador no soporta geolocalización. Activando modo simulación.');
      setMode('sim');
      return;
    }

    if (
      typeof window !== 'undefined' &&
      !window.isSecureContext &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      setError(
        'El GPS en el celular requiere HTTPS. Podés usar el modo Simular en el mapa o abrir la app vía HTTPS.'
      );
      setMode('sim');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const next: GeoPosition = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          heading: pos.coords.heading ?? null,
          updatedAt: pos.timestamp || Date.now(),
        };

        setError(null);
        setHasFix(true);

        const prev = lastAcceptedRef.current;
        if (
          !prev ||
          approxDistanceMeters(prev.lat, prev.lng, next.lat, next.lng) >= 8
        ) {
          lastAcceptedRef.current = next;
          setPosition(next);
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setError(
            'Permiso de ubicación denegado. Habilitalo en el navegador o tocá el mapa en modo Simular.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setError('No se pudo obtener señal GPS. Probá acercarte a un espacio abierto.');
        } else {
          setError('Tiempo de espera agotado buscando señal GPS.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 12000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [mode]);

  const setSimulatedPosition = useCallback((lat: number, lng: number) => {
    setMode('sim');
    setError(null);
    setHasFix(true);
    const next: GeoPosition = {
      lat,
      lng,
      accuracy: 5,
      heading: null,
      updatedAt: Date.now(),
    };
    lastAcceptedRef.current = next;
    setPosition(next);
  }, []);

  const requestGps = useCallback(() => {
    lastAcceptedRef.current = null;
    setError(null);
    setMode('gps');
  }, []);

  return {
    mode,
    setMode,
    position,
    hasFix,
    error,
    setSimulatedPosition,
    requestGps,
  };
}
