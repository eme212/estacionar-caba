import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { PWA_UPDATE_EVENT } from './components/UpdateToast';
import './index.css';

const SW_UPDATE_INTERVAL_MS = 30 * 60 * 1000;

let swRegistration: ServiceWorkerRegistration | undefined;
let updateWatchersAttached = false;

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    window.__pendingSwUpdate = () => updateSW(true);
    window.dispatchEvent(new CustomEvent(PWA_UPDATE_EVENT));
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    swRegistration = registration;

    if (updateWatchersAttached) return;
    updateWatchersAttached = true;

    const checkForUpdates = () => {
      if (navigator.onLine === false) return;
      swRegistration?.update().catch(() => {
        // Ignorar errores transitorios de red al chequear actualizaciones
      });
    };

    window.setInterval(checkForUpdates, SW_UPDATE_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    });
  },
});

if ('serviceWorker' in navigator) {
  let hasController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hasController) {
      hasController = true;
      return;
    }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Analytics />
  </StrictMode>
);
