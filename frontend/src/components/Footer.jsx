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
              Buy and sell pre-owned iPhones with admin-managed listings and clear trade-in steps.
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

          </div>

          {/* Feature Card 1 - Listing Details */}
          <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer">
            <div className="bg-gradient-to-br from-emerald-400 to-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <h4 className="text-gray-900 font-bold mb-2 text-sm md:text-base">Device Listing Details</h4>
            <p className="text-gray-600 text-xs md:text-sm leading-relaxed">Review the condition and any additional details the admin has provided for each phone.</p>
          </div>

          {/* Feature Card 2 - Trade-in Payout */}
          <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer">
            <div className="bg-gradient-to-br from-emerald-400 to-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <h4 className="text-gray-900 font-bold mb-2 text-sm md:text-base">Trade-in Payout Updates</h4>
            <p className="text-gray-600 text-xs md:text-sm leading-relaxed">See the approved trade-in price and payout information in your order details.</p>
          </div>

          {/* Feature Card 3 - Doorstep Service */}
          <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 cursor-pointer">
            <div className="bg-gradient-to-br from-emerald-400 to-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" />
              </svg>
            </div>
            <h4 className="text-gray-900 font-bold mb-2 text-sm md:text-base">Doorstep Pickup & Delivery</h4>
            <p className="text-gray-600 text-xs md:text-sm leading-relaxed">Schedule a pickup for your trade-in or delivery for a phone you order.</p>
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
              <li><Link to="/install" className="text-gray-600 hover:text-emerald-600 inline-block text-sm md:text-base">Install Phoneify</Link></li>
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
              <span className="text-gray-500 text-xs md:text-sm font-semibold">Hrithik </span>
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
