let installEvent = null;
let installed = false;
let initialized = false;
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());

export const subscribeInstall = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const getInstallState = () => installed ? 'installed' : installEvent ? 'available' : 'manual';
export const getServerInstallState = () => 'manual';

export function initializePwa() {
  if (initialized) return;
  initialized = true;
  const standalone = window.matchMedia('(display-mode: standalone)');
  const updateMode = () => { installed = standalone.matches || navigator.standalone === true; notify(); };
  updateMode();
  standalone.addEventListener('change', updateMode);
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    notify();
  });
  window.addEventListener('appinstalled', () => { installed = true; installEvent = null; notify(); });
  if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
    const register = () => navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => { /* Installation failure must not block the existing app. */ });
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
}

export async function promptInstall() {
  if (!installEvent) return 'unavailable';
  const event = installEvent;
  installEvent = null;
  notify();
  await event.prompt();
  return (await event.userChoice).outcome;
}
