import { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { GeocodeResult } from '@estacionar-caba/shared';

interface AddressSearchProps {
  onSelect: (result: GeocodeResult) => void;
}

export function AddressSearch({ onSelect }: AddressSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setErrMsg(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setErrMsg(null);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { results: GeocodeResult[] };
        setResults(json.results ?? []);
        setOpen(true);
      } catch {
        setErrMsg('No se pudo consultar USIG');
      } finally {
        setLoading(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="relative w-full pointer-events-auto"
    >
      <div className="flex items-center gap-2 bg-zinc-900/92 backdrop-blur-md border border-zinc-700/80 rounded-2xl px-3 py-2 shadow-lg">
        {loading ? (
          <Loader2 className="w-4 h-4 text-zinc-400 animate-spin shrink-0" />
        ) : (
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
        )}
        <input
          type="text"
          value={query}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar calle o esquina en CABA (ej. Gorriti 4800)"
          className="w-full bg-transparent text-xs text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
            aria-label="Limpiar búsqueda"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && (results.length > 0 || errMsg) && (
        <div className="absolute left-0 right-0 mt-1.5 bg-zinc-900/98 backdrop-blur-md border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden z-30 max-h-56 overflow-y-auto">
          {errMsg && (
            <div className="px-3 py-2 text-xs text-amber-300">{errMsg}</div>
          )}
          {results.map((r, i) => (
            <button
              key={`${r.address}-${i}`}
              type="button"
              onClick={() => {
                onSelect(r);
                setQuery(r.address);
                setOpen(false);
              }}
              className="w-full text-left px-3.5 py-2.5 text-xs text-zinc-100 hover:bg-zinc-800 border-b border-zinc-800 last:border-b-0 cursor-pointer"
            >
              📍 {r.address}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
