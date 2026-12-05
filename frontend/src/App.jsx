import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import DelayedLoadingSpinner from './components/DelayedLoadingSpinner';
import ProtectedRoute from './components/ProtectedRoute';
import ConnectionStatus from './components/ConnectionStatus';
import useIdleTimeout from './hooks/useIdleTimeout';
import { getUser, isTokenExpired, logout } from './api/client';
import api from './api/client';
import useVersionChecker from './hooks/useVersionChecker';

// Lazy load pages for better performance and loading states
const HomePage = lazy(() => import('./pages/HomePage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const MySellOrdersPage = lazy(() => import('./pages/MySellOrdersPage'));
const BuyPage = lazy(() => import('./pages/BuyPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const SellPricingPage = lazy(() => import('./pages/SellPricingPage'));
const ExecutiveVerificationPage = lazy(() => import('./pages/ExecutiveVerificationPage'));

function App() {
  const user = getUser();
  const location = useLocation();
  
  // Backend health monitoring is handled by ConnectionStatus component
  // No need for additional health checks here to avoid redundant API calls
  
  // Enable idle timeout (hook handles user check internally)
  useIdleTimeout(user);

  // Check token expiration on route change
  useEffect(() => {
    if (user && isTokenExpired()) {
      logout();
      alert('🔒 Your session has expired. Please login again.');
      window.location.href = '/login';
    }
  }, [location.pathname, user]);

  // Enable deployed-version auto-reload when a new build is deployed
  useVersionChecker({ intervalMs: 30000, autoReload: true });

  return (
    <div className="flex flex-col min-h-screen">
      <ConnectionStatus />
      <Navbar />
      <main className="flex-grow">
        <Suspense fallback={
          <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
            <DelayedLoadingSpinner delay={300} />
            <p className="mt-4 text-gray-600">Loading page...</p>
          </div>
        }>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            
            {/* Customer Routes */}
            <Route 
              path="/dashboard" 
              element={
                <ProtectedRoute allowedRoles={['customer']}>
                  <DashboardPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/profile" 
              element={
                <ProtectedRoute allowedRoles={['customer']}>
                  <DashboardPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/sell" 
              element={
                <ProtectedRoute allowedRoles={['customer']}>
                  <SellPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/my-sell-orders" 
              element={
                <ProtectedRoute allowedRoles={['customer']}>
                  <MySellOrdersPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/buy" 
              element={
                <ProtectedRoute allowedRoles={['customer']}>
                  <BuyPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Admin Route */}
            <Route 
              path="/admin" 
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/admin/sell-pricing" 
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <SellPricingPage />
                </ProtectedRoute>
              } 
            />
            
            {/* Executive Routes */}
            <Route 
              path="/executive/dashboard" 
              element={
                <ProtectedRoute allowedRoles={['executive']}>
                  <ExecutiveVerificationPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/executive/verification" 
              element={
                <ProtectedRoute allowedRoles={['executive']}>
                  <ExecutiveVerificationPage />
                </ProtectedRoute>
              } 
            />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}

export default App;
