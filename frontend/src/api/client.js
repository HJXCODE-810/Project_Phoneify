import axios from 'axios';

const legacyApiUrl = (import.meta.env.VITE_API_BASE || '').trim();
const envApiUrl = (import.meta.env.VITE_API_URL || '').trim();
const localDevOverride = (import.meta.env.VITE_API_LOCAL_URL || '').trim();
const resolvedBaseUrl =
  (import.meta.env.DEV && localDevOverride) ||
  legacyApiUrl ||
  envApiUrl ||
  localDevOverride ||
  'http://localhost:4000';

const api = axios.create({
  baseURL: resolvedBaseUrl,
  timeout: 60000, // 60 seconds for Render cold start
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
    // Update last activity timestamp on every API call
    localStorage.setItem('lastActivity', Date.now().toString());
  }
  return config;
});

// Response interceptor with retry logic
api.interceptors.response.use(
  (response) => response,
  async (error) => {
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
    
    console.error('API Error:', error.response?.data?.message || error.message);
    
    // Handle token expiration
    if (error.response?.status === 401) {
      const currentPath = window.location.pathname;
      // Only logout and redirect if not already on login page
      if (currentPath !== '/login') {
        logout();
        alert('🔒 Your session has expired. Please login again.');
        window.location.href = '/login';
      }
    }
    
    return Promise.reject(error);
  }
);

export function setToken(token) {
  if (token) {
    localStorage.setItem('token', token);
    // Store token creation time for expiration tracking
    localStorage.setItem('tokenCreatedAt', Date.now().toString());
  } else {
    localStorage.removeItem('token');
    localStorage.removeItem('tokenCreatedAt');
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
  
  const tokenCreatedAt = localStorage.getItem('tokenCreatedAt');
  if (!tokenCreatedAt) return false; // Legacy tokens without creation time
  
  const createdTime = parseInt(tokenCreatedAt, 10);
  const currentTime = Date.now();
  const tokenAge = currentTime - createdTime;
  
  // Token expires after 24 hours (matching backend JWT_EXPIRES_IN = '1d')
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
  const lastActivity = localStorage.getItem('lastActivity');
  return lastActivity ? parseInt(lastActivity, 10) : Date.now();
}

export function isSessionExpired() {
  const lastActivity = getLastActivity();
  const currentTime = Date.now();
  const inactiveTime = currentTime - lastActivity;
  const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes in milliseconds
  return inactiveTime > SESSION_TIMEOUT;
}

export default api;
