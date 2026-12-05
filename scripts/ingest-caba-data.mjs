import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const RAW_DIR = path.join(ROOT_DIR, 'data', 'raw');
const PROCESSED_DIR = path.join(ROOT_DIR, 'data', 'processed');

const DATASETS = {
  parking: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/administracion-gubernamental-de-ingresos-publicos/estacionamiento-en-la-via-publica/estacionamiento_via_publica.geojson',
    dest: path.join(RAW_DIR, 'estacionamiento_via_publica.geojson'),
  },
  motoBays: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/transporte-y-obras-publicas/estacionamientos-motos/estacionamientos-de-motos-publico.csv',
    dest: path.join(RAW_DIR, 'estacionamientos_motos_publico.csv'),
  },
  busStops: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/transporte-y-obras-publicas/colectivos-paradas/paradas-de-colectivo.geojson',
    dest: path.join(RAW_DIR, 'paradas-de-colectivo.geojson'),
  },
  taxiStops: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/transporte-y-obras-publicas/paradas-taxis/paradas_taxis.geojson',
    dest: path.join(RAW_DIR, 'paradas_taxis.geojson'),
  },
  ramps: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-espacio-publico-e-higiene-urbana/vados/vados.geojson',
    dest: path.join(RAW_DIR, 'vados.geojson'),
  },
  hospitals: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-salud/hospitales/hospitales.geojson',
    dest: path.join(RAW_DIR, 'hospitales.geojson'),
  },
  barrios: {
    url: 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/innovacion-transformacion-digital/barrios/barrios.geojson',
    dest: path.join(RAW_DIR, 'barrios.geojson'),
  },
};

/**
 * Barrios que pasaron completos a estacionamiento medido en 2025
 * (anuncio GCBA, feb. 2025). El dataset de AGIP no los refleja todavía,
 * así que los tramos PERMITIDOS dentro de estos barrios se marcan como
 * "zona medida por barrio". Es una aproximación: puede haber cuadras
 * exceptuadas. Nombres normalizados (minúsculas, sin acentos).
 */
const METERED_BARRIOS = new Set([
  'san telmo',
  'monserrat',
  'balvanera',
  'san nicolas',
  'retiro',
  'recoleta',
  'puerto madero',
]);

function normalizeName(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Los datasets de BA Data traen texto con doble codificación
 * (UTF-8 leído como Latin-1 y vuelto a guardar en UTF-8), por ejemplo
 * "PEÃ\u0091ALOZA" en vez de "PEÑALOZA" o "45Â°" en vez de "45°".
 * Si el texto tiene esa marca y todos sus caracteres entran en Latin-1,
 * se re-decodifica. Si el resultado no es UTF-8 válido, se deja igual.
 */
export function fixMojibake(value) {
  const s = String(value ?? '');
  if (!/[\u00c2\u00c3]/.test(s)) return s;
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 0xff) return s;
  }
  const fixed = Buffer.from(s, 'latin1').toString('utf8');
  return fixed.includes('\uFFFD') ? s : fixed;
}

function cleanStr(value) {
  return fixMojibake(value).trim();
}

function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygonCoords(pt, polygon) {
  if (!pointInRing(pt, polygon[0])) return false;
  for (let k = 1; k < polygon.length; k++) {
    if (pointInRing(pt, polygon[k])) return false; // agujero
  }
  return true;
}

function loadBarrios(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const barrios = [];
  for (const f of raw.features ?? []) {
    const g = f.geometry;
    if (!g) continue;
    const polygons =
      g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    if (polygons.length === 0) continue;
    const name = cleanStr(f.properties?.nombre ?? f.properties?.BARRIO ?? '');
    barrios.push({ name, polygons, bbox: computeBBox(polygons.map((p) => p[0])) });
  }
  return barrios;
}

