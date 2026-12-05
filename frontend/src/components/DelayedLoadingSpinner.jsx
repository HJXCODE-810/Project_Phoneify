import { useState, useEffect } from 'react';
import LoadingSpinner from './LoadingSpinner';

/**
 * Wrapper component that delays showing the loading spinner
 * @param {number} delay - Delay in milliseconds before showing spinner (default: 1000ms)
 */
const DelayedLoadingSpinner = ({ delay = 1000 }) => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShow(true);
    }, delay);

    return () => clearTimeout(timer);
  }, [delay]);

  // Don't render anything during the delay period
  if (!show) return null;

  return <LoadingSpinner />;
};

export default DelayedLoadingSpinner;
