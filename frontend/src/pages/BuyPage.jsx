import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getUser } from '../api/client';
import { getAvailablePhones } from '../api/phones';
import { createOrder } from '../api/orders';
import LoadingSpinner from '../components/LoadingSpinner';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';
import './BuyPage.css';

const PhoneCardImage = ({ phone }) => {
  const [failed, setFailed] = useState(false);
  const imageUrl = phone.images?.[0];

  if (!imageUrl || failed) {
    return (
      <svg className="h-32 w-32 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-label="Phone image unavailable">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    );
  }

  return (
    <img
      src={getOptimizedCloudinaryUrl(imageUrl)}
      alt={phone.model}
      className="buy-phone-image"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
};

const BuyPage = () => {
  const navigate = useNavigate();
  const user = getUser();
  const [selectedModel, setSelectedModel] = useState('all');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Purchase modal state
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [selectedPhone, setSelectedPhone] = useState(null);
  const [detailsPhone, setDetailsPhone] = useState(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [purchasing, setPurchasing] = useState(false);

  useEffect(() => {
    fetchPhones();
    const refreshInventory = () => fetchPhones({ background: true });
    const intervalId = window.setInterval(refreshInventory, 20000);
    window.addEventListener('focus', refreshInventory);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshInventory);
    };
  }, []);

  const fetchPhones = async ({ background = false } = {}) => {
    try {
      if (!background) {
        setLoading(true);
        setError('');
      }
      const data = await getAvailablePhones();
      setProducts(data.products || []);
      if (background) setError('');
    } catch (err) {
      const errorMessage = err.response?.status === 429
        ? 'Too many requests. Please wait before refreshing the catalog.'
        : err.code === 'ECONNABORTED'
        ? '⏱️ Server is waking up (Render cold start). Please wait and try again...'
        : err.response?.data?.message || 'Failed to load phones. Please check your connection.';
      if (!background) setError(errorMessage);
      console.error('Fetch phones error:', err);
    } finally {
      if (!background) setLoading(false);
    }
  };

  const handleBuyClick = (phone) => {
    if (!phone.isAvailable) return;
    if (!user) {
      alert('Please login to purchase');
      navigate('/login');
      return;
    }
    if (user.role !== 'customer') {
      alert('Purchases require a customer account. Your current account can browse the catalog.');
      return;
    }
    setSelectedPhone(phone);
    // Do not use signup address; require user to enter delivery address per order
    setDeliveryAddress('');
    setShowPurchaseModal(true);
  };

  const handleConfirmPurchase = async (e) => {
    e.preventDefault();
    if (!deliveryAddress.trim()) {
      alert('Please enter delivery address');
      return;
    }

    try {
      setPurchasing(true);
      await createOrder({ phoneId: selectedPhone._id, deliveryAddress });
      alert('✅ Order placed successfully! Check your dashboard for updates.');
      setShowPurchaseModal(false);
      setSelectedPhone(null);
      setDeliveryAddress('');
      // Refresh phones list
      fetchPhones({ background: true });
      navigate('/dashboard');
    } catch (err) {
      fetchPhones({ background: true });
      alert(err.response?.data?.message || 'Failed to place order');
    } finally {
      setPurchasing(false);
    }
  };

  const filteredProducts = products.filter(product => {
    if (selectedModel === 'all') return true;
    return product.model.toLowerCase().includes(selectedModel.toLowerCase());
  });

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <LoadingSpinner />
        <p className="mt-4 text-gray-600">Loading phones...</p>
        <p className="mt-2 text-sm text-gray-500">First load may take 30-60 seconds (Render cold start)</p>
      </div>
    );
  }

  return (
    <div className="buy-page bg-white min-h-screen">
      {/* Header Section */}
      <section className="buy-page-hero py-12 border-b border-gray-200">
        <div className="container mx-auto px-6">
          <p className="buy-page-eyebrow">PHONEIFY STOREFRONT <span /> LIVE CATALOG</p>
          <h1 className="text-4xl font-bold text-gray-900 mb-4">Shop Refurbished iPhones</h1>
          <p className="text-xl text-gray-600">Review the condition and details provided for each available phone.</p>
        </div>
      </section>

      {error && (
        <div className="container mx-auto px-6 py-4">
          <div className="bg-red-50 border border-red-200 rounded-lg p-6">
            <div className="flex items-start">
              <svg className="w-6 h-6 text-red-600 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div className="flex-1">
                <p className="text-red-800 font-medium">{error}</p>
                <button
                  onClick={() => fetchPhones()}
                  className="mt-3 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors text-sm font-medium"
                >
                  🔄 Retry
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <section className="buy-filter-section container mx-auto px-6 py-8" aria-label="Filter phones by model">
        <div className="buy-filter-scroll flex items-center space-x-4 overflow-x-auto" role="group" aria-label="Phone model filters">
          <button
            onClick={() => setSelectedModel('all')}
            aria-pressed={selectedModel === 'all'}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === 'all' 
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            All Models
          </button>
          <button
            onClick={() => setSelectedModel('15')}
            aria-pressed={selectedModel === '15'}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '15' 
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 15
          </button>
          <button
            onClick={() => setSelectedModel('14')}
            aria-pressed={selectedModel === '14'}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '14' 
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 14
          </button>
          <button
            onClick={() => setSelectedModel('13')}
            aria-pressed={selectedModel === '13'}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '13' 
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 13
          </button>
          <button
            onClick={() => setSelectedModel('12')}
            aria-pressed={selectedModel === '12'}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '12' 
                ? 'bg-emerald-700 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 12
          </button>
        </div>
      </section>

      {/* Products Grid */}
      <section className="buy-products-section container mx-auto px-6 pb-20" aria-label="Available phones">
        {error && filteredProducts.length === 0 ? null : filteredProducts.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500 text-lg">No phones available at the moment</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <div key={product.key} className="buy-product-card bg-white border border-gray-200 rounded-2xl overflow-hidden hover:shadow-xl transition-shadow">
                <div className="buy-image-stage h-64 flex items-center justify-center">
                  <PhoneCardImage key={product.image || product.key} phone={{ model: product.model, images: product.image ? [product.image] : [] }} />
                </div>
                
                <div className="p-6">
                  <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">
                      {product.availableUnits} available
                    </span>
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${product.isAvailable ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
                      {product.isAvailable ? 'In stock' : 'Out of stock'}
                    </span>
                  </div>
                  
                  <h3 className="text-xl font-bold text-gray-900 mb-4">{product.model}</h3>

                  <div className="space-y-3">
                    {product.variants.map((variant) => (
                      <section key={variant.storageLabel} className="rounded-xl border border-gray-200 p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <h4 className="font-semibold text-gray-900">{variant.storageLabel}</h4>
                          <span className="text-xs text-gray-500">{variant.availableUnits} / {variant.totalUnits} available</span>
                        </div>
                        <div className="space-y-2">
                          {variant.offers.map((offer) => (
                            <div key={`${variant.storageLabel}-${offer.condition}-${offer.price}-${offer.samplePhone._id}`} className="rounded-lg bg-gray-50 p-3">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-sm font-medium text-gray-800">{offer.condition}</span>
                                <span className="text-lg font-bold text-gray-900">₹{offer.price.toLocaleString('en-IN')}</span>
                              </div>
                              <p className="mt-1 text-xs text-gray-500">{offer.availableUnits} available</p>
                              <div className="mt-3 grid grid-cols-2 gap-2">
                                <button type="button" onClick={() => setDetailsPhone(offer.samplePhone)} className="rounded-lg border border-gray-300 py-2 text-sm font-medium text-gray-800 hover:bg-white">
                                  View details
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleBuyClick(offer.samplePhone)}
                                  disabled={offer.availableUnits === 0}
                                  className="rounded-lg bg-emerald-700 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-gray-300"
                                >
                                  {offer.availableUnits > 0 ? 'Buy Now' : 'Out of stock'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-unit listing details. Optional attributes appear only when an admin adds them. */}
      {detailsPhone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="phone-details-title">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex h-56 items-center justify-center overflow-hidden rounded-xl bg-gray-100">
              <PhoneCardImage phone={detailsPhone} />
            </div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="phone-details-title" className="text-2xl font-bold text-gray-900">{detailsPhone.model}</h2>
                <p className="mt-1 text-gray-600">{detailsPhone.storage} · {detailsPhone.condition}</p>
              </div>
              <button type="button" onClick={() => setDetailsPhone(null)} className="rounded-lg px-3 py-2 text-gray-600 hover:bg-gray-100" aria-label="Close phone details">Close</button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <p className="text-2xl font-bold text-emerald-700">₹{detailsPhone.price.toLocaleString('en-IN')}</p>
              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${detailsPhone.isAvailable ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
                {detailsPhone.isAvailable ? 'In stock' : 'Out of stock'}
              </span>
            </div>

            <section className="mt-6">
              <h3 className="font-semibold text-gray-900">Device details</h3>
              {detailsPhone.details?.length ? (
                <dl className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 px-4">
                  {detailsPhone.details.map((detail, index) => (
                    <div key={`${detailsPhone._id}-detail-${index}`} className="grid gap-1 py-3 sm:grid-cols-[1fr_2fr]">
                      <dt className="text-sm font-medium text-gray-600">{detail.label}</dt>
                      <dd className="text-sm text-gray-900">{detail.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-2 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">No additional device details have been provided for this listing.</p>
              )}
            </section>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setDetailsPhone(null)} className="rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-50">Close</button>
              <button type="button" onClick={() => { const phone = detailsPhone; setDetailsPhone(null); handleBuyClick(phone); }} disabled={!detailsPhone.isAvailable} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-gray-300">
                {detailsPhone.isAvailable ? 'Buy this phone' : 'Out of stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Purchase Modal */}
      {showPurchaseModal && selectedPhone && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">Confirm Purchase</h2>
            
            <div className="bg-gray-50 rounded-lg p-4 mb-4">
              <h3 className="font-semibold text-gray-900">{selectedPhone.model}</h3>
              <p className="text-sm text-gray-900">{selectedPhone.storage} - {selectedPhone.condition}</p>
              <p className="text-2xl font-bold text-emerald-600 mt-2">₹{selectedPhone.price}</p>
            </div>

            <form onSubmit={handleConfirmPurchase} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Delivery Address
                </label>
                <textarea
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-gray-900"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  required
                  rows="3"
                  placeholder="Enter your complete delivery address"
                />
                {/* Removed use of user's signup address in UI */}
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowPurchaseModal(false);
                    setSelectedPhone(null);
                  }}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-900 hover:bg-gray-50"
                  disabled={purchasing}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800 disabled:bg-gray-300"
                  disabled={purchasing}
                >
                  {purchasing ? 'Processing...' : 'Confirm Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BuyPage;