function findBarrio(pt, barrios) {
  for (const b of barrios) {
    const [minX, minY, maxX, maxY] = b.bbox;
    if (pt[0] < minX || pt[0] > maxX || pt[1] < minY || pt[1] > maxY) continue;
    if (b.polygons.some((poly) => pointInPolygonCoords(pt, poly))) return b.name;
  }
  return '';
}

function segmentMidpoint(lines) {
  const line = lines[0];
  if (!line || line.length === 0) return null;
  if (line.length === 1) return line[0];
  const a = line[Math.floor((line.length - 1) / 2)];
  const b = line[Math.floor((line.length - 1) / 2) + 1];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

async function downloadIfMissing(url, destPath, force = false) {
  if (!force && fs.existsSync(destPath) && fs.statSync(destPath).size > 500) {
    console.log(`[ingest] Usando archivo existente: ${path.basename(destPath)}`);
    return;
  }
  console.log(`[ingest] Descargando ${url}...`);
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Error descargando ${url}: HTTP ${res.status}`);
  }
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(destPath));
  const kb = (fs.statSync(destPath).size / 1024).toFixed(1);
  console.log(`[ingest] Guardado ${path.basename(destPath)} (${kb} KB)`);
}

function roundCoord(n) {
  return Math.round(n * 1e6) / 1e6;
}

function computeBBox(lines) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const line of lines) {
    for (const [x, y] of line) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return [minX, minY, maxX, maxY];
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readCsvSmart(filePath) {
  const buf = fs.readFileSync(filePath);
  const utf8 = buf.toString('utf8');
  return utf8.includes('\uFFFD') ? buf.toString('latin1') : fixMojibake(utf8);
}

function extractPointCoords(geom) {
  if (!geom || !geom.coordinates) return null;
  if (geom.type === 'Point') {
    const [x, y] = geom.coordinates;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return [roundCoord(x), roundCoord(y)];
    }
  }
  return null;
}

async function main() {
  const force = process.argv.includes('--force');
  const ifMissing = process.argv.includes('--if-missing');
  const requiredOutputs = [
    'segments.json',
    'moto-bays.json',
    'bus-stops.json',
    'taxi-stops.json',
    'ramps.json',
    'hospitals.json',
    'barrios-medido.json',
  ];

  if (
    ifMissing &&
    !force &&
    requiredOutputs.every((f) => fs.existsSync(path.join(PROCESSED_DIR, f)))
  ) {
    console.log('[ingest] Datos procesados ya existen en data/processed/, omitiendo descarga.');
    return;
  }

  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });

  for (const ds of Object.values(DATASETS)) {
    await downloadIfMissing(ds.url, ds.dest, force);
  }

  console.log('[ingest] Parseando barrios.geojson...');
  const barrios = loadBarrios(DATASETS.barrios.dest);

  console.log('[ingest] Parseando estacionamiento_via_publica.geojson...');
  const rawParking = JSON.parse(fs.readFileSync(DATASETS.parking.dest, 'utf8'));

  const distinct = {
    tipo_calle: new Map(),
    regla_general: new Map(),
    horario_regla_general: new Map(),
    normativa: new Map(),
    horario_normativa: new Map(),
    tarifa: new Map(),
    lado: new Map(),
    paridad: new Map(),
    normativa_combos: new Map(),
  };

  const countVal = (map, val) => {
    const k = fixMojibake(val);
    map.set(k, (map.get(k) ?? 0) + 1);
  };

  const segments = [];
  let meteredByBarrio = 0;
  for (const f of rawParking.features ?? []) {
    const p = f.properties ?? {};
    const geom = f.geometry;
    if (!geom || !geom.coordinates) continue;

    const lines =
      geom.type === 'MultiLineString'
        ? geom.coordinates
        : geom.type === 'LineString'
          ? [geom.coordinates]
          : [];
    if (lines.length === 0) continue;

    const cleanLines = lines.map((line) =>
      line.map(([x, y]) => [roundCoord(x), roundCoord(y)])
    );
    const [minX, minY, maxX, maxY] = computeBBox(cleanLines);
    if (!Number.isFinite(minX)) continue;

    countVal(distinct.tipo_calle, p.tipo_calle);
    countVal(distinct.regla_general, p.regla_general);
    countVal(distinct.horario_regla_general, p.horario_regla_general);
    countVal(distinct.normativa, p.normativa);
    countVal(distinct.horario_normativa, p.horario_normativa);
    countVal(distinct.tarifa, p.tarifa);
    countVal(distinct.lado, p.lado);
    countVal(distinct.paridad, p.paridad);
    countVal(
      distinct.normativa_combos,
      fixMojibake(
        `${p.tipo_calle ?? ''} | ${p.normativa ?? ''} | ${p.horario_normativa ?? ''} | tarifa=${p.tarifa ?? ''}`
      )
    );

    const midpoint = segmentMidpoint(cleanLines);
    const barrio = midpoint ? findBarrio(midpoint, barrios) : '';
    const tarifa = cleanStr(p.tarifa);
    const zonaMedidaBarrio =
      tarifa.toUpperCase() !== 'TARIFADO' && METERED_BARRIOS.has(normalizeName(barrio));
    if (zonaMedidaBarrio) meteredByBarrio++;

    segments.push({
      id: p.id,
      idEje: String(p.id_eje ?? ''),
      calle: cleanStr(p.calle),
      tipoCalle: cleanStr(p.tipo_calle),
      altura: cleanStr(p.altura),
      lado: cleanStr(p.lado).toLowerCase(),
      paridad: cleanStr(p.paridad).toUpperCase(),
      reglaGeneral: cleanStr(p.regla_general),
      horarioReglaGeneral: cleanStr(p.horario_regla_general),
      normativa: cleanStr(p.normativa),
      horarioNormativa: cleanStr(p.horario_normativa),
      tarifa,
      barrio,
      zonaMedidaBarrio,
      bbox: [roundCoord(minX), roundCoord(minY), roundCoord(maxX), roundCoord(maxY)],
      lines: cleanLines,
    });
  }

  console.log('[ingest] Parseando estacionamientos_motos_publico.csv...');
  const csvText = readCsvSmart(DATASETS.motoBays.dest);
  const rows = parseCsvRows(csvText);
  const headers = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const col = (name) => headers.indexOf(name);

  const motoBays = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 3) continue;
    const lng = Number.parseFloat(r[col('long')]);
    const lat = Number.parseFloat(r[col('lat')]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    const coords = [roundCoord(lng), roundCoord(lat)];
    const calle = (r[col('calle')] ?? '').trim();
    const entre = (r[col('entre_calle')] ?? '').trim();
    const yCalle = (r[col('y_calle')] ?? '').trim();
    const ubicacion = (r[col('ubicacion')] ?? '').trim();
    const area = (r[col('area')] ?? '').trim();
    const domNorma = (r[col('dom_norma')] ?? '').trim();

    motoBays.push({
      id: (r[col('id')] ?? String(i)).trim(),
      calle: calle || domNorma,
      altura: domNorma || (entre && yCalle ? `${entre} y ${yCalle}` : entre || yCalle),
      capacidad: null,
      observaciones: [ubicacion, area].filter(Boolean).join(' · '),
      coords,
      bbox: [coords[0], coords[1], coords[0], coords[1]],
    });
  }

  console.log('[ingest] Parseando paradas-de-colectivo.geojson...');
  const rawBus = JSON.parse(fs.readFileSync(DATASETS.busStops.dest, 'utf8'));
  const busStops = [];
  for (let i = 0; i < (rawBus.features ?? []).length; i++) {
    const f = rawBus.features[i];
    const coords = extractPointCoords(f.geometry);
    if (!coords) continue;
    const p = f.properties ?? {};
    const lines = [p.L1, p.L2, p.L3, p.L4, p.L5, p.L6]
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
      .map((v) => String(v).trim());
    busStops.push({
      id: i + 1,
      street: cleanStr(p.CALLE),
      address: cleanStr(p.DIRECCION),
      lines,
      coords,
    });
  }

  console.log('[ingest] Parseando paradas_taxis.geojson...');
  const rawTaxi = JSON.parse(fs.readFileSync(DATASETS.taxiStops.dest, 'utf8'));
  const taxiStops = [];
  for (let i = 0; i < (rawTaxi.features ?? []).length; i++) {
    const f = rawTaxi.features[i];
    const coords = extractPointCoords(f.geometry);
    if (!coords) continue;
    const p = f.properties ?? {};
    taxiStops.push({
      id: p.id ?? i + 1,
      address: cleanStr(p.dirreccion ?? p.direccion),
      coords,
    });
  }

  console.log('[ingest] Parseando vados.geojson (rampas de accesibilidad)...');
  const rawRamps = JSON.parse(fs.readFileSync(DATASETS.ramps.dest, 'utf8'));
  const ramps = [];
  for (let i = 0; i < (rawRamps.features ?? []).length; i++) {
    const coords = extractPointCoords(rawRamps.features[i].geometry);
    if (!coords) continue;
    ramps.push(coords);
  }

  console.log('[ingest] Parseando hospitales.geojson...');
  const rawHosp = JSON.parse(fs.readFileSync(DATASETS.hospitals.dest, 'utf8'));
  const hospitals = [];
  for (let i = 0; i < (rawHosp.features ?? []).length; i++) {
    const f = rawHosp.features[i];
    const coords = extractPointCoords(f.geometry);
    if (!coords) continue;
    const p = f.properties ?? {};
    hospitals.push({
      id: p.id ?? i + 1,
      name: cleanStr(p.nombre ?? 'Hospital'),
      address: cleanStr(p.dirreccion ?? p.direccion),
      coords,
    });
  }

  const mapToObj = (m) =>
    Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]));

  const report = {
    generatedAt: new Date().toISOString(),
    parkingSegmentCount: segments.length,
    motoBayCount: motoBays.length,
    busStopCount: busStops.length,
    taxiStopCount: taxiStops.length,
    rampCount: ramps.length,
    hospitalCount: hospitals.length,
    meteredByBarrioCount: meteredByBarrio,
    meteredBarrios: [...METERED_BARRIOS],
    distinct: Object.fromEntries(
      Object.entries(distinct).map(([k, v]) => [k, mapToObj(v)])
    ),
  };

  fs.writeFileSync(
    path.join(PROCESSED_DIR, 'schema-report.json'),
    JSON.stringify(report, null, 2)
  );
  fs.writeFileSync(path.join(PROCESSED_DIR, 'segments.json'), JSON.stringify(segments));
  fs.writeFileSync(path.join(PROCESSED_DIR, 'moto-bays.json'), JSON.stringify(motoBays));
  fs.writeFileSync(path.join(PROCESSED_DIR, 'bus-stops.json'), JSON.stringify(busStops));
  fs.writeFileSync(path.join(PROCESSED_DIR, 'taxi-stops.json'), JSON.stringify(taxiStops));
  fs.writeFileSync(path.join(PROCESSED_DIR, 'ramps.json'), JSON.stringify(ramps));
  fs.writeFileSync(path.join(PROCESSED_DIR, 'hospitals.json'), JSON.stringify(hospitals));
  fs.writeFileSync(
    path.join(PROCESSED_DIR, 'barrios-medido.json'),
    JSON.stringify({ barrios: [...METERED_BARRIOS], count: meteredByBarrio })
  );

  console.log(
    `[ingest] Listo! Tramos: ${segments.length}, Motos: ${motoBays.length}, Colectivos: ${busStops.length}, Taxis: ${taxiStops.length}, Rampas/Vados: ${ramps.length}, Hospitales: ${hospitals.length}, Tramos en barrios medidos: ${meteredByBarrio}`
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  main().catch((err) => {
    console.error('[ingest] Error:', err);
    process.exit(1);
  });
}
