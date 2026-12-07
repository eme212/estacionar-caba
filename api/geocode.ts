import { searchCabaAddresses } from '../apps/api/src/geocode.js';

export default async function handler(req: any, res: any) {
  const q = String(req.query?.q ?? '').trim();
  if (q.length < 3) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(400).json({
      error: 'Ingresá al menos 3 caracteres para buscar una dirección en CABA.',
    });
    return;
  }

  if (q.length > 100) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(400).json({ error: 'La búsqueda es demasiado larga.' });
    return;
  }

  try {
    const results = await searchCabaAddresses(q);
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    res.status(200).json({ results });
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({
      error:
        err instanceof Error ? err.message : 'Error consultando geocodificador USIG',
    });
  }
}
