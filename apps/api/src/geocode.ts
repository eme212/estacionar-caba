import type { GeocodeResult } from '@estacionar-caba/shared';

interface UsigItem {
  altura?: number | null;
  cod_partido?: string;
  direccion?: string;
  nombre_calle?: string;
  coordenadas?: {
    x?: string | number;
    y?: string | number;
  };
}

interface UsigResponse {
  direccionesNormalizadas?: UsigItem[];
}

export async function searchCabaAddresses(
  query: string,
  maxOptions = 6
): Promise<GeocodeResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const url = new URL('https://servicios.usig.buenosaires.gob.ar/normalizar/');
  url.searchParams.set('direccion', trimmed);
  url.searchParams.set('geocodificar', 'TRUE');
  url.searchParams.set('srid', '4326');
  url.searchParams.set('maxOptions', String(maxOptions));

  const res = await fetch(url, {
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`USIG respondió HTTP ${res.status}`);
  }

  const data = (await res.json()) as UsigResponse;
  const items = data.direccionesNormalizadas ?? [];

  const results: GeocodeResult[] = [];
  for (const item of items) {
    if (item.cod_partido && item.cod_partido !== 'caba') continue;
    const lng = Number(item.coordenadas?.x);
    const lat = Number(item.coordenadas?.y);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    results.push({
      address: item.direccion ?? trimmed,
      streetName: item.nombre_calle ?? '',
      number: typeof item.altura === 'number' ? item.altura : null,
      lat,
      lng,
    });
  }

  return results;
}
