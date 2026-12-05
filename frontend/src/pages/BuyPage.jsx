import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getUser } from '../api/client';
import { getAvailablePhones } from '../api/phones';
import { createOrder } from '../api/orders';
import LoadingSpinner from '../components/LoadingSpinner';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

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

  return <img src={getOptimizedCloudinaryUrl(imageUrl)} alt={phone.model} className="h-full w-full object-cover" onError={() => setFailed(true)} />;
};

const BuyPage = () => {
  const navigate = useNavigate();
  const user = getUser();
  const [selectedModel, setSelectedModel] = useState('all');
  const [phones, setPhones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Purchase modal state
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [selectedPhone, setSelectedPhone] = useState(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [purchasing, setPurchasing] = useState(false);

  useEffect(() => {
    fetchPhones();
  }, []);

  const fetchPhones = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getAvailablePhones();
      setPhones(data.phones || []);
    } catch (err) {
      const errorMessage = err.code === 'ECONNABORTED' 
        ? '⏱️ Server is waking up (Render cold start). Please wait and try again...'
        : err.response?.data?.message || 'Failed to load phones. Please check your connection.';
      setError(errorMessage);
      console.error('Fetch phones error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleBuyClick = (phone) => {
    if (!user) {
      alert('Please login to purchase');
      navigate('/login');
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
      fetchPhones();
      navigate('/dashboard');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to place order');
    } finally {
      setPurchasing(false);
    }
  };

  const filteredPhones = phones.filter(phone => {
    if (selectedModel === 'all') return true;
    return phone.model.toLowerCase().includes(selectedModel.toLowerCase());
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
    <div className="bg-white min-h-screen">
      {/* Header Section */}
      <section className="bg-gray-50 py-12 border-b border-gray-200">
        <div className="container mx-auto px-6">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">Shop Refurbished iPhones</h1>
          <p className="text-xl text-gray-600">Premium quality devices at unbeatable prices</p>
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
      <section className="container mx-auto px-6 py-8">
        <div className="flex items-center space-x-4 overflow-x-auto">
          <button
            onClick={() => setSelectedModel('all')}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === 'all' 
                ? 'bg-emerald-500 text-white' 
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            All Models
          </button>
          <button
            onClick={() => setSelectedModel('15')}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '15' 
                ? 'bg-emerald-500 text-white' 
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 15
          </button>
          <button
            onClick={() => setSelectedModel('14')}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '14' 
                ? 'bg-emerald-500 text-white' 
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 14
          </button>
          <button
            onClick={() => setSelectedModel('13')}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '13' 
                ? 'bg-emerald-500 text-white' 
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 13
          </button>
          <button
            onClick={() => setSelectedModel('12')}
            className={`px-6 py-2 rounded-full font-medium transition-colors whitespace-nowrap ${
              selectedModel === '12' 
                ? 'bg-emerald-500 text-white' 
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            iPhone 12
          </button>
        </div>
      </section>

      {/* Products Grid */}
      <section className="container mx-auto px-6 pb-20">
        {filteredPhones.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500 text-lg">No phones available at the moment</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPhones.map((phone) => (
              <div key={phone._id} className="bg-white border border-gray-200 rounded-2xl overflow-hidden hover:shadow-xl transition-shadow">
                <div className="bg-gray-100 h-64 flex items-center justify-center">
                  <PhoneCardImage key={phone.images?.[0] || phone._id} phone={phone} />
                </div>
                
                <div className="p-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">
                      {phone.condition}
                    </span>
                    <span className="text-gray-500 text-sm">{phone.storage}</span>
                  </div>
                  
                  <h3 className="text-xl font-bold text-gray-900 mb-2">{phone.model}</h3>
                  
                  <div className="flex items-baseline mb-4">
                    <span className="text-3xl font-bold text-gray-900">₹{phone.price}</span>
                    <span className="text-gray-500 ml-2 line-through">₹{phone.price + 5000}</span>
                  </div>
                  
                  <div className="space-y-2 mb-6">
                    <div className="flex items-center text-sm text-gray-600">
                      <svg className="w-4 h-4 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      30-Day Warranty
                    </div>
                    <div className="flex items-center text-sm text-gray-600">
                      <svg className="w-4 h-4 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      Free Delivery
                    </div>
                    <div className="flex items-center text-sm text-gray-600">
                      <svg className="w-4 h-4 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      Certified Refurbished
                    </div>
                  </div>
                  
                  <button 
                    onClick={() => handleBuyClick(phone)}
                    className="w-full bg-emerald-500 text-white py-3 rounded-xl hover:bg-emerald-600 transition-colors font-medium"
                  >
                    Buy Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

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
                  className="flex-1 px-4 py-2 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 disabled:bg-gray-300"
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
