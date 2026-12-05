import React from 'react';
import { Link } from 'react-router-dom';
import logo from '../assets/images/logo.png';

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
const supportPhone = import.meta.env.VITE_SUPPORT_PHONE?.trim();

const Footer = () => {
  return (
    <footer className="bg-gradient-to-b from-gray-50 to-gray-100 border-t border-gray-200 py-8 mt-12">
      <div className="container mx-auto px-4 md:px-6">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mb-8">
          {/* Brand Section */}
          <div className="md:col-span-2">
            <div className="flex items-center space-x-2 mb-4">
              <img src={logo} alt="Phoneify" className="h-10 md:h-12 w-auto object-contain cursor-pointer" />
            </div>
            <p className="text-gray-600 mb-6 max-w-sm text-sm md:text-base leading-relaxed">
              Premium refurbished iPhones, certified quality, unbeatable prices. Your trusted partner for sustainable tech.
            </p>
            <div className="space-y-3">
              {supportEmail && <a href={`mailto:${supportEmail}`} className="text-gray-700 hover:text-emerald-600 flex items-center transition-colors group text-sm md:text-base">
                <svg className="w-5 h-5 mr-3 flex-shrink-0 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span className="truncate">{supportEmail}</span>
              </a>}
              {supportPhone && <a href={`tel:${supportPhone}`} className="text-gray-700 hover:text-emerald-600 flex items-center transition-colors group text-sm md:text-base">
                <svg className="w-5 h-5 mr-3 flex-shrink-0 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                {supportPhone}
              </a>}
              <a href="https://www.google.com/maps/search/?api=1&query=Delhi,+India" target="_blank" rel="noopener noreferrer" className="text-gray-700 hover:text-emerald-600 flex items-center transition-colors group text-sm md:text-base">
                <svg className="w-5 h-5 mr-3 flex-shrink-0 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                Delhi, India
              </a>
            </div>
            {/* Social Media */}
            <div className="flex space-x-4 mt-6">
              <a href="#" className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-gray-600 hover:text-white hover:bg-emerald-500 transition-all duration-300 shadow-sm hover:shadow-md hover:scale-110">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
              </a>
              <a href="#" className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-gray-600 hover:text-white hover:bg-emerald-500 transition-all duration-300 shadow-sm hover:shadow-md hover:scale-110">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z"/>
                </svg>
              </a>
              <a href="#" className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-gray-600 hover:text-white hover:bg-emerald-500 transition-all duration-300 shadow-sm hover:shadow-md hover:scale-110">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z"/>
                </svg>
              </a>
              <a href="#" className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-gray-600 hover:text-white hover:bg-emerald-500 transition-all duration-300 shadow-sm hover:shadow-md hover:scale-110">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                </svg>
              </a>
            </div>
          </div>

          {/* Feature Card 1 - Certified Refurbished */}
          <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer">
            <div className="bg-gradient-to-br from-emerald-400 to-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <h4 className="text-gray-900 font-bold mb-2 text-sm md:text-base">Certified Refurbished</h4>
            <p className="text-gray-600 text-xs md:text-sm leading-relaxed">Every iPhone undergoes a rigorous 50-point inspection process. Quality you can trust, guaranteed.</p>
          </div>

          {/* Feature Card 2 - 30-Day Warranty */}
          <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer">
            <div className="bg-gradient-to-br from-emerald-400 to-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <h4 className="text-gray-900 font-bold mb-2 text-sm md:text-base">30-Day Warranty</h4>
            <p className="text-gray-600 text-xs md:text-sm leading-relaxed">Shop with confidence. Full warranty coverage for 30 days, with optional extended protection available.</p>
          </div>

          {/* Feature Card 3 - Free Pickup & Delivery */}
          <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer">
            <div className="bg-gradient-to-br from-emerald-400 to-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" />
              </svg>
            </div>
            <h4 className="text-gray-900 font-bold mb-2 text-sm md:text-base">Free Pickup & Delivery</h4>
            <p className="text-gray-600 text-xs md:text-sm leading-relaxed">We pick up your trade-in and deliver your new phone for free. Hassle-free, doorstep service.</p>
          </div>
        </div>

        {/* Shop, Support, Company Links */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          {/* Shop */}
          <div>
            <h3 className="text-gray-900 font-bold mb-4 text-sm md:text-base flex items-center">
              <span className="bg-emerald-500 w-1 h-5 mr-2 rounded"></span>
              Shop
            </h3>
            <ul className="space-y-2.5">
              <li><Link to="/buy" className="text-gray-600 hover:text-emerald-600 hover:translate-x-1 transition-all inline-block text-sm md:text-base relative group">
                All iPhones
                <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-emerald-500 group-hover:w-full transition-all duration-300"></span>
              </Link></li>
            </ul>
          </div>

          {/* Support */}
          <div>
            <h3 className="text-gray-900 font-bold mb-4 text-sm md:text-base flex items-center">
              <span className="bg-emerald-500 w-1 h-5 mr-2 rounded"></span>
              Support
            </h3>
            <ul className="space-y-2.5">
              {supportPhone && <li><a href={`tel:${supportPhone}`} className="text-gray-600 hover:text-emerald-600 hover:translate-x-1 transition-all inline-block text-sm md:text-base relative group">
                Help
                <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-emerald-500 group-hover:w-full transition-all duration-300"></span>
              </a></li>}
              <li><Link to="/track" className="text-gray-600 hover:text-emerald-600 hover:translate-x-1 transition-all inline-block text-sm md:text-base relative group">
                Track Order
                <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-emerald-500 group-hover:w-full transition-all duration-300"></span>
              </Link></li>
            </ul>
          </div>

          {/* Company */}
          <div>
            <h3 className="text-gray-900 font-bold mb-4 text-sm md:text-base flex items-center">
              <span className="bg-emerald-500 w-1 h-5 mr-2 rounded"></span>
              Company
            </h3>
            <ul className="space-y-2.5">
              <li><Link to="/about" className="text-gray-600 hover:text-emerald-600 hover:translate-x-1 transition-all inline-block text-sm md:text-base relative group">
                About Us
                <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-emerald-500 group-hover:w-full transition-all duration-300"></span>
              </Link></li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-gray-300 pt-6 flex flex-col md:grid md:grid-cols-3 gap-4 md:gap-0 items-center">
          <p className="text-gray-600 text-xs md:text-sm text-center md:text-left">&copy; 2026 Phoneify. All rights reserved.</p>
          <div className="text-center">
            <div className="flex items-center justify-center mb-1">
              <span className="text-gray-500 text-xs md:text-sm font-semibold mr-2">Crafted with ❤️ by</span>
              <span className="text-gray-500 text-xs md:text-sm font-semibold">Phoneify team</span>
            </div>
            <p className="text-gray-400 text-xs mt-1">Making tech sustainable</p>
          </div>
          <div className="flex space-x-6 justify-center md:justify-end">
            <Link to="/privacy" className="text-gray-600 hover:text-emerald-600 text-xs md:text-sm transition-colors font-medium">Privacy</Link>
            <Link to="/terms" className="text-gray-600 hover:text-emerald-600 text-xs md:text-sm transition-colors font-medium">Terms</Link>
            <Link to="/cookies" className="text-gray-600 hover:text-emerald-600 text-xs md:text-sm transition-colors font-medium">Cookies</Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
