import { notify } from './utils/dialogs';
import { Suspense, lazy, useEffect, useLayoutEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import DelayedLoadingSpinner from './components/DelayedLoadingSpinner';
import ProtectedRoute from './components/ProtectedRoute';
import ConnectionStatus from './components/ConnectionStatus';
import useIdleTimeout from './hooks/useIdleTimeout';
import { getUser, isTokenExpired, logout } from './api/client';
import api from './api/client';
import useVersionChecker from './hooks/useVersionChecker';
import InformationPage from './pages/InformationPage';
import { getAccountHome } from './utils/authNavigation';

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
const ProjectDemoPage = lazy(() => import('./pages/ProjectDemoPage'));
const InstallPage = lazy(() => import('./pages/InstallPage'));
const AriaPage = lazy(() => import('./pages/AriaPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));

function App() {
  const user = getUser();
  const location = useLocation();
  
  // Backend health monitoring is handled by ConnectionStatus component
  // No need for additional health checks here to avoid redundant API calls

  // BrowserRouter keeps the current scroll offset during client-side navigation.
  // Start each new page at the top, including focused trade-in details opened from Dashboard.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  
  // Enable idle timeout (hook handles user check internally)
  const { showWarning, continueSession } = useIdleTimeout(user);

  // Check token expiration on route change
  useEffect(() => {
    if (user && getUser() && isTokenExpired()) {
      logout();
      void notify('🔒 Your session has expired. Please login again.').then(() => window.location.replace('/login'));
    }
  }, [location.pathname, user]);

  // Enable deployed-version auto-reload when a new build is deployed
  useVersionChecker({ intervalMs: 30000, autoReload: true });

  return (
    <div className="phoneify-app-shell flex flex-col min-h-screen">
      {showWarning && (
        <div role="status" data-session-warning className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-lg">
          <span>Your session is about to expire due to inactivity.</span>
          <button type="button" onClick={continueSession} className="shrink-0 rounded-lg bg-amber-900 px-3 py-2 font-semibold text-white">Stay signed in</button>
        </div>
      )}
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
            <Route
              path="/"
              element={user?.role === 'admin' ? <Navigate to="/admin" replace /> : <HomePage />}
            />
            <Route path="/login" element={user && !isTokenExpired()
              ? <Navigate to={getAccountHome(user.role)} replace />
              : <LoginPage />} />
            <Route path="/about" element={<InformationPage page="about" />} />
            <Route path="/privacy" element={<InformationPage page="privacy" />} />
            <Route path="/terms" element={<InformationPage page="terms" />} />
            <Route path="/cookies" element={<InformationPage page="cookies" />} />
            <Route path="/project-demo" element={<ProjectDemoPage />} />
            <Route path="/install" element={<InstallPage />} />
            <Route path="/track" element={<Navigate to={user ? getAccountHome(user.role) : '/login'} replace />} />
            <Route path="*" element={<section className="p-12 text-center"><h1 className="text-2xl font-bold">Page not found</h1><a href="/" className="text-emerald-700">Return to Phoneify</a></section>} />
            
            {/* Customer Routes */}
            <Route path="/aria" element={<ProtectedRoute allowedRoles={['customer']}><AriaPage /></ProtectedRoute>} />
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
            <Route path="/buy" element={<BuyPage />} />
            <Route path="/support/order/:orderId" element={<ProtectedRoute allowedRoles={['customer']}><SupportPage /></ProtectedRoute>} />
            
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
