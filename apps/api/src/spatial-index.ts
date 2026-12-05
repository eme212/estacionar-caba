import fs from 'node:fs';
import path from 'node:path';
import RBush from 'rbush';
import {
  buildParkingResponse,
  evaluateSegment,
  type BusStop,
  type BusStopNearby,
  type Hospital,
  type HospitalNearby,
  type MotoBay,
  type MotoBayNearby,
  type ParkingCheckResponse,
  type RampNearby,
  type RawParkingSegment,
  type TaxiStop,
  type TaxiStopNearby,
  type VehicleType,
} from '@estacionar-caba/shared';
import {
  distanceMeters,
  pointToMultiLineDistanceMeters,
  radiusToBBox,
} from './geo.js';

interface BBoxItem<T> {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  data: T;
}

export function resolveDataDir(): string {
  const candidates = [
    path.resolve(import.meta.dirname, '..', '..', '..', 'data', 'processed'),
    path.resolve(process.cwd(), 'data', 'processed'),
    path.resolve(process.cwd(), '..', '..', 'data', 'processed'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'segments.json'))) {
      return dir;
    }
  }
  throw new Error(
    'No se encontró data/processed/segments.json. Ejecutá "npm run ingest" en la raíz del proyecto.'
  );
}

function loadPointTree<T>(
  filePath: string,
  getCoords: (item: T) => [number, number]
): { tree: RBush<BBoxItem<T>>; count: number } {
  const tree = new RBush<BBoxItem<T>>();
  if (!fs.existsSync(filePath)) return { tree, count: 0 };
  const raw: T[] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const items: BBoxItem<T>[] = raw.map((data) => {
    const [x, y] = getCoords(data);
    return { minX: x, minY: y, maxX: x, maxY: y, data };
  });
  tree.load(items);
  return { tree, count: items.length };
}

export class ParkingSpatialIndex {
  private readonly segmentTree = new RBush<BBoxItem<RawParkingSegment>>();
  private readonly motoTree: RBush<BBoxItem<MotoBay>>;
  private readonly busTree: RBush<BBoxItem<BusStop>>;
  private readonly taxiTree: RBush<BBoxItem<TaxiStop>>;
  private readonly rampTree: RBush<BBoxItem<[number, number]>>;
  private readonly hospitalTree: RBush<BBoxItem<Hospital>>;

  public readonly segmentCount: number;
  public readonly motoBayCount: number;
  public readonly busStopCount: number;
  public readonly taxiStopCount: number;
  public readonly rampCount: number;
  public readonly hospitalCount: number;

