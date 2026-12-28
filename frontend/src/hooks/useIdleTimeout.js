import { notify } from '../utils/dialogs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getLastActivity, getToken, IDLE_TIMEOUT, logout, updateLastActivity } from '../api/client';

const WARNING_TIME = 2 * 60 * 1000;
const WRITE_INTERVAL = 1000;

export default function useIdleTimeout(user) {
  const navigate = useNavigate();
  const token = user ? getToken() : null;
  const [showWarning, setShowWarning] = useState(false);
  const recordActivityRef = useRef(null);
  const continueSession = useCallback(() => recordActivityRef.current?.(), []);

  useEffect(() => {
    if (!token) {
      setShowWarning(false);
      return;
    }

    let timer;
    let lastWrite = 0;
    let warningVisible = false;

    const checkSession = () => {
      clearTimeout(timer);
      if (getToken() !== token) return;

      if (getLastActivity() === null) updateLastActivity();
      const remaining = IDLE_TIMEOUT - (Date.now() - getLastActivity());
      if (remaining <= 0) {
        logout();
        setShowWarning(false);
        navigate('/login', { replace: true });
        notify('Your session expired after 30 minutes of inactivity. Please log in again.');
        return;
      }

      warningVisible = remaining <= WARNING_TIME;
      setShowWarning(warningVisible);
      timer = setTimeout(checkSession, remaining > WARNING_TIME ? remaining - WARNING_TIME : remaining);
    };

    const recordActivity = (event) => {
      if (event && (event.target?.closest?.('[data-session-warning]') || (warningVisible && event.type === 'pointermove'))) return;
      if (getToken() !== token || Date.now() - lastWrite < WRITE_INTERVAL) return;
      const lastActivity = getLastActivity();
      if (lastActivity !== null && Date.now() - lastActivity >= IDLE_TIMEOUT) {
        checkSession();
        return;
      }
      updateLastActivity();
      lastWrite = Date.now();
      checkSession();
    };

    const onStorage = (event) => {
      if (event.key === 'token' && getToken() !== token) {
        window.location.reload();
      } else if (event.key === 'lastActivity') {
        checkSession();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkSession();
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'];
    recordActivityRef.current = recordActivity;
    events.forEach((event) => window.addEventListener(event, recordActivity, { passive: true }));
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', checkSession);
    document.addEventListener('visibilitychange', onVisibility);
    checkSession();

    return () => {
      clearTimeout(timer);
      recordActivityRef.current = null;
      events.forEach((event) => window.removeEventListener(event, recordActivity));
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', checkSession);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token, navigate]);

  return { showWarning, continueSession };
}
