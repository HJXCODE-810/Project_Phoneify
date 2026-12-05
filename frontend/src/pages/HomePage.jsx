import React from 'react';
import { Link } from 'react-router-dom';

export default function HomePage() {
  return (
    <div className="bg-white">
      {/* Hero Section */}
      <section className="container mx-auto px-6 py-16 md:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-flex items-center space-x-2 bg-emerald-50 px-4 py-2 rounded-full mb-6">
              {/* <div className="w-2 h-2 bg-emerald-500 rounded-full"></div> */}
              {/* <span className="text-emerald-700 font-medium text-sm">Apple-Certified Refurbished</span> */}
            </div>
            
            <h1 className="text-5xl md:text-6xl font-bold text-gray-900 mb-6 leading-tight">
              Refurbished iPhones. 
              <span className="text-emerald-500">Like New.</span>
              <span className="text-gray-400"> Less Price.</span>
            </h1>
            
            <p className="text-xl text-gray-600 mb-8 leading-relaxed">
              Premium quality iPhones at unbeatable prices. Every device is thoroughly tested, certified, and backed by our 30-day warranty.
            </p>
            
            <div className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4 mb-8">
              <Link 
                to="/sell" 
                className="bg-emerald-500 text-white px-8 py-4 rounded-full hover:bg-emerald-600 transition-colors font-medium text-center flex items-center justify-center"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                Sell Your Phone
              </Link>
              <Link 
                to="/buy" 
                className="bg-white border-2 border-gray-300 text-gray-900 px-8 py-4 rounded-full hover:border-emerald-500 hover:text-emerald-500 transition-colors font-medium text-center flex items-center justify-center"
              >
                Shop Phones
                <svg className="w-5 h-5 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
            
            <div className="flex items-center space-x-8 text-sm">
              <div className="flex items-center text-gray-600">
                <svg className="w-5 h-5 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Free Shipping
              </div>
              <div className="flex items-center text-gray-600">
                <svg className="w-5 h-5 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                30-Day Returns
              </div>
              <div className="flex items-center text-gray-600">
                <svg className="w-5 h-5 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                1-Year Warranty
              </div>
            </div>
          </div>
          
          <div className="relative">
            <div className="bg-gradient-to-br from-emerald-400 to-teal-600 rounded-3xl p-12 shadow-2xl">
              <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-8 flex items-center justify-center">
                <svg className="w-64 h-64 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              </div>
            </div>
            <div className="absolute -bottom-6 -right-6 bg-white rounded-2xl shadow-lg p-4 border border-gray-200">
              <div className="flex items-center space-x-3">
                <div className="bg-emerald-100 p-3 rounded-xl">
                  <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <p className="text-gray-900 font-semibold">Certified Quality</p>
                  <p className="text-gray-500 text-sm">50-Point Inspection</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Showcase Marquee Section (replaces features) */}
      <section className="bg-gray-50 py-20">
        <div className="container mx-auto px-6">
          <div className="text-center mb-8">
            <h3 className="text-3xl font-bold text-gray-900">Our Popular Models</h3>
            <p className="text-gray-600 mt-2">Hand-picked refurbished iPhones — quality checked and ready.</p>
          </div>

          <div className="marquee mt-8">
            <div className="marquee-track">
              <div className="marquee-item"><img src="/iphones/iphone-15.avif" alt="iPhone 15" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-14-pro.avif" alt="iPhone 14 Pro" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-13-pro.avif" alt="iPhone 13 Pro" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-12.avif" alt="iPhone 12" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-x.avif" alt="iPhone X" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-11.avif" alt="iPhone 11" /></div>

              {/* duplicate for smooth continuous scroll */}
              <div className="marquee-item"><img src="/iphones/iphone-15.avif" alt="iPhone 15" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-14-pro.avif" alt="iPhone 14 Pro" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-13-pro.avif" alt="iPhone 13 Pro" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-12.avif" alt="iPhone 12" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-x.avif" alt="iPhone X" /></div>
              <div className="marquee-item"><img src="/iphones/iphone-11.avif" alt="iPhone 11" /></div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="container mx-auto px-6 py-20">
        <div className="text-center mb-16">
          <h2 className="text-4xl font-bold text-gray-900 mb-4">How It Works</h2>
          <p className="text-xl text-gray-600">Get your refurbished iPhone in 3 easy steps</p>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="text-center">
            <div className="bg-emerald-500 text-white w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold mx-auto mb-6">
              1
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-3">Choose Your iPhone</h3>
            <p className="text-gray-600">
              Browse our selection of certified refurbished iPhones and find the perfect match for you.
            </p>
          </div>
          
          <div className="text-center">
            <div className="bg-emerald-500 text-white w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold mx-auto mb-6">
              2
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-3">Sell Your Old Phone</h3>
            <p className="text-gray-600">
              Get instant cash for your old device. We'll pick it up for free and pay you on the spot.
            </p>
          </div>
          
          <div className="text-center">
            <div className="bg-emerald-500 text-white w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold mx-auto mb-6">
              3
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-3">Enjoy Your iPhone</h3>
            <p className="text-gray-600">
              Receive your certified refurbished iPhone with free delivery and our 30-day warranty.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="bg-gradient-to-br from-emerald-500 to-teal-600 py-20">
        <div className="container mx-auto px-6 text-center">
          <h2 className="text-4xl font-bold text-white mb-6">Ready to Get Started?</h2>
          <p className="text-xl text-white/90 mb-8 max-w-2xl mx-auto">
            Join thousands of happy customers who have upgraded to premium refurbished iPhones.
          </p>
          <div className="flex flex-col sm:flex-row justify-center space-y-4 sm:space-y-0 sm:space-x-4">
            <Link 
              to="/buy" 
              className="bg-white text-emerald-600 px-8 py-4 rounded-full hover:bg-gray-100 transition-colors font-medium"
            >
              Shop Now
            </Link>
            <Link 
              to="/sell" 
              className="bg-transparent border-2 border-white text-white px-8 py-4 rounded-full hover:bg-white hover:text-emerald-600 transition-colors font-medium"
            >
              Sell Your Phone
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
