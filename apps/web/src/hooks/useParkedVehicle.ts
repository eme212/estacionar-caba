import { useCallback, useEffect, useState } from 'react';
import type { ParkingCheckResponse, VehicleType } from '@estacionar-caba/shared';

export interface ParkedRecord {
  lat: number;
  lng: number;
  streetLabel: string;
  vehicle: VehicleType;
  parkedAtIso: string;
  note: string | null;
}

const STORAGE_KEY = 'estacionar-caba:parked-v1';

export function useParkedVehicle() {
  const [parked, setParked] = useState<ParkedRecord | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ParkedRecord) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (parked) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(parked));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [parked]);

  const markParkedHere = useCallback(
    (lat: number, lng: number, data: ParkingCheckResponse | null) => {
      const streetLabel = data?.primarySide
        ? `${data.primarySide.streetName} ${data.primarySide.addressRange}`
        : 'Ubicación guardada';
      const vehicle = data?.query.vehicle ?? 'car';
      const note = data?.nextChangeText ?? null;
      setParked({
        lat,
        lng,
        streetLabel,
        vehicle,
        parkedAtIso: new Date().toISOString(),
        note,
      });
    },
    []
  );

  const clearParked = useCallback(() => {
    setParked(null);
  }, []);

  return { parked, markParkedHere, clearParked };
}
