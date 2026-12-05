import path from 'node:path';
import { ParkingSpatialIndex } from '../apps/api/src/spatial-index.js';

let cachedIndex: ParkingSpatialIndex | null = null;

export function getSpatialIndex(): ParkingSpatialIndex {
  if (!cachedIndex) {
    const dataDir = path.resolve(process.cwd(), 'data', 'processed');
    cachedIndex = new ParkingSpatialIndex(dataDir);
  }
  return cachedIndex;
}
