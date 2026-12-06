import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAvailablePhones } from '../api/phones';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

const POPULAR_MODEL_LIMIT = 6;

function isCloudinaryImageUrl(imageUrl) {
  if (typeof imageUrl !== 'string') return false;

  try {
    const url = new URL(imageUrl);
    return url.protocol === 'https:'
      && url.hostname === 'res.cloudinary.com'
      && url.pathname.includes('/image/upload/');
  } catch {
    return false;
  }
}

export default function HomePage() {
  const [popularPhones, setPopularPhones] = useState([]);
  const [popularPhonesLoading, setPopularPhonesLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function loadPopularPhones() {
      try {
        const data = await getAvailablePhones();
        const phones = Array.isArray(data.phones) ? data.phones : [];
        const seenModels = new Set();
        const featuredPhones = [];

        for (const phone of phones) {
          const model = typeof phone.model === 'string' ? phone.model.trim() : '';
          const normalizedModel = model.toLowerCase();
          const cloudinaryImage = phone.images?.find(isCloudinaryImageUrl);

          if (!model || !cloudinaryImage || seenModels.has(normalizedModel)) continue;

          seenModels.add(normalizedModel);
          featuredPhones.push({ ...phone, showcaseImage: cloudinaryImage });
          if (featuredPhones.length === POPULAR_MODEL_LIMIT) break;
        }

        if (isMounted) setPopularPhones(featuredPhones);
      } catch (error) {
        console.error('Failed to load popular phone images:', error);
        if (isMounted) setPopularPhones([]);
      } finally {
        if (isMounted) setPopularPhonesLoading(false);
      }
    }

    loadPopularPhones();
    return () => {
      isMounted = false;
    };
  }, []);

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
              Buy and sell
              <span className="text-emerald-500"> pre-owned iPhones.</span>
            </h1>
            
            <p className="text-xl text-gray-600 mb-8 leading-relaxed">
              Review admin-provided device condition details, get a trade-in estimate, and follow the inspection and approval steps.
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
                Phone condition details
              </div>
              <div className="flex items-center text-gray-600">
                <svg className="w-5 h-5 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Stock status shown
              </div>
              <div className="flex items-center text-gray-600">
                <svg className="w-5 h-5 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Admin-managed listings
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
                  <p className="text-gray-900 font-semibold">Listing details</p>
                  <p className="text-gray-500 text-sm">Provided by the admin</p>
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
            <p className="text-gray-600 mt-2">Browse catalog models with the details provided for each phone.</p>
          </div>

          {popularPhonesLoading ? (
            <p className="mt-8 text-center text-gray-500">Loading featured phones...</p>
          ) : popularPhones.length > 0 ? (
            <div className="marquee mt-8">
              <div className="marquee-track">
                {popularPhones.map((phone) => (
                  <div className="marquee-item" key={phone._id || phone.model}>
                    <img
                      src={getOptimizedCloudinaryUrl(phone.showcaseImage, 360)}
                      alt={phone.model}
                      loading="lazy"
                    />
                  </div>
                ))}

                {/* Duplicate the Cloudinary-backed items for a continuous marquee. */}
                {popularPhones.map((phone, index) => (
                  <div className="marquee-item" key={`${phone._id || phone.model}-duplicate-${index}`} aria-hidden="true">
                    <img
                      src={getOptimizedCloudinaryUrl(phone.showcaseImage, 360)}
                      alt=""
                      loading="lazy"
                    />
                  </div>
                ))}
            </div>
          </div>
          ) : (
            <p className="mt-8 text-center text-gray-500">Cloudinary phone images will appear here when catalog listings are available.</p>
          )}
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
              Browse pre-owned iPhones and review the details provided for each listing.
            </p>
          </div>
          
          <div className="text-center">
            <div className="bg-emerald-500 text-white w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold mx-auto mb-6">
              2
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-3">Sell Your Old Phone</h3>
            <p className="text-gray-600">
              Share the device condition, review the estimate, and schedule an inspection with an executive.
            </p>
          </div>
          
          <div className="text-center">
            <div className="bg-emerald-500 text-white w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold mx-auto mb-6">
              3
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-3">Enjoy Your iPhone</h3>
            <p className="text-gray-600">
              Place your order and track its delivery status from your dashboard.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="bg-gradient-to-br from-emerald-500 to-teal-600 py-20">
        <div className="container mx-auto px-6 text-center">
          <h2 className="text-4xl font-bold text-white mb-6">Ready to Get Started?</h2>
          <p className="text-xl text-white/90 mb-8 max-w-2xl mx-auto">
              Review current listings and the information available for each pre-owned iPhone.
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
