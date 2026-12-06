import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

export const PWA_UPDATE_EVENT = 'estacionar-caba:pwa-need-refresh';

declare global {
  interface Window {
    __pendingSwUpdate?: () => Promise<void>;
  }
}

/**
 * Muestra un aviso breve antes de activar el Service Worker nuevo y recargar.
 */
export function UpdateToast() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timerId: number | undefined;
    let triggered = false;

    const scheduleUpdate = () => {
      const applyUpdate = window.__pendingSwUpdate;
      if (!applyUpdate || triggered) return;
      triggered = true;
      setVisible(true);
      timerId = window.setTimeout(() => {
        window.__pendingSwUpdate = undefined;
        void applyUpdate();
      }, 2000);
    };

    if (window.__pendingSwUpdate) {
      scheduleUpdate();
    }

    window.addEventListener(PWA_UPDATE_EVENT, scheduleUpdate);
    return () => {
      window.removeEventListener(PWA_UPDATE_EVENT, scheduleUpdate);
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex items-center gap-2 rounded-full bg-zinc-900/90 backdrop-blur-md border border-zinc-700/80 px-4 py-2 text-xs font-medium text-white shadow-xl whitespace-nowrap"
    >
      <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400 shrink-0" />
      <span>Actualizando a la versión nueva...</span>
    </div>
  );
}
