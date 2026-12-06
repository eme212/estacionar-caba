import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

const STORAGE_KEY = 'estacionar-caba:legal-seen-v1';

function hasSeenDisclaimer(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function LegalDisclaimerModal() {
  const [open, setOpen] = useState<boolean>(() => !hasSeenDisclaimer());

  if (!open) return null;

  const handleAccept = () => {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // ignore storage quota or privacy mode errors
    }
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-disclaimer-title"
      aria-describedby="legal-disclaimer-text"
    >
      <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-700/80 p-5 shadow-2xl text-zinc-100">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <h2 id="legal-disclaimer-title" className="text-sm font-bold text-zinc-100">
            Aviso importante
          </h2>
        </div>

        <p id="legal-disclaimer-text" className="text-sm leading-relaxed text-zinc-300 mb-5">
          Información orientativa basada en datos abiertos del GCBA. La cartelería de la calle siempre manda. No nos hacemos responsables por multas.
        </p>

        <button
          type="button"
          onClick={handleAccept}
          autoFocus
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-zinc-950 text-sm font-semibold cursor-pointer transition-colors"
        >
          Entendido
        </button>

        <p className="mt-3 text-center text-[11px] text-zinc-500">
          Versión {__BUILD_ID__}
        </p>
      </div>
    </div>
  );
}
