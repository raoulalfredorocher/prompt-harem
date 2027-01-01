import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

registerSW({ immediate: true });

// Dopo una nuova pubblicazione i file della versione aperta possono non esistere più: si ricarica, al massimo una volta al minuto.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('ph-reload')) || 0;
  if (!navigator.onLine || Date.now() - last < 60_000) return;
  e.preventDefault();
  sessionStorage.setItem('ph-reload', String(Date.now()));
  location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
