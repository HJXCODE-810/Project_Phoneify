import { notify } from '../utils/dialogs';
import axios from 'axios';
import { createRateLimitTracker, isRateLimitError } from '../utils/apiRateLimit';
import { isTrustedApiPath, resolveApiBase } from '../utils/apiBase';

const rateLimits = createRateLimitTracker();
let rateLimitToken;

const resolvedBaseUrl = resolveApiBase(import.meta.env, typeof window !== 'undefined' ? window.location.href : undefined);

const api = axios.create({
  baseURL: resolvedBaseUrl,
  timeout: 60000, // 60 seconds for Render cold start
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
api.interceptors.request.use((config) => {
  if (!resolvedBaseUrl) return Promise.reject(new Error('Phoneify API origin is not configured. Set VITE_API_BASE or VITE_API_URL for this deployment.'));
  if (!isTrustedApiPath(config.url, resolvedBaseUrl)) return Promise.reject(new Error('Invalid Phoneify API request.'));
  config.baseURL = resolvedBaseUrl;
  const token = getToken();
  if (token !== rateLimitToken) {
    rateLimits.clearSession();
    rateLimitToken = token;
  }
  const blocked = rateLimits.blocked(config);
  if (blocked) return Promise.reject(blocked);
  if (token && config.url !== '/health') {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor with retry logic
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (isRateLimitError(error)) {
      // A late response from a previous session cannot throttle a newly signed-in account.
      const sentToken = error.config?.headers?.Authorization;
      if (!error.rateLimitUntil && (!sentToken || sentToken === `Bearer ${getToken()}`)) rateLimits.record(error);
      return Promise.reject(error);
    }
    const originalRequest = error.config;
    const safeToRetry = originalRequest && ['get', 'head', 'options'].includes(originalRequest.method?.toLowerCase());
    
    // Handle timeout errors (Render cold start)
    if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
      console.warn('⏱️ Request timeout - Server may be waking up (Render cold start)');
      
      // Retry once with extended timeout
      if (safeToRetry && !originalRequest._retry) {
        originalRequest._retry = true;
        originalRequest.timeout = 90000; // Extend to 90 seconds
        console.log('🔄 Retrying request with extended timeout...');
        return api.request(originalRequest);
      }
    }
    
    // Handle network errors
    if (error.message === 'Network Error' && safeToRetry && !originalRequest._retry) {
      originalRequest._retry = true;
      console.warn('🔄 Network error - Retrying request...');
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
      return api.request(originalRequest);
    }
    
    // Handle token expiration
    const requestToken = originalRequest?.headers?.Authorization;
    const currentToken = error.response?.status === 401 && requestToken ? getToken() : null;
    if (currentToken && requestToken === `Bearer ${currentToken}`) {
      const currentPath = window.location.pathname;
      // Only logout and redirect if not already on login page
      if (currentPath !== '/login') {
        logout();
        await notify('🔒 Your session has expired. Please login again.');
        window.location.replace('/login');
      }
    }
    
    return Promise.reject(error);
  }
);

export function setToken(token) {
  if (token) {
    localStorage.setItem('token', token);
    localStorage.setItem('tokenCreatedAt', Date.now().toString());
    updateLastActivity();
  } else {
    localStorage.removeItem('token');
    localStorage.removeItem('tokenCreatedAt');
    localStorage.removeItem('lastActivity');
  }
}

export function setUser(user) {
  if (user) {
    localStorage.setItem('user', JSON.stringify(user));
  } else {
    localStorage.removeItem('user');
  }
}

export function getUser() {
  const raw = localStorage.getItem('user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

export function getToken() {
  return localStorage.getItem('token');
}

export function isTokenExpired() {
  const token = getToken();
  if (!token) return true;

  // The server remains authoritative. Read the JWT expiry for the local UI.
  const payload = token.split('.')[1];
  if (payload) {
    try {
      const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
      const { exp } = JSON.parse(atob(base64));
      if (Number.isFinite(exp)) return Date.now() >= exp * 1000;
    } catch {
      // Fall back to the legacy creation timestamp for opaque tokens.
    }
  }
  
  const tokenCreatedAt = localStorage.getItem('tokenCreatedAt');
  if (!tokenCreatedAt) return false; // Legacy tokens without creation time
  
  const createdTime = parseInt(tokenCreatedAt, 10);
  const currentTime = Date.now();
  const tokenAge = currentTime - createdTime;
  
  // Legacy tokens without an expiry use the previous 24-hour UI limit.
  const TOKEN_EXPIRATION = 24 * 60 * 60 * 1000; // 24 hours in ms
  
  return tokenAge > TOKEN_EXPIRATION;
}

export function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  localStorage.removeItem('tokenCreatedAt');
  localStorage.removeItem('lastActivity');
}

// Session timeout helpers
export function updateLastActivity() {
  localStorage.setItem('lastActivity', Date.now().toString());
}

export function getLastActivity() {
  const lastActivity = Number(localStorage.getItem('lastActivity'));
  return Number.isFinite(lastActivity) && lastActivity > 0 && lastActivity <= Date.now() ? lastActivity : null;
}

export const IDLE_TIMEOUT = 30 * 60 * 1000;

export function isSessionExpired() {
  const lastActivity = getLastActivity();
  return lastActivity !== null && Date.now() - lastActivity >= IDLE_TIMEOUT;
}

export default api;
