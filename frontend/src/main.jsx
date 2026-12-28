import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import PhoneifyDialog from './components/PhoneifyDialog';
import './styles.css';
import { initializePwa } from './pwa';
import { retryQuery, refetchAfterCooldown } from './utils/apiRateLimit';

initializePwa();

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      refetchOnWindowFocus: refetchAfterCooldown,
      refetchOnReconnect: refetchAfterCooldown,
      retry: retryQuery,
    },
  },
});

// Start full page loads at the top instead of restoring a stale scroll offset.
if ('scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}
window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
        <PhoneifyDialog />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
