import React, { useState, useEffect } from 'react';
import api from '../api/client';

export default function ConnectionStatus() {
  const [status, setStatus] = useState('checking'); // checking, connected, disconnected, waking
  const [showStatus, setShowStatus] = useState(false);

  useEffect(() => {
    let retryCount = 0;
    const maxRetries = 3;
    let isMounted = true;

    const checkConnection = async () => {
      try {
        if (!isMounted) return;
        setStatus('checking');
        await api.get('/health', { timeout: 8000 });
        if (isMounted) {
          setStatus('connected');
          setShowStatus(false); // Hide after successful connection
          retryCount = 0; // Reset retry count on success
        }
      } catch (error) {
        if (!isMounted) return;
        if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
          setStatus('waking');
          setShowStatus(true);
          
          // Retry for Render cold start
          if (retryCount < maxRetries) {
            retryCount++;
            setTimeout(() => isMounted && checkConnection(), 5000); // Retry after 5 seconds
          } else {
            setStatus('disconnected');
          }
        } else {
          setStatus('disconnected');
          setShowStatus(true);
        }
      }
    };

    // Initial check
    checkConnection();

    // OPTIMIZED: Check every 30 minutes (1800000ms) instead of 30 seconds
    // Only check if there's an active issue or periodically for health monitoring
    const interval = setInterval(() => {
      if (isMounted) {
        // Only perform health check if disconnected or every 30 minutes
        if (status === 'disconnected' || status === 'waking') {
          checkConnection();
        } else {
          // Periodic health check every 30 minutes when connected
          checkConnection();
        }
      }
    }, 1800000); // 30 minutes = 1800000ms

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []); // Empty dependency array - run once on mount

  if (!showStatus) return null;

  return (
    <div className="fixed top-20 right-4 z-50 animate-slide-in">
      {status === 'waking' && (
        <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 shadow-lg rounded-lg max-w-md">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <svg className="animate-spin h-5 w-5 text-yellow-600" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">
                Server Starting...
              </h3>
              <div className="mt-2 text-sm text-yellow-700">
                <p>Backend is waking up (Render cold start). This may take 30-60 seconds.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {status === 'disconnected' && (
        <div className="bg-red-50 border-l-4 border-red-400 p-4 shadow-lg rounded-lg max-w-md">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">
                Connection Lost
              </h3>
              <div className="mt-2 text-sm text-red-700">
                <p>Unable to connect to backend server. Check your internet connection.</p>
              </div>
              <button
                onClick={() => window.location.reload()}
                className="mt-3 text-sm font-medium text-red-600 hover:text-red-500"
              >
                🔄 Retry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
