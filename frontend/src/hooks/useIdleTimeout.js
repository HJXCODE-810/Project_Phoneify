import { useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { logout, updateLastActivity, getLastActivity, isSessionExpired } from '../api/client';

const IDLE_TIMEOUT = 30 * 60 * 1000; // 30 minutes in milliseconds
const WARNING_TIME = 2 * 60 * 1000; // Show warning 2 minutes before logout
const CHECK_INTERVAL = 60 * 1000; // Check every minute

/**
 * Hook to handle automatic logout after idle time
 * Tracks user activity (mouse, keyboard, touch, API calls) and logs out after 30 minutes of inactivity
 * Works across multiple tabs by using localStorage
 * @param {Object} user - Current user object (null if not logged in)
 */
const useIdleTimeout = (user) => {
  const navigate = useNavigate();
  const timeoutIdRef = useRef(null);
  const warningTimeoutRef = useRef(null);
  const checkIntervalRef = useRef(null);
  const lastActivityRef = useRef(getLastActivity());
  // Don't set up idle timeout if user is not logged in
  const isActive = Boolean(user);
  const handleLogout = useCallback(() => {
    logout();
    const message = '⏱️ Your session has expired due to 30 minutes of inactivity.\n\nFor security reasons, please login again.';
    alert(message);
    navigate('/login', { replace: true });
  }, [navigate]);

  const showWarning = useCallback(() => {
    const lastActivity = getLastActivity();
    const remainingTime = Math.ceil((IDLE_TIMEOUT - (Date.now() - lastActivity)) / 1000 / 60);
    if (remainingTime > 0 && remainingTime <= 2) {
      const continueSession = confirm(
        `⚠️ Your session will expire in ${remainingTime} minute(s) due to inactivity.\n\nClick OK to continue your session.`
      );
      
      if (continueSession) {
        resetTimer();
      }
    }
  }, []);

  const resetTimer = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    updateLastActivity(); // Update in localStorage for cross-tab sync

    // Clear existing timers
    if (timeoutIdRef.current) {
      clearTimeout(timeoutIdRef.current);
    }
    if (warningTimeoutRef.current) {
      clearTimeout(warningTimeoutRef.current);
    }

    // Set warning timer (2 minutes before logout)
    warningTimeoutRef.current = setTimeout(showWarning, IDLE_TIMEOUT - WARNING_TIME);

    // Set logout timer
    timeoutIdRef.current = setTimeout(handleLogout, IDLE_TIMEOUT);
  }, [handleLogout, showWarning]);

  useEffect(() => {
    // Don't set up event listeners if user is not logged in
    if (!isActive) {
      return;
    }

    // Check if session is already expired on mount
    if (isSessionExpired()) {
      handleLogout();
      return;
    }

    // Events that indicate user activity
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];

    // Throttle activity tracking to avoid too many resets
    let isThrottled = false;
    const handleActivity = () => {
      if (!isThrottled) {
        resetTimer();
        isThrottled = true;
        setTimeout(() => {
          isThrottled = false;
        }, 1000); // Throttle for 1 second
      }
    };

    // Periodic check for session expiration (handles cross-tab activity)
    const checkSession = () => {
      if (isSessionExpired()) {
        handleLogout();
      } else {
        // Sync with localStorage (activity from other tabs)
        const storedLastActivity = getLastActivity();
        if (storedLastActivity > lastActivityRef.current) {
          // Activity detected in another tab, sync timers
          lastActivityRef.current = storedLastActivity;
        }
      }
    };

    // Add event listeners
    events.forEach((event) => {
      window.addEventListener(event, handleActivity);
    });

    // Set up periodic session check
    checkIntervalRef.current = setInterval(checkSession, CHECK_INTERVAL);

    // Initialize timer
    resetTimer();

    // Cleanup
    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
      }
      if (warningTimeoutRef.current) {
        clearTimeout(warningTimeoutRef.current);
      }
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
      }
    };
  }, [resetTimer, isActive, handleLogout]);

  return null;
};

export default useIdleTimeout;