  constructor(dataDir: string = resolveDataDir()) {
    const segments: RawParkingSegment[] = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'segments.json'), 'utf8')
    );

    const segmentItems: BBoxItem<RawParkingSegment>[] = segments.map((segment) => ({
      minX: segment.bbox[0],
      minY: segment.bbox[1],
      maxX: segment.bbox[2],
      maxY: segment.bbox[3],
      data: segment,
    }));
    this.segmentTree.load(segmentItems);
    this.segmentCount = segmentItems.length;

    const moto = loadPointTree<MotoBay>(
      path.join(dataDir, 'moto-bays.json'),
      (b) => b.coords
    );
    this.motoTree = moto.tree;
    this.motoBayCount = moto.count;

    const bus = loadPointTree<BusStop>(
      path.join(dataDir, 'bus-stops.json'),
      (b) => b.coords
    );
    this.busTree = bus.tree;
    this.busStopCount = bus.count;

    const taxi = loadPointTree<TaxiStop>(
      path.join(dataDir, 'taxi-stops.json'),
      (t) => t.coords
    );
    this.taxiTree = taxi.tree;
    this.taxiStopCount = taxi.count;

    const ramp = loadPointTree<[number, number]>(
      path.join(dataDir, 'ramps.json'),
      (c) => c
    );
    this.rampTree = ramp.tree;
    this.rampCount = ramp.count;

    const hosp = loadPointTree<Hospital>(
      path.join(dataDir, 'hospitals.json'),
      (h) => h.coords
    );
    this.hospitalTree = hosp.tree;
    this.hospitalCount = hosp.count;
  }

  private searchPoints<T>(
    tree: RBush<BBoxItem<T>>,
    lng: number,
    lat: number,
    radiusMeters: number,
    getCoords: (item: T) => [number, number]
  ): Array<{ data: T; distanceMeters: number }> {
    const [minX, minY, maxX, maxY] = radiusToBBox(lng, lat, radiusMeters);
    return tree
      .search({ minX, minY, maxX, maxY })
      .map((item) => {
        const [x, y] = getCoords(item.data);
        return {
          data: item.data,
          distanceMeters:
            Math.round(distanceMeters(lng, lat, x, y) * 10) / 10,
        };
      })
      .filter((x) => x.distanceMeters <= radiusMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
  }

  public query(params: {
    lat: number;
    lng: number;
    vehicle: VehicleType;
    date: Date;
    radiusMeters?: number;
  }): ParkingCheckResponse {
    const { lat, lng, vehicle, date, radiusMeters = 150 } = params;
    const altSearchRadius = Math.max(radiusMeters, 260);
    const [minX, minY, maxX, maxY] = radiusToBBox(lng, lat, altSearchRadius);

    const candidates = this.segmentTree.search({ minX, minY, maxX, maxY });
    const withDistance = candidates
      .map((item) => ({
        segment: item.data,
        distance: pointToMultiLineDistanceMeters(lng, lat, item.data.lines),
      }))
      .filter((x) => x.distance <= altSearchRadius)
      .sort((a, b) => a.distance - b.distance);

    const inCoverage =
      withDistance.length > 0 && withDistance[0].distance <= 80;

    const evaluatedSegments = inCoverage
      ? withDistance
          .filter((x) => x.distance <= radiusMeters)
          .slice(0, 90)
          .map(({ segment, distance }) => ({
            segment,
            evaluation: evaluateSegment(segment, distance, vehicle, date),
          }))
      : [];

    const alternativePool = inCoverage
      ? withDistance.slice(0, 180).map(({ segment, distance }) => ({
          segment,
          evaluation: evaluateSegment(segment, distance, vehicle, date),
        }))
      : [];

    const motoRadius = vehicle === 'moto' ? Math.max(radiusMeters, 400) : radiusMeters;
    const nearbyMotoBays: MotoBayNearby[] = inCoverage
      ? this.searchPoints(this.motoTree, lng, lat, motoRadius, (b) => b.coords).map(
          ({ data, distanceMeters: d }) => ({
            id: data.id,
            street: data.calle,
            address: data.altura,
            capacity: data.capacidad,
            notes: data.observaciones,
            coords: data.coords,
            distanceMeters: d,
          })
        )
      : [];

    const nearbyBusStops: BusStopNearby[] = inCoverage
      ? this.searchPoints(this.busTree, lng, lat, radiusMeters, (b) => b.coords)
          .slice(0, 40)
          .map(({ data, distanceMeters: d }) => ({
            id: data.id,
            street: data.street,
            address: data.address,
            lines: data.lines,
            coords: data.coords,
            distanceMeters: d,
          }))
      : [];

    const nearbyTaxiStops: TaxiStopNearby[] = inCoverage
      ? this.searchPoints(this.taxiTree, lng, lat, radiusMeters, (t) => t.coords)
          .slice(0, 25)
          .map(({ data, distanceMeters: d }) => ({
            id: data.id,
            address: data.address,
            coords: data.coords,
            distanceMeters: d,
          }))
      : [];

    const nearbyRamps: RampNearby[] = inCoverage
      ? this.searchPoints(this.rampTree, lng, lat, Math.min(radiusMeters, 110), (c) => c)
          .slice(0, 70)
          .map(({ data, distanceMeters: d }, idx) => ({
            id: idx + 1,
            coords: data,
            distanceMeters: d,
          }))
      : [];

    const nearbyHospitals: HospitalNearby[] = inCoverage
      ? this.searchPoints(
          this.hospitalTree,
          lng,
          lat,
          Math.max(radiusMeters, 280),
          (h) => h.coords
        ).map(({ data, distanceMeters: d }) => ({
          id: data.id,
          name: data.name,
          address: data.address,
          coords: data.coords,
          distanceMeters: d,
        }))
      : [];

    return buildParkingResponse({
      lat,
      lng,
      vehicle,
      date,
      evaluatedSegments,
      alternativePool,
      nearbyMotoBays,
      nearbyBusStops,
      nearbyTaxiStops,
      nearbyRamps,
      nearbyHospitals,
    });
  }
}
