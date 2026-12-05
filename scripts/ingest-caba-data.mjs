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
};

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
  return utf8.includes('\uFFFD') ? buf.toString('latin1') : utf8;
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
    const k = String(val ?? '');
    map.set(k, (map.get(k) ?? 0) + 1);
  };

  const segments = [];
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
      `${p.tipo_calle ?? ''} | ${p.normativa ?? ''} | ${p.horario_normativa ?? ''} | tarifa=${p.tarifa ?? ''}`
    );

    segments.push({
      id: p.id,
      idEje: String(p.id_eje ?? ''),
      calle: String(p.calle ?? '').trim(),
      tipoCalle: String(p.tipo_calle ?? '').trim(),
      altura: String(p.altura ?? '').trim(),
      lado: String(p.lado ?? '').trim().toLowerCase(),
      paridad: String(p.paridad ?? '').trim().toUpperCase(),
      reglaGeneral: String(p.regla_general ?? '').trim(),
      horarioReglaGeneral: String(p.horario_regla_general ?? '').trim(),
      normativa: String(p.normativa ?? '').trim(),
      horarioNormativa: String(p.horario_normativa ?? '').trim(),
      tarifa: String(p.tarifa ?? '').trim(),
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
      street: String(p.CALLE ?? '').trim(),
      address: String(p.DIRECCION ?? '').trim(),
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
      address: String(p.dirreccion ?? p.direccion ?? '').trim(),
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
      name: String(p.nombre ?? 'Hospital').trim(),
      address: String(p.dirreccion ?? p.direccion ?? '').trim(),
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

  console.log(
    `[ingest] Listo! Tramos: ${segments.length}, Motos: ${motoBays.length}, Colectivos: ${busStops.length}, Taxis: ${taxiStops.length}, Rampas/Vados: ${ramps.length}, Hospitales: ${hospitals.length}`
  );
}

main().catch((err) => {
  console.error('[ingest] Error:', err);
  process.exit(1);
});
