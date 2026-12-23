import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getUser } from '../api/client';
import { getAvailablePhones } from '../api/phones';
import { createOrder } from '../api/orders';
import LoadingSpinner from '../components/LoadingSpinner';
import PhoneCatalogImage from '../components/PhoneCatalogImage';
import './BuyPage.css';
import ListingEvidence from '../components/ListingEvidence';
import { stockLabel } from '../utils/stockStatus';
import { filterCatalog, getCatalogFilterOptions, PRICE_RANGES } from '../utils/filterCatalog';

const PhoneCardImage = ({ phone }) => (
  <PhoneCatalogImage model={phone.model} coverImage={phone.images?.[0]} label={phone.model} className="buy-phone-image" showUnavailableLabel />
);

function StockBadge({ count }) {
  const tone = count <= 0 ? 'bg-gray-100 text-gray-700'
    : count < 10 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800';
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{stockLabel(count)}</span>;
}

function FilterIcon({ name }) {
  const paths = {
    filters: <><path d="M4 7h10m4 0h2M4 17h2m4 0h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    price: <><path d="M7 6h10M7 10h10M8 6c7 0 7 8 0 8H7l9 5" /></>,
    storage: <><rect x="5" y="5" width="14" height="14" rx="2" /><path d="M9 9h6M9 13h6M9 17h2" /></>,
    condition: <><path d="m12 3 3 6 6 1-4.5 4.5 1 6L12 17l-5.5 3.5 1-6L3 10l6-1z" /></>,
    chevron: <path d="m7 10 5 5 5-5" />,
    check: <path d="m5 12 4 4 10-10" />,
    reset: <><path d="M4 11a8 8 0 1 1 2 6M4 5v6h6" /></>,
  };
  return <svg className="buy-filter-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function CatalogFilterSelect({ id, label, icon, value, options, onChange }) {
  const root = useRef(null);
  const trigger = useRef(null);
  const search = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [above, setAbove] = useState(false);
  const selected = Math.max(0, options.findIndex(option => option.value === value));
  const activeIndex = Math.min(active, options.length - 1);
  const close = () => { setOpen(false); search.current = { text: '', at: 0 }; };
  const show = (index = selected) => {
    const rect = trigger.current.getBoundingClientRect();
    setAbove(window.innerHeight - rect.bottom < 240 && rect.top > 280);
    setActive(index);
    setOpen(true);
  };
  const choose = (index) => { onChange(options[index].value); close(); trigger.current.focus(); };

  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!root.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex, id]);

  const onKeyDown = (event) => {
    const { key } = event;
    if (key === 'Tab') { close(); return; }
    if (key === 'Escape' && open) { event.preventDefault(); close(); return; }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault();
      const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1
        : Math.max(0, Math.min(options.length - 1, activeIndex + (key === 'ArrowDown' ? 1 : -1)));
      if (open) setActive(next); else show(key === 'Home' || key === 'End' ? next : selected);
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (open) choose(activeIndex); else show();
      return;
    }
    if (key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      const now = Date.now();
      const text = (now - search.current.at < 700 ? search.current.text : '') + key.toLowerCase();
      search.current = { text, at: now };
      const match = options.findIndex(option => option.label.toLowerCase().startsWith(text));
      if (match >= 0) { if (open) setActive(match); else show(match); }
    }
  };

  return (
    <div className="buy-filter-field" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
      <label id={`${id}-label`} htmlFor={id}>{label}</label>
      <div className="buy-select-wrap">
        <button type="button" id={id} ref={trigger} role="combobox" aria-labelledby={`${id}-label`}
          aria-expanded={open} aria-controls={`${id}-menu`} aria-haspopup="listbox"
          aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined}
          className={`buy-filter-control buy-select-trigger${value !== 'all' ? ' is-selected' : ''}`}
          onClick={() => open ? close() : show()} onKeyDown={onKeyDown}>
          <FilterIcon name={icon} />
          <span className="buy-select-value">{options[selected].label}</span>
          <span className="buy-filter-chevron"><FilterIcon name="chevron" /></span>
        </button>
        {open && <ul id={`${id}-menu`} role="listbox" aria-labelledby={`${id}-label`} className={`buy-select-menu${above ? ' opens-above' : ''}`}>
          {options.map((option, index) => <li key={option.value} id={`${id}-option-${index}`} role="option"
            aria-selected={option.value === value} className={`buy-select-option${index === activeIndex ? ' is-active' : ''}`}
            onMouseMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
            <span>{option.label}</span>{option.value === value && <FilterIcon name="check" />}
          </li>)}
        </ul>}
      </div>
    </div>
  );
}

const BuyPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = getUser();
  const modelQuery = searchParams.get('model') || '';
  const [priceRange, setPriceRange] = useState('all');
  const [storageFilter, setStorageFilter] = useState('all');
  const [conditionFilter, setConditionFilter] = useState('all');
  const setModelQuery = (value) => {
    const params = new URLSearchParams(searchParams);
    if (value) params.set('model', value);
    else params.delete('model');
    setSearchParams(params, { replace: true });
  };
  const clearFilters = () => {
    setPriceRange('all');
    setStorageFilter('all');
    setConditionFilter('all');
    setModelQuery('');
  };
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const inventoryRequest = useRef({ inFlight: false, lastAttempt: 0, cooldownUntil: 0 });
  
  // Purchase modal state
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [selectedPhone, setSelectedPhone] = useState(null);
  const [detailsPhone, setDetailsPhone] = useState(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [purchasing, setPurchasing] = useState(false);

  useEffect(() => {
    fetchPhones();
    const refreshInventory = () => {
      if (document.visibilityState === 'visible' && Date.now() - inventoryRequest.current.lastAttempt >= 60_000) {
        fetchPhones({ background: true });
      }
    };
    const intervalId = window.setInterval(refreshInventory, 60_000);
    window.addEventListener('focus', refreshInventory);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshInventory);
    };
  }, []);

  const fetchPhones = async ({ background = false } = {}) => {
    const request = inventoryRequest.current;
    if (request.inFlight || Date.now() < request.cooldownUntil) return;
    request.inFlight = true;
    request.lastAttempt = Date.now();
    try {
      if (!background) {
        setLoading(true);
        setError('');
      }
      const data = await getAvailablePhones();
      setProducts(data.products || []);
      if (background) setError('');
    } catch (err) {
      if (err.response?.status === 429) request.cooldownUntil = err.rateLimitUntil || Date.now() + 30_000;
      const errorMessage = err.response?.status === 429
        ? 'Too many requests. Please wait before refreshing the catalog.'
        : err.code === 'ECONNABORTED'
        ? '⏱️ Server is waking up (Render cold start). Please wait and try again...'
        : err.response?.data?.message || 'Failed to load phones. Please check your connection.';
      if (!background || err.response?.status === 429) setError(errorMessage);
      console.error('Fetch phones failed', err.response?.status || err.code || 'unknown');
    } finally {
      request.inFlight = false;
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

  const { storage: storageOptions, conditions: conditionOptions } = getCatalogFilterOptions(products);
  const filteredProducts = filterCatalog(products, modelQuery, priceRange, { storage: storageFilter, condition: conditionFilter });
  const hasFilters = Boolean(modelQuery.trim()) || priceRange !== 'all' || storageFilter !== 'all' || conditionFilter !== 'all';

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

      <section className="buy-filter-section container mx-auto px-6" aria-label="Filter phones">
        <div className="buy-filter-panel">
          <div className="buy-filter-heading">
            <div className="buy-filter-title">
              <span className="buy-filter-mark"><FilterIcon name="filters" /></span>
              <div>
                <h2>Refine your search</h2>
              </div>
            </div>
            {!loading && !error && <p className="buy-filter-count" role="status"><span />
              {filteredProducts.length} {filteredProducts.length === 1 ? 'model' : 'models'} found
            </p>}
          </div>
          <div className="buy-filter-controls">
            <div className="buy-filter-field">
              <label htmlFor="buy-model">Model name</label>
              <div className="buy-filter-control">
                <FilterIcon name="search" />
                <input id="buy-model" type="search" value={modelQuery} maxLength={100}
                  onChange={(event) => setModelQuery(event.target.value)} placeholder="Search any model" />
              </div>
            </div>
            <CatalogFilterSelect id="buy-price" label="Price range" icon="price" value={priceRange} onChange={setPriceRange} options={PRICE_RANGES} />
            <CatalogFilterSelect id="buy-storage" label="Storage" icon="storage" value={storageFilter} onChange={setStorageFilter} options={[
              { value: 'all', label: 'All storage' },
              ...(storageFilter !== 'all' && !storageOptions.includes(storageFilter) ? [{ value: storageFilter, label: `${storageFilter} (unavailable)` }] : []),
              ...storageOptions.map(storage => ({ value: storage, label: storage })),
            ]} />
            <CatalogFilterSelect id="buy-condition" label="Condition" icon="condition" value={conditionFilter} onChange={setConditionFilter} options={[
              { value: 'all', label: 'All conditions' },
              ...(conditionFilter !== 'all' && !conditionOptions.some(option => option.value === conditionFilter) ? [{ value: conditionFilter, label: `${conditionFilter} (unavailable)` }] : []),
              ...conditionOptions,
            ]} />
            <button type="button" className="buy-filter-reset" onClick={clearFilters}
              disabled={!hasFilters}><FilterIcon name="reset" />Clear filters</button>
          </div>
        </div>
      </section>

      {/* Products Grid */}
      <section className="buy-products-section container mx-auto px-6 pb-20" aria-label="Available phones">
        {error && filteredProducts.length === 0 ? null : filteredProducts.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500 text-lg">
              {hasFilters ? 'No phones match your filters' : 'No phones available at the moment'}
            </p>
            {hasFilters && <button type="button" onClick={clearFilters} className="mt-3 font-semibold text-emerald-700 underline">Reset search</button>}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <div key={product.key} className="buy-product-card bg-white border border-gray-200 rounded-2xl overflow-hidden hover:shadow-xl transition-shadow">
                <div className="buy-image-stage h-64 flex items-center justify-center">
                  <PhoneCardImage key={product.image || product.key} phone={{ model: product.model, images: product.image ? [product.image] : [] }} />
                </div>
                
                <div className="p-6">
                  <h3 className="text-xl font-bold text-gray-900 mb-4">{product.model}</h3>

                  <div className="space-y-3">
                    {product.variants.map((variant) => (
                      <section key={variant.storageLabel} className="rounded-xl border border-gray-200 p-3">
                        <div className="mb-2">
                          <h4 className="font-semibold text-gray-900">{variant.storageLabel}</h4>
                        </div>
                        <div className="space-y-2">
                          {variant.offers.map((offer) => (
                            <div key={`${variant.storageLabel}-${offer.condition}-${offer.price}-${offer.samplePhone._id}`} className="rounded-lg bg-gray-50 p-3">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-sm font-medium text-gray-800">{offer.condition}</span>
                                <span className="text-lg font-bold text-gray-900">₹{offer.price.toLocaleString('en-IN')}</span>
                              </div>
                              {offer.availableUnits > 0 && <div className="mt-2"><StockBadge count={offer.availableUnits} /></div>}
                              <div className="mt-3 grid grid-cols-2 gap-2">
                                <button type="button" onClick={() => setDetailsPhone({ ...offer.samplePhone, availableUnits: offer.availableUnits })} className="rounded-lg border border-gray-300 py-2 text-sm font-medium text-gray-800 hover:bg-white">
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
                <p className="mt-1 text-xs text-gray-500">Condition label entered by admin</p>
              </div>
              <button type="button" onClick={() => setDetailsPhone(null)} className="rounded-lg px-3 py-2 text-gray-600 hover:bg-gray-100" aria-label="Close phone details">Close</button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <p className="text-2xl font-bold text-emerald-700">₹{detailsPhone.price.toLocaleString('en-IN')}</p>
              {detailsPhone.availableUnits > 0 && <StockBadge count={detailsPhone.availableUnits} />}
            </div>

            <ListingEvidence details={detailsPhone.details} />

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
