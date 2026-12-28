import { confirmDialog } from '../utils/dialogs';
import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { getUser, logout } from '../api/client';
import logo from '../assets/images/logo.png';
import hjxLogo from '../assets/images/hjx logo.jpg';

const Navbar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const currentUser = getUser();
    setUser(currentUser);
  }, [location]); // Re-check user on navigation

  const handleLogout = async () => {
    if (!await confirmDialog('Are you sure you want to log out of Phoneify?')) return;
    logout();
    setUser(null);
    navigate('/login', { replace: true });
    setMobileMenuOpen(false);
  };

  return (
    <nav className="phoneify-navbar bg-white border-b border-gray-200 py-3 px-4 md:py-4 md:px-6 sticky top-0 z-50 shadow-sm">
      <div className="container mx-auto flex justify-between items-center">
        {/* Logo */}
        <Link to={user?.role === 'admin' ? '/admin' : '/'} className="flex items-center hover:opacity-80 transition-opacity">
          <img src={logo} alt="Phoneify" className="h-10 md:h-12 w-auto object-contain cursor-pointer" />
        </Link>

        {/* Right group: Desktop Menu then HJX logo (HJX at extreme right) */}
        <div className="flex items-center ml-auto">
          <div className="hidden lg:flex items-center space-x-6 xl:space-x-8">
          {user?.role === 'admin' ? (
            <>
              <Link to="/admin" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">Dashboard</Link>
              <div className="flex items-center space-x-3">
                <div className="text-gray-700 font-medium flex items-center space-x-2">
                  <div className="w-8 h-8 bg-emerald-500 rounded-full flex items-center justify-center text-white font-bold text-sm">
                    {user.name?.[0] || 'A'}
                  </div>
                  <span className="hidden xl:inline">Admin: {user.name || user.email}</span>
                  <span className="xl:hidden">Admin</span>
                </div>
                <button
                  onClick={handleLogout}
                  className="bg-red-500 text-white px-4 py-2 rounded-full hover:bg-red-600 transition-colors font-medium text-sm"
                >
                  Logout
                </button>
              </div>
            </>
          ) : user?.role === 'executive' ? (
            <>
              <Link to="/executive/dashboard" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">My Orders</Link>
              <div className="flex items-center space-x-3">
                <div className="text-gray-700 font-medium flex items-center space-x-2">
                  <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center text-white font-bold text-sm">
                    {user.name?.[0] || 'E'}
                  </div>
                  <span className="hidden xl:inline">Executive: {user.name || user.email}</span>
                  <span className="xl:hidden">Executive</span>
                </div>
                <button
                  onClick={handleLogout}
                  className="bg-red-500 text-white px-4 py-2 rounded-full hover:bg-red-600 transition-colors font-medium text-sm"
                >
                  Logout
                </button>
              </div>
            </>
          ) : user ? (
            <>
              <Link to="/aria" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">ARIA 1800</Link>
              <Link to="/buy" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">Shop</Link>
              <Link to="/sell" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">Sell Phone</Link>
              <div className="flex items-center space-x-3">
                <Link to="/dashboard" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium flex items-center space-x-2">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <span className="max-w-[120px] truncate">{user.name || user.email || user.phoneNumber}</span>
                </Link>
                <button
                  onClick={handleLogout}
                  className="bg-red-500 text-white px-4 py-2 rounded-full hover:bg-red-600 transition-colors font-medium text-sm"
                >
                  Logout
                </button>
              </div>
            </>
          ) : (
            <>
              <Link to="/buy" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">Shop</Link>
              <Link to="/sell" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">Sell Phone</Link>
              <Link to="/about" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">About</Link>
              <Link to="/login" className="text-gray-700 hover:text-emerald-500 transition-colors font-medium">Login</Link>
              <Link to="/buy" className="bg-emerald-500 text-white px-6 py-2.5 rounded-full hover:bg-emerald-600 transition-colors font-medium">Get Started</Link>
            </>
          )}
          </div>

          {/* HJX small logo (right of menu) - visible on md+ */}
          <div className="hidden md:flex items-center ml-4">
            {/* <img src={hjxLogo} alt="HJX" className="h-5 md:h-6 w-auto object-contain" /> */}
          </div>
        </div>

        {/* Mobile Menu Button */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="lg:hidden p-2 rounded-lg hover:bg-gray-100 transition-colors"
          aria-label="Toggle menu"
        >
          {mobileMenuOpen ? (
            <svg className="w-6 h-6 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="w-6 h-6 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
        </button>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="lg:hidden absolute top-full left-0 right-0 bg-white border-b border-gray-200 shadow-lg">
          <div className="container mx-auto px-4 py-4 space-y-3">
            {user?.role === 'admin' ? (
              <>
                <Link 
                  to="/admin" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  Dashboard
                </Link>
                <div className="px-4 py-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-2 mb-3">
                    <div className="w-8 h-8 bg-emerald-500 rounded-full flex items-center justify-center text-white font-bold text-sm">
                      {user.name?.[0] || 'A'}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Admin</p>
                      <p className="text-sm text-gray-900 font-medium truncate">{user.name || user.email}</p>
                    </div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full bg-red-500 text-white px-4 py-2.5 rounded-lg hover:bg-red-600 transition-colors font-medium text-sm"
                  >
                    Logout
                  </button>
                </div>
              </>
            ) : user?.role === 'executive' ? (
              <>
                <Link 
                  to="/executive/dashboard" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  My Orders
                </Link>
                <div className="px-4 py-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-2 mb-3">
                    <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center text-white font-bold text-sm">
                      {user.name?.[0] || 'E'}
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">Executive</p>
                      <p className="text-sm text-gray-900 font-medium truncate">{user.name || user.email}</p>
                    </div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full bg-red-500 text-white px-4 py-2.5 rounded-lg hover:bg-red-600 transition-colors font-medium text-sm"
                  >
                    Logout
                  </button>
                </div>
              </>
            ) : user ? (
              <>
                <Link to="/aria" onClick={() => setMobileMenuOpen(false)} className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg font-medium">ARIA 1800</Link>
                <Link 
                  to="/buy" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  Shop
                </Link>
                <Link 
                  to="/sell" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  Sell Phone
                </Link>
                <Link 
                  to="/dashboard" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  <div className="flex items-center space-x-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <span className="truncate">{user.name || user.email || user.phoneNumber}</span>
                  </div>
                </Link>
                <button
                  onClick={handleLogout}
                  className="w-full bg-red-500 text-white px-4 py-2.5 rounded-lg hover:bg-red-600 transition-colors font-medium text-sm"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link 
                  to="/buy" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  Shop
                </Link>
                <Link 
                  to="/sell" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  Sell Phone
                </Link>
                <Link 
                  to="/about" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  About
                </Link>
                <Link 
                  to="/login" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-gray-700 hover:text-emerald-500 hover:bg-gray-50 px-4 py-3 rounded-lg transition-colors font-medium"
                >
                  Login
                </Link>
                <Link 
                  to="/buy" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="block bg-emerald-500 text-white text-center px-6 py-3 rounded-lg hover:bg-emerald-600 transition-colors font-medium"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
