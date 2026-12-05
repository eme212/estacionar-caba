import { getSpatialIndex } from './_shared.js';

export default function handler(_req: any, res: any) {
  const index = getSpatialIndex();
  res.status(200).json({
    ok: true,
    segmentsIndexed: index.segmentCount,
    motoBaysIndexed: index.motoBayCount,
    busStopsIndexed: index.busStopCount,
    taxiStopsIndexed: index.taxiStopCount,
    rampsIndexed: index.rampCount,
    hospitalsIndexed: index.hospitalCount,
  });
}
