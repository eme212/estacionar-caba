export type VehicleType = 'car' | 'moto';

export type ParkingStatus =
  | 'ALLOWED'
  | 'FORBIDDEN'
  | 'METERED'
  | 'CONDITIONAL'
  | 'OUTSIDE_CABA';

export interface RawParkingSegment {
  id: number;
  idEje: string;
  calle: string;
  tipoCalle: string;
  altura: string;
  lado: string;
  paridad: string;
  reglaGeneral: string;
  horarioReglaGeneral: string;
  normativa: string;
  horarioNormativa: string;
  tarifa: string;
  /** Barrio donde cae el punto medio del tramo (polígonos BA Data). */
  barrio?: string;
  /**
   * true si el tramo no figura como TARIFADO en el dataset pero está en un
   * barrio que pasó completo a estacionamiento medido (aproximación).
   */
  zonaMedidaBarrio?: boolean;
  bbox: [number, number, number, number];
  lines: [number, number][][];
}

export interface MotoBay {
  id: number | string;
  calle: string;
  altura: string;
  capacidad: number | string | null;
  observaciones: string;
  coords: [number, number];
  bbox: [number, number, number, number];
}

export interface BusStop {
  id: number;
  street: string;
  address: string;
  lines: string[];
  coords: [number, number];
}

export interface TaxiStop {
  id: number | string;
  address: string;
  coords: [number, number];
}

export interface Hospital {
  id: number | string;
  name: string;
  address: string;
  coords: [number, number];
}

export interface SideEvaluation {
  segmentId: number;
  idEje: string;
  streetName: string;
  streetType: string;
  addressRange: string;
  side: string;
  parity: string;
  status: ParkingStatus;
  isMetered: boolean;
  /** De dónde sale el dato de parquímetro: dataset AGIP o inferido por barrio. */
  meteredSource: 'dataset' | 'barrio' | null;
  barrio: string | null;
  meteredScheduleText: string | null;
  ruleText: string;
  scheduleText: string;
  tarifa: string;
  nextChangeText: string | null;
  distanceMeters: number;
}

export interface AllowedAlternative {
  segmentId: number;
  streetName: string;
  addressRange: string;
  side: string;
  parity: string;
  status: 'ALLOWED' | 'METERED';
  distanceMeters: number;
  coords: [number, number];
}

export interface MotoBayNearby {
  id: number | string;
  street: string;
  address: string;
  capacity: number | string | null;
  notes: string;
  coords: [number, number];
  distanceMeters: number;
}

export interface BusStopNearby {
  id: number;
  street: string;
  address: string;
  lines: string[];
  coords: [number, number];
  distanceMeters: number;
}

export interface TaxiStopNearby {
  id: number | string;
  address: string;
  coords: [number, number];
  distanceMeters: number;
}

export interface RampNearby {
  id: number;
  coords: [number, number];
  distanceMeters: number;
}

export interface HospitalNearby {
  id: number | string;
  name: string;
  address: string;
  coords: [number, number];
  distanceMeters: number;
}

export interface GeocodeResult {
  address: string;
  streetName: string;
  number: number | null;
  lat: number;
  lng: number;
}

export interface NearbyGeoFeature {
  type: 'Feature';
  properties: {
    segmentId: number;
    streetName: string;
    streetType: string;
    addressRange: string;
    side: string;
    parity: string;
    status: ParkingStatus;
    isMetered: boolean;
    meteredSource: SideEvaluation['meteredSource'];
    ruleText: string;
    scheduleText: string;
    tarifa: string;
  };
  geometry: {
    type: 'MultiLineString';
    coordinates: [number, number][][];
  };
}

export interface ParkingCheckResponse {
  query: {
    lat: number;
    lng: number;
    vehicle: VehicleType;
    evaluatedAtIso: string;
    buenosAiresTime: string;
    isHoliday: boolean;
    holidayName: string | null;
  };
  overallStatus: ParkingStatus;
  isMeteredZone: boolean;
  meteredScheduleText: string | null;
  headline: string;
  subheadline: string;
  nextChangeText: string | null;
  nearCornerWarning: boolean;
  sidesDiffer: boolean;
  primarySide: SideEvaluation | null;
  sides: SideEvaluation[];
  nearestAllowedAlternative: AllowedAlternative | null;
  nearestMotoBay: MotoBayNearby | null;
  nearbyMotoBays: MotoBayNearby[];
  nearbyBusStops: BusStopNearby[];
  nearbyTaxiStops: TaxiStopNearby[];
  nearbyRamps: RampNearby[];
  nearbyHospitals: HospitalNearby[];
  restrictionAlerts: string[];
  nearbySegments: {
    type: 'FeatureCollection';
    features: NearbyGeoFeature[];
  };
}
